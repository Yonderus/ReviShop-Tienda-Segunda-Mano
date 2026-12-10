/*
 * Idempotencia de las peticiones que crean cosas y no se deben repetir (pedir reservas). El cliente manda una cabecera
 * `Idempotency-Key` distinta por cada intento "nuevo"; si la misma clave llega otra vez (un reintento tras un corte de
 * red, un doble clic), la API devuelve la respuesta de la primera vez en vez de volver a hacerlo.
 */

/** Cuánto se recuerda cada clave. Después, Mongo la borra sola (índice TTL). */
export const IDEMPOTENCY_TTL_HOURS = 24;

/** Una clave válida: 8–100 caracteres de letras, números, guiones y guiones bajos (p. ej. un UUID). */
export const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]{8,100}$/;

export const IDEMPOTENCY_STATE = Object.freeze({ PROCESSING: "processing", DONE: "done" });

export const IDEMPOTENCY_MESSAGES = Object.freeze({
  REQUIRED: "Falta la cabecera Idempotency-Key: una clave nueva (p. ej. un UUID) por cada intento",
  BAD_KEY: "Idempotency-Key debe tener entre 8 y 100 caracteres (letras, números, - o _)",
  IN_PROGRESS: "Esa petición aún se está procesando. Espera un momento",
  REUSED: "Esa Idempotency-Key ya se usó con otra petición distinta",
});
