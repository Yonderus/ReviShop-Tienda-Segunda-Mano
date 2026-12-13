import { Router } from "express";
import {
  addCartItem,
  clearCart,
  getCart,
  removeCartItem,
  removeUnavailableCartItems,
  updateCartItem,
} from "../controllers/cart.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { cartRateLimit } from "../middlewares/rateLimit.middleware.js";
import { validate } from "../middlewares/validate.js";
import { addCartItemSchema, removeCartItemsQuerySchema, updateCartItemSchema } from "../validators/cart.validator.js";
import { idParamsSchema } from "../validators/common.validator.js";

/**
 * El carrito: se monta en /api/cart. **Todo con sesión** (sin login no hay carrito) y cada usuario solo ve y toca el
 * suyo: no hay ids de carrito en las rutas, el carrito es siempre el de la sesión.
 *
 * Concurrencia: los cambios aceptan `If-Match: <version>` (optimista: 412 si el carrito cambió); comprar lo
 * del carrito es `POST /api/checkout`, que lo bloquea mientras crea el pedido (pesimista: 409 a un segundo a la vez)
 * y exige `Idempotency-Key` (repetir la misma petición devuelve el mismo pedido).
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
router.patch("/items/:id", validate({ params: idParamsSchema, body: updateCartItemSchema }), updateCartItem);
router.delete("/items/:id", validate({ params: idParamsSchema }), removeCartItem);

export default router;
