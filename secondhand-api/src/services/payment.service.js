import mongoose from "mongoose";
import { env } from "../config/env.js";
import { getStripe, toCents } from "../config/stripe.js";
import { OFFER_CLOSE_REASON, OFFER_STATE } from "../constants/offer.constants.js";
import { ORDER_CLOSE_REASON, ORDER_MESSAGES, ORDER_STATE } from "../constants/order.constants.js";
import { CURRENCY, PAYMENT_MESSAGES, PAYMENT_RESULT, PAYMENT_STATE } from "../constants/payment.constants.js";
import { SALE_CLOSE_REASON, SALE_CONFIRM_DAYS } from "../constants/sale.constants.js";
import { DAY_MS } from "../constants/time.constants.js";
import { offerRepository } from "../repositories/offer.repository.js";
import { orderRepository } from "../repositories/order.repository.js";
import { paymentRepository } from "../repositories/payment.repository.js";
import { productVariantRepository } from "../repositories/productVariant.repository.js";
import { saleRepository } from "../repositories/sale.repository.js";
import { BadRequestError, ConflictError, NotFoundError, ServiceUnavailableError } from "../utils/AppError.js";
import { sameId } from "../utils/ids.js";
import { runInTransaction } from "../utils/transaction.js";
import { orderService } from "./order.service.js";
import { closePendingOrder } from "./orderHold.service.js";
import { recalculateProductsStatus } from "./productStatus.service.js";

/*
 * Pagos con Stripe (pizarra ② y ④). Stripe solo cobra: el importe sale siempre del pedido guardado y los estados los
 * decide este servicio después de preguntarle a Stripe (`retrieve`), nunca lo que diga el front.
 *
 *   ② POST /payments/:orderId/intent   → PaymentIntent (uno por pedido) y su client_secret para el front
 *   ③ el front confirma la tarjeta con Stripe.js (la tarjeta nunca pasa por nuestra API)
 *   ④ POST /payments/:orderId/confirm  → se consulta a Stripe y, si está cobrado, se cierra la venta
 *      POST /payments/webhook           → lo mismo, avisado por Stripe (por si el comprador cierra la pestaña)
 */

const STRIPE_LIVE_STATES = new Set(["requires_payment_method", "requires_confirmation", "requires_action", "processing"]);
/** El artículo ya es de otro cuando llega el dinero: se aborta la transacción y se devuelve. */
class NoLongerAvailable extends Error {}

function requireStripe() {
  const stripe = getStripe();
  if (!stripe) throw new ServiceUnavailableError(PAYMENT_MESSAGES.DISABLED);
  return stripe;
}

/** Una llamada a Stripe: si falla (red, Stripe caído, petición rechazada), 503 sin enseñar detalles internos. */
async function callStripe(label, fn) {
  try {
    return await fn();
  } catch (error) {
    console.error(`[stripe] ${label}: ${error.type ?? error.name} ${error.message}`);
    throw new ServiceUnavailableError(PAYMENT_MESSAGES.STRIPE_DOWN);
  }
}

/** El pedido y su pago, si son de `actor` (null = el webhook, que no tiene sesión). Si no, 404. */
async function findOwn(orderId, actor) {
  const order = await orderRepository.findById(orderId);
  if (!order || (actor && !sameId(order.buyerId, actor.id))) throw new NotFoundError(ORDER_MESSAGES.NOT_FOUND);
  const payment = await paymentRepository.findByOrder(orderId);
  if (!payment) throw new NotFoundError(ORDER_MESSAGES.NOT_FOUND);
  return { order, payment };
}

/** ⭐ Lo que Stripe dice tiene que ser de este pedido y por este importe: si no, no se da nada por pagado. */
function assertMatches(intent, order) {
  const ok = intent.metadata?.orderId === String(order._id) && intent.amount === toCents(order.total) && intent.currency === order.currency;
  if (!ok) throw new ConflictError(PAYMENT_MESSAGES.MISMATCH);
}

