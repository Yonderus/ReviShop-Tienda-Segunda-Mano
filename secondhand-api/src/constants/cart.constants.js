/*
 * Carrito: solo con sesión, uno por usuario y guardado en la base de datos. No retiene nada: lo que hay en un carrito
 * lo puede comprar otra persona, por eso cada vez que se lee se vuelve a comprobar (disponibilidad y precio).
 */

/** Cuántos artículos distintos (filas) admite un carrito. */
export const CART_MAX_ITEMS = 50;

/**
 * Unidades que se pueden comprar de una variante que está a la venta. En segunda mano cada anuncio es un objeto: una
 * venta bloquea la variante entera (una venta viva por variante) y la pasa a `vendido`. Por eso hoy son como mucho 1,
 * aunque la variante tenga más `stock`. Si algún día hay stock de verdad, solo cambia esto (y `availableUnits`).
 */
export const CART_UNITS_PER_LISTING = 1;

/** Por qué un artículo del carrito ya no se puede comprar. El orden es el de prioridad al decidirlo. */
export const UNAVAILABLE_REASON = Object.freeze({
  DELETED: "deleted",
  INACTIVE: "inactive",
  OWN: "own",
  SELLER_UNAVAILABLE: "seller_unavailable",
  SOLD: "sold",
  RESERVED: "reserved",
  NO_STOCK: "no_stock",
});
export const UNAVAILABLE_REASONS = Object.freeze(Object.values(UNAVAILABLE_REASON));

/** El motivo en palabras, para el carrito. */
export const UNAVAILABLE_REASON_LABELS = Object.freeze({
  [UNAVAILABLE_REASON.DELETED]: "Ya no está a la venta",
  [UNAVAILABLE_REASON.INACTIVE]: "El vendedor lo ha retirado por ahora",
  [UNAVAILABLE_REASON.OWN]: "Es un anuncio tuyo",
  [UNAVAILABLE_REASON.SELLER_UNAVAILABLE]: "El vendedor ya no está disponible",
  [UNAVAILABLE_REASON.SOLD]: "Vendido",
  [UNAVAILABLE_REASON.RESERVED]: "Reservado para otra persona",
  [UNAVAILABLE_REASON.NO_STOCK]: "Sin unidades",
});

/**
 * Bloqueo pesimista del carrito mientras se crea un pedido con lo que hay en él: cuánto dura como mucho. Se libera al terminar; si el
 * proceso se cae a mitad, caduca solo y el carrito no se queda bloqueado para siempre.
 */
export const CART_LOCK_MS = 15_000;

/** Añadir al carrito, por usuario: cada intento carga la variante, su producto y su vendedor. */
export const CART_RATE_LIMIT = Object.freeze({ WINDOW_MS: 60 * 60 * 1000, PER_USER: 60 });

export const CART_MESSAGES = Object.freeze({
  ITEM_NOT_FOUND: "Ese artículo no está en tu carrito",
  VARIANT_NOT_FOUND: "Ese producto ya no existe",
  ALREADY_IN_CART: "Ya está en tu carrito",
  FULL: `Tu carrito ya tiene ${CART_MAX_ITEMS} artículos: quita alguno antes de añadir otro`,
  // `{units}` se sustituye por las unidades que quedan.
  TOO_MANY_UNITS: "Solo hay {units} unidad disponible",
  TOO_MANY: "Has añadido demasiadas cosas al carrito seguidas. Prueba de nuevo dentro de un rato",
  // Concurrencia optimista: el `If-Match` del cliente ya no es la versión del carrito.
  CHANGED: "Tu carrito ha cambiado (quizá en otra pestaña). Lo hemos actualizado: revísalo y vuelve a intentarlo",
  // Concurrencia pesimista: el carrito está bloqueado mientras se crea un pedido con él.
  LOCKED: "Ya estamos preparando tu pedido. Espera un momento",
  BAD_VERSION: "If-Match debe ser la versión del carrito (un número)",
});
