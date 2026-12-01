import { randomUUID } from "node:crypto";
import {
  CART_LOCK_MS,
  CART_MAX_ITEMS,
  CART_MESSAGES,
  CART_UNITS_PER_LISTING,
  UNAVAILABLE_REASON,
  UNAVAILABLE_REASON_LABELS,
} from "../constants/cart.constants.js";
import { RESERVATION_MESSAGES } from "../constants/reservation.constants.js";
import { USER_STATUS } from "../constants/user.constants.js";
import { cartRepository } from "../repositories/cart.repository.js";
import { productRepository } from "../repositories/product.repository.js";
import { productVariantRepository } from "../repositories/productVariant.repository.js";
import { ConflictError, NotFoundError, PreconditionFailedError, ValidationError } from "../utils/AppError.js";
import { variantLabelOf } from "../utils/productVariant.utils.js";
import { publicAuthor } from "../utils/publicAuthor.js";
import { reservationService } from "./reservation.service.js";
import { expireOverdueReservations } from "./reservationHold.service.js";

/*
 * El carrito: solo con sesión y uno por usuario. No reserva nada (eso llega con las reservas): lo que tienes en el
 * carrito lo puede comprar otra persona. Por eso, cada vez que se lee, se vuelve a comprobar cada artículo contra el
 * catálogo (`recalculate`): si sigue a la venta, su precio actual y cuántas unidades quedan.
 */

const sameId = (a, b) => String(a) === String(b);

/** Dinero con dos decimales, sin arrastrar errores de coma flotante (0.1 + 0.2). */
const money = (amount) => Math.round(amount * 100) / 100;

/** ¿Puede vender ahora mismo? Existe, no está borrado, está activo y no suspendido (como `userService.assertCanSell`). */
const sellerCanSell = (seller) => Boolean(seller) && !seller.deletedAt && seller.isActive && seller.status !== USER_STATUS.SUSPENDED;

/** El precio de una variante: el suyo o, si no tiene, el del producto. */
export const currentPriceOf = (variant, product) => variant.price ?? product.basePrice;

/**
 * ⭐ Cuántas unidades de una variante se pueden comprar ahora. Es el ÚNICO sitio con la regla de la pieza única: una
 * variante a la venta (viva, activa, `disponible`, con su producto vivo y activo) y con `stock` da como mucho
 * CART_UNITS_PER_LISTING (1); cualquier otra cosa, 0.
 */
export function availableUnits(variant, product) {
  const onSale =
    variant && product && !variant.deletedAt && !product.deletedAt && variant.isActive && product.isActive && variant.status === "disponible";
  return onSale ? Math.min(Math.max(variant.stock ?? 0, 0), CART_UNITS_PER_LISTING) : 0;
}

/**
 * ⭐ ¿Se puede comprar este artículo? `{ available, reason }`. Los motivos van por orden de prioridad: lo borrado antes
 * que lo inactivo, lo tuyo antes que lo vendido… así se enseña el motivo que de verdad explica qué ha pasado.
 */
export function availabilityOf({ variant, product, seller }, user) {
  const no = (reason) => ({ available: false, reason });
  if (!variant || !product || variant.deletedAt || product.deletedAt) return no(UNAVAILABLE_REASON.DELETED);
  if (!variant.isActive || !product.isActive) return no(UNAVAILABLE_REASON.INACTIVE);
  if (sameId(product.sellerId, user.id)) return no(UNAVAILABLE_REASON.OWN);
  if (!sellerCanSell(seller)) return no(UNAVAILABLE_REASON.SELLER_UNAVAILABLE);
  if (variant.status === "vendido") return no(UNAVAILABLE_REASON.SOLD);
  if (variant.status === "reservado") return no(UNAVAILABLE_REASON.RESERVED);
  if (availableUnits(variant, product) < 1) return no(UNAVAILABLE_REASON.NO_STOCK);
  return { available: true, reason: null };
}

/** El vendedor tal como se enseña: nombre y enlace solo si sigue pudiendo vender (si no, «Usuario de Revishop»). */
function sellerView(seller, sellerId) {
  const canSell = sellerCanSell(seller);
  const { name, slug } = canSell ? { name: seller.name, slug: seller.slug } : publicAuthor(seller);
  return { _id: String(sellerId), name, slug, avatarUrl: canSell ? (seller.profile?.avatar?.url ?? null) : null };
}

