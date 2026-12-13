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

/** Como mucho, los artículos de un carrito lleno en un pedido. */
export const CHECKOUT_MAX_ITEMS = 50;

/** «Comprar ya», por usuario: cada intento retiene artículos de otros vendedores. */
export const CHECKOUT_RATE_LIMIT = Object.freeze({ WINDOW_MS: 60 * 60 * 1000, PER_USER: 20 });

export const ORDER_PAGE = Object.freeze({ DEFAULT_LIMIT: 20, MAX_LIMIT: 50 });

/** Enlace a un pago en el dashboard de Stripe (modo de prueba) para el panel de admin. */
export const STRIPE_TEST_DASHBOARD_URL = "https://dashboard.stripe.com/test/payments";

/** Lo que se enseña al comprador por cada motivo de cierre. */
export const ORDER_CLOSE_REASON_LABELS = Object.freeze({
  [ORDER_CLOSE_REASON.BUYER_CANCELLED]: "Lo cancelaste antes de pagar",
  [ORDER_CLOSE_REASON.EXPIRED]: "Se acabó el tiempo para pagar",
  [ORDER_CLOSE_REASON.LATE_PAYMENT_UNAVAILABLE]: "El pago llegó cuando el artículo ya no estaba disponible: te hemos devuelto el dinero",
  [ORDER_CLOSE_REASON.ADMIN_REFUND]: "Reembolsado por Revishop",
});

export const ORDER_MESSAGES = Object.freeze({
  NOT_FOUND: "Pedido no encontrado",
  NOTHING_TO_BUY: "No hay nada disponible que comprar en tu carrito",
  NOT_IN_CART: "Ese artículo no está en tu carrito",
  ITEM_UNAVAILABLE: "«{title}» ya no está disponible: {reason}",
  ITEM_TAKEN: "«{title}» lo acaba de comprar otra persona (o lo tiene apartado por una oferta)",
  OFFER_NOT_FOUND: "Oferta no encontrada",
  OFFER_NOT_PAYABLE: "Esa oferta no se puede pagar: no está aceptada o ya ha caducado",
  OFFER_ALREADY_ORDERED: "Ya tienes un pedido pendiente de pago para esa oferta",
  NOT_CANCELLABLE: "Solo se puede cancelar un pedido pendiente de pago",
  TOO_MANY: "Has intentado comprar demasiadas veces. Espera un poco",
  VARIANT_IN_CHECKOUT: "Alguien está pagando este artículo ahora mismo: no se puede cambiar ni vender por otro camino",
  NOT_REFUNDABLE: "Solo se puede reembolsar un pedido pagado",
  NO_INTENT_TO_REFUND: "Este pedido no tiene un pago de Stripe que devolver",
  VARIANT_IN_OFFER: "Este artículo está reservado por una oferta aceptada: no se puede cambiar ni vender por otro camino",
});
