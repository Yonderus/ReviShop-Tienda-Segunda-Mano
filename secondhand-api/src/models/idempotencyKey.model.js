import mongoose from "mongoose";
import { IDEMPOTENCY_STATE } from "../constants/idempotency.constants.js";

/**
 * IdempotencyKey: la respuesta que se dio a una petición con `Idempotency-Key`, para devolver la misma si la clave
 * vuelve a llegar (un reintento, un doble clic) en vez de repetir lo que hizo.
 *
 * Colección `idempotency_keys`. Única por usuario y clave. Registro técnico, como `revoked_tokens`: sin isActive,
 * papelera ni slug, y Mongo la borra sola al llegar `expiresAt` (índice TTL).
 *
 * - `processing`: la primera petición aún no ha terminado (otra con la misma clave → 409).
 * - `done`: ya terminó; `responseStatus` y `responseBody` son lo que se le contestó.
 * - `requestHash`: la huella de la petición: la misma clave con otro cuerpo es un error del cliente (422).
 */
const idempotencyKeySchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    key: { type: String, required: true },
    route: { type: String, required: true },
    requestHash: { type: String, required: true },
    status: { type: String, enum: Object.values(IDEMPOTENCY_STATE), default: IDEMPOTENCY_STATE.PROCESSING },
    responseStatus: { type: Number, default: null },
    responseBody: { type: mongoose.Schema.Types.Mixed, default: null },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  },
  { collection: "idempotency_keys", timestamps: { createdAt: true, updatedAt: false } },
);

// La misma clave de un usuario solo se registra una vez, aunque lleguen dos peticiones a la vez.
idempotencyKeySchema.index({ userId: 1, key: 1 }, { unique: true });

export const IdempotencyKey = mongoose.model("IdempotencyKey", idempotencyKeySchema);
