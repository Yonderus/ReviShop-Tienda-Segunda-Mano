import { IDEMPOTENCY_STATE } from "../constants/idempotency.constants.js";
import { IdempotencyKey } from "../models/idempotencyKey.model.js";

export const idempotencyRepository = {
  /** Registra la clave como `processing`. Si ya existe (aunque lleguen dos a la vez), el índice único da E11000. */
  create(data) {
    return IdempotencyKey.create(data);
  },

  find(userId, key) {
    return IdempotencyKey.findOne({ userId, key }).lean();
  },

  /** Guarda la respuesta que se dio, para devolverla igual si la clave vuelve. */
  finish(userId, key, responseStatus, responseBody) {
    return IdempotencyKey.updateOne({ userId, key }, { status: IDEMPOTENCY_STATE.DONE, responseStatus, responseBody });
  },

  /** Un fallo del servidor (5xx) no se recuerda: el cliente puede reintentar con la misma clave. */
  remove(userId, key) {
    return IdempotencyKey.deleteOne({ userId, key });
  },
};
