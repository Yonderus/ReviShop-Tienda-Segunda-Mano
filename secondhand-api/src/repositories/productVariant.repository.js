import { HOLD_KIND } from "../constants/product.constants.js";
import { ProductVariant } from "../models/productVariant.model.js";
import { uniqueSlug } from "../utils/slugify.js";

const WITH_DELETED = { withDeleted: true };

export const productVariantRepository = {
  uniqueSlug(base, excludeId = null) {
    return uniqueSlug(ProductVariant, base, excludeId);
  },

  /** Borrado físico: solo para deshacer una creación de producto que falló a medias. */
  hardDeleteByProduct(productId) {
    return ProductVariant.deleteMany({ productId });
  },

  create(data) {
    return ProductVariant.create(data);
  },

  findById(id) {
    return ProductVariant.findById(id).populate({ path: "images", select: "url alt kind isPrimary order" });
  },

  /** Para recuperar una variante eliminada al volver a crearla con las mismas opciones. */
  restoreById(id, data) {
    return ProductVariant.findByIdAndUpdate(id, { ...data, deletedAt: null, deletedBy: null }, { new: true, runValidators: true }).setOptions(WITH_DELETED);
  },

  softDeleteByIds(ids, date, deletedBy = null) {
    return ProductVariant.softDeleteMany({ _id: { $in: ids } }, date, deletedBy);
  },

  /**
   * Reservas: retiene una variante (`disponible` → `reservado`) **solo si sigue disponible y activa**, en una sola
   * operación: si se aceptan dos reservas de la misma variante a la vez, solo una la consigue. true si la ha retenido.
   */
  async holdIfAvailable(id) {
    const { modifiedCount } = await ProductVariant.updateOne({ _id: id, status: "disponible", isActive: true }, { status: "reservado" });
    return modifiedCount === 1;
  },

  /**
   * Reservas: devuelve a `disponible` las que sigan `reservado` (al anular, caducar o deshacer una reserva). Nunca las
   * que retiene un pedido o una oferta (`holdKind`): esas solo las suelta quien las retiene.
   */
  releaseHeld(ids) {
    return ProductVariant.updateMany({ _id: { $in: ids }, status: "reservado", holdKind: null }, { status: "disponible" });
  },

  /**
   * ⭐ Checkout (pizarra ①): retiene una variante para un pedido en UNA operación atómica, sin «leer, validar y
   * guardar». Solo si sigue `disponible` y activa o, si se paga una oferta, si la retiene esa oferta. Dos compras a la
   * vez de la misma: una la consigue y la otra recibe null (o, dentro de transacciones, un WriteConflict que se
   * reintenta y entonces recibe null). Devuelve la variante retenida o null.
   */
  holdForOrder(id, { orderId, until, offerId = null }, session = null) {
    const from = offerId ? { status: "reservado", holdKind: HOLD_KIND.OFFER, holdRef: offerId } : { status: "disponible", holdKind: null };
    return ProductVariant.findOneAndUpdate(
      { _id: id, isActive: true, ...from },
      { $set: { status: "reservado", holdKind: HOLD_KIND.CHECKOUT, holdRef: orderId, holdUntil: until } },
      { new: true, session },
    ).lean();
  },

  /**
   * ⭐ Al cobrar (CP3): pasa la variante a `vendido` en UNA operación, solo si sigue siendo de este pedido o, si el
   * pago llegó tarde, si nadie la ha cogido entre medias (`disponible`, o retenida por la oferta del propio pedido).
   * null si ya es de otro: entonces se devuelve el dinero.
   */
  markSoldForOrder(id, { orderId, offerId = null }, session = null) {
    const free = [{ holdRef: orderId, status: "reservado" }, { status: "disponible", holdKind: null, isActive: true }];
    if (offerId) free.push({ status: "reservado", holdKind: HOLD_KIND.OFFER, holdRef: offerId });
    return ProductVariant.findOneAndUpdate(
      { _id: id, $or: free },
      { $set: { status: "vendido", holdKind: null, holdRef: null, holdUntil: null } },
      { new: true, session },
    ).lean();
  },

  /**
   * ⭐ Ofertas (CP5): al aceptar, retiene la variante para la oferta en UNA operación, solo si sigue `disponible` y
   * activa y nadie la retiene. Dos aceptaciones a la vez: una la consigue y la otra recibe null.
   */
  holdForOffer(id, { offerId, until }, session = null) {
    return ProductVariant.findOneAndUpdate(
      { _id: id, isActive: true, status: "disponible", holdKind: null },
      { $set: { status: "reservado", holdKind: HOLD_KIND.OFFER, holdRef: offerId, holdUntil: until } },
      { new: true, session },
    ).lean();
  },

  /** Pasa lo que retiene `holdRef` (y solo eso) a otro dueño o lo suelta. Cuántas ha cambiado. */
  async moveHold(holdRef, set, session = null) {
    const { modifiedCount } = await ProductVariant.updateMany({ holdRef, status: "reservado" }, { $set: set }, { session }).setOptions(WITH_DELETED);
    return modifiedCount;
  },

  findHoldsOf(holdRef, session = null) {
    return ProductVariant.find({ holdRef }).setOptions(WITH_DELETED).session(session).lean();
  },

  /** Varias a la vez, también las eliminadas (para saber de qué productos son). */
  findByIdsIncludingDeleted(ids) {
    return ProductVariant.find({ _id: { $in: ids } }).setOptions(WITH_DELETED).lean();
  },

  findLiveByProduct(productId) {
    return ProductVariant.find({ productId }).sort({ order: 1 });
  },

  /** Incluye eliminadas: la cascada y la restauración trabajan con todas. */
  findAllByProduct(productId) {
    return ProductVariant.find({ productId }).setOptions(WITH_DELETED);
  },

  /** Incluye eliminadas: su SKU sigue ocupado en el índice único. */
  existsSku(sku) {
    return ProductVariant.exists({ sku }).setOptions(WITH_DELETED);
  },

  updateById(id, data) {
    return ProductVariant.findByIdAndUpdate(id, data, { new: true, runValidators: true });
  },

  softDeleteByProduct(productId, date, deletedBy = null) {
    return ProductVariant.softDeleteMany({ productId }, date, deletedBy);
  },

  /** Solo las que se eliminaron junto al producto (misma fecha): no revive las eliminadas antes por separado. */
  restoreByProduct(productId, date) {
    return ProductVariant.restoreMany({ productId }, date, { isActive: true });
  },
};
