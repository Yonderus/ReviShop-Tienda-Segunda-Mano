/*
 * Pagos: uno por pedido. Stripe solo cobra; el estado lo decide nuestro servicio después de preguntarle a Stripe.
 */

/**
 * - pending:   creado con el pedido; puede tener ya un PaymentIntent de Stripe.
 * - paid:      Stripe dice `succeeded` y lo hemos confirmado (una sola vez, aunque llegue por el front y el webhook).
 * - failed:    la tarjeta falló. El pedido sigue pendiente y se puede reintentar mientras no caduque.
 * - cancelled: el pedido caducó o se canceló antes de cobrar.
 * - refunded:  cobrado y devuelto.
 */
export const PAYMENT_STATE = Object.freeze({
  PENDING: "pending",
  PAID: "paid",
  FAILED: "failed",
  CANCELLED: "cancelled",
  REFUNDED: "refunded",
});
export const PAYMENT_STATES = Object.freeze(Object.values(PAYMENT_STATE));

export const PAYMENT_PROVIDER = Object.freeze({ STRIPE: "stripe" });
export const PAYMENT_PROVIDERS = Object.freeze(Object.values(PAYMENT_PROVIDER));

/** Moneda de todos los importes (Stripe la quiere en minúsculas y el importe en céntimos). */
export const CURRENCY = "eur";
