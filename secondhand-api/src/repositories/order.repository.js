import { LIVE_ORDER_STATES, ORDER_NUMBER_PREFIX, ORDER_STATE } from "../constants/order.constants.js";
import { Counter } from "../models/counter.model.js";
import { Order } from "../models/order.model.js";
import { OrderItem } from "../models/orderItem.model.js";

/*
 * Pedidos y sus artículos. Todo lo que escribe acepta `session` para ir dentro de runInTransaction. Los cambios de
 * estado son condicionados (`status` de partida en el filtro): si dos peticiones intentan lo mismo a la vez, solo
 * una lo consigue y la otra recibe null.
 */

const PARTY_FIELDS = "name slug isActive status deletedAt";
const WITH_DELETED = { withDeleted: true };
const DETAIL_POPULATE = [
  {
    path: "items",
    populate: [
      { path: "sellerId", select: PARTY_FIELDS, options: WITH_DELETED },
      // El estado de la venta de cada artículo (comprobante: «Confirmar recepción»).
      { path: "saleId", select: "status" },
    ],
  },
  { path: "payment", select: "-idempotencyKey" },
  { path: "buyerId", select: PARTY_FIELDS, options: WITH_DELETED },
];

export const orderRepository = {
  /** Pedidos de un comprador esperando el pago y aún en plazo (el aviso del menú). */
  countPendingFor(buyerId, now = new Date()) {
    return Order.countDocuments({ buyerId, status: ORDER_STATE.PENDING_PAYMENT, expiresAt: { $gt: now } });
  },

  /**
   * Integridad (CP8): pedidos pendientes de pago y aún en plazo que tocan estas variantes, o de los que el usuario es
   * comprador (`buyerId`) o vendedor de algún artículo (`sellerId`).
   */
  async countPendingWith({ variantIds, buyerId, sellerId }, now = new Date()) {
    const or = [];
    if (buyerId) or.push({ buyerId });
    const items = variantIds ? { variantId: { $in: variantIds } } : sellerId ? { sellerId } : null;
    if (items) or.push({ _id: { $in: await OrderItem.distinct("orderId", { ...items, orderStatus: ORDER_STATE.PENDING_PAYMENT }) } });
    if (!or.length) return 0;
    return Order.countDocuments({ status: ORDER_STATE.PENDING_PAYMENT, expiresAt: { $gt: now }, $or: or });
  },

  /** ⭐ RV-2026-000123: el contador del año se incrementa de forma atómica (dos pedidos a la vez, dos números). */
  async nextNumber(date = new Date(), session = null) {
    const year = date.getUTCFullYear();
    const counter = await Counter.findOneAndUpdate(
      { _id: `order-${year}` },
      { $inc: { seq: 1 } },
      { upsert: true, new: true, session },
    );
    return `${ORDER_NUMBER_PREFIX}-${year}-${String(counter.seq).padStart(6, "0")}`;
  },

  async create(data, session = null) {
    const [order] = await Order.create([data], { session });
    return order.toObject();
  },

  createItems(items, session = null) {
    return OrderItem.insertMany(items, { session });
  },

  findById(id, session = null) {
    return Order.findById(id).session(session).lean();
  },

  findDetailById(id) {
    return Order.findById(id).populate(DETAIL_POPULATE).lean();
  },

  /** El pedido que creó una Idempotency-Key de este comprador (el mismo doble clic, el mismo pedido). */
  findByIdempotencyKey(buyerId, idempotencyKey) {
    return Order.findOne({ buyerId, idempotencyKey }).lean();
  },

  findItems(orderId, session = null) {
    return OrderItem.find({ orderId }).session(session).lean();
  },

  /** Los pedidos de un comprador, con sus artículos y su pago, paginados. */
  async findPageForBuyer(buyerId, { status, skip, limit }) {
    const filter = { buyerId, ...(status && { status }) };
    const [items, total] = await Promise.all([
      Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate(DETAIL_POPULATE).lean(),
      Order.countDocuments(filter),
    ]);
    return { items, total };
  },

  /** Panel: los pedidos con algún artículo de estos vendedores. */
  findIdsWithSellers(sellerIds) {
    return OrderItem.distinct("orderId", { sellerId: { $in: sellerIds } });
  },

  /**
   * ⭐ Las cifras del resumen del panel (CP7) desde `since`: los cobrados (pagados en ese tiempo y no devueltos: pedidos,
   * artículos e importe), los devueltos y los caducados (por la fecha en que se cerraron) y los pendientes aún en plazo.
   */
  async statsSince(since, now = new Date()) {
    const [paid, refunded, expired, pending] = await Promise.all([
      Order.aggregate([
        { $match: { status: ORDER_STATE.PAID, paidAt: { $gte: since } } },
        { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: "$total" }, items: { $sum: "$totalItems" } } },
      ]),
      Order.aggregate([{ $match: { status: ORDER_STATE.REFUNDED, closedAt: { $gte: since } } }, { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: "$total" } } }]),
      Order.countDocuments({ status: ORDER_STATE.EXPIRED, closedAt: { $gte: since } }),
      Order.countDocuments({ status: ORDER_STATE.PENDING_PAYMENT, expiresAt: { $gt: now } }),
    ]);
    return {
      paid: { count: paid[0]?.count ?? 0, amount: paid[0]?.amount ?? 0, items: paid[0]?.items ?? 0 },
      refunded: { count: refunded[0]?.count ?? 0, amount: refunded[0]?.amount ?? 0 },
      expired,
      pending,
    };
  },

  /** Para el panel: todos, con filtros (estado, comprador, fechas). */
  async findPage(filter, { skip, limit }) {
    const [items, total] = await Promise.all([
      Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate(DETAIL_POPULATE).lean(),
      Order.countDocuments(filter),
    ]);
    return { items, total };
  },

  /**
   * ⭐ Cambia el estado solo si el pedido sigue en uno de `from`, y copia el estado nuevo a sus artículos (el índice
   * único de variantes vivas depende de esa copia). Devuelve el pedido nuevo o null si ya no estaba en `from`.
   */
  async transition(id, from, set, session = null) {
    const order = await Order.findOneAndUpdate({ _id: id, status: { $in: from } }, { $set: set }, { new: true, session }).lean();
    if (order && set.status) await OrderItem.updateMany({ orderId: id }, { $set: { orderStatus: set.status } }, { session });
    return order;
  },

  setItemSale(itemId, saleId, session = null) {
    return OrderItem.updateOne({ _id: itemId }, { $set: { saleId } }, { session });
  },

  /**
   * Los pendientes de pago ya vencidos, los más antiguos primero: todos (la caducidad periódica, CP4), los de un
   * comprador (`buyerId`) o los que retienen alguna de `variantIds` (caducidad perezosa antes de usarlas).
   */
  async findOverdue(now, { buyerId, variantIds } = {}, limit = 50) {
    const filter = { status: ORDER_STATE.PENDING_PAYMENT, expiresAt: { $lt: now }, ...(buyerId && { buyerId }) };
    if (variantIds) {
      filter._id = { $in: await OrderItem.distinct("orderId", { variantId: { $in: variantIds }, orderStatus: ORDER_STATE.PENDING_PAYMENT }) };
    }
    return Order.find(filter).sort({ expiresAt: 1 }).limit(limit).lean();
  },

  /** ¿Es `userId` vendedor de algún artículo del pedido? */
  isSellerOf(orderId, userId) {
    return OrderItem.exists({ orderId, sellerId: userId });
  },

  /** ¿Alguna de estas variantes está en un pedido vivo? (integridad: no se borra lo que se está comprando). */
  existsLiveForVariants(variantIds) {
    return OrderItem.exists({ variantId: { $in: variantIds }, orderStatus: { $in: [...LIVE_ORDER_STATES] } });
  },

  /** ¿Tiene este usuario pedidos sin pagar, como comprador o como vendedor? (integridad al borrar cuentas). */
  async existsPendingForUser(userId) {
    const pending = { orderStatus: ORDER_STATE.PENDING_PAYMENT };
    return Boolean((await OrderItem.exists({ ...pending, buyerId: userId })) || (await OrderItem.exists({ ...pending, sellerId: userId })));
  },
};
