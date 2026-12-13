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
  USER_UNAVAILABLE: "user_unavailable",
});
export const OFFER_CLOSE_REASONS = Object.freeze(Object.values(OFFER_CLOSE_REASON));

/** La oferta mínima, como fracción del precio (por debajo del 50 % no se puede ofertar). */
export const OFFER_MIN_RATIO = 0.5;

/** Días que tiene el vendedor para responder a una oferta pendiente. */
export const OFFER_ANSWER_DAYS = 3;

/** Desde qué lado se miran las ofertas en `GET /offers/mine`. */
export const OFFER_ROLE = Object.freeze({ BUYER: "buyer", SELLER: "seller" });
export const OFFER_ROLES = Object.freeze(Object.values(OFFER_ROLE));

export const OFFER_PAGE = Object.freeze({ DEFAULT_LIMIT: 20, MAX_LIMIT: 50 });

/** Hacer ofertas, por usuario: cada una avisa a un vendedor. */
export const OFFER_RATE_LIMIT = Object.freeze({ WINDOW_MS: 60 * 60 * 1000, PER_USER: 30 });

export const OFFER_MESSAGE_MAX = 500;

/** Lo que se enseña por cada motivo de cierre. */
export const OFFER_CLOSE_REASON_LABELS = Object.freeze({
  [OFFER_CLOSE_REASON.SELLER_REJECTED]: "El vendedor la ha rechazado",
  [OFFER_CLOSE_REASON.OTHER_ACCEPTED]: "El vendedor aceptó otra oferta",
  [OFFER_CLOSE_REASON.SOLD]: "El artículo se ha vendido",
  [OFFER_CLOSE_REASON.BUYER_WITHDRAWN]: "La retiraste",
  [OFFER_CLOSE_REASON.EXPIRED]: "El vendedor no contestó a tiempo",
  [OFFER_CLOSE_REASON.NOT_PAID]: "No se pagó a tiempo",
  [OFFER_CLOSE_REASON.VARIANT_UNAVAILABLE]: "El artículo ya no está disponible",
  [OFFER_CLOSE_REASON.USER_UNAVAILABLE]: "Una de las cuentas ya no está activa",
});

export const OFFER_MESSAGES = Object.freeze({
  NOT_FOUND: "Oferta no encontrada",
  TOO_LOW: "La oferta tiene que ser de al menos {min} € (la mitad del precio)",
  TOO_HIGH: "La oferta no puede superar el precio del anuncio ({price} €). Para pagar el precio, usa «Comprar ya»",
  ALREADY_LIVE: "Ya tienes una oferta de {amount} € por este artículo",
  NOT_PENDING: "Esa oferta ya no está pendiente",
  EXPIRED: "Esa oferta ha caducado",
  TAKEN: "El artículo ya no está disponible: no se puede aceptar la oferta",
  BUYER_UNAVAILABLE: "La cuenta del comprador ya no está activa",
  TOO_MANY: "Has hecho demasiadas ofertas. Espera un poco",
});
