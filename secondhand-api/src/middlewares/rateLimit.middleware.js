import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { AUTH_MESSAGES, LOGIN_RATE_LIMIT, REFRESH_RATE_LIMIT } from "../constants/auth.constants.js";
import { CART_MESSAGES, CART_RATE_LIMIT } from "../constants/cart.constants.js";
import { OFFER_MESSAGES, OFFER_RATE_LIMIT } from "../constants/offer.constants.js";
import { CHECKOUT_RATE_LIMIT, ORDER_MESSAGES } from "../constants/order.constants.js";
import { PAYMENT_MESSAGES, PAYMENT_RATE_LIMIT } from "../constants/payment.constants.js";
import { QUESTION_MESSAGES, QUESTION_RATE_LIMIT } from "../constants/question.constants.js";
import { RESERVATION_MESSAGES, RESERVATION_RATE_LIMIT } from "../constants/reservation.constants.js";
import { REPORT_RATE_LIMIT, REVIEW_MESSAGES } from "../constants/review.constants.js";
import { SALE_MESSAGES, SALE_RATE_LIMIT } from "../constants/sale.constants.js";
import { TooManyRequestsError } from "../utils/AppError.js";

/*
 * Límite de intentos de login (contra quien prueba contraseñas). Solo cuentan los fallidos
 * (`skipSuccessfulRequests`): quien entra bien nunca se bloquea. Al pasarse, 429 con el formato de error de
 * siempre y las cabeceras `RateLimit` / `Retry-After` (cuánto falta).
 *
 * Los contadores viven en memoria: se reinician al reiniciar la API y no se comparten entre varias instancias
 * (para eso haría falta un store compartido, p. ej. Redis). `req.ip` es la IP real del cliente aunque llegue por
 * el API Gateway: server.js confía en el X-Forwarded-For de los proxies locales (`trust proxy: "loopback"`) y el
 * gateway pone ahí la IP de quien se le conecta, sin fiarse de la que diga el cliente.
 */

// `ipKeyGenerator` agrupa las IPv6 de una misma red: cambiar de dirección dentro de ella no esquiva el límite.
const clientIp = (req) => ipKeyGenerator(req.ip);
const emailOf = (req) => String(req.body?.email ?? "").trim().toLowerCase();

const tooMany = (_req, _res, next) => next(new TooManyRequestsError(AUTH_MESSAGES.TOO_MANY_ATTEMPTS));

const loginLimiter = (limit, keyGenerator) =>
  rateLimit({
    windowMs: LOGIN_RATE_LIMIT.WINDOW_MS,
    limit,
    keyGenerator,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: tooMany,
  });

/** Los dos límites del login: por cuenta (IP + email) y por IP. */
export const loginRateLimit = [
  loginLimiter(LOGIN_RATE_LIMIT.PER_ACCOUNT, (req) => `${clientIp(req)}|${emailOf(req)}`),
  loginLimiter(LOGIN_RATE_LIMIT.PER_IP, clientIp),
];

/**
 * Límite de renovaciones de sesión (`POST /auth/refresh`) por IP (ver REFRESH_RATE_LIMIT): un navegador renueva al
 * cargar la web y unas 4 veces por hora; el tope solo lo alcanza un bucle o alguien probando tokens.
 */
export const refreshRateLimit = rateLimit({
  windowMs: REFRESH_RATE_LIMIT.WINDOW_MS,
  limit: REFRESH_RATE_LIMIT.PER_IP,
  keyGenerator: clientIp,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, _res, next) => next(new TooManyRequestsError(AUTH_MESSAGES.TOO_MANY_REFRESHES)),
});

/**
 * Registrar ventas, por usuario (va después de `authenticate`): busca al comprador por su email, así que sin límite
 * serviría para probar emails. Cuentan todos los intentos, también los que fallan (ver SALE_RATE_LIMIT).
 */
export const saleRateLimit = rateLimit({
  windowMs: SALE_RATE_LIMIT.WINDOW_MS,
  limit: SALE_RATE_LIMIT.PER_USER,
  keyGenerator: (req) => `user:${req.user.id}`,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, _res, next) => next(new TooManyRequestsError(SALE_MESSAGES.TOO_MANY)),
});

/** Añadir al carrito, por usuario (después de `authenticate`): ver CART_RATE_LIMIT. */
export const cartRateLimit = rateLimit({
  windowMs: CART_RATE_LIMIT.WINDOW_MS,
  limit: CART_RATE_LIMIT.PER_USER,
  keyGenerator: (req) => `user:${req.user.id}`,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, _res, next) => next(new TooManyRequestsError(CART_MESSAGES.TOO_MANY)),
});

/** Pedir reservas, por usuario (después de `authenticate`): cada una avisa a un vendedor (ver RESERVATION_RATE_LIMIT). */
export const reservationRateLimit = rateLimit({
  windowMs: RESERVATION_RATE_LIMIT.WINDOW_MS,
  limit: RESERVATION_RATE_LIMIT.PER_USER,
  keyGenerator: (req) => `user:${req.user.id}`,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, _res, next) => next(new TooManyRequestsError(RESERVATION_MESSAGES.TOO_MANY)),
});

/** «Comprar ya», por usuario (después de `authenticate`): cada intento retiene artículos (ver CHECKOUT_RATE_LIMIT). */
export const checkoutRateLimit = rateLimit({
  windowMs: CHECKOUT_RATE_LIMIT.WINDOW_MS,
  limit: CHECKOUT_RATE_LIMIT.PER_USER,
  keyGenerator: (req) => `user:${req.user.id}`,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, _res, next) => next(new TooManyRequestsError(ORDER_MESSAGES.TOO_MANY)),
});

/** Intent y confirmación de pagos, por usuario (después de `authenticate`): ver PAYMENT_RATE_LIMIT. */
export const paymentRateLimit = rateLimit({
  windowMs: PAYMENT_RATE_LIMIT.WINDOW_MS,
  limit: PAYMENT_RATE_LIMIT.PER_USER,
  keyGenerator: (req) => `user:${req.user.id}`,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, _res, next) => next(new TooManyRequestsError(PAYMENT_MESSAGES.TOO_MANY)),
});

/** Hacer ofertas, por usuario (después de `authenticate`): cada una avisa a un vendedor (ver OFFER_RATE_LIMIT). */
export const offerRateLimit = rateLimit({
  windowMs: OFFER_RATE_LIMIT.WINDOW_MS,
  limit: OFFER_RATE_LIMIT.PER_USER,
  keyGenerator: (req) => `user:${req.user.id}`,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, _res, next) => next(new TooManyRequestsError(OFFER_MESSAGES.TOO_MANY)),
});

/** Denuncias, por usuario (después de `authenticate`): cada una obliga a un admin a revisarla (ver REPORT_RATE_LIMIT). */
export const reportRateLimit = rateLimit({
  windowMs: REPORT_RATE_LIMIT.WINDOW_MS,
  limit: REPORT_RATE_LIMIT.PER_USER,
  keyGenerator: (req) => `user:${req.user.id}`,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, _res, next) => next(new TooManyRequestsError(REVIEW_MESSAGES.TOO_MANY_REPORTS)),
});

/** Preguntas en anuncios, por usuario (después de `authenticate`): ver QUESTION_RATE_LIMIT. */
export const questionRateLimit = rateLimit({
  windowMs: QUESTION_RATE_LIMIT.WINDOW_MS,
  limit: QUESTION_RATE_LIMIT.PER_USER,
  keyGenerator: (req) => `user:${req.user.id}`,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, _res, next) => next(new TooManyRequestsError(QUESTION_MESSAGES.TOO_MANY)),
});
