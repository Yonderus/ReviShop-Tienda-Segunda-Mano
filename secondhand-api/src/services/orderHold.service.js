import { getStripe } from "../config/stripe.js";
import { OFFER_CLOSE_REASON, OFFER_STATE } from "../constants/offer.constants.js";
import { ORDER_CLOSE_REASON, ORDER_MESSAGES, ORDER_STATE } from "../constants/order.constants.js";
import { PAYMENT_STATE } from "../constants/payment.constants.js";
import { HOLD_KIND } from "../constants/product.constants.js";
import { offerRepository } from "../repositories/offer.repository.js";
import { orderRepository } from "../repositories/order.repository.js";
import { paymentRepository } from "../repositories/payment.repository.js";
import { productVariantRepository } from "../repositories/productVariant.repository.js";
import { ConflictError } from "../utils/AppError.js";
import { runInTransaction } from "../utils/transaction.js";
import { recalculateProductsStatus } from "./productStatus.service.js";

/*
 * Cerrar un pedido sin pagar: lo comparten cancelar (el comprador), la caducidad perezosa (al leer) y la periódica
 * (CP4). Vive aparte y solo importa repositories para que lo puedan usar las ofertas, los productos, las variantes, los usuarios y las ventas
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

/** Lo que pasó al cancelar en Stripe el intent de un pedido cerrado. */
export const INTENT_CLOSE = Object.freeze({ CLOSED: "closed", SUCCEEDED: "succeeded", RETRY: "retry" });

/**
 * ⭐ Cancela en Stripe el PaymentIntent de un pedido que se ha cerrado sin pagar y lo apunta (`stripeIntentClosedAt`).
 * - Si Stripe no deja porque **ya está cobrado** (el comprador pagó en el último segundo), devuelve `succeeded`: quien
 *   llama tiene que confirmarlo (pago tardío: se vende o se devuelve).
 * - Si Stripe no responde, `retry`: la caducidad periódica lo vuelve a intentar en la siguiente pasada.
 */
