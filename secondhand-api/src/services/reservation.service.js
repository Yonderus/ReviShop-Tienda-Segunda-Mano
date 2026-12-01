import {
  RESERVATION_ACCEPTED_DAYS,
  RESERVATION_CLOSE_REASON,
  RESERVATION_CLOSE_REASON_LABELS,
  RESERVATION_MESSAGES,
  RESERVATION_RESPONSE_HOURS,
  RESERVATION_ROLE,
  RESERVATION_STATE,
} from "../constants/reservation.constants.js";
import { reservationRepository } from "../repositories/reservation.repository.js";
import { userRepository } from "../repositories/user.repository.js";
import { isAdmin } from "../utils/access.js";
import { ConflictError, ForbiddenError, NotFoundError } from "../utils/AppError.js";
import { paginationOf, skipFor } from "../utils/pagination.js";
import { publicAuthor } from "../utils/publicAuthor.js";
import { expireOverdueReservations, holdVariants, releaseVariants } from "./reservationHold.service.js";
import { saleService } from "./sale.service.js";
import { userService } from "./user.service.js";

/*
 * Reservas: lo que un comprador pide a un vendedor desde el carrito.
 *
 *   carrito ──checkout──▶ pending ──accept──▶ accepted ──complete──▶ completed (+ ventas de V1, que confirma el comprador)
 *                          │  └─reject / 48 h─▶ rejected / expired     │  └─cancel / 7 días─▶ cancelled / expired
 *                          └─cancel (comprador)─▶ cancelled             (las variantes vuelven a disponible)
 *
 * Pedirla no bloquea nada. Aceptarla retiene sus variantes (`reservado`) de forma atómica y rechaza las demás
 * solicitudes de esas variantes.
 */

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const sameId = (a, b) => String(a?._id ?? a) === String(b?._id ?? b);
const variantIdsOf = (reservation) => reservation.items.map((item) => item.variantId);

/** Una de las partes: nombre, enlace y foto si su cuenta sigue en pie; si no, «Usuario de Revishop». Nunca el email. */
function partyView(user) {
  const { name, slug } = publicAuthor(user);
  return { _id: user?._id ?? null, name, slug, avatarUrl: slug ? (user.profile?.avatar?.url ?? null) : null };
}

/**
 * ⭐ Una reserva vista por una de sus partes, con lo que puede hacer (`can`): así el front no repite las reglas.
 * - comprador: cancelar mientras esté viva (pendiente o aceptada);
 * - vendedor: aceptar o rechazar la pendiente; marcar como vendida o anular la aceptada.
 */
function toView(reservation, actor, now) {
  const role = sameId(reservation.sellerId, actor.id) ? RESERVATION_ROLE.SELLER : RESERVATION_ROLE.BUYER;
  const inTime = reservation.expiresAt > now;
  const pending = reservation.status === RESERVATION_STATE.PENDING && inTime;
  const accepted = reservation.status === RESERVATION_STATE.ACCEPTED && inTime;
  const seller = role === RESERVATION_ROLE.SELLER;
  return {
    _id: reservation._id,
    status: reservation.status,
    role,
    buyer: partyView(reservation.buyerId),
    seller: partyView(reservation.sellerId),
    items: reservation.items.map(({ variantId, productId, quantity, unitPrice, snapshot }) => ({ variantId, productId, quantity, unitPrice, ...snapshot })),
    total: reservation.total,
    totalItems: reservation.totalItems,
    message: reservation.message,
    createdAt: reservation.createdAt,
    expiresAt: reservation.expiresAt,
    respondedAt: reservation.respondedAt,
    completedAt: reservation.completedAt,
    closedAt: reservation.closedAt,
    closeReason: reservation.closeReason,
    closeReasonText: reservation.closeReason ? RESERVATION_CLOSE_REASON_LABELS[reservation.closeReason] : null,
    saleIds: reservation.saleIds,
    can: {
      accept: seller && pending,
      reject: seller && pending,
      complete: seller && accepted,
      cancel: seller ? accepted : pending || accepted,
    },
  };
}

/**
 * Una reserva solo la ven sus dos partes (y un admin). Al resto, 404 y no 403: ni siquiera se dice que existe. Antes,
 * se caduca si ya ha pasado su plazo.
 */
async function findFor(id, actor, now) {
  await expireOverdueReservations({ _id: id }, now);
  const reservation = await reservationRepository.findRawById(id);
  const isParty = reservation && (sameId(reservation.sellerId, actor.id) || sameId(reservation.buyerId, actor.id));
  if (!reservation || (!isParty && !isAdmin(actor))) throw new NotFoundError(RESERVATION_MESSAGES.NOT_FOUND);
  return reservation;
}

async function detailView(id, actor, now) {
  return toView(await reservationRepository.findDetailById(id), actor, now);
}