/**
 * ⭐ Cobrado: en UNA transacción, idempotente (el front y el webhook pueden llegar a la vez; el segundo ve `paid`):
 * - cada variante → `vendido` solo si sigue siendo de este pedido o, si el pago llegó tarde, si sigue libre;
 * - una venta (`Sale` pending, con `orderId`) por artículo: el comprador confirma la entrega y luego se valoran;
 * - pedido y pago → `paid`; la oferta del pedido queda `used` y las demás ofertas vivas de esas variantes se cierran.
 * Si algún artículo ya es de otro, no se cambia nada y se devuelve el dinero (`refundLate`).
 */
async function settle(order, intent, now = new Date()) {
  let outcome;
  try {
    outcome = await runInTransaction(async (session) => {
      const current = await orderRepository.findById(order._id, session);
      if (current.status === ORDER_STATE.PAID) return { result: PAYMENT_RESULT.PAID, already: true };
      if (current.status === ORDER_STATE.REFUNDED) return { result: PAYMENT_RESULT.REFUNDED, already: true };

      const items = await orderRepository.findItems(order._id, session);
      for (const item of items) {
        const sold = await productVariantRepository.markSoldForOrder(item.variantId, { orderId: order._id, offerId: current.offerId }, session);
        if (!sold) throw new NoLongerAvailable();
      }
      let sales;
      try {
        sales = await saleRepository.createMany(
          items.map((item) => ({
            productId: item.productId,
            variantId: item.variantId,
            sellerId: item.sellerId,
            buyerId: item.buyerId,
            orderId: order._id,
            snapshot: item.snapshot,
            previousVariantStatus: "disponible",
            expiresAt: new Date(now.getTime() + SALE_CONFIRM_DAYS * DAY_MS),
          })),
          session,
        );
      } catch (error) {
        // Ya tenía una venta viva (registrada a mano antes de retenerla): no se puede vender dos veces.
        if (error?.code === 11000) throw new NoLongerAvailable();
        throw error;
      }
      for (const sale of sales) {
        const item = items.find((it) => sameId(it.variantId, sale.variantId));
        await orderRepository.setItemSale(item._id, sale._id, session);
      }

      const from = [ORDER_STATE.PENDING_PAYMENT, ORDER_STATE.EXPIRED, ORDER_STATE.CANCELLED];
      await orderRepository.transition(order._id, from, { status: ORDER_STATE.PAID, paidAt: now, closedAt: null, closeReason: null }, session);
      const payment = await paymentRepository.findByOrder(order._id, session);
      await paymentRepository.transition(
        payment._id,
        [PAYMENT_STATE.PENDING, PAYMENT_STATE.FAILED, PAYMENT_STATE.CANCELLED],
        { status: PAYMENT_STATE.PAID, paidAt: now, lastError: null, stripePaymentIntentId: payment.stripePaymentIntentId ?? intent.id },
        session,
      );
      if (current.offerId) {
        const offerFrom = [OFFER_STATE.ACCEPTED, OFFER_STATE.USED, OFFER_STATE.EXPIRED];
        await offerRepository.transition(current.offerId, offerFrom, { status: OFFER_STATE.USED, orderId: order._id, closedAt: now, closeReason: null }, session);
      }
      for (const item of items) {
        const close = { exceptId: current.offerId, status: OFFER_STATE.REJECTED, closeReason: OFFER_CLOSE_REASON.SOLD, now };
        await offerRepository.closeLiveForVariant(item.variantId, close, session);
      }
      return { result: PAYMENT_RESULT.PAID, items };
    });
  } catch (error) {
    if (error instanceof NoLongerAvailable) return refundLate(order, intent, now);
    throw error;
  }

  if (outcome.items) await recalculateProductsStatus(outcome.items.map((item) => item.productId));
  return outcome.result;
}

/**
 * ⭐ Pago tardío (pizarra): Stripe cobró, pero el pedido había caducado y algún artículo ya es de otro. Se devuelve el
 * dinero (idempotente en Stripe: `refund-<pedido>`) y el pedido queda `refunded` con un motivo claro. Si aún retenía
 * algo, se suelta.
 */
