import mongoose from "mongoose";
import { LIVE_ORDER_STATES, ORDER_STATE, ORDER_STATES } from "../constants/order.constants.js";
import { snapshotSchema } from "./snapshot.schema.js";

/**
 * OrderItem: un artículo de un pedido. En segunda mano cada variante es una pieza: cantidad 1.
 *
 * Colección `order_items`. Relaciones: N OrderItem → 1 Order · N OrderItem → 1 ProductVariant · 1 Product ·
 * 1 User (vendedor) · 0..1 Sale (al pagarse).
 *
 * ⭐ Integridad: `orderStatus` copia el estado del pedido (se actualiza en la misma transacción) para que un índice
 * único parcial impida que una variante esté en dos pedidos vivos a la vez, pase lo que pase arriba.
 */
const orderItemSchema = new mongoose.Schema(
  {
    // ── Relaciones ──
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true, immutable: true },
    variantId: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant", required: true, immutable: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true, immutable: true },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    buyerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    saleId: { type: mongoose.Schema.Types.ObjectId, ref: "Sale", default: null },

    // ── Datos ──
    unitPrice: { type: Number, required: true, min: 0, immutable: true },
    quantity: { type: Number, default: 1, min: 1, max: 1, immutable: true },
    snapshot: { type: snapshotSchema, required: true },

    // ── Copia del estado del pedido (para el índice único) ──
    orderStatus: { type: String, enum: ORDER_STATES, default: ORDER_STATE.PENDING_PAYMENT },
  },
  { collection: "order_items", timestamps: true, id: false },
);

// ── Índices ──
orderItemSchema.index({ orderId: 1 });
orderItemSchema.index({ sellerId: 1, orderStatus: 1, createdAt: -1 });
orderItemSchema.index({ productId: 1, orderStatus: 1 });
orderItemSchema.index({ variantId: 1 }, { unique: true, partialFilterExpression: { orderStatus: { $in: [...LIVE_ORDER_STATES] } } });

export const OrderItem = mongoose.model("OrderItem", orderItemSchema);
