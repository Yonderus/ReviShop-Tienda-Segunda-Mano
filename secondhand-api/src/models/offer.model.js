import mongoose from "mongoose";
import { LIVE_OFFER_STATES, OFFER_CLOSE_REASONS, OFFER_STATE, OFFER_STATES } from "../constants/offer.constants.js";

/**
 * Offer: un comprador propone otro precio por una variante, como en Wallapop. Sustituye a las solicitudes de reserva.
 *
 * Colección `offers`. Relaciones: N Offer → 1 ProductVariant · 1 Product · 1 User (comprador) · 1 User (vendedor) ·
 * 0..1 Order (al pagarse).
 *
 * Si el vendedor la acepta, la variante queda `reservado` con holdKind = offer y holdRef = esta oferta hasta
 * `expiresAt`; el comprador la paga por el checkout normal, al precio `amount`.
 */
const offerSchema = new mongoose.Schema(
  {
    // ── Relaciones ──
    variantId: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant", required: true, immutable: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true, immutable: true },
    buyerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", default: null },

    // ── Datos ──
    amount: { type: Number, required: true, min: [0.01, "La oferta debe ser mayor que 0"], immutable: true },
    // El precio del anuncio cuando se ofertó (para enseñar «−20 %»).
    listPrice: { type: Number, required: true, min: 0, immutable: true },
    message: { type: String, trim: true, maxlength: 500, default: null, immutable: true },

    // ── Estado ──
    status: { type: String, enum: OFFER_STATES, default: OFFER_STATE.PENDING },
    // pending: hasta cuándo puede responder el vendedor · accepted: hasta cuándo puede pagar el comprador.
    expiresAt: { type: Date, required: true },
    respondedAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },
    closeReason: { type: String, enum: [...OFFER_CLOSE_REASONS, null], default: null },
  },
  { timestamps: true, id: false },
);

// ── Índices ──
// Como mucho una oferta viva por comprador y variante: la segunda da E11000 → 409 con la que ya existe.
offerSchema.index({ buyerId: 1, variantId: 1 }, { unique: true, partialFilterExpression: { status: { $in: [...LIVE_OFFER_STATES] } } });
offerSchema.index({ buyerId: 1, status: 1, createdAt: -1 });
offerSchema.index({ sellerId: 1, status: 1, createdAt: -1 });
offerSchema.index({ variantId: 1, status: 1 });
offerSchema.index({ status: 1, expiresAt: 1 });

export const Offer = mongoose.model("Offer", offerSchema);
