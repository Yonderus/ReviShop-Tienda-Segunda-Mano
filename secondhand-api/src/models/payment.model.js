import mongoose from "mongoose";
import { CURRENCY, PAYMENT_PROVIDER, PAYMENT_PROVIDERS, PAYMENT_STATE, PAYMENT_STATES } from "../constants/payment.constants.js";

/**
 * Payment: el cobro de un pedido. Uno por pedido (índice único) y, como mucho, un PaymentIntent de Stripe por pago.
 *
 * Colección `payments`. Relaciones: 1 Payment → 1 Order · N Payment → 1 User (quien paga).
 *
 * Stripe no es la fuente de verdad: el importe se copia del pedido y el estado lo cambia nuestro servicio después de
 * consultar a Stripe. Nunca se guarda el client_secret (se pide a Stripe cuando hace falta).
 */
const paymentSchema = new mongoose.Schema(
  {
    // ── Relaciones ──
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true, unique: true, immutable: true },
    buyerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },

    // ── Proveedor ──
    provider: { type: String, enum: PAYMENT_PROVIDERS, default: PAYMENT_PROVIDER.STRIPE, immutable: true },
    stripePaymentIntentId: { type: String, default: null },
    // La que se le pasa a Stripe al crear el intent (`order-<id>`): un doble clic no crea dos.
    idempotencyKey: { type: String, required: true, immutable: true },
    stripeRefundId: { type: String, default: null },
    // Cuándo se canceló el intent en Stripe tras cerrar el pedido sin pagar. null = aún no (la caducidad lo reintenta).
    stripeIntentClosedAt: { type: Date, default: null },

    // ── Importe (copiado del pedido, en euros) ──
    amount: { type: Number, required: true, min: 0, immutable: true },
    currency: { type: String, default: CURRENCY, immutable: true },

    // ── Estado ──
    status: { type: String, enum: PAYMENT_STATES, default: PAYMENT_STATE.PENDING },
    paidAt: { type: Date, default: null },
    refundedAt: { type: Date, default: null },
    // El último motivo que dio Stripe al fallar (tarjeta rechazada…), para enseñarlo.
    lastError: { type: String, default: null },
  },
  { timestamps: true, id: false },
);

// ── Índices ──
paymentSchema.index({ stripePaymentIntentId: 1 }, { unique: true, partialFilterExpression: { stripePaymentIntentId: { $type: "string" } } });
paymentSchema.index({ status: 1, createdAt: -1 });
// Los intents de pagos cancelados que aún hay que cancelar en Stripe (caducidad periódica).
paymentSchema.index({ status: 1, stripeIntentClosedAt: 1 }, { partialFilterExpression: { stripePaymentIntentId: { $type: "string" } } });
paymentSchema.index({ buyerId: 1, createdAt: -1 });

export const Payment = mongoose.model("Payment", paymentSchema);
