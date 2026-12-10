/** Condición del objeto. La usan el modelo (Mongoose) y el validador (Zod): se cambia solo aquí. */
export const PRODUCT_CONDITIONS = Object.freeze(["nuevo", "como_nuevo", "bueno", "aceptable", "mejorable"]);

/** Estado de venta, del producto y de cada variante. */
export const SALE_STATUSES = Object.freeze(["disponible", "reservado", "vendido"]);

/**
 * Quién retiene una variante `reservado` (CP1): un pedido mientras se paga (`checkout`, t_reserva) o una oferta
 * aceptada (`offer`). Con `holdRef` (el id del pedido o de la oferta) cada uno solo suelta lo suyo.
 */
export const HOLD_KIND = Object.freeze({ CHECKOUT: "checkout", OFFER: "offer" });
export const HOLD_KINDS = Object.freeze(Object.values(HOLD_KIND));