async function refundLate(order, intent, now) {
  const stripe = requireStripe();
  const refund = await callStripe("refund", () =>
    stripe.refunds.create({ payment_intent: intent.id, metadata: { orderId: String(order._id) } }, { idempotencyKey: `refund-${order._id}` }),
  );
  const productIds = await runInTransaction(async (session) => {
    const from = [ORDER_STATE.PENDING_PAYMENT, ORDER_STATE.EXPIRED, ORDER_STATE.CANCELLED];
    const closed = await orderRepository.transition(
      order._id,
      from,
      { status: ORDER_STATE.REFUNDED, closeReason: ORDER_CLOSE_REASON.LATE_PAYMENT_UNAVAILABLE, closedAt: now },
      session,
    );
    if (!closed) return [];
    const payment = await paymentRepository.findByOrder(order._id, session);
    await paymentRepository.transition(
      payment._id,
      [PAYMENT_STATE.PENDING, PAYMENT_STATE.FAILED, PAYMENT_STATE.CANCELLED],
      { status: PAYMENT_STATE.REFUNDED, paidAt: now, refundedAt: now, stripeRefundId: refund.id, lastError: null },
      session,
    );
    await productVariantRepository.moveHold(order._id, { status: "disponible", holdKind: null, holdRef: null, holdUntil: null }, session);
    if (closed.offerId) {
      const offerClose = { status: OFFER_STATE.EXPIRED, closeReason: OFFER_CLOSE_REASON.VARIANT_UNAVAILABLE, closedAt: now, orderId: null };
      await offerRepository.transition(closed.offerId, [OFFER_STATE.USED, OFFER_STATE.ACCEPTED], offerClose, session);
    }
    return (await orderRepository.findItems(order._id, session)).map((item) => item.productId);
  });
  await recalculateProductsStatus(productIds);
  return PAYMENT_RESULT.REFUNDED;
}

/**
 * ⭐ Reembolso del admin (CP7, pizarra ⑤): devuelve un pedido **pagado**. Idempotente de punta a punta:
 * - en Stripe, con la misma idempotency key que el pago tardío (`refund-<pedido>`): dos clics, una devolución;
 * - aquí, con cambios de estado condicionados: si ya estaba `refunded`, se devuelve tal cual (200, no error).
 * En una transacción: pedido y pago → `refunded`; las ventas aún **pendientes** se cancelan y sus artículos vuelven a
 * la venta. Las ya confirmadas se quedan (el comprador lo tenía; sus valoraciones siguen valiendo).
 * Primero Stripe y después la base de datos: si la transacción fallara, repetirlo es seguro (Stripe da la misma).
 */
async function refundPaid(orderId, now = new Date()) {
  const order = await orderRepository.findById(orderId);
  if (!order) throw new NotFoundError(ORDER_MESSAGES.NOT_FOUND);
  if (order.status === ORDER_STATE.REFUNDED) return false;
  if (order.status !== ORDER_STATE.PAID) throw new ConflictError(ORDER_MESSAGES.NOT_REFUNDABLE);
  const payment = await paymentRepository.findByOrder(order._id);
  if (!payment?.stripePaymentIntentId) throw new ConflictError(ORDER_MESSAGES.NO_INTENT_TO_REFUND);

  const stripe = requireStripe();
  const refund = await callStripe("refund", () =>
    stripe.refunds.create(
      { payment_intent: payment.stripePaymentIntentId, metadata: { orderId: String(order._id), reason: "admin_refund" } },
      { idempotencyKey: `refund-${order._id}` },
    ),
  );

  const productIds = await runInTransaction(async (session) => {
    const closed = await orderRepository.transition(
      order._id,
      [ORDER_STATE.PAID],
      { status: ORDER_STATE.REFUNDED, closeReason: ORDER_CLOSE_REASON.ADMIN_REFUND, closedAt: now },
      session,
    );
    if (!closed) return null; // otro admin lo devolvió a la vez: ya está
    await paymentRepository.transition(
      payment._id,
      [PAYMENT_STATE.PAID],
      { status: PAYMENT_STATE.REFUNDED, refundedAt: now, stripeRefundId: refund.id },
      session,
    );
    const cancelled = await saleRepository.cancelPendingOfOrder(order._id, SALE_CLOSE_REASON.ORDER_REFUNDED, now, session);
    await productVariantRepository.releaseSold(cancelled.map((sale) => sale.variantId), session);
    return cancelled.map((sale) => sale.productId);
  });
  if (productIds?.length) await recalculateProductsStatus(productIds);
  return Boolean(productIds);
}

