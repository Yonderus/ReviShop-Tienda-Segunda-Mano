import { z } from "zod";
import { RESERVATION_MESSAGE_MAX, RESERVATION_PAGE, RESERVATION_ROLES, RESERVATION_STATES } from "../constants/reservation.constants.js";
import { objectId } from "./common.validator.js";

/** `POST /cart/checkout`: de un vendedor (`sellerId`) o de todos, con un mensaje opcional para el vendedor. */
export const checkoutSchema = z.object({
  sellerId: objectId("sellerId").optional(),
  message: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z
      .string({ error: "El mensaje debe ser un texto" })
      .trim()
      .max(RESERVATION_MESSAGE_MAX, `El mensaje no puede superar ${RESERVATION_MESSAGE_MAX} caracteres`)
      .optional(),
  ),
});

export const myReservationsQuerySchema = z.object({
  as: z.enum(RESERVATION_ROLES, { error: `as debe ser: ${RESERVATION_ROLES.join(", ")}` }),
  status: z.enum(RESERVATION_STATES, { error: `status debe ser: ${RESERVATION_STATES.join(", ")}` }).optional(),
  page: z.coerce.number({ error: "page debe ser un número" }).int().min(1, "page empieza en 1").default(1),
  limit: z.coerce
    .number({ error: "limit debe ser un número" })
    .int()
    .min(1, "limit debe ser al menos 1")
    .max(RESERVATION_PAGE.MAX_LIMIT, `limit no puede superar ${RESERVATION_PAGE.MAX_LIMIT}`)
    .default(RESERVATION_PAGE.DEFAULT_LIMIT),
});
