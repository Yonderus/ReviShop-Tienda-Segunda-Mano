import { createHash } from "node:crypto";
import { IDEMPOTENCY_MESSAGES, IDEMPOTENCY_STATE, IDEMPOTENCY_TTL_HOURS } from "../constants/idempotency.constants.js";
import { HOUR_MS } from "../constants/time.constants.js";
import { idempotencyRepository } from "../repositories/idempotency.repository.js";
import { ConflictError, ValidationError } from "../utils/AppError.js";

/** La huella de una petición: misma ruta y mismo cuerpo dan la misma. */
export const requestHashOf = (route, body) => createHash("sha256").update(`${route}\n${JSON.stringify(body ?? {})}`).digest("hex");

/*
 * Idempotencia con `Idempotency-Key` (la usa el middleware `idempotent`):
 *
 *   1.ª vez con la clave  → se registra `processing`, se hace la petición y se guarda la respuesta (`done`)
 *   otra vez, ya `done`   → se devuelve la MISMA respuesta, sin volver a hacer nada
 *   otra vez, `processing`→ 409 (la primera aún no ha terminado: doble clic)
 *   la clave con OTRA petición (otra ruta u otro cuerpo) → 422
 */
export const idempotencyService = {
  /** `{ replay: false }` si es la primera vez; `{ replay: true, status, body }` si ya se contestó. */
  async begin({ userId, key, route, requestHash, now = new Date() }) {
    try {
      await idempotencyRepository.create({ userId, key, route, requestHash, expiresAt: new Date(now.getTime() + IDEMPOTENCY_TTL_HOURS * HOUR_MS) });
      return { replay: false };
    } catch (error) {
      if (error?.code !== 11000) throw error;
    }
    const existing = await idempotencyRepository.find(userId, key);
    if (!existing) return this.begin({ userId, key, route, requestHash, now }); // se borró entre medias (era un 5xx)
    if (existing.route !== route || existing.requestHash !== requestHash) throw ValidationError.forField("Idempotency-Key", IDEMPOTENCY_MESSAGES.REUSED);
    if (existing.status !== IDEMPOTENCY_STATE.DONE) throw new ConflictError(IDEMPOTENCY_MESSAGES.IN_PROGRESS);
    return { replay: true, status: existing.responseStatus, body: existing.responseBody };
  },

  finish(userId, key, status, body) {
    return idempotencyRepository.finish(userId, key, status, body);
  },

  forget(userId, key) {
    return idempotencyRepository.remove(userId, key);
  },
};
