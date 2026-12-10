import { Router } from "express";
import { acceptOffer, createOffer, getMyOffers, getOffer, rejectOffer, withdrawOffer } from "../controllers/offer.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { offerRateLimit } from "../middlewares/rateLimit.middleware.js";
import { validate } from "../middlewares/validate.js";
import { idParamsSchema } from "../validators/common.validator.js";
import { createOfferSchema, myOffersQuerySchema } from "../validators/offer.validator.js";

/**
 * Ofertas: se monta en /api/offers. **Todo con sesión**; cada oferta solo la ven su comprador y su vendedor.
 */
const router = Router();
router.use(authenticate);

/**
 * @openapi
 * /offers:
 *   post:
 *     tags: [Ofertas]
 *     summary: Hacer una oferta
 *     security: [{ cookieAuth: [] }]
 *     description: |
 *       Otro precio por una variante, como en Wallapop. Tiene que poder comprarse (no es tuya, está disponible…) y el
 *       importe estar entre el **50 % y el 100 %** de su precio. El vendedor tiene 3 días para contestar.
 *       - **409**: ya tienes una oferta viva por ese artículo (también con doble clic: índice único).
 *       - **422**: importe fuera de rango (en `amount`) o el artículo no se puede comprar (en `variantId`, con el motivo).
 *       - **429**: más de 30 por hora.
 *     requestBody:
 *       required: true
 *       content: { application/json: { schema: { $ref: '#/components/schemas/OfferInput' } } }
 *     responses:
 *       201:
 *         description: La oferta, pendiente
 *         content: { application/json: { schema: { $ref: '#/components/schemas/OfferResponse' } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 *       422: { $ref: '#/components/responses/ValidationError' }
 *       429: { $ref: '#/components/responses/TooManyRequests' }
 */
router.post("/", offerRateLimit, validate({ body: createOfferSchema }), createOffer);

/**
 * @openapi
 * /offers/mine:
 *   get:
 *     tags: [Ofertas]
 *     summary: Mis ofertas, hechas o recibidas
 *     security: [{ cookieAuth: [] }]
 *     description: Las más recientes primero, con `can` (aceptar, rechazar, retirar, pagar) y `secondsLeft`. Antes se caducan las vencidas.
 *     parameters:
 *       - { name: as, in: query, required: true, schema: { type: string, enum: [buyer, seller] } }
 *       - { name: status, in: query, schema: { type: string, enum: [pending, accepted, rejected, withdrawn, expired, used] } }
 *       - { $ref: '#/components/parameters/Page' }
 *       - { $ref: '#/components/parameters/Limit' }
 *     responses:
 *       200:
 *         description: Una página de ofertas
 *         content: { application/json: { schema: { $ref: '#/components/schemas/OfferPageResponse' } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       422: { $ref: '#/components/responses/ValidationError' }
 */
router.get("/mine", validate({ query: myOffersQuerySchema }), getMyOffers);

/**
 * @openapi
 * /offers/{id}:
 *   get:
 *     tags: [Ofertas]
 *     summary: Una oferta (su comprador o su vendedor)
 *     security: [{ cookieAuth: [] }]
 *     parameters: [{ $ref: '#/components/parameters/OfferId' }]
 *     responses:
 *       200:
 *         description: La oferta
 *         content: { application/json: { schema: { $ref: '#/components/schemas/OfferResponse' } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
router.get("/:id", validate({ params: idParamsSchema }), getOffer);

/**
 * @openapi
 * /offers/{id}/accept:
 *   post:
 *     tags: [Ofertas]
 *     summary: Aceptar (el vendedor)
 *     security: [{ cookieAuth: [] }]
 *     description: |
 *       **En una transacción:** el artículo pasa a `reservado` para esta oferta (retención atómica), la oferta a
 *       `accepted` con `OFFER_PAY_HOURS` para pagar (con `POST /checkout { offerId }`) y las demás ofertas vivas del
 *       artículo se rechazan. **409** si ya no está pendiente, ha caducado, el artículo ya no está libre o el comprador ya no tiene cuenta activa.
 *     parameters: [{ $ref: '#/components/parameters/OfferId' }]
 *     responses:
 *       200:
 *         description: La oferta aceptada
 *         content: { application/json: { schema: { $ref: '#/components/schemas/OfferResponse' } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
router.post("/:id/accept", validate({ params: idParamsSchema }), acceptOffer);

/**
 * @openapi
 * /offers/{id}/reject:
 *   post:
 *     tags: [Ofertas]
 *     summary: Rechazar (el vendedor, si está pendiente)
 *     security: [{ cookieAuth: [] }]
 *     parameters: [{ $ref: '#/components/parameters/OfferId' }]
 *     responses:
 *       200:
 *         description: La oferta rechazada
 *         content: { application/json: { schema: { $ref: '#/components/schemas/OfferResponse' } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
router.post("/:id/reject", validate({ params: idParamsSchema }), rejectOffer);

/**
 * @openapi
 * /offers/{id}/withdraw:
 *   post:
 *     tags: [Ofertas]
 *     summary: Retirar (el comprador, si está pendiente)
 *     security: [{ cookieAuth: [] }]
 *     parameters: [{ $ref: '#/components/parameters/OfferId' }]
 *     responses:
 *       200:
 *         description: La oferta retirada
 *         content: { application/json: { schema: { $ref: '#/components/schemas/OfferResponse' } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
router.post("/:id/withdraw", validate({ params: idParamsSchema }), withdrawOffer);

export default router;
