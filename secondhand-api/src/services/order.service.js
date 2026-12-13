import mongoose from "mongoose";
import { env } from "../config/env.js";
import { randomUUID } from "node:crypto";
import { CART_LOCK_MS, CART_MESSAGES, UNAVAILABLE_REASON_LABELS } from "../constants/cart.constants.js";
import { OFFER_STATE } from "../constants/offer.constants.js";
import { ORDER_CLOSE_REASON, ORDER_CLOSE_REASON_LABELS, ORDER_MESSAGES, ORDER_STATE, STRIPE_TEST_DASHBOARD_URL } from "../constants/order.constants.js";
import { ROLE } from "../constants/role.constants.js";
import { cartRepository } from "../repositories/cart.repository.js";
import { offerRepository } from "../repositories/offer.repository.js";
import { orderRepository } from "../repositories/order.repository.js";
import { paymentRepository } from "../repositories/payment.repository.js";
import { productRepository } from "../repositories/product.repository.js";
import { productVariantRepository } from "../repositories/productVariant.repository.js";
import { userRepository } from "../repositories/user.repository.js";
import { ConflictError, NotFoundError, PreconditionFailedError, ValidationError } from "../utils/AppError.js";
import { sameId } from "../utils/ids.js";
import { money } from "../utils/money.js";
import { paginationOf, skipFor } from "../utils/pagination.js";
import { escapeRegex } from "../utils/search.js";
import { variantLabelOf } from "../utils/productVariant.utils.js";
import { publicParty } from "../utils/publicAuthor.js";
import { runInTransaction } from "../utils/transaction.js";
import { availabilityOf, cartService, currentPriceOf } from "./cart.service.js";
import { closePendingOrder, expireOverdueOffers, expireOverdueOrders } from "./orderHold.service.js";
import { recalculateProductsStatus } from "./productStatus.service.js";

/*
 * Pedidos: «Comprar ya» (pizarra ①) y lo que el comprador hace con ellos.
 *
 *   checkout ──▶ pending_payment ──pagar (CP3)──▶ paid (+ una venta por artículo)
 *                  │  └─ t_reserva vencida ──▶ expired      (lo retenido vuelve a estar disponible,
 *                  └─ cancelar ──────────────▶ cancelled     o a la oferta si sigue en plazo)
 */

const MINUTE_MS = 60 * 1000;
const fill = (template, values) => Object.entries(values).reduce((text, [key, value]) => text.replace(`{${key}}`, value), template);

/**
 * Qué se va a comprar y a qué precio: las variantes pedidas (o la de la oferta, o lo disponible del carrito) con su
 * producto, vendedor y foto. Comprueba cada una con las reglas del carrito (`availabilityOf`: existe, está activa, no
 * es tuya, su vendedor sigue en pie…) y, si alguna no se puede comprar, 422 con el motivo. Aquí aún no se retiene
 * nada: es la comprobación rápida; la definitiva es la retención atómica de la transacción.
 */
async function resolveLines(user, { variantIds, offer, cart }) {
  const variants = await productVariantRepository.findByIdsIncludingDeleted(variantIds);
  const sellers = new Map((await productRepository.findSellersOf(variants.map((v) => v.productId))).map((p) => [String(p._id), p.sellerId]));
  const refs = variantIds.map((id) => {
    const variant = variants.find((v) => sameId(v._id, id));
    if (!variant) throw new NotFoundError(CART_MESSAGES.VARIANT_NOT_FOUND);
    return { variantId: variant._id, productId: variant.productId, sellerId: sellers.get(String(variant.productId)) ?? null };
  });
  if (refs.some((ref) => !ref.sellerId)) throw new NotFoundError(CART_MESSAGES.VARIANT_NOT_FOUND);

  const catalog = await cartRepository.findCatalogFor(refs);
  return refs.map((ref) => {
    let variant = catalog.variants.get(String(ref.variantId));
    const product = catalog.products.get(String(ref.productId));
    const seller = catalog.sellers.get(String(ref.sellerId));
    // La variante de una oferta aceptada está `reservado` para ese comprador: para él, cuenta como disponible.
    const heldForOffer = offer && variant?.holdKind === "offer" && sameId(variant.holdRef, offer._id);
    if (heldForOffer) variant = { ...variant, status: "disponible" };
    const { available, reason } = availabilityOf({ variant, product, seller }, user);
    const title = product?.title ?? "Anuncio eliminado";
    if (!available) throw ValidationError.forField("items", fill(ORDER_MESSAGES.ITEM_UNAVAILABLE, { title, reason: UNAVAILABLE_REASON_LABELS[reason].toLowerCase() }));
    const unitPrice = money(offer ? offer.amount : currentPriceOf(variant, product));
    return {
      ...ref,
      unitPrice,
      inCart: Boolean(cart?.variantIds.has(String(ref.variantId))),
      snapshot: {
        title,
        slug: product.slug,
        variantLabel: variantLabelOf(variant),
        price: unitPrice,
        imageUrl: catalog.images.variant[String(ref.variantId)] ?? catalog.images.product[String(ref.productId)] ?? null,
      },
    };
  });
}

