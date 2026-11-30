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

  /** Reservas: devuelve a `disponible` las que sigan `reservado` (al anular, caducar o deshacer una reserva). */
  releaseHeld(ids) {
    return ProductVariant.updateMany({ _id: { $in: ids }, status: "reservado" }, { status: "disponible" });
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
