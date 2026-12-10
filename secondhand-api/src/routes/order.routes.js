import { Router } from "express";
import { cancelOrder, checkout, getMyOrders, getOrder } from "../controllers/order.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { idempotent } from "../middlewares/idempotency.middleware.js";
import { checkoutRateLimit } from "../middlewares/rateLimit.middleware.js";
import { validate } from "../middlewares/validate.js";
import { idParamsSchema } from "../validators/common.validator.js";
import { checkoutOrderSchema, myOrdersQuerySchema } from "../validators/order.validator.js";

/**
 * «Comprar ya» y los pedidos: se monta en /api (rutas /checkout y /orders). **Todo con sesión.**
 */
const router = Router();

/**
 * @openapi
 * /checkout:
 *   post:
 *     tags: [Pedidos]
 *     summary: Comprar ya (crea un pedido pendiente de pago)
 *     security: [{ cookieAuth: [] }]
 *     description: |
 *       Compra `items` (variantes de tu carrito), la variante de una oferta aceptada (`offerId`, a su precio) o, sin
 *       cuerpo, **todo lo disponible del carrito**. Los importes los calcula la API.
 *
 *       **En una única transacción:** retiene cada artículo con una operación atómica (`disponible` → `reservado` para
 *       este pedido durante `CHECKOUT_HOLD_MINUTES`), crea el pedido (`pending_payment`), sus artículos con la foto del
 *       anuncio y el pago (`pending`), y quita del carrito lo comprado. Si un artículo ya no se puede retener, no se
 *       queda nada a medias: **409** diciendo cuál.
 *
 *       - **`Idempotency-Key` obligatoria**: la misma clave devuelve el mismo pedido (`Idempotent-Replayed: true`).
 *       - `If-Match`: **412** si el carrito ya no está en esa versión.
 *       - Un artículo no puede estar en dos pedidos vivos (índice único).
 *       - **422**: falta la clave, no hay nada disponible, algún artículo no se puede comprar (con el motivo) o no está en tu carrito.
 *       - **409**: otra persona se ha adelantado, la oferta no se puede pagar o ya tiene un pedido.
 *       - **429**: más de 20 intentos por hora.
 *       - **503**: la base de datos no admite transacciones (no es un replica set).
 *     parameters:
 *       - { $ref: '#/components/parameters/IdempotencyKeyRequired' }
 *       - { $ref: '#/components/parameters/IfMatch' }
 *     requestBody:
 *       content: { application/json: { schema: { $ref: '#/components/schemas/OrderCheckoutInput' } } }
 *     responses:
 *       201:
 *         description: El pedido pendiente de pago y el carrito como queda
 *         content: { application/json: { schema: { $ref: '#/components/schemas/OrderCheckoutResponse' } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 *       412: { $ref: '#/components/responses/PreconditionFailed' }
 *       422: { $ref: '#/components/responses/ValidationError' }
 *       429: { $ref: '#/components/responses/TooManyRequests' }
 */
router.post(
  "/checkout",
  authenticate,
  checkoutRateLimit,
  validate({ body: checkoutOrderSchema }),
  idempotent("POST /checkout", { required: true }),
  checkout,
);

/**
 * @openapi
 * /orders/mine:
 *   get:
 *     tags: [Pedidos]
 *     summary: Mis pedidos (como comprador)
 *     security: [{ cookieAuth: [] }]
 *     description: Los más recientes primero. Antes de leerlos, los pendientes cuyo plazo ha vencido pasan a `expired` y sueltan lo que retenían.
 *     parameters:
 *       - { name: status, in: query, schema: { type: string, enum: [pending_payment, paid, expired, cancelled, refunded] } }
 *       - { $ref: '#/components/parameters/Page' }
 *       - { $ref: '#/components/parameters/Limit' }
 *     responses:
 *       200:
 *         description: Una página de pedidos
 *         content: { application/json: { schema: { $ref: '#/components/schemas/OrderPageResponse' } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       422: { $ref: '#/components/responses/ValidationError' }
 */
router.get("/orders/mine", authenticate, validate({ query: myOrdersQuerySchema }), getMyOrders);

/**
 * @openapi
 * /orders/{id}:
 *   get:
 *     tags: [Pedidos]
 *     summary: Un pedido
 *     security: [{ cookieAuth: [] }]
 *     description: Lo ven su comprador y un admin (entero) y el vendedor de alguno de sus artículos (solo los suyos). Para el resto, 404.
 *     parameters: [{ $ref: '#/components/parameters/OrderId' }]
 *     responses:
 *       200:
 *         description: El pedido
 *         content: { application/json: { schema: { $ref: '#/components/schemas/OrderResponse' } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
router.get("/orders/:id", authenticate, validate({ params: idParamsSchema }), getOrder);

/**
 * @openapi
 * /orders/{id}/cancel:
 *   post:
 *     tags: [Pedidos]
 *     summary: Cancelar un pedido pendiente de pago
 *     security: [{ cookieAuth: [] }]
 *     description: |
 *       Solo el comprador y mientras esté `pending_payment`. En una transacción: el pedido y su pago se cancelan y los
 *       artículos vuelven a estar disponibles (o a la oferta, si venía de una que sigue en plazo). **409** si ya no está pendiente.
 *     parameters: [{ $ref: '#/components/parameters/OrderId' }]
 *     responses:
 *       200:
 *         description: El pedido cancelado
 *         content: { application/json: { schema: { $ref: '#/components/schemas/OrderResponse' } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
router.post("/orders/:id/cancel", authenticate, validate({ params: idParamsSchema }), cancelOrder);

export default router;
