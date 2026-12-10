import { ORDER_CLOSE_REASON, ORDER_STATE } from "../constants/order.constants.js";
import { orderRepository } from "../repositories/order.repository.js";
import { paymentRepository } from "../repositories/payment.repository.js";
import { saleRepository } from "../repositories/sale.repository.js";
import { INTENT_CLOSE, cancelIntent, closePendingOrder, expireOverdueOffers } from "./orderHold.service.js";
import { paymentService } from "./payment.service.js";
import { expireOverdueReservations } from "./reservationHold.service.js";

/*
 * ⭐ Caducidad periódica (pizarra: t_reserva). La caducidad perezosa (al leer el carrito, los pedidos o antes de
 * retener) sigue igual; esto la completa para que nada se quede retenido aunque nadie entre en la web. Usa las
 * MISMAS funciones (`closePendingOrder`, `expireOverdueOffers`…): una sola forma de caducar cada cosa.
 *
 * Todo es idempotente y con cambios de estado condicionados: si dos procesos (o el perezoso y el periódico) caducan
 * lo mismo a la vez, solo uno lo consigue y el otro no hace nada.
 */

const BATCH = 50;
// Como mucho BATCH × MAX_BATCHES pedidos por pasada: el resto, en la siguiente (no bloquea la API mucho rato).
const MAX_BATCHES = 10;

/** Pedidos pendientes vencidos → expired (sueltan lo suyo y cancelan su intent). */
async function expireOrders(now) {
  let total = 0;
  for (let batch = 0; batch < MAX_BATCHES; batch++) {
    const overdue = await orderRepository.findOverdue(now, {}, BATCH);
    for (const order of overdue) {
      if (await closePendingOrder(order._id, { status: ORDER_STATE.EXPIRED, closeReason: ORDER_CLOSE_REASON.EXPIRED, now })) total++;
    }
    if (overdue.length < BATCH) break;
  }
  return total;
}

/**
 * Intents de pedidos cerrados que no se pudieron cancelar en Stripe (Stripe caído): se reintenta. Si resulta que
 * estaban cobrados (el comprador pagó en el último momento y ni el front ni el webhook lo confirmaron), se confirma
 * aquí: pago tardío.
 */
async function closeIntents() {
  const result = { closed: 0, reconciled: 0 };
  for (const payment of await paymentRepository.findIntentsToClose(BATCH)) {
    const outcome = await cancelIntent(payment.stripePaymentIntentId);
    if (outcome === INTENT_CLOSE.CLOSED) result.closed++;
    if (outcome === INTENT_CLOSE.SUCCEEDED) {
      try {
        await paymentService.reconcile(payment.orderId);
        result.reconciled++;
      } catch (error) {
        console.warn(`[caducidad] no se ha podido confirmar un pago tardío (se reintentará): ${error.message}`);
      }
    }
  }
  return result;
}

/** Una pasada completa. Devuelve cuánto ha hecho de cada cosa. */
export async function runExpirySweep(now = new Date()) {
  const orders = await expireOrders(now);
  const offers = await expireOverdueOffers(now, { limit: BATCH });
  const intents = await closeIntents();
  // Lo que ya caducaba de forma perezosa: reservas (sueltan sus variantes) y ventas sin confirmar.
  await expireOverdueReservations({}, now);
  const { modifiedCount: sales } = await saleRepository.expireOverdue({}, now);
  return { orders, offers, intentsClosed: intents.closed, latePayments: intents.reconciled, sales };
}
