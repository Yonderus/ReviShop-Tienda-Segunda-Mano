/*
 * Reservas: lo que se pide desde el carrito, una por vendedor. Pedirla NO bloquea nada (puede haber varios
 * interesados); la variante pasa a `reservado` cuando el vendedor ACEPTA una, y las demás solicitudes de esas
 * variantes se rechazan solas. Una reserva aceptada termina en la venta de siempre (V1), que confirma el comprador.
 */

/**
 * - pending:   el comprador la ha pedido; el vendedor tiene RESERVATION_RESPONSE_HOURS para contestar.
 * - accepted:  el vendedor la ha aceptado: sus variantes están `reservado` durante RESERVATION_ACCEPTED_DAYS.
 * - rejected:  el vendedor dice que no, o se la ha quedado otro comprador.
 * - cancelled: la cancela el comprador (o el vendedor si ya estaba aceptada), o algo dejó de existir.
 * - completed: el vendedor la ha marcado como vendida: se han creado las ventas (V1) para el comprador.
 * - expired:   nadie contestó (o no se vendió) a tiempo. Se marca al leer, sin tareas programadas.
 */
export const RESERVATION_STATE = Object.freeze({
  PENDING: "pending",
  ACCEPTED: "accepted",
  REJECTED: "rejected",
  CANCELLED: "cancelled",
  COMPLETED: "completed",
  EXPIRED: "expired",
});
export const RESERVATION_STATES = Object.freeze(Object.values(RESERVATION_STATE));

/** Las vivas: todavía pueden acabar en venta. */
export const LIVE_RESERVATION_STATES = Object.freeze([RESERVATION_STATE.PENDING, RESERVATION_STATE.ACCEPTED]);

/** Por qué se cerró sin venderse (Mi actividad lo explica con RESERVATION_CLOSE_REASON_LABELS). */
export const RESERVATION_CLOSE_REASON = Object.freeze({
  SELLER_REJECTED: "seller_rejected",
  BUYER_CANCELLED: "buyer_cancelled",
  SELLER_CANCELLED: "seller_cancelled",
  RESERVED_FOR_OTHER: "reserved_for_other",
  VARIANT_UNAVAILABLE: "variant_unavailable",
  USER_UNAVAILABLE: "user_unavailable",
  EXPIRED: "expired",
});
export const RESERVATION_CLOSE_REASONS = Object.freeze(Object.values(RESERVATION_CLOSE_REASON));

export const RESERVATION_CLOSE_REASON_LABELS = Object.freeze({
  [RESERVATION_CLOSE_REASON.SELLER_REJECTED]: "El vendedor no la ha aceptado",
  [RESERVATION_CLOSE_REASON.BUYER_CANCELLED]: "La ha cancelado el comprador",
  [RESERVATION_CLOSE_REASON.SELLER_CANCELLED]: "La ha anulado el vendedor",
  [RESERVATION_CLOSE_REASON.RESERVED_FOR_OTHER]: "Se ha reservado para otra persona",
  [RESERVATION_CLOSE_REASON.VARIANT_UNAVAILABLE]: "Algún artículo ya no está a la venta",
  [RESERVATION_CLOSE_REASON.USER_UNAVAILABLE]: "Una de las cuentas ya no está activa",
  [RESERVATION_CLOSE_REASON.EXPIRED]: "Se acabó el plazo",
});

/** Desde qué lado mira el usuario (`GET /reservations/mine?as=`). */
export const RESERVATION_ROLE = Object.freeze({ BUYER: "buyer", SELLER: "seller" });
export const RESERVATION_ROLES = Object.freeze(Object.values(RESERVATION_ROLE));

/** Horas que tiene el vendedor para contestar una solicitud. */
export const RESERVATION_RESPONSE_HOURS = 48;
/** Días que dura una reserva aceptada para quedar y venderla. */
export const RESERVATION_ACCEPTED_DAYS = 7;
export const RESERVATION_MESSAGE_MAX = 300;
export const RESERVATION_PAGE = Object.freeze({ DEFAULT_LIMIT: 20, MAX_LIMIT: 50 });

/** Pedir reservas, por usuario: cada una avisa a un vendedor. */
export const RESERVATION_RATE_LIMIT = Object.freeze({ WINDOW_MS: 60 * 60 * 1000, PER_USER: 10 });

export const RESERVATION_MESSAGES = Object.freeze({
  NOT_FOUND: "Reserva no encontrada",
  NOTHING_TO_RESERVE: "No hay nada disponible que reservar en tu carrito",
  // `{title}` se sustituye por el anuncio.
  ALREADY_REQUESTED: "Ya has pedido la reserva de «{title}»",
  ONLY_SELLER: "Solo el vendedor puede hacer esto",
  ONLY_BUYER: "Solo el comprador puede hacer esto",
  NOT_PENDING: "La reserva ya no está pendiente",
  NOT_ACCEPTED: "La reserva no está aceptada",
  NOT_LIVE: "La reserva ya está cerrada",
  VARIANT_GONE: "«{title}» ya no está disponible: no se puede aceptar la reserva",
  BUYER_GONE: "La cuenta del comprador ya no está activa: la reserva se ha cancelado",
  // Para quien intenta cambiar a mano una variante reservada o registrar su venta por email.
  VARIANT_RESERVED: "Esta variante está reservada para un comprador: márcala como vendida desde la reserva o anúlala",
  TOO_MANY: "Has pedido demasiadas reservas seguidas. Prueba de nuevo dentro de un rato",
});
