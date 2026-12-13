import { Router } from "express";
import { cancelOrder, checkout, getMyOrders, getOrder, getOrderStats, getOrders, refundOrder } from "../controllers/order.controller.js";
import { adminOnly } from "../middlewares/admin.middleware.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { idempotent } from "../middlewares/idempotency.middleware.js";
import { checkoutRateLimit } from "../middlewares/rateLimit.middleware.js";
import { validate } from "../middlewares/validate.js";
import { idParamsSchema } from "../validators/common.validator.js";
import { adminOrdersQuerySchema, checkoutOrderSchema, myOrdersQuerySchema } from "../validators/order.validator.js";

/**
 * «Comprar ya» y los pedidos: se monta en /api (rutas /checkout y /orders). **Todo con sesión.** El panel (CP7) usa
 * además `GET /orders`, `GET /orders/stats` y `POST /orders/:id/refund`, solo para admin.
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
 * /orders:
 *   get:
 *     tags: [Pedidos]
 *     summary: Todos los pedidos (panel de admin)
 *     security: [{ cookieAuth: [] }]
 *     description: |
 *       **Solo admin.** Los más recientes primero, con filtros: `status`, `number` (parte del número), `buyer` y `seller`
 *       (parte del nombre, sin tildes, o del email) y fechas de creación `from`/`to` (AAAA-MM-DD, ambas incluidas).
 *       Cada pedido trae el bloque `admin` (pago con sus ids de Stripe, enlace al dashboard y vendedores) y `can.refund`.
 *     parameters:
 *       - { name: status, in: query, schema: { type: string, enum: [pending_payment, paid, expired, cancelled, refunded] } }
 *       - { name: number, in: query, schema: { type: string, example: "RV-2026-0001" } }
 *       - { name: buyer, in: query, schema: { type: string, example: "juan" } }
 *       - { name: seller, in: query, schema: { type: string, example: "lucia@revishop.test" } }
 *       - { name: from, in: query, schema: { type: string, format: date, example: "2026-12-01" } }
 *       - { name: to, in: query, schema: { type: string, format: date, example: "2026-12-31" } }
 *       - { $ref: '#/components/parameters/Page' }
 *       - { $ref: '#/components/parameters/Limit' }
 *     responses:
 *       200:
 *         description: Una página de pedidos
 *         content: { application/json: { schema: { $ref: '#/components/schemas/OrderPageResponse' } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       422: { $ref: '#/components/responses/ValidationError' }
 */
router.get("/orders", adminOnly, validate({ query: adminOrdersQuerySchema }), getOrders);

/**
 * @openapi
 * /orders/stats:
 *   get:
 *     tags: [Pedidos]
 *     summary: Resumen de pedidos y pagos (panel de admin)
 *     security: [{ cookieAuth: [] }]
 *     description: |
 *       **Solo admin.** Del mes en curso: artículos vendidos, pedidos cobrados e importe cobrado (sin lo devuelto), lo
 *       devuelto y los pedidos caducados. Ahora mismo: pedidos pendientes de pago y ofertas aceptadas esperando el pago.
 *     responses:
 *       200:
 *         description: Las cifras
 *         content: { application/json: { schema: { $ref: '#/components/schemas/OrderStatsResponse' } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 */
router.get("/orders/stats", adminOnly, getOrderStats);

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

/**
 * @openapi
 * /orders/{id}/refund:
 *   post:
 *     tags: [Pedidos]
 *     summary: Reembolsar un pedido pagado (panel de admin)
 *     security: [{ cookieAuth: [] }]
 *     description: |
 *       **Solo admin.** Devuelve el dinero en Stripe (idempotency key `refund-<pedido>`: dos clics, una devolución) y, en
 *       una transacción, pasa el pedido y el pago a `refunded`. Las ventas aún pendientes de confirmar se cancelan y sus
 *       artículos vuelven a la venta; las confirmadas se quedan. **Idempotente**: si ya estaba devuelto, 200 con el pedido.
 *       **409** si no está pagado (o no tiene pago de Stripe); **503** si Stripe no responde o no está configurado.
 *     parameters: [{ $ref: '#/components/parameters/OrderId' }]
 *     responses:
 *       200:
 *         description: El pedido devuelto
 *         content: { application/json: { schema: { $ref: '#/components/schemas/OrderResponse' } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 *       503: { $ref: '#/components/responses/ServiceUnavailable' }
 */
router.post("/orders/:id/refund", adminOnly, validate({ params: idParamsSchema }), refundOrder);

export default router;