const titleOf = (reservation, variantId) => reservation.items.find((item) => sameId(item.variantId, variantId))?.snapshot.title ?? "Un artículo";

export const reservationService = {
  /**
   * ⭐ Desde el carrito (lo llama `cartService.checkout` con los artículos ya recalculados y disponibles): una reserva
   * `pending` por vendedor, con el precio y la foto de ahora y RESERVATION_RESPONSE_HOURS para contestar. No toca las
   * variantes. Si el comprador ya tiene pedida (viva) alguna de ellas, 409.
   */
  async createFromCart(buyer, cartItems, message = null, now = new Date()) {
    const variantIds = cartItems.map((item) => item.variantId);
    const existing = await reservationRepository.findLiveByBuyerAndVariants(buyer.id, variantIds);
    if (existing) {
      const repeated = cartItems.find((item) => existing.items.some((it) => sameId(it.variantId, item.variantId)));
      throw new ConflictError(RESERVATION_MESSAGES.ALREADY_REQUESTED.replace("{title}", repeated?.product.title ?? ""));
    }

    const bySeller = new Map();
    for (const item of cartItems) {
      const key = item.seller._id;
      if (!bySeller.has(key)) bySeller.set(key, []);
      bySeller.get(key).push(item);
    }
    const docs = [...bySeller].map(([sellerId, items]) => ({
      buyerId: buyer.id,
      sellerId,
      items: items.map((item) => ({
        variantId: item.variantId,
        productId: item.productId,
        quantity: item.countedQuantity,
        unitPrice: item.currentPrice,
        snapshot: { title: item.product.title, slug: item.product.slug, variantLabel: item.variant.label, imageUrl: item.imageUrl },
      })),
      total: Math.round(items.reduce((sum, item) => sum + item.subtotal, 0) * 100) / 100,
      totalItems: items.reduce((sum, item) => sum + item.countedQuantity, 0),
      message: message || null,
      expiresAt: new Date(now.getTime() + RESERVATION_RESPONSE_HOURS * HOUR_MS),
    }));
    // Una a una: si alguna choca con el índice único (otra petición igual se ha adelantado), se borran las que esta
    // ya había creado y 409. Todo o nada, sin transacciones.
    const created = [];
    try {
      for (const doc of docs) created.push(await reservationRepository.create(doc));
    } catch (error) {
      if (created.length) await reservationRepository.deleteByIds(created.map((reservation) => reservation._id));
      if (error?.code !== 11000) throw error;
      const repeatedId = error.keyValue?.["items.variantId"];
      const repeated = cartItems.find((item) => sameId(item.variantId, repeatedId));
      throw new ConflictError(RESERVATION_MESSAGES.ALREADY_REQUESTED.replace("{title}", repeated?.product.title ?? "ese artículo"));
    }
    const details = await reservationRepository.findDetailsByIds(created.map((reservation) => reservation._id));
    return details.map((reservation) => toView(reservation, buyer, now));
  },

  /** Mis reservas pedidas (`as=buyer`) o recibidas (`as=seller`), paginadas. */
  async listMine(actor, { as, status, page, limit }) {
    const now = new Date();
    const field = as === RESERVATION_ROLE.SELLER ? "sellerId" : "buyerId";
    await expireOverdueReservations({ [field]: actor.id }, now);
    const { items, total } = await reservationRepository.findPageFor(field, actor.id, { status, skip: skipFor(page, limit), limit });
    return { items: items.map((reservation) => toView(reservation, actor, now)), pagination: paginationOf(total, page, limit) };
  },

  /**
   * ⭐ El vendedor acepta: retiene todas las variantes (`reservado`) o ninguna; la reserva dura RESERVATION_ACCEPTED_DAYS
   * y las demás solicitudes pendientes de esas variantes se rechazan («Se ha reservado para otra persona»).
   * - 409 si ya no está pendiente, si algún artículo ya no está disponible (no se cambia nada) o si la cuenta del
   *   comprador ya no está activa (entonces la reserva se cancela).
   */
  async accept(id, actor) {
    const now = new Date();
    const reservation = await findFor(id, actor, now);
    if (!sameId(reservation.sellerId, actor.id)) throw new ForbiddenError(RESERVATION_MESSAGES.ONLY_SELLER);
    if (reservation.status !== RESERVATION_STATE.PENDING) throw new ConflictError(RESERVATION_MESSAGES.NOT_PENDING);

    try {
      await userService.assertCanLogIn(await userRepository.findRawById(reservation.buyerId));
    } catch {
      await reservationRepository.updateIfStatus(id, RESERVATION_STATE.PENDING, {
        status: RESERVATION_STATE.CANCELLED,
        closedAt: now,
        closeReason: RESERVATION_CLOSE_REASON.USER_UNAVAILABLE,
      });
      throw new ConflictError(RESERVATION_MESSAGES.BUYER_GONE);
    }

    const variantIds = variantIdsOf(reservation);
    const held = await holdVariants(variantIds);
    if (!held.ok) throw new ConflictError(RESERVATION_MESSAGES.VARIANT_GONE.replace("{title}", titleOf(reservation, held.variantId)));

    const accepted = await reservationRepository.updateIfStatus(
      id,
      RESERVATION_STATE.PENDING,
      { status: RESERVATION_STATE.ACCEPTED, respondedAt: now, expiresAt: new Date(now.getTime() + RESERVATION_ACCEPTED_DAYS * DAY_MS) },
      { now, notExpired: true },
    );
    if (!accepted) {
      // El comprador la canceló (o caducó) mientras tanto: se devuelven las variantes.
      await releaseVariants(variantIds);
      throw new ConflictError(RESERVATION_MESSAGES.NOT_PENDING);
    }
    await reservationRepository.rejectOthersWithVariants(id, variantIds, now);
    return detailView(id, actor, now);
  },

  /** El vendedor dice que no (solo si está pendiente). No toca las variantes: no estaban retenidas. */
  async reject(id, actor) {
    const now = new Date();
    const reservation = await findFor(id, actor, now);
    if (!sameId(reservation.sellerId, actor.id)) throw new ForbiddenError(RESERVATION_MESSAGES.ONLY_SELLER);
    const rejected = await reservationRepository.updateIfStatus(
      id,
      RESERVATION_STATE.PENDING,
      { status: RESERVATION_STATE.REJECTED, respondedAt: now, closedAt: now, closeReason: RESERVATION_CLOSE_REASON.SELLER_REJECTED },
      { now, notExpired: true },
    );
    if (!rejected) throw new ConflictError(RESERVATION_MESSAGES.NOT_PENDING);
    return detailView(id, actor, now);
  },

  /**
   * Cancelar: el comprador, mientras esté viva; el vendedor, solo la aceptada («anular»: el comprador no aparece). Si
   * estaba aceptada, sus variantes vuelven a `disponible`.
   */
  async cancel(id, actor) {
    const now = new Date();
    const reservation = await findFor(id, actor, now);
    const isSeller = sameId(reservation.sellerId, actor.id);
    if (!isSeller && !sameId(reservation.buyerId, actor.id)) throw new ForbiddenError(RESERVATION_MESSAGES.ONLY_BUYER);
    const from = isSeller ? [RESERVATION_STATE.ACCEPTED] : [RESERVATION_STATE.PENDING, RESERVATION_STATE.ACCEPTED];
    const reason = isSeller ? RESERVATION_CLOSE_REASON.SELLER_CANCELLED : RESERVATION_CLOSE_REASON.BUYER_CANCELLED;

    const before = await reservationRepository.updateIfStatus(
      id,
      from,
      { status: RESERVATION_STATE.CANCELLED, closedAt: now, closeReason: reason },
      { now, notExpired: true, previous: true },
    );
    if (!before) throw new ConflictError(isSeller ? RESERVATION_MESSAGES.NOT_ACCEPTED : RESERVATION_MESSAGES.NOT_LIVE);
    if (before.status === RESERVATION_STATE.ACCEPTED) await releaseVariants(variantIdsOf(before));
    return detailView(id, actor, now);
  },

  /**
   * ⭐ «Marcar como vendida» (el vendedor, en una aceptada): una venta de V1 por artículo para ese comprador, que la
   * confirmará en Mi actividad (y después se podrán valorar). Todo o nada: si una falla, se deshacen las creadas y la
   * reserva vuelve a `accepted`.
   */
  async complete(id, actor) {
    const now = new Date();
    const reservation = await findFor(id, actor, now);
    if (!sameId(reservation.sellerId, actor.id)) throw new ForbiddenError(RESERVATION_MESSAGES.ONLY_SELLER);
    // Primero se cierra (así nadie la cancela mientras se crean las ventas).
    const claimed = await reservationRepository.updateIfStatus(
      id,
      RESERVATION_STATE.ACCEPTED,
      { status: RESERVATION_STATE.COMPLETED, completedAt: now },
      { now, notExpired: true },
    );
    if (!claimed) throw new ConflictError(RESERVATION_MESSAGES.NOT_ACCEPTED);

    const sales = [];
    try {
      for (const item of reservation.items) {
        sales.push(await saleService.registerForBuyer({ variantId: item.variantId, buyerId: reservation.buyerId }, actor));
      }
    } catch (error) {
      for (const sale of sales) await saleService.undoRegistered(sale, "reservado");
      await reservationRepository.updateIfStatus(id, RESERVATION_STATE.COMPLETED, { status: RESERVATION_STATE.ACCEPTED, completedAt: null });
      throw error;
    }
    await reservationRepository.updateIfStatus(id, RESERVATION_STATE.COMPLETED, { saleIds: sales.map((sale) => sale._id) });
    return detailView(id, actor, now);
  },
};
