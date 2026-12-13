import { errorResponse } from "./helpers.js";

/** Respuestas de error comunes, referenciadas con `#/components/responses/…`. */
export const responses = {
  Unauthorized: errorResponse("Sin la cookie de sesión, o con un token caducado, revocado (logout) o no válido (la cookie se borra)", {
    success: false,
    message: "Necesitas iniciar sesión",
  }),
  Forbidden: errorResponse("Con sesión, pero sin permiso: no es admin, o el recurso no es suyo (o una escritura desde un origen no permitido)", {
    success: false,
    message: "No tienes permiso para esto",
  }),
  TooManyRequests: errorResponse("Demasiados intentos fallidos: la cabecera Retry-After dice cuántos segundos esperar", {
    success: false,
    message: "Demasiados intentos de inicio de sesión. Prueba de nuevo dentro de unos minutos",
  }),
  BadCredentials: errorResponse("Email o contraseña incorrectos (el mismo mensaje en los dos casos)", {
    success: false,
    message: "Email o contraseña incorrectos",
  }),
  NotFound: errorResponse("No existe (o está en la papelera)", { success: false, message: "Producto no encontrado" }),
  ValidationError: errorResponse("Datos no válidos", {
    success: false,
    message: "Los datos enviados no son válidos",
    errors: [{ field: "title", message: "El título debe tener al menos 3 caracteres" }],
  }),
  Conflict: errorResponse("Choca con el estado actual o con otro registro", {
    success: false,
    message: "Ya existe un producto con ese título. Prueba con otro",
    errors: [{ field: "title", message: "Ya existe un producto con ese título. Prueba con otro" }],
  }),
  PreconditionFailed: errorResponse("Concurrencia optimista: el recurso ya no está en la versión que mandaste en `If-Match`", {
    success: false,
    message: "Tu carrito ha cambiado (quizá en otra pestaña). Lo hemos actualizado: revísalo y vuelve a intentarlo",
  }),
  ServiceUnavailable: errorResponse("Un servicio externo no responde o no está configurado (Stripe, o MongoDB sin replica set)", {
    success: false,
    message: "No hemos podido hablar con Stripe. Inténtalo de nuevo en unos segundos",
  }),
};
