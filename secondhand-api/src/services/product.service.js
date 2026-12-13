import { IMAGE_OWNER, IMAGE_STATUS } from "../constants/image.constants.js";
import { categoryRepository } from "../repositories/category.repository.js";
import { imageRepository } from "../repositories/image.repository.js";
import { productRepository } from "../repositories/product.repository.js";
import { productVariantRepository } from "../repositories/productVariant.repository.js";
import { saleRepository } from "../repositories/sale.repository.js";
import { userRepository } from "../repositories/user.repository.js";
import { AUTH_MESSAGES } from "../constants/auth.constants.js";
import { OFFER_CLOSE_REASON } from "../constants/offer.constants.js";
import { SALE_CLOSE_REASON, SALE_MESSAGES } from "../constants/sale.constants.js";
import { isAdmin, isOwnerOrAdmin } from "../utils/access.js";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../utils/AppError.js";
import { imagePosition } from "../utils/image.utils.js";
import { DEFAULT_OPTIONS_KEY, buildSku, variantSlugBase } from "../utils/productVariant.utils.js";
import { slugify, withNumericSuffix } from "../utils/slugify.js";
import { categoryService } from "./category.service.js";
import { recalculateProductStatus } from "./productStatus.service.js";
import { assertNoLiveCommitments, assertVariantNotHeld, closeLiveOffers } from "./orderHold.service.js";
import { userService } from "./user.service.js";

const WRITABLE_FIELDS = ["title", "description", "basePrice", "condition", "location", "categoryId", "sellerId"];

const pick = (data, fields) => Object.fromEntries(Object.entries(data).filter(([key]) => fields.includes(key)));

/**
 * ABAC: un producto solo lo modifica su vendedor o un admin. `actor` es el usuario de la sesión (`req.user`);
 * sin él no se deja, así que un camino nuevo que olvide pasarlo falla en vez de saltarse la regla.
 */
function assertCanModify(actor, product) {
  if (!isOwnerOrAdmin(actor, product.sellerId)) throw new ForbiddenError(AUTH_MESSAGES.FORBIDDEN);
}

/**
 * Una variante con una venta viva (pendiente o confirmada) no cambia de estado a mano: lo decide la venta
 * (cancelarla, que el comprador la rechace…). Con el repository y no con saleService: ese service ya importa
 * este y se cerraría un círculo.
 */
export async function assertNoLiveSale(variantId) {
  await saleRepository.expireOverdue({ variantId }, new Date());
  if (await saleRepository.findLiveByVariant(variantId)) throw new ConflictError(SALE_MESSAGES.HAS_LIVE_SALE);
  // Lo mismo si la retiene un pedido que se está pagando o una oferta aceptada.
  await assertVariantNotHeld(variantId);
}

const variantIdsOf = async (productId) => (await productVariantRepository.findLiveByProduct(productId)).map((v) => v._id);

/** ¿Puede verlo? Activo: cualquiera. Inactivo: solo su vendedor o un admin. */
const canSee = (actor, product) => product.isActive || isOwnerOrAdmin(actor, product.sellerId);

/** Integridad: la categoría y el vendedor los vigila su propio service (422 `categoryId` / `sellerId`). */
async function assertReferences({ categoryId, sellerId }) {
  if (categoryId) await categoryService.assertAcceptsProducts(categoryId);
  if (sellerId) await userService.assertCanSell(sellerId);
}

/** El slug sale del título: si ya existe, el que hay que cambiar es el título. */
async function assertSlugAvailable(slug, excludeId) {
  const existing = await productRepository.findRawBySlug(slug);
  if (existing && String(existing._id) !== String(excludeId)) {
    throw ConflictError.forField("title", "Ya existe un producto con ese título. Prueba con otro");
  }
}

async function findLiveProduct(id) {
  const product = await productRepository.findRawById(id);
  if (!product || product.deletedAt) throw new NotFoundError("Producto no encontrado");
  return product;
}

/** Imágenes de entrada { url, alt } → documentos Image del producto; la primera es la portada. */
function buildProductImages(product, images = []) {
  return images.map((image, index) => ({
    ownerType: IMAGE_OWNER.PRODUCT,
    ownerId: product._id,
    url: image.url,
    alt: image.alt || `${product.title} ${index + 1}`,
    ...imagePosition(index),
    status: IMAGE_STATUS.READY,
  }));
}

