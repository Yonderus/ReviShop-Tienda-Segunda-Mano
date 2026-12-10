import { PAYMENT_STATE } from "../constants/payment.constants.js";
import { Payment } from "../models/payment.model.js";

/*
 * Pagos (uno por pedido). Como en los pedidos, los cambios de estado son condicionados al estado de partida: el
 * front y el webhook pueden confirmar el mismo pago a la vez y solo uno lo hace.
 */
export const paymentRepository = {
  async create(data, session = null) {
    const [payment] = await Payment.create([data], { session });
    return payment.toObject();
  },

  findByOrder(orderId, session = null) {
    return Payment.findOne({ orderId }).session(session).lean();
  },

  findByIntentId(stripePaymentIntentId) {
    return Payment.findOne({ stripePaymentIntentId }).lean();
  },

  /** Guarda el PaymentIntent solo si aún no tiene uno: con dos clics a la vez, el segundo se queda con el primero. */
  setIntentIfMissing(id, stripePaymentIntentId) {
    return Payment.findOneAndUpdate({ _id: id, stripePaymentIntentId: null }, { $set: { stripePaymentIntentId } }, { new: true }).lean();
  },

  /** Cambia el estado solo si sigue en uno de `from`. null si otro ya lo cambió. */
  transition(id, from, set, session = null) {
    return Payment.findOneAndUpdate({ _id: id, status: { $in: from } }, { $set: set }, { new: true, session }).lean();
  },

  /** Datos que no son el estado (el último error de Stripe…). */
  update(id, set, session = null) {
    return Payment.findOneAndUpdate({ _id: id }, { $set: set }, { new: true, session }).lean();
  },

  /** Pagos cancelados cuyo intent aún no se ha podido cancelar en Stripe (los más antiguos primero). */
  findIntentsToClose(limit = 50) {
    return Payment.find({ status: PAYMENT_STATE.CANCELLED, stripePaymentIntentId: { $type: "string" }, stripeIntentClosedAt: null })
      .sort({ updatedAt: 1 })
      .limit(limit)
      .lean();
  },

  markIntentClosed(stripePaymentIntentId, now = new Date()) {
    return Payment.updateOne({ stripePaymentIntentId, stripeIntentClosedAt: null }, { $set: { stripeIntentClosedAt: now } });
  },

  async findPage(filter, { skip, limit }) {
    const [items, total] = await Promise.all([
      Payment.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).select("-idempotencyKey").lean(),
      Payment.countDocuments(filter),
    ]);
    return { items, total };
  },
};