/**
 * ⭐ Recalcula un artículo contra el catálogo de ahora. **No escribe nada**: leer el carrito no lo cambia.
 *
 * - `currentPrice`: el de ahora; `priceChanged: { from, to }` si no coincide con el de cuando se añadió;
 * - `available` + `reason` / `reasonText`;
 * - `maxQuantity`: las unidades que se pueden pedir (0 si no está disponible);
 * - `countedQuantity`: las que cuentan en los totales (nunca más de `maxQuantity`) y `quantityLimited` si se ha tenido
 *   que recortar (p. ej. el vendedor bajó el stock);
 * - `subtotal`: `currentPrice × countedQuantity` (0 si no está disponible).
 */
function recalculateItem(item, catalog, user) {
  const variant = catalog.variants.get(String(item.variantId)) ?? null;
  const product = catalog.products.get(String(item.productId)) ?? null;
  const seller = catalog.sellers.get(String(item.sellerId)) ?? null;
  const { available, reason } = availabilityOf({ variant, product, seller }, user);

  const currentPrice = variant && product ? currentPriceOf(variant, product) : item.unitPrice;
  const maxQuantity = available ? availableUnits(variant, product) : 0;
  const countedQuantity = available ? Math.min(item.quantity, maxQuantity) : 0;
  // El enlace a la ficha solo si la ficha existe (un anuncio borrado o retirado da 404 en la tienda).
  const productOnShop = product && !product.deletedAt && product.isActive;

  return {
    _id: item._id,
    variantId: item.variantId,
    productId: item.productId,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    currentPrice,
    priceChanged: available && currentPrice !== item.unitPrice ? { from: item.unitPrice, to: currentPrice } : null,
    available,
    reason,
    reasonText: reason ? UNAVAILABLE_REASON_LABELS[reason] : null,
    maxQuantity,
    countedQuantity,
    quantityLimited: available && item.quantity > maxQuantity,
    subtotal: money(currentPrice * countedQuantity),
    addedAt: item.addedAt,
    product: {
      title: product?.title ?? "Anuncio eliminado",
      slug: productOnShop ? product.slug : null,
      condition: product?.condition ?? null,
      // Para «Ver anuncios parecidos» (misma categoría) cuando ya no está disponible.
      category: product?.categoryId?.slug ? { name: product.categoryId.name, slug: product.categoryId.slug } : null,
    },
    variant: { label: variantLabelOf(variant), status: variant?.status ?? null },
    imageUrl: catalog.images.variant[String(item.variantId)] ?? catalog.images.product[String(item.productId)] ?? null,
    seller: sellerView(seller, item.sellerId),
  };
}

/**
 * ⭐ Los totales del carrito. Solo suma lo disponible, con el precio de ahora y las unidades que cuentan.
 *
 * - `total` (€) y `totalItems` (unidades);
 * - `availableCount` / `unavailableCount` (artículos);
 * - `bySeller`: un grupo por vendedor (en el orden en que aparecen) con sus artículos, su subtotal y sus unidades. Es
 *   como se trata en segunda mano: cada vendedor por su cuenta (y por él se pedirán las reservas).
 */
export function totals(items) {
  const groups = new Map();
  for (const item of items) {
    const key = item.seller._id;
    if (!groups.has(key)) {
      groups.set(key, { seller: item.seller, itemIds: [], subtotal: 0, totalItems: 0, availableCount: 0, unavailableCount: 0 });
    }
    const group = groups.get(key);
    group.itemIds.push(item._id);
    group.subtotal = money(group.subtotal + item.subtotal);
    group.totalItems += item.countedQuantity;
    group[item.available ? "availableCount" : "unavailableCount"] += 1;
  }
  const available = items.filter((item) => item.available);
  return {
    total: money(available.reduce((sum, item) => sum + item.subtotal, 0)),
    totalItems: available.reduce((sum, item) => sum + item.countedQuantity, 0),
    availableCount: available.length,
    unavailableCount: items.length - available.length,
    bySeller: [...groups.values()],
  };
}

