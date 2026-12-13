import { LIVE_OFFER_STATES, OFFER_STATE } from "../constants/offer.constants.js";
import { Offer } from "../models/offer.model.js";

const PARTY_FIELDS = "name slug isActive status deletedAt";
const WITH_DELETED = { withDeleted: true };
const PARTIES_POPULATE = [
  { path: "sellerId", select: PARTY_FIELDS, options: WITH_DELETED },
  { path: "buyerId", select: PARTY_FIELDS, options: WITH_DELETED },
];
const LIVE = { status: { $in: [...LIVE_OFFER_STATES] } };

/*
 * Ofertas. El índice único parcial (comprador + variante, vivas) es la última defensa contra el doble clic; los
 * cambios de estado, condicionados al de partida.
 */
export const offerRepository = {
  async create(data, session = null) {
    const [offer] = await Offer.create([data], { session });
    return offer.toObject();
  },

  findById(id, session = null) {
    return Offer.findById(id).session(session).lean();
  },

  findDetailById(id) {
    return Offer.findById(id).populate(PARTIES_POPULATE).lean();
  },

  /** La viva (pendiente o aceptada) de un comprador para una variante, si la hay. */
  findLive(buyerId, variantId) {
    return Offer.findOne({ buyerId, variantId, ...LIVE }).lean();
  },

  /** Las de un usuario desde un lado (`field` = "buyerId" o "sellerId"), paginadas. */
  async findPageFor(field, userId, { status, skip, limit }) {
    const filter = { [field]: userId, ...(status && { status }) };
    const [items, total] = await Promise.all([
      Offer.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate(PARTIES_POPULATE).lean(),
      Offer.countDocuments(filter),
    ]);
    return { items, total };
  },

  /** Las vivas que cumplen `filter` (integridad: un anuncio que se retira, una cuenta que ya no puede entrar…). */
  /** Panel (CP7): ofertas aceptadas que aún esperan el pago. */
  countAcceptedLive(now = new Date()) {
    return Offer.countDocuments({ status: OFFER_STATE.ACCEPTED, expiresAt: { $gt: now } });
  },

  findLiveWhere(filter) {
    return Offer.find({ ...filter, ...LIVE }).lean();
  },

  /** Cuántas vivas y aún en plazo tiene un usuario en un estado, desde un lado (el aviso del menú). */
  countLiveFor(field, userId, status, now = new Date()) {
    return Offer.countDocuments({ [field]: userId, status, expiresAt: { $gt: now } });
  },

  /** Cambia el estado solo si sigue en uno de `from`. null si otro ya la cambió. */
  transition(id, from, set, session = null) {
    return Offer.findOneAndUpdate({ _id: id, status: { $in: from } }, { $set: set }, { new: true, session }).lean();
  },

  /** Cierra las ofertas vivas de una variante (menos `exceptId`): se aceptó otra o se vendió. */
  closeLiveForVariant(variantId, { exceptId = null, status, closeReason, now }, session = null) {
    const filter = { variantId, ...LIVE, ...(exceptId && { _id: { $ne: exceptId } }) };
    return Offer.updateMany(filter, { $set: { status, closeReason, closedAt: now } }, { session });
  },

  /**
   * Las vencidas (pendientes sin respuesta o aceptadas sin pagar): todas (caducidad periódica, CP4), las de unas
   * variantes o las de un usuario, como comprador o vendedor (caducidad perezosa, CP5).
   */
  findOverdue(now, { limit = 50, variantIds, userId } = {}) {
    const filter = { ...LIVE, expiresAt: { $lt: now } };
    if (variantIds) filter.variantId = { $in: variantIds };
    if (userId) filter.$or = [{ buyerId: userId }, { sellerId: userId }];
    return Offer.find(filter).sort({ expiresAt: 1 }).limit(limit).lean();
  },

  /** ¿Alguna de estas variantes tiene una oferta aceptada? (integridad: no se borra lo que alguien va a pagar). */
  existsAcceptedForVariants(variantIds) {
    return Offer.exists({ variantId: { $in: variantIds }, status: OFFER_STATE.ACCEPTED });
  },
};
