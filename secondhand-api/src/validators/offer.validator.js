import { z } from "zod";
import { OFFER_MESSAGE_MAX, OFFER_PAGE, OFFER_ROLES, OFFER_STATES } from "../constants/offer.constants.js";
import { objectId } from "./common.validator.js";

/** Hacer una oferta. Que el importe esté entre el 50 % y el 100 % del precio lo comprueba el service (necesita el precio). */
export const createOfferSchema = z.object({
  variantId: objectId("variantId"),
  amount: z
    .number({ error: "amount es obligatorio y debe ser un número (euros)" })
    .positive("La oferta debe ser mayor que 0")
    .multipleOf(0.01, "Como mucho dos decimales (céntimos)"),
  message: z.string({ error: "message debe ser texto" }).trim().max(OFFER_MESSAGE_MAX, `Como mucho ${OFFER_MESSAGE_MAX} caracteres`).optional(),
});

export const myOffersQuerySchema = z.object({
  as: z.enum(OFFER_ROLES, { error: `as debe ser: ${OFFER_ROLES.join(", ")}` }),
  status: z.enum(OFFER_STATES, { error: `status debe ser: ${OFFER_STATES.join(", ")}` }).optional(),
  page: z.coerce.number({ error: "page debe ser un número" }).int().min(1, "page empieza en 1").default(1),
  limit: z.coerce
    .number({ error: "limit debe ser un número" })
    .int()
    .min(1, "limit debe ser al menos 1")
    .max(OFFER_PAGE.MAX_LIMIT, `limit no puede superar ${OFFER_PAGE.MAX_LIMIT}`)
    .default(OFFER_PAGE.DEFAULT_LIMIT),
});