export async function cancelIntent(intentId) {
  const stripe = getStripe();
  if (!stripe) return INTENT_CLOSE.RETRY;
  try {
    await stripe.paymentIntents.cancel(intentId);
    await paymentRepository.markIntentClosed(intentId);
    return INTENT_CLOSE.CLOSED;
  } catch (error) {
    if (error?.code === "payment_intent_unexpected_state") {
      try {
        const intent = await stripe.paymentIntents.retrieve(intentId);
        if (intent.status === "succeeded") return INTENT_CLOSE.SUCCEEDED;
        if (intent.status === "canceled") {
          await paymentRepository.markIntentClosed(intentId);
          return INTENT_CLOSE.CLOSED;
        }
      } catch {
        // Stripe no responde: se reintenta.
      }
    }
    console.warn(`[stripe] no se ha podido cancelar el intent de un pedido cerrado (se reintentará): ${error.message}`);
    return INTENT_CLOSE.RETRY;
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
 * ⭐ Ofertas vencidas (CP4): las pendientes que el vendedor no contestó a tiempo y las aceptadas que el comprador no
 * pagó en OFFER_PAY_HOURS pasan a `expired`; las aceptadas sueltan su variante. Cada una en su transacción. Las que
 * están `used` (con un pedido en marcha) no se tocan: las cierra la caducidad de su pedido. `scope`: `{ limit,
 * variantIds, userId }` (sin él, todas: la pasada periódica; con él, la perezosa antes de leer o de usar esas variantes).
 */
export async function expireOverdueOffers(now = new Date(), scope = {}) {
  const overdue = await offerRepository.findOverdue(now, scope);
  const productIds = [];
  let expired = 0;
  for (const offer of overdue) {
    const wasAccepted = offer.status === OFFER_STATE.ACCEPTED;
    const closeReason = wasAccepted ? OFFER_CLOSE_REASON.NOT_PAID : OFFER_CLOSE_REASON.EXPIRED;
    const done = await runInTransaction(async (session) => {
      const closed = await offerRepository.transition(offer._id, [offer.status], { status: OFFER_STATE.EXPIRED, closeReason, closedAt: now }, session);
      if (closed && wasAccepted) await productVariantRepository.moveHold(offer._id, NO_HOLD, session);
      return Boolean(closed);
    });
    if (done) {
      expired++;
      if (wasAccepted) productIds.push(offer.productId);
    }
  }
  await recalculateProductsStatus(productIds);
  return expired;
}

/**
 * ⭐ Integridad: cierra las ofertas vivas que cumplen `filter` (un anuncio o una variante que dejan de estar a la
 * venta, una cuenta que ya no puede entrar…) como `rejected` con `closeReason`. Las aceptadas sueltan su variante.
 * Cada una en su transacción y condicionada a su estado: si a la vez se acepta, se paga o caduca, solo gana una.
 * Las `used` (con un pedido en marcha) no se tocan: las cierra su pedido. Devuelve cuántas.
 */
export async function closeLiveOffers(filter, closeReason, now = new Date()) {
  const productIds = [];
  let closed = 0;
  for (const offer of await offerRepository.findLiveWhere(filter)) {
    const done = await runInTransaction(async (session) => {
      const before = await offerRepository.transition(offer._id, [offer.status], { status: OFFER_STATE.REJECTED, closeReason, closedAt: now }, session);
      if (before && offer.status === OFFER_STATE.ACCEPTED) await productVariantRepository.moveHold(offer._id, NO_HOLD, session);
      return Boolean(before);
    });
    if (!done) continue;
    closed++;
    if (offer.status === OFFER_STATE.ACCEPTED) productIds.push(offer.productId);
  }
  await recalculateProductsStatus(productIds);
  return closed;
}

const count = (n, one, many) => (n === 1 ? one : `${n} ${many}`);

/**
 * ⭐ Integridad (CP8): no se borra ni se desactiva lo que alguien está pagando. Si unas variantes (`variantIds`, las
 * de un producto o una sola) o un usuario (`userId`, como comprador o como vendedor) tienen un pedido
 * `pending_payment` en plazo o una oferta aceptada sin pagar → 409 con el motivo. Antes se caduca lo vencido, para
 * no bloquear por algo que ya no cuenta. Las ofertas pendientes no bloquean: al borrar o desactivar se cierran.
 * `action`: «eliminar el producto», «desactivar la variante»…
 */
export async function assertNoLiveCommitments({ variantIds, userId }, action) {
  const now = new Date();
  if (variantIds) {
    await expireOverdueOrders({ variantIds }, now);
    await expireOverdueOffers(now, { variantIds });
  } else {
    await expireOverdueOrders({ buyerId: userId }, now);
    await expireOverdueOffers(now, { userId });
  }
  const orders = await orderRepository.countPendingWith(variantIds ? { variantIds } : { buyerId: userId, sellerId: userId }, now);
  const offers = await offerRepository.countAcceptedLive(
    now,
    variantIds ? { variantId: { $in: variantIds } } : { $or: [{ buyerId: userId }, { sellerId: userId }] },
  );
  if (!orders && !offers) return;
  const reasons = [
    orders && count(orders, "un pedido pendiente de pago", "pedidos pendientes de pago"),
    offers && count(offers, "una oferta aceptada sin pagar", "ofertas aceptadas sin pagar"),
  ].filter(Boolean);
  throw new ConflictError(`No se puede ${action}: tiene ${reasons.join(" y ")}. Espera a que se pague o caduque.`);
}

/**
 * Una variante que retiene un pedido (alguien la está pagando) o una oferta aceptada no cambia de estado a mano ni
 * se vende por otro camino: 409. Antes se caducan los pedidos vencidos que la retenían.
 */
export async function assertVariantNotHeld(variantId) {
  await expireOverdueOrders({ variantIds: [variantId] });
  await expireOverdueOffers(new Date(), { variantIds: [variantId] });
  const [variant] = await productVariantRepository.findByIdsIncludingDeleted([variantId]);
  if (variant?.status !== "reservado") return;
  if (variant.holdKind === HOLD_KIND.CHECKOUT) throw new ConflictError(ORDER_MESSAGES.VARIANT_IN_CHECKOUT);
  if (variant.holdKind === HOLD_KIND.OFFER) throw new ConflictError(ORDER_MESSAGES.VARIANT_IN_OFFER);
}
