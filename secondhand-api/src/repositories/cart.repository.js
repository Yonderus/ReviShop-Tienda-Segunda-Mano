import { IMAGE_OWNER } from "../constants/image.constants.js";
import { Cart } from "../models/cart.model.js";
import { CartItem } from "../models/cartItem.model.js";
import { Image } from "../models/image.model.js";
import { Product } from "../models/product.model.js";
import { ProductVariant } from "../models/productVariant.model.js";
import { userRepository } from "./user.repository.js";

const WITH_DELETED = { withDeleted: true };

/** `[{ ownerId, url }]` → `{ [ownerId]: url }` */
const urlsByOwner = (images) => Object.fromEntries(images.map((image) => [String(image.ownerId), image.url]));

export const cartRepository = {
  // ── El carrito ──

  /**
   * El carrito del usuario; si no tiene, se crea (upsert). Si dos peticiones lo crean a la vez, el índice único deja
   * pasar una y la otra lo lee.
   */
  async findOrCreateByUser(userId) {
    try {
      return await Cart.findOneAndUpdate({ userId }, { $setOnInsert: { userId } }, { upsert: true, new: true }).lean();
    } catch (error) {
      if (error?.code === 11000) return Cart.findOne({ userId }).lean();
      throw error;
    }
  },

  /** Al borrar un usuario: su carrito y sus artículos (borrado físico, no hay nada que restaurar). */
  async deleteByUser(userId) {
    const cart = await Cart.findOne({ userId }).lean();
    if (!cart) return;
    await CartItem.deleteMany({ cartId: cart._id });
    await Cart.deleteOne({ _id: cart._id });
  },

  // ── Sus artículos ──

  /** Los más recientes primero. */
  findItems(cartId) {
    return CartItem.find({ cartId }).sort({ addedAt: -1, _id: -1 }).lean();
  },

  /** Un artículo, solo si es de ese carrito (el de otro usuario no existe para este). */
  findItem(cartId, itemId) {
    return CartItem.findOne({ _id: itemId, cartId }).lean();
  },

  findItemByVariant(cartId, variantId) {
    return CartItem.findOne({ cartId, variantId }).lean();
  },

  countItems(cartId) {
    return CartItem.countDocuments({ cartId });
  },

  createItem(data) {
    return CartItem.create(data);
  },

  /** null si el artículo ya no está (lo quitó otra pestaña). */
  updateItemQuantity(cartId, itemId, quantity) {
    return CartItem.findOneAndUpdate({ _id: itemId, cartId }, { quantity }, { new: true, runValidators: true }).lean();
  },

  /** Cuántos ha borrado (0 si ya no estaba). */
  async deleteItems(cartId, itemIds) {
    const { deletedCount } = await CartItem.deleteMany({ cartId, _id: { $in: itemIds } });
    return deletedCount;
  },

  async clear(cartId) {
    const { deletedCount } = await CartItem.deleteMany({ cartId });
    return deletedCount;
  },

  /** Que se note en `updatedAt` que el carrito ha cambiado. */
  touch(cartId) {
    return Cart.updateOne({ _id: cartId }, { $currentDate: { updatedAt: true } });
  },

  // ── Lo que hace falta para recalcular ──

  /**
   * Las variantes, productos, fotos y vendedores de unos artículos, con un número fijo de consultas (no una por
   * artículo). **Incluye lo borrado**: el carrito tiene que poder decir «Ya no está a la venta» en vez de hacer como
   * si el artículo no existiera.
   *
   * @returns {Promise<{ variants: Map, products: Map, images: { variant: object, product: object }, sellers: Map }>}
   */
  async findCatalogFor(items) {
    const ids = (field) => [...new Set(items.map((item) => String(item[field])))];
    const variantIds = ids("variantId");
    const productIds = ids("productId");
    const [variants, products, variantImages, productImages, sellers] = await Promise.all([
      ProductVariant.find({ _id: { $in: variantIds } }).setOptions(WITH_DELETED).select("-__v").lean(),
      Product.find({ _id: { $in: productIds } })
        .setOptions(WITH_DELETED)
        .select("title slug basePrice condition isActive deletedAt sellerId categoryId")
        .populate({ path: "categoryId", select: "name slug", options: WITH_DELETED })
        .lean(),
      // Las portadas que siguen vivas (las borradas las quita el plugin).
      Image.find({ ownerType: IMAGE_OWNER.PRODUCT_VARIANT, ownerId: { $in: variantIds }, isPrimary: true }).select("ownerId url").lean(),
      Image.find({ ownerType: IMAGE_OWNER.PRODUCT, ownerId: { $in: productIds }, isPrimary: true }).select("ownerId url").lean(),
      userRepository.findCartSellers(ids("sellerId")),
    ]);
    const byId = (docs) => new Map(docs.map((doc) => [String(doc._id), doc]));
    return {
      variants: byId(variants),
      products: byId(products),
      images: { variant: urlsByOwner(variantImages), product: urlsByOwner(productImages) },
      sellers: byId(sellers),
    };
  },
};
