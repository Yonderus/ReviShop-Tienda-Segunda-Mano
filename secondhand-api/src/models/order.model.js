import mongoose from "mongoose";
import { CURRENCY } from "../constants/payment.constants.js";
import { ORDER_CLOSE_REASONS, ORDER_STATE, ORDER_STATES } from "../constants/order.constants.js";

/**
 * Order: una compra. La crea el checkout (pizarra ①) a partir del carrito o de una oferta aceptada.
 *
 * Colección `orders`. Relaciones: N Order → 1 User (comprador) · 1 Order → N OrderItem · 1 Order → 1 Payment ·
 * N Order → 0..1 Offer · 1 Order → N Sale (al pagarse).
 *
 * Los importes se calculan en el backend al crearlo y no cambian: Stripe cobra exactamente `total`. Es un registro
 * histórico, como un ticket: sin isActive, soft delete ni slug. Lo que cambia es su `status`.
 */
const orderSchema = new mongoose.Schema(
  {
    // ── Relaciones ──
    buyerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    // Si se paga una oferta aceptada: el precio sale de la oferta.
    offerId: { type: mongoose.Schema.Types.ObjectId, ref: "Offer", default: null, immutable: true },

    // ── Identificadores ──
    // Legible para el ticket: RV-2026-000123 (contador atómico por año).
    number: { type: String, required: true, unique: true, immutable: true },
    // La Idempotency-Key del checkout: el mismo doble clic devuelve el mismo pedido.
    idempotencyKey: { type: String, default: null, immutable: true },

    // ── Importes (en euros; Stripe los recibe en céntimos) ──
    subtotal: { type: Number, required: true, min: 0, immutable: true },
    total: { type: Number, required: true, min: 0, immutable: true },
    currency: { type: String, default: CURRENCY, immutable: true },
    totalItems: { type: Number, required: true, min: 1, immutable: true },

    // ── Estado ──
    status: { type: String, enum: ORDER_STATES, default: ORDER_STATE.PENDING_PAYMENT },
    // t_reserva: hasta cuándo están retenidos sus artículos.
    expiresAt: { type: Date, required: true },
    paidAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },
    closeReason: { type: String, enum: [...ORDER_CLOSE_REASONS, null], default: null },
  },
  { timestamps: true, id: false, toJSON: { virtuals: true }, toObject: { virtuals: true } },
);

// ── Virtuales (populate) ──
orderSchema.virtual("items", { ref: "OrderItem", localField: "_id", foreignField: "orderId" });
orderSchema.virtual("payment", { ref: "Payment", localField: "_id", foreignField: "orderId", justOne: true });

// ── Índices ──
orderSchema.index({ buyerId: 1, status: 1, createdAt: -1 });
// La caducidad periódica (CP4) busca los pendientes vencidos.
orderSchema.index({ status: 1, expiresAt: 1 });
orderSchema.index({ createdAt: -1 });
orderSchema.index({ buyerId: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } });

export const Order = mongoose.model("Order", orderSchema);
