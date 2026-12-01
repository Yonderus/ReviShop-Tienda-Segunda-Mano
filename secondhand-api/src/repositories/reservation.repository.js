import { LIVE_RESERVATION_STATES, RESERVATION_CLOSE_REASON, RESERVATION_STATE } from "../constants/reservation.constants.js";
import { AVATAR_MATCH } from "../models/profile.model.js";
import { Reservation } from "../models/reservation.model.js";

const WITH_DELETED = { withDeleted: true };
/** Cada parte con lo justo para saber si su cuenta sigue en pie (y su avatar). Nunca el email. */
const party = (path) => ({
  path,
  select: "name slug isActive status deletedAt",
  options: WITH_DELETED,
  populate: { path: "profile", select: "userId", populate: { path: "avatar", select: "url", match: AVATAR_MATCH } },
});
const PARTIES_POPULATE = [party("buyerId"), party("sellerId")];

const LIVE = { status: { $in: [...LIVE_RESERVATION_STATES] } };

export const reservationRepository = {
  create(doc) {
    return Reservation.create(doc);
  },

  /** Deshacer las recién creadas (si otra de la misma petición choca con el índice único). */
  deleteByIds(ids) {
    return Reservation.deleteMany({ _id: { $in: ids } });
  },

  findRawById(id) {
    return Reservation.findById(id).lean();
  },

  findDetailById(id) {
    return Reservation.findById(id).populate(PARTIES_POPULATE).lean();
  },

  /** Las de un usuario desde un lado (`field` = "buyerId" o "sellerId"), las más recientes primero. */
  async findPageFor(field, userId, { status, skip, limit }) {
    const filter = { [field]: userId, ...(status && { status }) };
    const [items, total] = await Promise.all([
      Reservation.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).populate(PARTIES_POPULATE).lean(),
      Reservation.countDocuments(filter),
    ]);
    return { items, total };
  },

  /** ¿Este comprador ya tiene pedida (viva) alguna de estas variantes? */
  findLiveByBuyerAndVariants(buyerId, variantIds) {
    return Reservation.findOne({ buyerId, "items.variantId": { $in: variantIds }, ...LIVE }).lean();
  },

  /** La reserva aceptada que retiene una variante, si la hay. */
  findAcceptedByVariant(variantId) {
    return Reservation.findOne({ "items.variantId": variantId, status: RESERVATION_STATE.ACCEPTED }).lean();
  },

  /** Las vivas que cumplen `filter` (para cancelarlas por integridad). */
  findLive(filter) {
    return Reservation.find({ ...filter, ...LIVE }).lean();
  },

  /**
   * ⭐ Cambia una reserva solo si sigue en `from` (y, con `notExpired`, sin caducar), en una sola operación: si el
   * comprador cancela mientras el vendedor acepta, solo gana uno. Devuelve la reserva (ya cambiada) o null. Con
   * `previous: true` devuelve cómo estaba ANTES: para saber si de verdad estaba aceptada (y hay que liberar sus
   * variantes) aunque haya cambiado entre la lectura y la escritura.
   */
  updateIfStatus(id, from, changes, { now, notExpired = false, previous = false } = {}) {
    const filter = { _id: id, status: { $in: [].concat(from) }, ...(notExpired && { expiresAt: { $gt: now } }) };
    return Reservation.findOneAndUpdate(filter, changes, { new: !previous }).lean();
  },

  /** Varias, con sus partes (para devolver las que se acaban de crear). */
  findDetailsByIds(ids) {
    return Reservation.find({ _id: { $in: ids } }).sort({ createdAt: -1, _id: -1 }).populate(PARTIES_POPULATE).lean();
  },

  /** Al aceptar una: las demás solicitudes pendientes con alguna de sus variantes se rechazan. */
  async rejectOthersWithVariants(exceptId, variantIds, now) {
    const { modifiedCount } = await Reservation.updateMany(
      { _id: { $ne: exceptId }, "items.variantId": { $in: variantIds }, status: RESERVATION_STATE.PENDING },
      { status: RESERVATION_STATE.REJECTED, closedAt: now, closeReason: RESERVATION_CLOSE_REASON.RESERVED_FOR_OTHER },
    );
    return modifiedCount;
  },

  /** Caducidad perezosa de las pendientes (no retienen nada: basta con marcarlas). */
  expirePendingOverdue(filter, now) {
    return Reservation.updateMany(
      { ...filter, status: RESERVATION_STATE.PENDING, expiresAt: { $lte: now } },
      { status: RESERVATION_STATE.EXPIRED, closedAt: now, closeReason: RESERVATION_CLOSE_REASON.EXPIRED },
    );
  },

  /** Las aceptadas caducadas: hay que liberar sus variantes, una a una (ver reservationHold.service). */
  findAcceptedOverdue(filter, now) {
    return Reservation.find({ ...filter, status: RESERVATION_STATE.ACCEPTED, expiresAt: { $lte: now } }).lean();
  },

  /** Lo que el vendedor tiene por hacer (el aviso del menú). */
  countForSeller(sellerId, status, now) {
    return Reservation.countDocuments({ sellerId, status, expiresAt: { $gt: now } });
  },
};