/** Las variantes a comprar: las de `items` (tienen que estar en tu carrito), la de la oferta o todo lo disponible. */
async function chooseVariants(user, { items, offerId }, cart, cartView) {
  if (offerId) {
    const offer = await offerRepository.findById(offerId);
    if (!offer || !sameId(offer.buyerId, user.id)) throw new NotFoundError(ORDER_MESSAGES.OFFER_NOT_FOUND);
    if (offer.status === OFFER_STATE.USED) throw new ConflictError(ORDER_MESSAGES.OFFER_ALREADY_ORDERED);
    if (offer.status !== OFFER_STATE.ACCEPTED || offer.expiresAt <= new Date()) throw new ConflictError(ORDER_MESSAGES.OFFER_NOT_PAYABLE);
    return { variantIds: [String(offer.variantId)], offer };
  }
  if (items?.length) {
    const missing = items.find((id) => !cart.variantIds.has(String(id)));
    if (missing) throw ValidationError.forField("items", ORDER_MESSAGES.NOT_IN_CART);
    return { variantIds: [...new Set(items.map(String))], offer: null };
  }
  const available = cartView.items.filter((item) => item.available).map((item) => String(item.variantId));
  if (!available.length) throw new ValidationError(ORDER_MESSAGES.NOTHING_TO_BUY);
  return { variantIds: available, offer: null };
}

/** El pedido tal y como lo ve `actor`: el comprador y un admin, entero; un vendedor, solo sus artículos. */
function toView(order, actor, now = new Date()) {
  const isBuyer = sameId(order.buyerId?._id ?? order.buyerId, actor.id);
  const isAdmin = actor.role === ROLE.ADMIN;
  const seesAll = isBuyer || isAdmin;
  const items = (order.items ?? [])
    .filter((item) => seesAll || sameId(item.sellerId?._id ?? item.sellerId, actor.id))
    .map((item) => ({
      _id: item._id,
      variantId: item.variantId,
      productId: item.productId,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      ...item.snapshot,
      seller: publicParty(item.sellerId),
      saleId: item.saleId?._id ?? item.saleId ?? null,
      // pending: el comprador tiene que confirmar que lo ha recibido · confirmed: ya podéis valoraros.
      saleStatus: item.saleId?.status ?? null,
    }));
  const pending = order.status === ORDER_STATE.PENDING_PAYMENT && order.expiresAt > now;
  return {
    _id: order._id,
    number: order.number,
    status: order.status,
    role: isBuyer ? "buyer" : actor.role === ROLE.ADMIN ? "admin" : "seller",
    buyer: publicParty(order.buyerId),
    items,
    subtotal: seesAll ? order.subtotal : money(items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)),
    total: seesAll ? order.total : money(items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)),
    currency: order.currency,
    totalItems: seesAll ? order.totalItems : items.length,
    offerId: order.offerId ?? null,
    createdAt: order.createdAt,
    expiresAt: order.expiresAt,
    // Para la cuenta atrás del front (pizarra: t_reserva).
    secondsLeft: pending ? Math.ceil((order.expiresAt - now) / 1000) : 0,
    paidAt: order.paidAt,
    closedAt: order.closedAt,
    closeReason: order.closeReason,
    closeReasonText: order.closeReason ? ORDER_CLOSE_REASON_LABELS[order.closeReason] : null,
    payment: seesAll && order.payment ? { status: order.payment.status, paidAt: order.payment.paidAt, lastError: order.payment.lastError } : null,
    can: { pay: isBuyer && pending, cancel: isBuyer && pending, refund: isAdmin && order.status === ORDER_STATE.PAID },
    // Solo para el panel (CP7): el pago con sus ids de Stripe (nunca el client_secret, que no se guarda).
    ...(isAdmin && { admin: adminDetails(order) }),
  };
}