/** Los artículos de un carrito, recalculados. Pocas consultas fijas, no una por artículo. */
async function recalculate(cart, user) {
  const items = await cartRepository.findItems(cart._id);
  if (!items.length) return [];
  // Una reserva aceptada que ya caducó deja de retener su variante: que el carrito no la siga viendo «Reservado».
  await expireOverdueReservations({ "items.variantId": { $in: items.map((item) => item.variantId) } });
  const catalog = await cartRepository.findCatalogFor(items);
  return items.map((item) => recalculateItem(item, catalog, user));
}

/** Un solo artículo recalculado (para comprobarlo antes de cambiarlo). */
async function recalculateOne(item, user) {
  return recalculateItem(item, await cartRepository.findCatalogFor([item]), user);
}

/** El 422 de una cantidad que no cabe, con las unidades que quedan. */
const tooManyUnits = (units) => ValidationError.forField("quantity", CART_MESSAGES.TOO_MANY_UNITS.replace("{units}", units));


/**
 * ⭐ Antes de escribir: sube la versión del carrito **solo si** sigue siendo `expectedVersion` (la que conocía el
 * cliente; sin ella no se comprueba) y no lo tiene bloqueado otro (concurrencia optimista + respeto al bloqueo
 * pesimista del checkout). Si no se puede, se dice por qué:
 * - bloqueado por un checkout en marcha → 409 «Ya se están enviando tus reservas»;
 * - otra versión (lo cambiaste en otra pestaña) → 412 «Tu carrito ha cambiado».
 * Se llama después de validar: un 422 no gasta versión.
 */
async function commit(cart, expectedVersion, { lockId = null } = {}) {
  const now = new Date();
  if (await cartRepository.advanceVersion(cart._id, { expectedVersion, lockId, now })) return;
  const current = await cartRepository.findCartById(cart._id);
  if (current?.lockedUntil > now && current.lockId !== lockId) throw new ConflictError(CART_MESSAGES.LOCKED);
  throw new PreconditionFailedError(CART_MESSAGES.CHANGED);
}

