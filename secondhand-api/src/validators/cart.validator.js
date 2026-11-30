import { z } from "zod";
import { objectId } from "./common.validator.js";

/**
 * Una cantidad. El tope de verdad lo pone el service (las unidades que quedan; hoy, 1): aquí solo que sea un entero
 * razonable, para no cargar nada con un 1e9.
 */
const quantity = z
  .number({ error: "quantity debe ser un número" })
  .int("quantity debe ser un número entero")
  .min(1, "La cantidad mínima es 1")
  .max(99, "La cantidad no puede superar 99");

export const addCartItemSchema = z.object({
  variantId: objectId("variantId"),
  quantity: quantity.optional().default(1),
});

export const updateCartItemSchema = z.object({ quantity });

/** `DELETE /cart/items?unavailable=true`: se pide explícito, para no vaciar nada por error. */
export const removeCartItemsQuerySchema = z.object({
  unavailable: z.literal("true", { error: "Indica unavailable=true para quitar los que ya no están disponibles" }),
});