/** Lo que solo ve el admin: el pago entero, el enlace al dashboard de Stripe (modo de prueba) y el reembolso. */
function adminDetails(order) {
  const payment = order.payment;
  const intentId = payment?.stripePaymentIntentId ?? null;
  return {
    payment: payment
      ? {
          _id: payment._id,
          status: payment.status,
          amount: payment.amount,
          currency: payment.currency,
          stripePaymentIntentId: intentId,
          stripeRefundId: payment.stripeRefundId ?? null,
          paidAt: payment.paidAt,
          refundedAt: payment.refundedAt,
          lastError: payment.lastError,
          createdAt: payment.createdAt,
        }
      : null,
    // Con el Stripe simulado de las pruebas (STRIPE_API_URL) no hay dashboard al que enlazar.
    stripeDashboardUrl: intentId && !env.STRIPE_API_URL ? `${STRIPE_TEST_DASHBOARD_URL}/${intentId}` : null,
    sellers: [...new Map((order.items ?? []).map((item) => [String(item.sellerId?._id ?? item.sellerId), publicParty(item.sellerId)])).values()],
  };
}

/** El primer día del mes de `now` (hora del servidor), para el resumen del panel. */
const startOfMonth = (now) => new Date(now.getFullYear(), now.getMonth(), 1);

/** El pedido, si `actor` puede verlo: su comprador, el vendedor de alguno de sus artículos o un admin. Si no, 404. */
async function findVisible(id, actor) {
  const order = await orderRepository.findDetailById(id);
  if (!order) throw new NotFoundError(ORDER_MESSAGES.NOT_FOUND);
  const allowed = sameId(order.buyerId?._id, actor.id) || actor.role === ROLE.ADMIN || (await orderRepository.isSellerOf(id, actor.id));
  if (!allowed) throw new NotFoundError(ORDER_MESSAGES.NOT_FOUND);
  return order;
}

