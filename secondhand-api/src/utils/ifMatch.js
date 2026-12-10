import { CART_MESSAGES } from "../constants/cart.constants.js";
import { ValidationError } from "./AppError.js";

/**
 * Concurrencia optimista (carrito y checkout): la versión del carrito que conoce el cliente, de la cabecera
 * `If-Match` (`3`, `"3"` o
 * `W/"3"`). Sin cabecera, undefined (no se comprueba). Si no es un número, 422.
 */
export function expectedVersionOf(req) {
  const raw = req.get("If-Match");
  if (raw === undefined) return undefined;
  const version = Number(raw.trim().replace(/^W\//, "").replace(/"/g, ""));
  if (!Number.isInteger(version) || version < 0) throw ValidationError.forField("If-Match", CART_MESSAGES.BAD_VERSION);
  return version;
}
