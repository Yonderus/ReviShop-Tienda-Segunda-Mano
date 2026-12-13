import { z } from "zod";
import { CHECKOUT_MAX_ITEMS, ORDER_PAGE, ORDER_STATES } from "../constants/order.constants.js";
import { objectId } from "./common.validator.js";

export const orderIdParamsSchema = z.object({ orderId: objectId("orderId") });

/** «Comprar ya»: unas variantes de tu carrito, una oferta aceptada o nada (todo lo disponible del carrito). */
export const checkoutOrderSchema = z
  .object({
    items: z
      .array(objectId("items"), { error: "items debe ser una lista de IDs de variantes" })
      .min(1, "items no puede estar vacío (omítelo para comprar todo lo disponible)")
      .max(CHECKOUT_MAX_ITEMS, `Como mucho ${CHECKOUT_MAX_ITEMS} artículos por pedido`)
      .optional(),
    offerId: objectId("offerId").optional(),
  })

  .refine((body) => !(body.items && body.offerId), { message: "Envía items u offerId, no los dos", path: ["offerId"] });

export const myOrdersQuerySchema = z.object({
  status: z.enum(ORDER_STATES, { error: `status debe ser: ${ORDER_STATES.join(", ")}` }).optional(),
  page: z.coerce.number({ error: "page debe ser un número" }).int().min(1, "page empieza en 1").default(1),
  limit: z.coerce
    .number({ error: "limit debe ser un número" })
    .int()
    .min(1, "limit debe ser al menos 1")
    .max(ORDER_PAGE.MAX_LIMIT, `limit no puede superar ${ORDER_PAGE.MAX_LIMIT}`)
    .default(ORDER_PAGE.DEFAULT_LIMIT),
});

/** Una fecha del filtro del panel: AAAA-MM-DD (lo que da un `<input type="date">`). */
const dayDate = (name) =>
  z
    .string({ error: `${name} debe ser una fecha` })
    .regex(/^\d{4}-\d{2}-\d{2}$/, `${name} debe tener el formato AAAA-MM-DD`)
    .transform((text, ctx) => {
      const date = new Date(`${text}T00:00:00`);
      if (Number.isNaN(date.getTime())) {
        ctx.addIssue({ code: "custom", message: `${name} no es una fecha válida` });
        return z.NEVER;
      }
      return date;
    });

/** Panel (CP7): todos los pedidos, con filtros. Comprador y vendedor se buscan por nombre o email. */
export const adminOrdersQuerySchema = myOrdersQuerySchema
  .extend({
    number: z.string().trim().max(30, "number: como mucho 30 caracteres").optional(),
    buyer: z.string().trim().min(2, "buyer: al menos 2 caracteres").max(100, "buyer: como mucho 100 caracteres").optional(),
    seller: z.string().trim().min(2, "seller: al menos 2 caracteres").max(100, "seller: como mucho 100 caracteres").optional(),
    from: dayDate("from").optional(),
    to: dayDate("to").optional(),
  })
  .refine((query) => !(query.from && query.to && query.from > query.to), { message: "from no puede ser posterior a to", path: ["to"] });