export const cartService = {
  /** ⭐ El carrito del usuario (se crea si no tiene), recalculado, con sus totales y su `version`. */
  async find(user) {
    const cart = await cartRepository.findOrCreateByUser(user.id);
    const items = await recalculate(cart, user);
    return { _id: cart._id, version: cart.version ?? 0, updatedAt: cart.updatedAt, items, totals: totals(items) };
  },

  /**
   * Añade una variante. Tiene que poder comprarse (si no, 422 en `variantId` con el motivo), no estar ya (409), caber
   * (`CART_MAX_ITEMS`) y pedir como mucho las unidades que hay (422 en `quantity`). Se guarda el precio de ahora.
   */
  async addItem(user, { variantId, quantity = 1 }, expectedVersion) {
    const cart = await cartRepository.findOrCreateByUser(user.id);
    // Las borradas ya no existen para quien compra (el plugin las oculta): 404.
    const variant = await productVariantRepository.findById(variantId);
    const product = variant && (await productRepository.findRawById(variant.productId));
    if (!variant || !product || product.deletedAt) throw new NotFoundError(CART_MESSAGES.VARIANT_NOT_FOUND);

    // Lo mismo que se guardará; recalcularlo da la disponibilidad, el precio y las unidades con las reglas de siempre.
    const item = { variantId, productId: product._id, sellerId: product.sellerId, quantity, unitPrice: 0, addedAt: new Date() };
    const view = await recalculateOne(item, user);
    if (!view.available) throw ValidationError.forField("variantId", view.reasonText);
    if (await cartRepository.findItemByVariant(cart._id, variantId)) throw new ConflictError(CART_MESSAGES.ALREADY_IN_CART);
    if ((await cartRepository.countItems(cart._id)) >= CART_MAX_ITEMS) throw new ConflictError(CART_MESSAGES.FULL);
    if (quantity > view.maxQuantity) throw tooManyUnits(view.maxQuantity);

    await commit(cart, expectedVersion);
    let created;
    try {
      created = await cartRepository.createItem({ ...item, cartId: cart._id, unitPrice: view.currentPrice });
    } catch (error) {
      // Dos «Añadir» de lo mismo a la vez: el índice único deja pasar uno.
      if (error?.code === 11000) throw new ConflictError(CART_MESSAGES.ALREADY_IN_CART);
      throw error;
    }
    // Contar antes y escribir después deja un hueco: dos «Añadir» distintos a la vez con 49 artículos darían 51. Se
    // vuelve a contar y, si se ha pasado, se deshace (compensación).
    if ((await cartRepository.countItems(cart._id)) > CART_MAX_ITEMS) {
      await cartRepository.deleteItems(cart._id, [created._id]);
      throw new ConflictError(CART_MESSAGES.FULL);
    }
    return this.find(user);
  },

  /** Cambia la cantidad de un artículo tuyo. Si ya no está disponible o no caben tantas, 422 en `quantity`. */
  async updateQuantity(user, itemId, quantity, expectedVersion) {
    const cart = await cartRepository.findOrCreateByUser(user.id);
    const item = await cartRepository.findItem(cart._id, itemId);
    if (!item) throw new NotFoundError(CART_MESSAGES.ITEM_NOT_FOUND);
    const view = await recalculateOne(item, user);
    if (!view.available) throw ValidationError.forField("quantity", view.reasonText);
    if (quantity > view.maxQuantity) throw tooManyUnits(view.maxQuantity);
    await commit(cart, expectedVersion);
    if (!(await cartRepository.updateItemQuantity(cart._id, itemId, quantity))) throw new NotFoundError(CART_MESSAGES.ITEM_NOT_FOUND);
    return this.find(user);
  },

  /** Quita un artículo tuyo (el de otro carrito no existe para ti: 404). */
  async removeItem(user, itemId, expectedVersion) {
    const cart = await cartRepository.findOrCreateByUser(user.id);
    if (!(await cartRepository.findItem(cart._id, itemId))) throw new NotFoundError(CART_MESSAGES.ITEM_NOT_FOUND);
    await commit(cart, expectedVersion);
    if (!(await cartRepository.deleteItems(cart._id, [itemId]))) throw new NotFoundError(CART_MESSAGES.ITEM_NOT_FOUND);
    return this.find(user);
  },

  /** Quita de una vez lo que ya no está disponible. `removed`: cuántos. */
  async removeUnavailable(user, expectedVersion) {
    const cart = await cartRepository.findOrCreateByUser(user.id);
    const unavailable = (await recalculate(cart, user)).filter((item) => !item.available).map((item) => item._id);
    let removed = 0;
    if (unavailable.length) {
      await commit(cart, expectedVersion);
      removed = await cartRepository.deleteItems(cart._id, unavailable);
    }
    return { ...(await this.find(user)), removed };
  },

  /**
   * ⭐ «Pedir reserva»: lo **disponible** del carrito (de un vendedor con `sellerId`, o de todos) pasa a reservas
   * `pending`, una por vendedor, y sale del carrito. Lo no disponible se queda. Si no hay nada que reservar, 422.
   *
   * **Concurrencia pesimista:** mientras se hace, el carrito está **bloqueado** (CART_LOCK_MS como mucho): un segundo
   * «Pedir reserva» a la vez (doble clic, otra pestaña) recibe 409 en vez de crear reservas repetidas, y nadie puede
   * añadir ni quitar artículos a mitad. El bloqueo se libera al terminar, vaya bien o mal.
   */
  async checkout(user, { sellerId, message } = {}, expectedVersion) {
    const cart = await cartRepository.findOrCreateByUser(user.id);
    const lockId = randomUUID();
    const locked = await cartRepository.lock(cart._id, lockId, CART_LOCK_MS);
    if (!locked) throw new ConflictError(CART_MESSAGES.LOCKED);
    try {
      if (expectedVersion !== undefined && locked.version !== expectedVersion) throw new PreconditionFailedError(CART_MESSAGES.CHANGED);
      const chosen = (await recalculate(cart, user)).filter((item) => item.available && (!sellerId || item.seller._id === sellerId));
      if (!chosen.length) throw new ValidationError(RESERVATION_MESSAGES.NOTHING_TO_RESERVE);

      const reservations = await reservationService.createFromCart(user, chosen, message);
      await commit(cart, undefined, { lockId });
      await cartRepository.deleteItems(cart._id, chosen.map((item) => item._id));
      return { reservations, cart: await this.find(user) };
    } finally {
      await cartRepository.unlock(cart._id, lockId);
    }
  },

  /** Vacía el carrito. */
  async clear(user, expectedVersion) {
    const cart = await cartRepository.findOrCreateByUser(user.id);
    await commit(cart, expectedVersion);
    await cartRepository.clear(cart._id);
    return this.find(user);
  },
};
