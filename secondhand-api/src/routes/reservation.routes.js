import { Router } from "express";
import {
  acceptReservation,
  cancelReservation,
  completeReservation,
  getMyReservations,
  rejectReservation,
} from "../controllers/reservation.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.js";
import { idParamsSchema } from "../validators/common.validator.js";
import { myReservationsQuerySchema } from "../validators/reservation.validator.js";

/**
 * Las reservas: se monta en /api/reservations (pedirlas va en `POST /api/cart/checkout`). Todo con sesión; cada
 * reserva solo la ven sus dos partes (al resto, 404).
 */
const router = Router();
router.use(authenticate);

/**
 * @openapi
 * /reservations/mine:
 *   get:
 *     tags: [Reservas]
 *     summary: Mis reservas (pedidas o recibidas)
 *     security: [{ cookieAuth: [] }]
 *     description: |
 *       Las más recientes primero. Las que ya pasaron su plazo salen como `expired` (y si estaban aceptadas, sus
 *       variantes vuelven a estar disponibles). Cada una trae `can`: lo que puede hacer quien la mira.
 *     parameters:
 *       - { name: as, in: query, required: true, schema: { type: string, enum: [buyer, seller] } }
 *       - { name: status, in: query, schema: { type: string, enum: [pending, accepted, rejected, cancelled, completed, expired] } }
 *       - { $ref: '#/components/parameters/Page' }
 *       - { name: limit, in: query, schema: { type: integer, minimum: 1, maximum: 50, default: 20 } }
 *     responses:
 *       200:
 *         description: Una página de reservas
 *         content: { application/json: { schema: { $ref: '#/components/schemas/ReservationPageResponse' } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       422: { $ref: '#/components/responses/ValidationError' }
 */
router.get("/mine", validate({ query: myReservationsQuerySchema }), getMyReservations);

/**
 * @openapi
 * /reservations/{id}/accept:
 *   post:
 *     tags: [Reservas]
 *     summary: Aceptar una reserva (el vendedor)
 *     security: [{ cookieAuth: [] }]
 *     description: |
 *       Retiene **todas** sus variantes (`reservado`) o ninguna, durante 7 días. Las demás solicitudes pendientes de
 *       esas variantes se rechazan («Se ha reservado para otra persona»).
 *
 *       - **403**: no eres su vendedor.
 *       - **409**: ya no está pendiente; algún artículo ya no está disponible (no cambia nada); o la cuenta del
 *         comprador ya no está activa (la reserva se cancela).
 *     parameters: [{ $ref: '#/components/parameters/ReservationId' }]
 *     responses:
 *       200: { description: Aceptada, content: { application/json: { schema: { $ref: '#/components/schemas/ReservationResponse' } } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
router.post("/:id/accept", validate({ params: idParamsSchema }), acceptReservation);

/**
 * @openapi
 * /reservations/{id}/reject:
 *   post:
 *     tags: [Reservas]
 *     summary: Rechazar una reserva pendiente (el vendedor)
 *     security: [{ cookieAuth: [] }]
 *     parameters: [{ $ref: '#/components/parameters/ReservationId' }]
 *     responses:
 *       200: { description: Rechazada, content: { application/json: { schema: { $ref: '#/components/schemas/ReservationResponse' } } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
router.post("/:id/reject", validate({ params: idParamsSchema }), rejectReservation);

/**
 * @openapi
 * /reservations/{id}/cancel:
 *   post:
 *     tags: [Reservas]
 *     summary: Cancelar (el comprador) o anular una aceptada (el vendedor)
 *     security: [{ cookieAuth: [] }]
 *     description: El comprador, mientras esté viva; el vendedor, solo si ya la aceptó. Si estaba aceptada, sus variantes vuelven a estar disponibles.
 *     parameters: [{ $ref: '#/components/parameters/ReservationId' }]
 *     responses:
 *       200: { description: Cancelada, content: { application/json: { schema: { $ref: '#/components/schemas/ReservationResponse' } } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
router.post("/:id/cancel", validate({ params: idParamsSchema }), cancelReservation);

/**
 * @openapi
 * /reservations/{id}/complete:
 *   post:
 *     tags: [Reservas]
 *     summary: Marcar como vendida (el vendedor)
 *     security: [{ cookieAuth: [] }]
 *     description: |
 *       Solo una aceptada. Crea una **venta** (`pending`) por artículo para ese comprador, que la confirmará en Mi
 *       actividad; después se podrán valorar. Todo o nada: si una venta falla, no se crea ninguna.
 *     parameters: [{ $ref: '#/components/parameters/ReservationId' }]
 *     responses:
 *       200: { description: Vendida, con `saleIds`, content: { application/json: { schema: { $ref: '#/components/schemas/ReservationResponse' } } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
router.post("/:id/complete", validate({ params: idParamsSchema }), completeReservation);

export default router;
