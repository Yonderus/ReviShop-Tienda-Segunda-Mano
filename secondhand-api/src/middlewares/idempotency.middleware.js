import { IDEMPOTENCY_KEY_PATTERN, IDEMPOTENCY_MESSAGES } from "../constants/idempotency.constants.js";
import { idempotencyService, requestHashOf } from "../services/idempotency.service.js";
import { ValidationError } from "../utils/AppError.js";

/**
 * ⭐ Idempotencia para una ruta que crea cosas (va después de `authenticate` y `validate`):
 * - sin `Idempotency-Key`, la petición sigue normal (o 422 si la ruta la exige: `{ required: true }`, como el checkout);
 * - con ella, la primera vez se hace y se guarda la respuesta (también los 4xx: la respuesta a esa petición fue esa);
 *   las siguientes con la misma clave reciben **esa misma respuesta** (cabecera `Idempotent-Replayed: true`);
 * - un 5xx no se guarda: el cliente puede reintentar con la misma clave.
 *
 *   router.post("/checkout", authenticate, validate(...), idempotent("POST /cart/checkout"), checkoutCart)
 */
export const idempotent = (route, { required = false } = {}) => async (req, res, next) => {
  const key = req.get("Idempotency-Key");
  if (!key) return required ? next(ValidationError.forField("Idempotency-Key", IDEMPOTENCY_MESSAGES.REQUIRED)) : next();
  if (!IDEMPOTENCY_KEY_PATTERN.test(key)) return next(ValidationError.forField("Idempotency-Key", IDEMPOTENCY_MESSAGES.BAD_KEY));

  const userId = req.user.id;
  try {
    const started = await idempotencyService.begin({ userId, key, route, requestHash: requestHashOf(route, req.body) });
    if (started.replay) {
      res.set("Idempotent-Replayed", "true");
      return res.status(started.status).json(started.body);
    }
  } catch (error) {
    return next(error);
  }

  // Se guarda lo que se conteste (éxito o error del cliente). Se espera a guardarlo antes de responder: así un
  // reintento inmediato ya encuentra la respuesta y no un «aún se está procesando».
  const json = res.json.bind(res);
  res.json = (body) => {
    const status = res.statusCode;
    const store = status >= 500 ? idempotencyService.forget(userId, key) : idempotencyService.finish(userId, key, status, body);
    store.catch((error) => console.error("[idempotency] no se ha podido guardar la respuesta:", error.message)).finally(() => json(body));
    return res;
  };
  next();
};