/**
 * ⭐ Confirmar (pizarra ④), lo comparten el front y el webhook. Pregunta a Stripe y actúa según lo que dice:
 * succeeded → `settle` · processing → «en proceso» · rechazado → pago `failed` con el motivo (el pedido sigue
 * pendiente y se puede reintentar mientras no caduque) · cancelado → `cancelled`.
 */
async function confirmOrder(orderId, actor) {
  const { order, payment } = await findOwn(orderId, actor);
  if (payment.status === PAYMENT_STATE.PAID) return PAYMENT_RESULT.PAID;
  if (payment.status === PAYMENT_STATE.REFUNDED) return PAYMENT_RESULT.REFUNDED;
  if (!payment.stripePaymentIntentId) throw new ConflictError(PAYMENT_MESSAGES.NO_INTENT);

  const stripe = requireStripe();
  const intent = await callStripe("retrieve", () => stripe.paymentIntents.retrieve(payment.stripePaymentIntentId));
  assertMatches(intent, order);

  switch (intent.status) {
    case "succeeded":
      return settle(order, intent);
    case "processing":
      return PAYMENT_RESULT.PROCESSING;
    case "requires_payment_method":
      if (!intent.last_payment_error) return PAYMENT_RESULT.REQUIRES_ACTION;
      await paymentRepository.transition(payment._id, [PAYMENT_STATE.PENDING, PAYMENT_STATE.FAILED], {
        status: PAYMENT_STATE.FAILED,
        lastError: intent.last_payment_error.message ?? "La tarjeta ha sido rechazada",
      });
      return PAYMENT_RESULT.FAILED;
    case "canceled":
      await paymentRepository.transition(payment._id, [PAYMENT_STATE.PENDING, PAYMENT_STATE.FAILED], { status: PAYMENT_STATE.CANCELLED });
      return PAYMENT_RESULT.FAILED;
    default:
      return PAYMENT_RESULT.REQUIRES_ACTION;
  }
}

