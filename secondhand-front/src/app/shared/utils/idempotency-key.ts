/**
 * Una clave de idempotencia nueva (un UUID) para `Idempotency-Key`. `crypto.randomUUID` solo existe en contextos
 * seguros (https o localhost); fuera de ellos, una alternativa con `getRandomValues`, que vale igual (solo tiene que
 * ser única).
 *
 * Cómo se usa: una clave por **intento**. Si la petición se queda sin respuesta (sin red, tiempo agotado), no se sabe
 * si llegó: el reintento lleva LA MISMA clave y la API devuelve lo que ya hizo en vez de hacerlo otra vez. Con una
 * respuesta del servidor (409, 422…) el intento ya terminó y el siguiente lleva otra.
 */
export function newIdempotencyKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
