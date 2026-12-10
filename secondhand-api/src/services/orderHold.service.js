import { OFFER_CLOSE_REASON, OFFER_STATE } from "../constants/offer.constants.js";
import { ORDER_CLOSE_REASON, ORDER_MESSAGES, ORDER_STATE } from "../constants/order.constants.js";
import { PAYMENT_STATE } from "../constants/payment.constants.js";
import { HOLD_KIND } from "../constants/product.constants.js";
import { offerRepository } from "../repositories/offer.repository.js";
import { orderRepository } from "../repositories/order.repository.js";
import { paymentRepository } from "../repositories/payment.repository.js";
import { productVariantRepository } from "../repositories/productVariant.repository.js";
import { getStripe } from "../config/stripe.js";
import { ConflictError } from "../utils/AppError.js";
import { runInTransaction } from "../utils/transaction.js";
import { recalculateProductsStatus } from "./productStatus.service.js";

/*
 * Cerrar un pedido sin pagar: lo comparten cancelar (el comprador), la caducidad perezosa (al leer) y la periódica
 * (CP4). Vive aparte y solo importa repositories para que lo puedan usar las reservas, los productos y las ventas
 * sin cerrar círculos de imports.
 */

const NO_HOLD = { status: "disponible", holdKind: null, holdRef: null, holdUntil: null };

/**
 * ⭐ Cierra un pedido `pending_payment` (→ `status`) en UNA transacción:
 * - el pedido (y la copia del estado en sus artículos) y su pago pendiente → `cancelled`;
 * - lo que retenía: si venía de una oferta aún en plazo, la oferta vuelve a `accepted` y la variante vuelve a ella
 *   (el comprador puede volver a intentarlo); si no, la oferta caduca y la variante vuelve a `disponible`;
 * - solo se toca lo que retiene ESTE pedido (`holdRef`): nunca lo que ya tenga otro.
 * Después recalcula el estado de los productos y cancela su PaymentIntent en Stripe, si tenía (fuera de la
 * transacción y sin bloquear: si ya se había cobrado, Stripe no deja cancelarlo y la confirmación lo trata como pago
 * tardío). Devuelve el pedido cerrado, o null si ya no estaba pendiente
 * (otra petición se adelantó: pagado, cancelado o caducado).
 */
export async function closePendingOrder(orderId, { status, closeReason, now = new Date() }) {
  const result = await runInTransaction(async (session) => {
    const order = await orderRepository.transition(orderId, [ORDER_STATE.PENDING_PAYMENT], { status, closeReason, closedAt: now }, session);
    if (!order) return null;
    const payment = await paymentRepository.findByOrder(orderId, session);
    if (payment) {
      await paymentRepository.transition(payment._id, [PAYMENT_STATE.PENDING, PAYMENT_STATE.FAILED], { status: PAYMENT_STATE.CANCELLED }, session);
    }

    const offer = order.offerId && (await offerRepository.findById(order.offerId, session));
    if (offer && offer.status === OFFER_STATE.USED && offer.expiresAt > now) {
      await offerRepository.transition(offer._id, [OFFER_STATE.USED], { status: OFFER_STATE.ACCEPTED, orderId: null }, session);
      await productVariantRepository.moveHold(orderId, { holdKind: HOLD_KIND.OFFER, holdRef: offer._id, holdUntil: offer.expiresAt }, session);
    } else {
      if (offer) {
        const offerClose = { status: OFFER_STATE.EXPIRED, closeReason: OFFER_CLOSE_REASON.NOT_PAID, closedAt: now };
        await offerRepository.transition(offer._id, [OFFER_STATE.USED], offerClose, session);
      }
      await productVariantRepository.moveHold(orderId, NO_HOLD, session);
    }
    const productIds = (await orderRepository.findItems(orderId, session)).map((item) => item.productId);
    return { order, productIds, intentId: payment?.stripePaymentIntentId ?? null };
  });
  if (!result) return null;
  await recalculateProductsStatus(result.productIds);
  if (result.intentId) await cancelIntent(result.intentId);
  return result.order;
}

/** Cancela un PaymentIntent que ya no se va a usar. Si no se puede (ya cobrado, Stripe caído), solo se apunta. */
async function cancelIntent(intentId) {
  const stripe = getStripe();
  if (!stripe) return;
  try {
    await stripe.paymentIntents.cancel(intentId);
  } catch (error) {
    console.warn(`[stripe] no se ha podido cancelar el intent de un pedido cerrado: ${error.message}`);
  }
}

/**
 * ⭐ Caducidad perezosa (t_reserva): cierra como `expired` los pedidos sin pagar ya vencidos de un comprador
 * (`buyerId`) o que retienen alguna de `variantIds`. Se llama antes de leer o de usar esas variantes, así nada se
 * queda retenido para siempre aunque el comprador cierre la pestaña. CP4 añade la pasada periódica con esta función.
 */
export async function expireOverdueOrders(scope, now = new Date()) {
  const overdue = await orderRepository.findOverdue(now, scope);
  for (const order of overdue) await closePendingOrder(order._id, { status: ORDER_STATE.EXPIRED, closeReason: ORDER_CLOSE_REASON.EXPIRED, now });
  return overdue.length;
}

/**
 * Una variante que retiene un pedido (alguien la está pagando) o una oferta aceptada no cambia de estado a mano ni
 * se vende por otro camino: 409. Antes se caducan los pedidos vencidos que la retenían.
 */
export async function assertVariantNotHeld(variantId) {
  await expireOverdueOrders({ variantIds: [variantId] });
  const [variant] = await productVariantRepository.findByIdsIncludingDeleted([variantId]);
  if (variant?.status !== "reservado") return;
  if (variant.holdKind === HOLD_KIND.CHECKOUT) throw new ConflictError(ORDER_MESSAGES.VARIANT_IN_CHECKOUT);
  if (variant.holdKind === HOLD_KIND.OFFER) throw new ConflictError(ORDER_MESSAGES.VARIANT_IN_OFFER);
}