export const paymentService = {
  /** Para el front: si se puede pagar y la clave publicable (es pública: la usa Stripe.js en el navegador). */
  config() {
    return { enabled: env.stripeEnabled, publishableKey: env.stripeEnabled ? env.STRIPE_PUBLISHABLE_KEY : null, currency: CURRENCY };
  },

  /**
   * ⭐ El PaymentIntent del pedido (pizarra ②). Uno por pedido: si ya existe se reutiliza; si no, se crea con el
   * importe del pedido en céntimos y la idempotency key de Stripe `order-<id>` (un doble clic no crea dos). Solo el
   * comprador, con el pedido `pending_payment` y en plazo. Nunca se guarda ni se loguea el client_secret.
   */
  async createIntent(orderId, actor) {
    const stripe = requireStripe();
    const now = new Date();
    let { order, payment } = await findOwn(orderId, actor);
    if (order.status === ORDER_STATE.PENDING_PAYMENT && order.expiresAt <= now) {
      await closePendingOrder(order._id, { status: ORDER_STATE.EXPIRED, closeReason: ORDER_CLOSE_REASON.EXPIRED, now });
      throw new ConflictError(PAYMENT_MESSAGES.EXPIRED);
    }
    if (order.status !== ORDER_STATE.PENDING_PAYMENT) throw new ConflictError(PAYMENT_MESSAGES.NOT_PAYABLE);

    let intent;
    if (payment.stripePaymentIntentId) {
      intent = await callStripe("retrieve", () => stripe.paymentIntents.retrieve(payment.stripePaymentIntentId));
    } else {
      intent = await callStripe("create", () =>
        stripe.paymentIntents.create(
          {
            amount: toCents(order.total),
            currency: order.currency,
            description: `Revishop ${order.number}`,
            metadata: { orderId: String(order._id), orderNumber: order.number, buyerId: String(order.buyerId) },
            // Solo pagos que se resuelven en la propia página (tarjeta): sin redirecciones a otras webs.
            automatic_payment_methods: { enabled: true, allow_redirects: "never" },
          },
          { idempotencyKey: payment.idempotencyKey },
        ),
      );
      // Dos clics a la vez: el primero que guarda se queda; el otro usa el suyo.
      if (!(await paymentRepository.setIntentIfMissing(payment._id, intent.id))) {
        payment = await paymentRepository.findByOrder(order._id);
        if (payment.stripePaymentIntentId !== intent.id) {
          intent = await callStripe("retrieve", () => stripe.paymentIntents.retrieve(payment.stripePaymentIntentId));
        }
      }
    }
    assertMatches(intent, order);
    if (intent.status === "canceled") throw new ConflictError(PAYMENT_MESSAGES.INTENT_CANCELED);

    return {
      orderId: order._id,
      status: intent.status,
      // Si ya está cobrado no hace falta: el front llama a confirm.
      clientSecret: STRIPE_LIVE_STATES.has(intent.status) ? intent.client_secret : null,
      amount: order.total,
      currency: order.currency,
      expiresAt: order.expiresAt,
      secondsLeft: Math.max(0, Math.ceil((order.expiresAt - now) / 1000)),
    };
  },

  /**
   * Sin sesión, para la caducidad periódica: un pedido cerrado cuyo intent resultó estar cobrado se confirma como
   * cualquier otro (pago tardío: se vende si sigue libre o se devuelve el dinero).
   */
  reconcile(orderId) {
    return confirmOrder(orderId, null);
  },

  /** ④ Lo que pide el front después de Stripe.js. `{ result, order }`; `processing` va con 202. */
  async confirm(orderId, actor) {
    const result = await confirmOrder(orderId, actor);
    return { result, order: await orderService.findById(orderId, actor) };
  },

  /** Panel: «Reembolsar» un pedido pagado (solo admin; idempotente). Devuelve el pedido como queda. */
  async refund(orderId, actor) {
    await refundPaid(orderId);
    return orderService.findById(orderId, actor);
  },

  /**
   * Webhook de Stripe: comprueba la firma con el cuerpo **tal cual llegó** y, en los eventos de un PaymentIntent,
   * llama a la misma confirmación que el front (idempotente). Lo que no es de un pedido nuestro se ignora (200).
   */
  async handleWebhook(rawBody, signature) {
    const stripe = getStripe();
    if (!stripe || !env.STRIPE_WEBHOOK_SECRET) throw new ServiceUnavailableError(PAYMENT_MESSAGES.WEBHOOK_DISABLED);
    let event;
    try {
      event = stripe.webhooks.constructEvent(rawBody, signature ?? "", env.STRIPE_WEBHOOK_SECRET);
    } catch {
      throw new BadRequestError(PAYMENT_MESSAGES.BAD_SIGNATURE);
    }
    const handled = ["payment_intent.succeeded", "payment_intent.payment_failed", "payment_intent.processing", "payment_intent.canceled"];
    const orderId = event.data?.object?.metadata?.orderId;
    if (!handled.includes(event.type) || !mongoose.isValidObjectId(orderId)) return { received: true, ignored: true };
    try {
      return { received: true, result: await confirmOrder(orderId, null) };
    } catch (error) {
      // Un pedido que no existe o que no casa con el intent: no se reintenta (200). El resto (Stripe o la BD caídos),
      // 5xx para que Stripe lo vuelva a mandar.
      if (error instanceof NotFoundError || error instanceof ConflictError) {
        return { received: true, ignored: true };
      }
      throw error;
    }
  },
};
