import mongoose from "mongoose";

/**
 * Cart: el carrito de un usuario. Solo existe con sesión (no hay carrito de invitado) y hay uno por usuario: se crea
 * la primera vez que hace falta. Sus artículos están en `cart_items` (un documento por artículo, ver CartItem).
 *
 * Colección `carts`. Relaciones: 1 Cart → 1 User · 1 Cart → N CartItem.
 *
 * Sin isActive, papelera ni slug: es un espacio de trabajo, no un registro que se restaure. Si se borra el usuario,
 * su carrito se borra con él (user.service).
 */
const cartSchema = new mongoose.Schema(
  {
    // ── Relaciones ──
    // Único: un carrito por usuario. Inmutable: un carrito no pasa a ser de otra persona.
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true, immutable: true },

    // ── Concurrencia ──
    // Optimista: sube con cada cambio. El cliente manda la que conoce (`If-Match`); si no coincide, 412.
    version: { type: Number, default: 0, min: 0 },
    // Pesimista: mientras se crea un pedido con él, el carrito está bloqueado hasta `lockedUntil` por `lockId`.
    lockedUntil: { type: Date, default: null },
    lockId: { type: String, default: null },
  },
  { collection: "carts", timestamps: true, id: false },
);

export const Cart = mongoose.model("Cart", cartSchema);
