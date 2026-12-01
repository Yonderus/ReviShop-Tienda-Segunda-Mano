import { Router } from "express";
import {
  addCartItem,
  checkoutCart,
  clearCart,
  getCart,
  removeCartItem,
  removeUnavailableCartItems,
  updateCartItem,
} from "../controllers/cart.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { cartRateLimit, reservationRateLimit } from "../middlewares/rateLimit.middleware.js";
import { idempotent } from "../middlewares/idempotency.middleware.js";
import { validate } from "../middlewares/validate.js";
import { addCartItemSchema, removeCartItemsQuerySchema, updateCartItemSchema } from "../validators/cart.validator.js";
import { idParamsSchema } from "../validators/common.validator.js";
import { checkoutSchema } from "../validators/reservation.validator.js";

/**
 * El carrito: se monta en /api/cart. **Todo con sesión** (sin login no hay carrito) y cada usuario solo ve y toca el
 * suyo: no hay ids de carrito en las rutas, el carrito es siempre el de la sesión.
 *
 * Concurrencia: los cambios aceptan `If-Match: <version>` (optimista: 412 si el carrito cambió); el checkout bloquea
 * el carrito mientras se hace (pesimista: 409 a un segundo a la vez) y acepta `Idempotency-Key` (repetir la misma
 * petición devuelve la misma respuesta).
 */
const router = Router();
router.use(authenticate);

/**
 * @openapi
 * /cart:
 *   get:
 *     tags: [Carrito]
 *     summary: Mi carrito, recalculado
 *     security: [{ cookieAuth: [] }]
 *     description: |
 *       Se crea la primera vez. Cada artículo se comprueba **ahora** contra el catálogo: si sigue a la venta
 *       (`available`, y si no `reason`), su precio actual (`priceChanged` si no es el de cuando se añadió) y cuántas
 *       unidades se pueden pedir (`maxQuantity`; hoy 1, cada anuncio es una pieza única). Los totales solo suman lo
 *       disponible. Leer el carrito no cambia nada.
 *     responses:
 *       200:
 *         description: El carrito
 *         content: { application/json: { schema: { $ref: '#/components/schemas/CartResponse' } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *   delete:
 *     tags: [Carrito]
 *     summary: Vaciar el carrito
 *     security: [{ cookieAuth: [] }]
 *     parameters: [{ $ref: '#/components/parameters/IfMatch' }]
 *     responses:
 *       200:
 *         description: El carrito, vacío
 *         content: { application/json: { schema: { $ref: '#/components/schemas/CartResponse' } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       409: { $ref: '#/components/responses/Conflict' }
 *       412: { $ref: '#/components/responses/PreconditionFailed' }
 */
router.get("/", getCart);
router.delete("/", clearCart);

/**
 * @openapi
 * /cart/items:
 *   post:
 *     tags: [Carrito]
 *     summary: Añadir una variante al carrito
 *     security: [{ cookieAuth: [] }]
 *     description: |
 *       Se guarda el precio de ahora (`unitPrice`).
 *
 *       - **404**: la variante o su anuncio no existen.
 *       - **409**: ya está en tu carrito, o el carrito ya tiene 50 artículos.
 *       - **422** en `variantId`: no se puede comprar, con el motivo (vendido, reservado, retirado, es tuyo…).
 *       - **422** en `quantity`: más unidades de las que quedan.
 *       - **429**: más de 60 por hora.
 *       - **412**: con `If-Match`, el carrito ya no está en esa versión.
 *     parameters: [{ $ref: '#/components/parameters/IfMatch' }]
 *     requestBody:
 *       required: true
 *       content: { application/json: { schema: { $ref: '#/components/schemas/CartItemInput' } } }
 *     responses:
 *       201:
 *         description: Añadido; el carrito entero
 *         content: { application/json: { schema: { $ref: '#/components/schemas/CartResponse' } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 *       412: { $ref: '#/components/responses/PreconditionFailed' }
 *       422: { $ref: '#/components/responses/ValidationError' }
 *       429: { $ref: '#/components/responses/TooManyRequests' }
 *   delete:
 *     tags: [Carrito]
 *     summary: Quitar los artículos que ya no están disponibles
 *     security: [{ cookieAuth: [] }]
 *     parameters:
 *       - { name: unavailable, in: query, required: true, schema: { type: string, enum: ["true"] } }
 *       - { $ref: '#/components/parameters/IfMatch' }
 *     responses:
 *       200:
 *         description: El carrito y `removed` (cuántos se han quitado)
 *         content: { application/json: { schema: { $ref: '#/components/schemas/CartResponse' } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       412: { $ref: '#/components/responses/PreconditionFailed' }
 *       422: { $ref: '#/components/responses/ValidationError' }
 */
