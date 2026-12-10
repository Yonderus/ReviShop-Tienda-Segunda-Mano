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

/** Intent y confirmación, por usuario: el front los llama una vez por intento de pago. */
export const PAYMENT_RATE_LIMIT = Object.freeze({ WINDOW_MS: 60 * 60 * 1000, PER_USER: 60 });

/** Lo que pasó al confirmar, para que el front sepa qué enseñar. */
export const PAYMENT_RESULT = Object.freeze({
  PAID: "paid", // cobrado: pedido pagado y ventas creadas
  PROCESSING: "processing", // Stripe aún lo está procesando (202)
  REQUIRES_ACTION: "requires_action", // falta un paso del comprador (3-D Secure…) o aún no lo ha enviado
  FAILED: "failed", // rechazado (tarjeta denegada…): puede reintentar mientras no caduque
  REFUNDED: "refunded", // llegó tarde y el artículo ya era de otro: devuelto
});

export const PAYMENT_MESSAGES = Object.freeze({
  DISABLED: "Los pagos no están configurados en este servidor (faltan las claves de prueba de Stripe)",
  STRIPE_DOWN: "No hemos podido hablar con Stripe. Inténtalo de nuevo en unos segundos",
  NOT_PAYABLE: "Este pedido ya no se puede pagar",
  EXPIRED: "Se acabó el tiempo para pagar este pedido",
  NO_INTENT: "Este pedido aún no ha empezado el pago",
  MISMATCH: "El pago de Stripe no corresponde a este pedido",
  INTENT_CANCELED: "Este intento de pago se canceló. Vuelve a hacer el pedido",
  TOO_MANY: "Demasiados intentos de pago. Espera un poco",
  BAD_SIGNATURE: "Firma del webhook no válida",
  WEBHOOK_DISABLED: "El webhook no está configurado (falta STRIPE_WEBHOOK_SECRET)",
  LATE_REFUNDED: "El pago llegó cuando el artículo ya no estaba disponible: te hemos devuelto el dinero",
});