/** Filtros de listado: categoría y vendedor llegan por slug (legible en la URL). */
async function buildFilters(query) {
  const filter = {};
  if (query.category) {
    const category = await categoryRepository.findBySlug(query.category);
    if (!category) return null;
    const childIds = await categoryRepository.findChildrenIds(category._id);
    filter.categoryId = { $in: [category._id, ...childIds] };
  }
  if (query.seller) {
    const seller = await userRepository.findBySlug(query.seller);
    if (!seller) return null;
    filter.sellerId = seller._id;
  }
  if (query.condition) filter.condition = query.condition;
  if (query.status) filter.status = query.status;
  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    filter.basePrice = {};
    if (query.minPrice !== undefined) filter.basePrice.$gte = Number(query.minPrice);
    if (query.maxPrice !== undefined) filter.basePrice.$lte = Number(query.maxPrice);
  }
  return filter;
}

// Los eliminados ya los oculta el plugin de soft delete; la papelera tiene su propia consulta.
async function listWith(query, extra) {
  const filter = await buildFilters(query);
  if (!filter) return [];
  return productRepository.findAll({ ...filter, ...extra });
}

export const productService = {
  /** Para las variantes: un producto (y sus variantes) solo lo modifica su vendedor o un admin. */
  assertCanModify,

  // El catálogo público está en shop.service (/api/shop/products). Estas listas son las del panel (admin).
  async listActives(query = {}) {
    return listWith(query, { isActive: true });
  },

  async listInactives(query = {}) {
    return listWith(query, { isActive: false });
  },

  async listTrashed(query = {}) {
    const filter = await buildFilters(query);
    return filter ? productRepository.findTrashed(filter) : [];
  },

  async getById(id) {
    const product = await productRepository.findDetailById(id);
    if (!product) throw new NotFoundError("Producto no encontrado");
    return product;
  },

  /**
   * Público. Un producto inactivo (oculto por su vendedor o por un admin) solo lo ven su dueño y los admin:
   * al resto, 404 (no 403, para no confirmar que existe). `actor` es el usuario de la sesión, si la hay.
   */
  async getBySlug(slug, actor = null) {
    const product = await productRepository.findDetailBySlug(slug);
    if (!product || !canSee(actor, product)) throw new NotFoundError("Producto no encontrado");
    return product;
  },

  /** Lo mismo para cualquier lectura pública ligada a un producto (p. ej. sus variantes). */
  assertCanSee(actor, product) {
    if (!canSee(actor, product)) throw new NotFoundError("Producto no encontrado");
  },

  /** El vendedor es el de la sesión. Solo un admin puede publicar en nombre de otro (con `sellerId`). */
  async create(data, actor) {
    if (!actor) throw new ForbiddenError(AUTH_MESSAGES.FORBIDDEN);
    const input = pick(data, WRITABLE_FIELDS);
    input.sellerId = isAdmin(actor) && input.sellerId ? input.sellerId : actor.id;
    await assertReferences(input);
    // El slug lo pone el modelo; aquí solo se comprueba antes para dar un 409 claro.
    await assertSlugAvailable(slugify(input.title));

    const product = await productRepository.create(input);
    try {
      await productVariantRepository.create({
        productId: product._id,
        sku: await withNumericSuffix(buildSku(product.slug), (sku) => productVariantRepository.existsSku(sku)),
        slug: await productVariantRepository.uniqueSlug(variantSlugBase(product.slug)),
        options: [],
        optionsKey: DEFAULT_OPTIONS_KEY,
        isDefault: true,
      });
      if (data.images?.length) await imageRepository.createMany(buildProductImages(product, data.images));
    } catch (error) {
      // Sin variante el producto quedaría huérfano: se deshace la creación completa, imágenes incluidas.
      await imageRepository.hardDeleteByOwners(IMAGE_OWNER.PRODUCT, [product._id]);
      await productVariantRepository.hardDeleteByProduct(product._id);
      await productRepository.hardDeleteById(product._id);
      throw error;
    }
    return productRepository.findDetailById(product._id);
  },

  /** Solo su vendedor o un admin. Y solo un admin puede pasárselo a otro vendedor. */
  async update(id, data, actor) {
    const current = await findLiveProduct(id);
    assertCanModify(actor, current);
    const input = pick(data, WRITABLE_FIELDS);
    if (!isAdmin(actor)) delete input.sellerId;
    await assertReferences(input);

    // Si cambia el título, el modelo regenera el slug; aquí solo se comprueba que esté libre.
    const titleChanged = input.title !== undefined && input.title !== current.title;
    if (titleChanged) await assertSlugAvailable(slugify(input.title), id);

    const product = await productRepository.updateById(id, input);

    if (titleChanged) {
      const variants = await productVariantRepository.findAllByProduct(id);
      for (const variant of variants) {
        const slug = await productVariantRepository.uniqueSlug(variantSlugBase(product.slug, variant.options.map((o) => o.value)), variant._id);
        await productVariantRepository.updateById(variant._id, { slug });
      }
    }

    if (data.images) {
      // Las imágenes se sustituyen como conjunto. Primero se crean las nuevas (todo o nada) y solo después
      // pasan a soft delete las anteriores, por id: si la creación falla, el producto conserva sus fotos.
      const previousIds = await imageRepository.findIdsByOwner(IMAGE_OWNER.PRODUCT, product._id);
      if (data.images.length) await imageRepository.createMany(buildProductImages(product, data.images));
      if (previousIds.length) await imageRepository.softDeleteByIds(previousIds, new Date(), actor.id);
    }

    return productRepository.findDetailById(id);
  },

  /** disponible si queda alguna disponible; reservado si no y hay alguna reservada; si no, vendido (productStatus.service). */
  recalculateStatus(productId) {
    return recalculateProductStatus(productId);
  },

  async changeStatus(id, status, actor) {
    assertCanModify(actor, await findLiveProduct(id));
    const variants = await productVariantRepository.findLiveByProduct(id);
    if (variants.length > 1) {
      throw new ValidationError("El producto tiene varias variantes: cambia el estado de cada una con PATCH /api/variants/:id/status");
    }
    if (variants.length === 1) {
      await assertNoLiveSale(variants[0]._id);
      await productVariantRepository.updateById(variants[0]._id, { status });
    }
    else await productRepository.updateById(id, { status });
    await this.recalculateStatus(id);
    return productRepository.findDetailById(id);
  },

  async setActive(id, isActive, actor) {
    const product = await productRepository.findRawById(id);
    if (!product) throw new NotFoundError("Producto no encontrado");
    assertCanModify(actor, product);
    if (product.deletedAt) {
      throw new ConflictError("El producto está eliminado. Restáuralo antes de cambiar su visibilidad");
    }
    if (!isActive) await assertNoLiveCommitments({ variantIds: await variantIdsOf(product._id) }, "desactivar el producto");
    await productRepository.updateById(id, { isActive });
    // Retirado de la tienda: sus ofertas pendientes ya no pueden seguir (las aceptadas bloquean: 409 arriba).
    if (!isActive) await closeLiveOffers({ productId: product._id }, OFFER_CLOSE_REASON.VARIANT_UNAVAILABLE);
    return productRepository.findDetailById(id);
  },

  /** Soft delete en cascada: producto, variantes e imágenes con la misma fecha. */
  async softDelete(id, actor) {
    const product = await findLiveProduct(id);
    assertCanModify(actor, product);
    await assertNoLiveCommitments({ variantIds: await variantIdsOf(product._id) }, "eliminar el producto");
    const date = new Date();
    await productRepository.softDeleteById(id, date, actor.id);
    await cascadeSoftDelete(product._id, date, actor.id);
    // Sus ventas pendientes ya no se pueden confirmar; las confirmadas se quedan (el historial no se borra).
    await saleRepository.cancelPending({ productId: product._id }, SALE_CLOSE_REASON.PRODUCT_DELETED, date);
    // Y sus ofertas vivas, también.
    await closeLiveOffers({ productId: product._id }, OFFER_CLOSE_REASON.VARIANT_UNAVAILABLE, date);
  },

  /** Restaura el producto y solo los hijos que se borraron con él (misma fecha). */
  async restore(id, isActive = false) {
    const product = await productRepository.findRawById(id);
    if (!product) throw new NotFoundError("Producto no encontrado");
    if (!product.deletedAt) throw new ConflictError("El producto no está eliminado");

    const date = product.deletedAt;
    await productRepository.restoreById(id, date, isActive);
    const variantIds = (await productVariantRepository.findAllByProduct(id)).map((v) => v._id);
    await productVariantRepository.restoreByProduct(id, date);
    await imageRepository.restoreByOwners(IMAGE_OWNER.PRODUCT, [product._id], date);
    await imageRepository.restoreByOwners(IMAGE_OWNER.PRODUCT_VARIANT, variantIds, date);
    return productRepository.findDetailById(id);
  },
};

export async function cascadeSoftDelete(productId, date, deletedBy = null) {
  const variantIds = (await productVariantRepository.findAllByProduct(productId)).map((v) => v._id);
  await productVariantRepository.softDeleteByProduct(productId, date, deletedBy);
  await imageRepository.softDeleteByOwners(IMAGE_OWNER.PRODUCT, [productId], date, deletedBy);
  await imageRepository.softDeleteByOwners(IMAGE_OWNER.PRODUCT_VARIANT, variantIds, date, deletedBy);
}
