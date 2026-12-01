import mongoose from "mongoose";
import { LIVE_RESERVATION_STATES, RESERVATION_CLOSE_REASONS, RESERVATION_STATE, RESERVATION_STATES } from "../constants/reservation.constants.js";

/** Lo que se reservó, copiado al pedirla: Mi actividad lo sigue enseñando aunque el anuncio se edite o se borre. */
const snapshotSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    slug: { type: String, required: true },
    // "Talla M · Azul"; null en la variante única.
    variantLabel: { type: String, default: null },
    imageUrl: { type: String, default: null },
  },
  { _id: false },
);

const itemSchema = new mongoose.Schema(
  {
    variantId: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant", required: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    quantity: { type: Number, required: true, min: 1 },
    // El precio de cuando se pidió (el de ese momento, no el que se guardó en el carrito).
    unitPrice: { type: Number, required: true, min: 0 },
    snapshot: { type: snapshotSchema, required: true },
  },
  { _id: false },
);

/**
 * Reservation: lo que un comprador le pide a UN vendedor desde el carrito (un carrito con dos vendedores da dos).
 *
 * Colección `reservations`. Relaciones: N Reservation → 1 User (comprador) y 1 User (vendedor) · los artículos
 * apuntan a sus variantes y productos · `saleIds`: las ventas (V1) que se crearon al marcarla como vendida.
 *
 * Como las ventas, es un registro histórico: sin isActive, papelera ni slug. Lo que cambia es su `status`.
 */
const reservationSchema = new mongoose.Schema(
  {
    // ── Relaciones ──
    buyerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    saleIds: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: "Sale" }], default: [] },

    // ── Datos ──
    items: {
      type: [itemSchema],
      validate: [(items) => items.length > 0, "Una reserva necesita al menos un artículo"],
    },
    total: { type: Number, required: true, min: 0 },
    totalItems: { type: Number, required: true, min: 1 },
    // Lo que el comprador le dice al vendedor («¿Te va bien el sábado?»). Opcional.
    message: { type: String, trim: true, default: null },

    // ── Estado ──
    status: { type: String, enum: RESERVATION_STATES, default: RESERVATION_STATE.PENDING },
    // pending: hasta cuándo puede contestar el vendedor · accepted: hasta cuándo dura la reserva.
    expiresAt: { type: Date, required: true },
    respondedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },
    closeReason: { type: String, enum: [...RESERVATION_CLOSE_REASONS, null], default: null },
  },
  { collection: "reservations", timestamps: true, id: false },
);

// ── Índices ──
// Mi actividad: las de cada lado, las más recientes primero.
reservationSchema.index({ buyerId: 1, status: 1, createdAt: -1 });
reservationSchema.index({ sellerId: 1, status: 1, createdAt: -1 });
// Las reservas en las que está una variante (aceptar una rechaza las demás; borrar la variante las cancela).
reservationSchema.index({ "items.variantId": 1, status: 1 });
reservationSchema.index({ "items.productId": 1, status: 1 });
// La caducidad perezosa: las vivas cuyo plazo ya pasó.
reservationSchema.index({ status: 1, expiresAt: 1 });
// ⭐ Un comprador no puede tener dos reservas vivas de la misma variante. Lo garantiza Mongo aunque lleguen dos
// «Pedir reserva» a la vez (índice multikey: una entrada por cada variante de `items`). El service lo comprueba antes
// para dar un 409 claro. Es la última defensa, por debajo del bloqueo del carrito y de la clave de idempotencia.
reservationSchema.index(
  { buyerId: 1, "items.variantId": 1 },
  { unique: true, partialFilterExpression: { status: { $in: [...LIVE_RESERVATION_STATES] } }, name: "one_live_reservation_per_buyer_variant" },
);

export const Reservation = mongoose.model("Reservation", reservationSchema);
