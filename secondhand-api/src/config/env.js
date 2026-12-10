import "dotenv/config";
import { z } from "zod";
import { PASSWORD_MIN_LENGTH } from "../constants/user.constants.js";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
  MONGODB_URI: z.string().min(1, "MONGODB_URI es obligatoria"),
  // Orígenes del front, separados por comas: los únicos desde los que se aceptan escrituras (checkOrigin). CORS lo
  // pone el gateway. En desarrollo, por defecto el front de `ng serve`; en producción es obligatoria (abajo).
  CORS_ORIGIN: z.string().optional(),
  // Firma de los JWT: quien la conozca puede fabricar tokens válidos. Larga, aleatoria y fuera del repositorio.
  JWT_SECRET: z
    .string({ error: "JWT_SECRET es obligatoria (genera una con: node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\")" })
    .min(32, "JWT_SECRET debe tener al menos 32 caracteres"),
  // Duración del access token (formato de jsonwebtoken: 15m, 1h, 7d…). Corto a propósito: el front lo renueva solo
  // con el refresh token, así que si alguien lo roba le dura poco.
  JWT_ACCESS_EXPIRES_IN: z
    .string()
    .regex(/^\d+(ms|s|m|h|d|w|y)$/, "JWT_ACCESS_EXPIRES_IN debe ser un número con unidad: 15m, 1h, 7d…")
    .default("15m"),
  // Refresh token: cuántos días vale cada uno, el tope de una sesión desde el login (rotar no lo alarga) y el margen
  // en el que reutilizar uno recién rotado no cuenta como robo (dos pestañas refrescando a la vez).
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number({ error: "REFRESH_TOKEN_TTL_DAYS debe ser un número" }).int().positive().default(7),
  REFRESH_SESSION_MAX_DAYS: z.coerce.number({ error: "REFRESH_SESSION_MAX_DAYS debe ser un número" }).int().positive().default(30),
  REFRESH_REUSE_GRACE_SECONDS: z.coerce.number({ error: "REFRESH_REUSE_GRACE_SECONDS debe ser un número" }).int().min(0).default(30),
  // Stripe, solo en modo de prueba: las claves «live» se rechazan. Sin ellas la API arranca, pero no cobra (503 en
  // los endpoints de pago). La publicable se la pasa la API al front: así ninguna clave vive en el código.
  STRIPE_SECRET_KEY: z
    .string()
    .regex(/^(sk|rk)_test_\w+$/, "STRIPE_SECRET_KEY debe ser una clave de prueba (sk_test_…): Revishop no cobra de verdad")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  STRIPE_PUBLISHABLE_KEY: z
    .string()
    .regex(/^pk_test_\w+$/, "STRIPE_PUBLISHABLE_KEY debe ser una clave de prueba (pk_test_…)")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  // Firma de los webhooks (whsec_…). Opcional: sin ella, el pago se confirma solo desde el front.
  STRIPE_WEBHOOK_SECRET: z
    .string()
    .regex(/^whsec_\w+$/, "STRIPE_WEBHOOK_SECRET debe empezar por whsec_")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  // Solo para pruebas: un Stripe simulado en localhost (p. ej. stripe-mock). Prohibido en producción.
  STRIPE_API_URL: z
    .string()
    .regex(/^http:\/\/(localhost|127\.0\.0\.1):\d+$/, "STRIPE_API_URL solo puede ser un Stripe simulado en localhost (http://localhost:<puerto>)")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  // t_reserva: minutos que «Comprar ya» retiene el artículo mientras se paga.
  CHECKOUT_HOLD_MINUTES: z.coerce.number({ error: "CHECKOUT_HOLD_MINUTES debe ser un número" }).int().min(1).max(60).default(15),
  // Cada cuántos segundos pasa la caducidad periódica (pedidos y ofertas sin pagar, reservas y ventas). 0 = apagada.
  EXPIRY_JOB_SECONDS: z.coerce.number({ error: "EXPIRY_JOB_SECONDS debe ser un número" }).int().min(0).max(3600).default(60),
  // Horas que tiene el comprador para pagar una oferta aceptada.
  OFFER_PAY_HOURS: z.coerce.number({ error: "OFFER_PAY_HOURS debe ser un número" }).int().min(1).max(168).default(24),
  // Solo la usa el seed; el servidor arranca sin ella.
  SEED_DEFAULT_PASSWORD: z
    .string()
    .min(PASSWORD_MIN_LENGTH, `SEED_DEFAULT_PASSWORD debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres`)
    .optional(),
});

const DEV_CORS_ORIGIN = "http://localhost:4200";

const parsed = envSchema
  .refine((data) => data.NODE_ENV !== "production" || data.CORS_ORIGIN?.trim(), {
    path: ["CORS_ORIGIN"],
    message: "CORS_ORIGIN es obligatoria en producción (los orígenes del front, separados por comas)",
  })
  .refine((data) => data.NODE_ENV !== "production" || !data.STRIPE_API_URL, {
    path: ["STRIPE_API_URL"],
    message: "STRIPE_API_URL no se puede usar en producción",
  })
  .safeParse(process.env);

if (!parsed.success) {
  const problems = parsed.error.issues.map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`);
  console.error(`Configuración de entorno no válida:\n${problems.join("\n")}`);
  process.exit(1);
}

const corsOrigins = (parsed.data.CORS_ORIGIN?.trim() || DEV_CORS_ORIGIN)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

export const env = Object.freeze({
  ...parsed.data,
  isProduction: parsed.data.NODE_ENV === "production",
  /** Orígenes del front permitidos (comprobación de `Origin`), ya separados. */
  corsOrigins: Object.freeze(corsOrigins),
  /** Lo que dura el access token. */
  accessTokenExpiresIn: parsed.data.JWT_ACCESS_EXPIRES_IN,
  /** Hay claves de Stripe: se puede cobrar (en modo de prueba). */
  stripeEnabled: Boolean(parsed.data.STRIPE_SECRET_KEY && parsed.data.STRIPE_PUBLISHABLE_KEY),
});
