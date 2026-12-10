/*
 * Ofertas: el comprador propone otro precio al vendedor, como en Wallapop. Si el vendedor la acepta, el artículo
 * queda reservado para ese comprador, que la paga por el mismo checkout que «Comprar ya».
 */

/**
 * - pending:   enviada, esperando al vendedor.
 * - accepted:  el vendedor dice que sí: el artículo queda retenido (holdKind = offer) hasta `expiresAt`.
 * - rejected:  el vendedor dice que no (o aceptó otra, o el artículo se vendió).
 * - withdrawn: el comprador la retira antes de que respondan.
 * - expired:   nadie respondió a tiempo, o se aceptó y no se pagó a tiempo.
 * - used:      se pagó: se creó el pedido con su precio.
 */
export const OFFER_STATE = Object.freeze({
  PENDING: "pending",
  ACCEPTED: "accepted",
  REJECTED: "rejected",
  WITHDRAWN: "withdrawn",
  EXPIRED: "expired",
  USED: "used",
});
export const OFFER_STATES = Object.freeze(Object.values(OFFER_STATE));

/** Las vivas: como mucho una por comprador y variante (índice único parcial). */
export const LIVE_OFFER_STATES = Object.freeze([OFFER_STATE.PENDING, OFFER_STATE.ACCEPTED]);

/** Por qué se cerró sin pagarse (para que Mi actividad lo explique). */
export const OFFER_CLOSE_REASON = Object.freeze({
  SELLER_REJECTED: "seller_rejected",
  OTHER_ACCEPTED: "other_accepted",
  SOLD: "sold",
  BUYER_WITHDRAWN: "buyer_withdrawn",
  EXPIRED: "expired",
  NOT_PAID: "not_paid",
  VARIANT_UNAVAILABLE: "variant_unavailable",
});
export const OFFER_CLOSE_REASONS = Object.freeze(Object.values(OFFER_CLOSE_REASON));

/** La oferta mínima, como fracción del precio (por debajo del 50 % no se puede ofertar). */
export const OFFER_MIN_RATIO = 0.5;

/** Días que tiene el vendedor para responder a una oferta pendiente. */
export const OFFER_ANSWER_DAYS = 3;
