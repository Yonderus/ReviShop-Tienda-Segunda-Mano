import express, { Router } from "express";
import { confirmPayment, createPaymentIntent, getPaymentConfig, stripeWebhook } from "../controllers/payment.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { paymentRateLimit } from "../middlewares/rateLimit.middleware.js";
import { validate } from "../middlewares/validate.js";
import { orderIdParamsSchema } from "../validators/order.validator.js";

/**
 * Pagos con Stripe: se monta en /api/payments. El webhook va en su propio router (`paymentWebhookRoutes`) porque
 * necesita el cuerpo sin parsear y se monta antes de `express.json()`.
 */
const router = Router();

/**
 * @openapi
 * /payments/config:
 *   get:
 *     tags: [Pagos]
 *     summary: ¿Se puede pagar? y la clave publicable de Stripe
 *     description: La clave publicable es pública (la usa Stripe.js en el navegador). Va aquí y no en el front porque los `environment.ts` están en git. Sin claves, `enabled` es false.
 *     responses:
 *       200:
 *         description: La configuración
 *         content: { application/json: { schema: { $ref: '#/components/schemas/PaymentConfigResponse' } } }
 */
router.get("/config", getPaymentConfig);

/**
 * @openapi
 * /payments/{orderId}/intent:
 *   post:
 *     tags: [Pagos]
 *     summary: El PaymentIntent del pedido (pizarra ②)
 *     security: [{ cookieAuth: [] }]
 *     description: |
 *       Solo el comprador, con el pedido `pending_payment` y en plazo. **Uno por pedido**: si ya existe se reutiliza;
 *       si no, se crea con el importe del pedido en céntimos y la idempotency key de Stripe `order-<id>` (un doble
 *       clic no crea dos). Devuelve el `clientSecret` para Stripe.js, que nunca se guarda ni se loguea.
 *       - **409**: el pedido ya no se puede pagar (pagado, cancelado o caducado).
 *       - **503**: pagos sin configurar o Stripe no responde.
 *     parameters: [{ $ref: '#/components/parameters/PaymentOrderId' }]
 *     responses:
 *       200:
 *         description: El intent
 *         content: { application/json: { schema: { $ref: '#/components/schemas/PaymentIntentResponse' } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 *       429: { $ref: '#/components/responses/TooManyRequests' }
 */
router.post("/:orderId/intent", authenticate, paymentRateLimit, validate({ params: orderIdParamsSchema }), createPaymentIntent);

/**
 * @openapi
 * /payments/{orderId}/confirm:
 *   post:
 *     tags: [Pagos]
 *     summary: Confirmar el pago (pizarra ④)
 *     security: [{ cookieAuth: [] }]
 *     description: |
 *       Se consulta el PaymentIntent **en Stripe** (lo que diga el front no cuenta) y tiene que ser de este pedido y por su importe.
 *       - `paid`: en una transacción, artículos vendidos, una venta por artículo, pedido y pago `paid`. **Idempotente**: repetirlo (o que llegue también el webhook) devuelve lo mismo.
 *       - `processing` (**202**): Stripe aún lo procesa.
 *       - `failed`: rechazado (con el motivo en `payment.lastError`); el pedido sigue pendiente y se puede reintentar mientras no caduque.
 *       - `refunded`: el pago llegó con el pedido caducado y algún artículo ya era de otro: se devuelve el dinero.
 *     parameters: [{ $ref: '#/components/parameters/PaymentOrderId' }]
 *     responses:
 *       200:
 *         description: El resultado y el pedido
 *         content: { application/json: { schema: { $ref: '#/components/schemas/PaymentConfirmResponse' } } }
 *       202:
 *         description: En proceso
 *         content: { application/json: { schema: { $ref: '#/components/schemas/PaymentConfirmResponse' } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 *       429: { $ref: '#/components/responses/TooManyRequests' }
 */
router.post("/:orderId/confirm", authenticate, paymentRateLimit, validate({ params: orderIdParamsSchema }), confirmPayment);

export default router;

/** Solo el webhook: cuerpo sin parsear (hasta 1 MB) para poder comprobar la firma. */
export const paymentWebhookRoutes = Router();

/**
 * @openapi
 * /payments/webhook:
 *   post:
 *     tags: [Pagos]
 *     summary: Webhook de Stripe
 *     description: |
 *       Lo llama Stripe, no el front. Se comprueba la firma (`Stripe-Signature` con `STRIPE_WEBHOOK_SECRET`) sobre el
 *       cuerpo tal cual llegó. En `payment_intent.succeeded`, `payment_failed`, `processing` y `canceled` se llama a la
 *       **misma** confirmación que el front (idempotente). **400** si la firma no es válida; **503** sin secreto configurado.
 *     responses:
 *       200: { description: Recibido }
 *       400: { description: Firma no válida }
 */
paymentWebhookRoutes.post("/", express.raw({ type: "application/json", limit: "1mb" }), stripeWebhook);