router.post("/items", cartRateLimit, validate({ body: addCartItemSchema }), addCartItem);
router.delete("/items", validate({ query: removeCartItemsQuerySchema }), removeUnavailableCartItems);

/**
 * @openapi
 * /cart/items/{id}:
 *   patch:
 *     tags: [Carrito]
 *     summary: Cambiar la cantidad de un artículo
 *     security: [{ cookieAuth: [] }]
 *     description: "**422** en `quantity` si ya no está disponible o no quedan tantas unidades. **404** si no está en tu carrito."
 *     parameters: [{ $ref: '#/components/parameters/CartItemId' }, { $ref: '#/components/parameters/IfMatch' }]
 *     requestBody:
 *       required: true
 *       content: { application/json: { schema: { $ref: '#/components/schemas/CartQuantityInput' } } }
 *     responses:
 *       200:
 *         description: El carrito
 *         content: { application/json: { schema: { $ref: '#/components/schemas/CartResponse' } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       412: { $ref: '#/components/responses/PreconditionFailed' }
 *       422: { $ref: '#/components/responses/ValidationError' }
 *   delete:
 *     tags: [Carrito]
 *     summary: Quitar un artículo
 *     security: [{ cookieAuth: [] }]
 *     parameters: [{ $ref: '#/components/parameters/CartItemId' }, { $ref: '#/components/parameters/IfMatch' }]
 *     responses:
 *       200:
 *         description: El carrito
 *         content: { application/json: { schema: { $ref: '#/components/schemas/CartResponse' } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       412: { $ref: '#/components/responses/PreconditionFailed' }
 */
/**
 * @openapi
 * /cart/checkout:
 *   post:
 *     tags: [Carrito, Reservas]
 *     summary: Pedir reserva de lo que hay en el carrito
 *     security: [{ cookieAuth: [] }]
 *     description: |
 *       Lo **disponible** (de un vendedor con `sellerId`, o de todos) pasa a reservas `pending`, **una por vendedor**,
 *       con el precio de ahora, y sale del carrito. Lo no disponible se queda. El vendedor tiene 48 h para contestar.
 *       Pedirla **no** bloquea nada: la variante pasa a reservada cuando el vendedor la acepta.
 *
 *       **Concurrencia e idempotencia:**
 *       - el carrito queda **bloqueado** mientras se hace: otro checkout a la vez → **409** «Ya se están enviando…»;
 *       - con `Idempotency-Key`, repetir la misma petición devuelve **la misma respuesta** (`Idempotent-Replayed: true`)
 *         sin crear nada; la misma clave con otro cuerpo → 422; mientras la primera no ha terminado → 409;
 *       - con `If-Match`, **412** si el carrito ya no está en esa versión;
 *       - y Mongo no deja dos reservas vivas del mismo comprador y la misma variante (índice único).
 *
 *       - **409**: ya has pedido la reserva de alguno de esos artículos, o hay otro checkout en marcha.
 *       - **422**: no hay nada disponible que reservar (o `sellerId` / `message` no son válidos).
 *       - **429**: más de 10 por hora.
 *     parameters:
 *       - { $ref: '#/components/parameters/IdempotencyKey' }
 *       - { $ref: '#/components/parameters/IfMatch' }
 *     requestBody:
 *       content: { application/json: { schema: { $ref: '#/components/schemas/CheckoutInput' } } }
 *     responses:
 *       201:
 *         description: Las reservas creadas y el carrito como queda
 *         content: { application/json: { schema: { $ref: '#/components/schemas/CheckoutResponse' } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       409: { $ref: '#/components/responses/Conflict' }
 *       412: { $ref: '#/components/responses/PreconditionFailed' }
 *       422: { $ref: '#/components/responses/ValidationError' }
 *       429: { $ref: '#/components/responses/TooManyRequests' }
 */
router.post("/checkout", reservationRateLimit, validate({ body: checkoutSchema }), idempotent("POST /cart/checkout"), checkoutCart);

router.patch("/items/:id", validate({ params: idParamsSchema, body: updateCartItemSchema }), updateCartItem);
router.delete("/items/:id", validate({ params: idParamsSchema }), removeCartItem);

export default router;