export const orderService = {
  /**
   * ⭐ «Comprar ya» (pizarra ①). Primero se comprueba todo sin tocar nada (422 / 404 / 409); después, **en una única
   * transacción**:
   * 1. retener cada variante con una operación atómica (`disponible` → `reservado` para este pedido, hasta
   *    `CHECKOUT_HOLD_MINUTES`). Si una ya no se puede, se aborta todo (nada queda retenido) y 409 diciendo cuál;
   * 2. si es de una oferta, la oferta pasa a `used`;
   * 3. crear el pedido (`pending_payment`, importes calculados aquí), sus artículos con la foto del anuncio y el pago
   *    (`pending`);
   * 4. quitar del carrito lo comprado (y subir su `version`; con `If-Match`, 412 si no coincide).
   * Si se compra algo del carrito, el carrito se **bloquea** mientras tanto (pesimista, CART_LOCK_MS como mucho): un
   * segundo checkout a la vez (otra pestaña) recibe 409 y nadie lo cambia a mitad.
   * El doble clic lo para la `Idempotency-Key` (misma clave → mismo pedido, también guardada en el pedido) y, por
   * debajo, el índice único de variantes en pedidos vivos.
   */
  async checkout(user, { items, offerId } = {}, { idempotencyKey, expectedVersion } = {}) {
    const now = new Date();
    const cart = await cartRepository.findOrCreateByUser(user.id);
    const cartView = await cartService.find(user);
    const cartRef = { variantIds: new Set(cartView.items.map((item) => String(item.variantId))) };

    // Lo vencido no puede bloquear una compra nueva (t_reserva: el comprador anterior cerró la pestaña).
    const candidates = offerId ? null : items?.length ? items : cartView.items.map((item) => item.variantId);
    if (candidates?.length) {
      await expireOverdueOrders({ variantIds: candidates }, now);
      await expireOverdueOffers(now, { variantIds: candidates });
    }

    const { variantIds, offer } = await chooseVariants(user, { items, offerId }, cartRef, cartView);
    if (offer) await expireOverdueOrders({ variantIds }, now);
    const lines = await resolveLines(user, { variantIds, offer, cart: cartRef });

    // El número, fuera de la transacción: el contador es un documento muy disputado y una compra fallida solo deja un hueco.
    const number = await orderRepository.nextNumber(now);
    const orderId = new mongoose.Types.ObjectId();
    const expiresAt = new Date(now.getTime() + env.CHECKOUT_HOLD_MINUTES * MINUTE_MS);
    const subtotal = money(lines.reduce((sum, line) => sum + line.unitPrice, 0));
    const touchesCart = lines.some((line) => line.inCart) || expectedVersion !== undefined;
    const lockId = touchesCart ? randomUUID() : null;
    if (lockId && !(await cartRepository.lock(cart._id, lockId, CART_LOCK_MS, now))) throw new ConflictError(CART_MESSAGES.LOCKED);

    try {
      await runInTransaction(async (session) => {
        for (const line of lines) {
          const held = await productVariantRepository.holdForOrder(line.variantId, { orderId, until: expiresAt, offerId: offer?._id }, session);
          if (!held) throw new ConflictError(fill(ORDER_MESSAGES.ITEM_TAKEN, { title: line.snapshot.title }), [{ field: "items", message: String(line.variantId) }]);
        }
        if (offer) {
          const used = await offerRepository.transition(offer._id, [OFFER_STATE.ACCEPTED], { status: OFFER_STATE.USED, orderId }, session);
          if (!used) throw new ConflictError(ORDER_MESSAGES.OFFER_NOT_PAYABLE);
        }
        await orderRepository.create(
          { _id: orderId, buyerId: user.id, offerId: offer?._id ?? null, number, idempotencyKey: idempotencyKey ?? null, subtotal, total: subtotal, totalItems: lines.length, expiresAt },
          session,
        );
        await orderRepository.createItems(
          lines.map((line) => ({ orderId, variantId: line.variantId, productId: line.productId, sellerId: line.sellerId, buyerId: user.id, unitPrice: line.unitPrice, snapshot: line.snapshot })),
          session,
        );
        await paymentRepository.create({ orderId, buyerId: user.id, amount: subtotal, idempotencyKey: `order-${orderId}` }, session);

        if (touchesCart) {
          if (!(await cartRepository.advanceVersion(cart._id, { expectedVersion, lockId, now, session }))) {
            const current = await cartRepository.findCartById(cart._id);
            // Bloqueado por OTRO (el nuestro no cuenta): 409; si no, la versión no coincide: 412.
            if (current?.lockedUntil > now && current.lockId !== lockId) throw new ConflictError(CART_MESSAGES.LOCKED);
            throw new PreconditionFailedError(CART_MESSAGES.CHANGED);
          }
          await cartRepository.deleteItemsByVariants(cart._id, variantIds, session);
        }
      });
    } catch (error) {
      if (error?.code !== 11000) throw error;
      // La misma Idempotency-Key ya creó un pedido (el registro de la clave se perdió): se devuelve ese.
      if (error.keyPattern?.idempotencyKey && idempotencyKey) {
        const existing = await orderRepository.findByIdempotencyKey(user.id, idempotencyKey);
        if (existing) return { order: toView(await orderRepository.findDetailById(existing._id), user), cart: await cartService.find(user) };
      }
      // Una variante ya está en otro pedido vivo (última defensa: el índice único).
      throw new ConflictError(fill(ORDER_MESSAGES.ITEM_TAKEN, { title: lines.length === 1 ? lines[0].snapshot.title : "Alguno de los artículos" }));
    } finally {
      if (lockId) await cartRepository.unlock(cart._id, lockId);
    }

    await recalculateProductsStatus(lines.map((line) => line.productId));
    return { order: toView(await orderRepository.findDetailById(orderId), user), cart: await cartService.find(user) };
  },

  /** Mis pedidos (como comprador), los más recientes primero. Antes, los vencidos se cierran. */
  async listMine(actor, { status, page, limit }) {
    const now = new Date();
    await expireOverdueOrders({ buyerId: actor.id }, now);
    const { items, total } = await orderRepository.findPageForBuyer(actor.id, { status, skip: skipFor(page, limit), limit });
    return { items: items.map((order) => toView(order, actor, now)), pagination: paginationOf(total, page, limit) };
  },

  /**
   * ⭐ Panel (CP7): todos los pedidos, los más recientes primero, con filtros: estado, número, comprador y vendedor
   * (por nombre o email) y fechas (`from` ≤ creado < `to` + 1 día). Antes, los pendientes vencidos se cierran.
   */
  async listAll(actor, { status, number, buyer, seller, from, to, page, limit }) {
    const now = new Date();
    await expireOverdueOrders({}, now);
    const filter = { ...(status && { status }) };
    if (number) filter.number = { $regex: escapeRegex(number.trim().toUpperCase()), $options: "i" };
    if (buyer) filter.buyerId = { $in: await userRepository.findIdsMatching(buyer.trim()) };
    if (seller) filter._id = { $in: await orderRepository.findIdsWithSellers(await userRepository.findIdsMatching(seller.trim())) };
    if (from || to) {
      filter.createdAt = {
        ...(from && { $gte: from }),
        ...(to && { $lt: new Date(to.getTime() + 24 * 60 * MINUTE_MS) }),
      };
    }
    const { items, total } = await orderRepository.findPage(filter, { skip: skipFor(page, limit), limit });
    return { items: items.map((order) => toView(order, actor, now)), pagination: paginationOf(total, page, limit) };
  },

  /**
   * Las tarjetas del resumen del panel (pizarra ⑤), del mes en curso: lo cobrado (pedidos, artículos e importe, sin
   * lo devuelto), lo devuelto y lo caducado; y ahora mismo, los pedidos pendientes de pago y las ofertas aceptadas
   * esperando el pago.
   */
  async stats() {
    const now = new Date();
    const since = startOfMonth(now);
    const [orders, acceptedOffers] = await Promise.all([orderRepository.statsSince(since, now), offerRepository.countAcceptedLive(now)]);
    return {
      since,
      month: {
        sales: orders.paid.items,
        paidOrders: orders.paid.count,
        collected: money(orders.paid.amount),
        refunded: money(orders.refunded.amount),
        refundedOrders: orders.refunded.count,
        expiredOrders: orders.expired,
      },
      now: { pendingOrders: orders.pending, acceptedOffers },
      currency: "eur",
    };
  },

  async findById(id, actor) {
    const order = await findVisible(id, actor);
    if (order.status === ORDER_STATE.PENDING_PAYMENT && order.expiresAt <= new Date()) {
      await closePendingOrder(order._id, { status: ORDER_STATE.EXPIRED, closeReason: ORDER_CLOSE_REASON.EXPIRED });
      return toView(await orderRepository.findDetailById(id), actor);
    }
    return toView(order, actor);
  },

  /** El comprador cancela mientras está pendiente de pago: se suelta lo retenido. 409 si ya no está pendiente. */
  async cancel(id, actor) {
    const order = await findVisible(id, actor);
    if (!sameId(order.buyerId?._id, actor.id)) throw new NotFoundError(ORDER_MESSAGES.NOT_FOUND);
    const closed = await closePendingOrder(order._id, { status: ORDER_STATE.CANCELLED, closeReason: ORDER_CLOSE_REASON.BUYER_CANCELLED });
    if (!closed) throw new ConflictError(ORDER_MESSAGES.NOT_CANCELLABLE);
    return toView(await orderRepository.findDetailById(id), actor);
  },
};
