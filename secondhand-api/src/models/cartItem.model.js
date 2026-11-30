import mongoose from "mongoose";

/**
 * CartItem: un artículo del carrito (una variante concreta de un anuncio).
 *
 * Colección `cart_items`. Relaciones: N CartItem → 1 Cart · N CartItem → 1 ProductVariant (y su Product y su
 * vendedor, copiados para agrupar por vendedor sin cargar el producto).
 *
 * `unitPrice` es el precio **cuando se añadió**: al leer el carrito se compara con el actual y, si ha cambiado, se avisa
 * («Ha bajado de 120 € a 100 €»). Los totales usan siempre el actual.
 *
 * Sin papelera: quitar un artículo lo borra (no hay nada que restaurar).
 */
const cartItemSchema = new mongoose.Schema(
  {
    // ── Relaciones ──
    cartId: { type: mongoose.Schema.Types.ObjectId, ref: "Cart", required: true },
    variantId: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant", required: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },

    // ── Datos ──
    // Hoy siempre 1 (pieza única, ver CART_UNITS_PER_LISTING), pero se guarda y se valida como en cualquier carrito.
    quantity: { type: Number, required: true, min: [1, "La cantidad mínima es 1"] },
    unitPrice: { type: Number, required: true, min: [0, "El precio no puede ser negativo"] },
    addedAt: { type: Date, default: Date.now },
  },
  { collection: "cart_items", timestamps: true, id: false },
);

// ── Índices ──
// Una fila por variante en cada carrito: añadirla otra vez es un 409. Lo garantiza Mongo aunque lleguen dos
// peticiones a la vez; el service lo comprueba antes para dar un mensaje claro. También sirve para listar el carrito.
cartItemSchema.index({ cartId: 1, variantId: 1 }, { unique: true });

export const CartItem = mongoose.model("CartItem", cartItemSchema);
