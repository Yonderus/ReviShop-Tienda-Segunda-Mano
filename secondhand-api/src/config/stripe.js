import Stripe from "stripe";
import { env } from "./env.js";

/*
 * El cliente de Stripe, uno para toda la API y creado la primera vez que hace falta: sin claves, la API arranca igual
 * y los pagos responden 503. Las claves solo pueden ser de modo de prueba (lo valida env.js).
 *
 * STRIPE_API_URL (solo fuera de producción) apunta el cliente a un Stripe simulado en localhost para las pruebas.
 */
let client = null;

export function getStripe() {
  if (!env.stripeEnabled) return null;
  if (!client) {
    const options = { maxNetworkRetries: 2, timeout: 20_000, appInfo: { name: "Revishop" } };
    if (env.STRIPE_API_URL) {
      const url = new URL(env.STRIPE_API_URL);
      Object.assign(options, { host: url.hostname, port: Number(url.port), protocol: "http" });
    }
    client = new Stripe(env.STRIPE_SECRET_KEY, options);
  }
  return client;
}

/** Stripe trabaja en céntimos: 85.5 € → 8550. */
export const toCents = (euros) => Math.round(euros * 100);
