/*
 * Pedidos: lo que crea «Comprar ya» (o pagar una oferta aceptada). Un pedido tiene sus artículos (OrderItem) y un
 * único pago (Payment). Ojo: `SALE_STATUSES` (product.constants) es el estado del anuncio; esto es el del pedido.
 */

/**
 * - pending_payment: creado, con los artículos retenidos (t_reserva) a la espera de que Stripe cobre.
 * - paid:            cobrado. Los artículos pasan a vendidos y nace una venta por cada uno.
 * - expired:         no se pagó a tiempo: se libera lo retenido.
 * - cancelled:       lo canceló el comprador antes de pagar.
 * - refunded:        cobrado y devuelto (pago que llegó tarde con el artículo ya vendido, o reembolso del admin).
 */
export const ORDER_STATE = Object.freeze({
  PENDING_PAYMENT: "pending_payment",
  PAID: "paid",
  EXPIRED: "expired",
  CANCELLED: "cancelled",
  REFUNDED: "refunded",
});
export const ORDER_STATES = Object.freeze(Object.values(ORDER_STATE));

/** Los que ocupan sus variantes: no puede haber dos pedidos vivos del mismo artículo (índice único en OrderItem). */
export const LIVE_ORDER_STATES = Object.freeze([ORDER_STATE.PENDING_PAYMENT, ORDER_STATE.PAID]);

/** Por qué se cerró sin quedar pagado (o por qué se devolvió). */
export const ORDER_CLOSE_REASON = Object.freeze({
  BUYER_CANCELLED: "buyer_cancelled",
  EXPIRED: "expired",
  // El pago llegó tarde y el artículo ya era de otro: se devuelve el dinero.
  LATE_PAYMENT_UNAVAILABLE: "late_payment_unavailable",
  ADMIN_REFUND: "admin_refund",
});
export const ORDER_CLOSE_REASONS = Object.freeze(Object.values(ORDER_CLOSE_REASON));

/** Número legible del pedido: RV-2026-000123 (el contador es por año). */
export const ORDER_NUMBER_PREFIX = "RV";
