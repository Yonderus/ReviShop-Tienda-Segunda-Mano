import { env } from "../config/env.js";
import { CART_MESSAGES, UNAVAILABLE_REASON_LABELS } from "../constants/cart.constants.js";
import {
  OFFER_ANSWER_DAYS,
  OFFER_CLOSE_REASON,
  OFFER_CLOSE_REASON_LABELS,
  OFFER_MESSAGES,
  OFFER_MIN_RATIO,
  OFFER_ROLE,
  OFFER_STATE,
} from "../constants/offer.constants.js";
import { DAY_MS, HOUR_MS } from "../constants/time.constants.js";
import { cartRepository } from "../repositories/cart.repository.js";
import { offerRepository } from "../repositories/offer.repository.js";
import { productRepository } from "../repositories/product.repository.js";
import { productVariantRepository } from "../repositories/productVariant.repository.js";
import { ConflictError, NotFoundError, ValidationError } from "../utils/AppError.js";
import { sameId } from "../utils/ids.js";
import { money } from "../utils/money.js";
import { paginationOf, skipFor } from "../utils/pagination.js";
import { variantLabelOf } from "../utils/productVariant.utils.js";
import { isActiveAccount, publicParty } from "../utils/publicAuthor.js";
import { runInTransaction } from "../utils/transaction.js";
import { availabilityOf, currentPriceOf } from "./cart.service.js";
import { expireOverdueOffers, expireOverdueOrders } from "./orderHold.service.js";
import { recalculateProductStatus } from "./productStatus.service.js";

/*
 * Ofertas (CP5): como en Wallapop, el comprador propone otro precio. Sustituyen a las solicitudes de reserva.
 *
 *   POST /offers ──▶ pending ──accept (vendedor)──▶ accepted ──checkout { offerId }──▶ used ──pago──▶ (venta)
 *                      │  ├─reject (vendedor) ─▶ rejected    │  └─ OFFER_PAY_HOURS sin pagar ─▶ expired
 *                      │  ├─withdraw (comprador) ─▶ withdrawn
 *                      │  └─OFFER_ANSWER_DAYS sin respuesta ─▶ expired
 *                      └─ se acepta otra o se vende ─▶ rejected
 *
 * Aceptar retiene la variante (`reservado`, holdKind offer) con la misma retención atómica que el checkout.
 */

const fill = (template, values) => Object.entries(values).reduce((text, [key, value]) => text.replace(`{${key}}`, value), template);

/** Las ofertas tal y como las ve `actor`: con la foto del anuncio de ahora (o «Anuncio eliminado») y lo que puede hacer. */
async function toViews(offers, actor, now = new Date()) {
  if (!offers.length) return [];
  const catalog = await cartRepository.findCatalogFor(offers.map((o) => ({ variantId: o.variantId, productId: o.productId, sellerId: o.sellerId._id ?? o.sellerId })));
  return offers.map((offer) => {
    const variant = catalog.variants.get(String(offer.variantId));
    const product = catalog.products.get(String(offer.productId));
    const isBuyer = sameId(offer.buyerId?._id ?? offer.buyerId, actor.id);
    const isSeller = sameId(offer.sellerId?._id ?? offer.sellerId, actor.id);
    const live = offer.expiresAt > now;
    const pending = offer.status === OFFER_STATE.PENDING && live;
    const accepted = offer.status === OFFER_STATE.ACCEPTED && live;
    const productOnShop = product && !product.deletedAt && product.isActive;
    return {
      _id: offer._id,
      status: offer.status,
      role: isBuyer ? OFFER_ROLE.BUYER : OFFER_ROLE.SELLER,
      amount: offer.amount,
      listPrice: offer.listPrice,
      // «−20 %»: lo que se rebaja respecto al precio del anuncio cuando se ofertó.
      discountPercent: offer.listPrice > 0 ? Math.round((1 - offer.amount / offer.listPrice) * 100) : 0,
      message: offer.message,
      variantId: offer.variantId,
      productId: offer.productId,
      product: { title: product?.title ?? "Anuncio eliminado", slug: productOnShop ? product.slug : null },
      variantLabel: variantLabelOf(variant),
      imageUrl: catalog.images.variant[String(offer.variantId)] ?? catalog.images.product[String(offer.productId)] ?? null,
      buyer: publicParty(offer.buyerId),
      seller: publicParty(offer.sellerId),
      createdAt: offer.createdAt,
      // pending: hasta cuándo puede contestar el vendedor · accepted: hasta cuándo puede pagar el comprador.
      expiresAt: offer.expiresAt,
      secondsLeft: pending || accepted ? Math.ceil((offer.expiresAt - now) / 1000) : 0,
      respondedAt: offer.respondedAt,
      closedAt: offer.closedAt,
      closeReason: offer.closeReason,
      closeReasonText: offer.closeReason ? OFFER_CLOSE_REASON_LABELS[offer.closeReason] : null,
      orderId: offer.orderId ?? null,
      can: {
        accept: isSeller && pending,
        reject: isSeller && pending,
        withdraw: isBuyer && pending,
        // Pagar: POST /checkout { offerId }.
        pay: isBuyer && accepted,
      },
    };
  });
}

/** La oferta, si `actor` es una de sus partes. Si no, 404 (no se dice que existe). */
async function findOwn(id, actor) {
  const offer = await offerRepository.findById(id);
  if (!offer || (!sameId(offer.buyerId, actor.id) && !sameId(offer.sellerId, actor.id))) throw new NotFoundError(OFFER_MESSAGES.NOT_FOUND);
  return offer;
}

async function viewOf(id, actor) {
  const [view] = await toViews([await offerRepository.findDetailById(id)], actor);
  return view;
}

/** Caduca la oferta si su plazo ya pasó (antes de contestarla) y dice si lo ha hecho. */
async function expiredNow(offer, now) {
  if (offer.expiresAt > now) return false;
  await expireOverdueOffers(now, { variantIds: [offer.variantId] });
  return true;
}

export const offerService = {
  /**
   * ⭐ Hacer una oferta. La variante tiene que poder comprarse (mismas reglas que el carrito: existe, activa, no es
   * tuya, vendedor en pie, `disponible`) y el importe estar entre el 50 % y el 100 % de su precio. Una sola oferta
   * viva por comprador y variante: 409 con la que ya tienes (el índice único parcial lo garantiza con doble clic).
   */
  async create(actor, { variantId, amount, message }) {
    const now = new Date();
    await expireOverdueOrders({ variantIds: [variantId] }, now);
    await expireOverdueOffers(now, { variantIds: [variantId] });

    const variant = await productVariantRepository.findById(variantId);
    const product = variant && (await productRepository.findRawById(variant.productId));
    if (!variant || !product || product.deletedAt) throw new NotFoundError(CART_MESSAGES.VARIANT_NOT_FOUND);
    const ref = { variantId: variant._id, productId: product._id, sellerId: product.sellerId };
    const catalog = await cartRepository.findCatalogFor([ref]);
    const { available, reason } = availabilityOf(
      { variant: catalog.variants.get(String(variant._id)), product: catalog.products.get(String(product._id)), seller: catalog.sellers.get(String(product.sellerId)) },
      actor,
    );
    if (!available) throw ValidationError.forField("variantId", UNAVAILABLE_REASON_LABELS[reason]);

    const listPrice = money(currentPriceOf(variant, product));
    const min = money(listPrice * OFFER_MIN_RATIO);
    if (amount < min) throw ValidationError.forField("amount", fill(OFFER_MESSAGES.TOO_LOW, { min }));
    if (amount > listPrice) throw ValidationError.forField("amount", fill(OFFER_MESSAGES.TOO_HIGH, { price: listPrice }));

    const live = await offerRepository.findLive(actor.id, variantId);
    if (live) throw new ConflictError(fill(OFFER_MESSAGES.ALREADY_LIVE, { amount: live.amount }));
    let offer;
    try {
      offer = await offerRepository.create({
        ...ref,
        buyerId: actor.id,
        amount: money(amount),
        listPrice,
        message: message?.trim() || null,
        expiresAt: new Date(now.getTime() + OFFER_ANSWER_DAYS * DAY_MS),
      });
    } catch (error) {
      if (error?.code !== 11000) throw error;
      // Doble clic: el índice único parcial deja pasar una.
      const existing = await offerRepository.findLive(actor.id, variantId);
      throw new ConflictError(fill(OFFER_MESSAGES.ALREADY_LIVE, { amount: existing?.amount ?? amount }));
    }
    return viewOf(offer._id, actor);
  },

  /** Mis ofertas, hechas (`buyer`) o recibidas (`seller`), las más recientes primero. Antes se caducan las vencidas. */
  async listMine(actor, { as, status, page, limit }) {
    await expireOverdueOffers(new Date(), { userId: actor.id });
    const field = as === OFFER_ROLE.SELLER ? "sellerId" : "buyerId";
    const { items, total } = await offerRepository.findPageFor(field, actor.id, { status, skip: skipFor(page, limit), limit });
    return { items: await toViews(items, actor), pagination: paginationOf(total, page, limit) };
  },

  async findById(id, actor) {
    const offer = await findOwn(id, actor);
    await expiredNow(offer, new Date());
    return viewOf(id, actor);
  },

  /**
   * ⭐ El vendedor acepta, en UNA transacción:
   * 1. la variante se retiene de forma atómica (`disponible` → `reservado`, holdKind offer) hasta OFFER_PAY_HOURS;
   * 2. la oferta pasa a `accepted` con ese plazo para pagar;
   * 3. las demás ofertas vivas de esa variante se rechazan («El vendedor aceptó otra oferta»).
   * 409 si ya no está pendiente, ha caducado, el artículo ya no está libre o el comprador ya no tiene cuenta activa.
   * Dos «Aceptar» a la vez (de dos ofertas de la misma variante): solo uno retiene la variante.
   */
  async accept(id, actor) {
    const now = new Date();
    const offer = await findOwn(id, actor);
    if (!sameId(offer.sellerId, actor.id)) throw new NotFoundError(OFFER_MESSAGES.NOT_FOUND);
    if (offer.status !== OFFER_STATE.PENDING) throw new ConflictError(OFFER_MESSAGES.NOT_PENDING);
    if (await expiredNow(offer, now)) throw new ConflictError(OFFER_MESSAGES.EXPIRED);
    const detail = await offerRepository.findDetailById(id);
    if (!isActiveAccount(detail.buyerId)) throw new ConflictError(OFFER_MESSAGES.BUYER_UNAVAILABLE);
    await expireOverdueOrders({ variantIds: [offer.variantId] }, now);

    const until = new Date(now.getTime() + env.OFFER_PAY_HOURS * HOUR_MS);
    await runInTransaction(async (session) => {
      const held = await productVariantRepository.holdForOffer(offer.variantId, { offerId: offer._id, until }, session);
      if (!held) throw new ConflictError(OFFER_MESSAGES.TAKEN);
      const accepted = await offerRepository.transition(
        offer._id,
        [OFFER_STATE.PENDING],
        { status: OFFER_STATE.ACCEPTED, respondedAt: now, expiresAt: until },
        session,
      );
      if (!accepted) throw new ConflictError(OFFER_MESSAGES.NOT_PENDING);
      const others = { exceptId: offer._id, status: OFFER_STATE.REJECTED, closeReason: OFFER_CLOSE_REASON.OTHER_ACCEPTED, now };
      await offerRepository.closeLiveForVariant(offer.variantId, others, session);
    });
    await recalculateProductStatus(offer.productId);
    return viewOf(id, actor);
  },

  /** El vendedor la rechaza (pendiente). */
  async reject(id, actor) {
    const offer = await findOwn(id, actor);
    if (!sameId(offer.sellerId, actor.id)) throw new NotFoundError(OFFER_MESSAGES.NOT_FOUND);
    return this.close(offer, actor, OFFER_STATE.REJECTED, OFFER_CLOSE_REASON.SELLER_REJECTED);
  },

  /** El comprador la retira (pendiente). Una aceptada ya no: se paga o caduca sola. */
  async withdraw(id, actor) {
    const offer = await findOwn(id, actor);
    if (!sameId(offer.buyerId, actor.id)) throw new NotFoundError(OFFER_MESSAGES.NOT_FOUND);
    return this.close(offer, actor, OFFER_STATE.WITHDRAWN, OFFER_CLOSE_REASON.BUYER_WITHDRAWN);
  },

  /** Cierra una pendiente (condicionado: si otro la cambió a la vez, 409). */
  async close(offer, actor, status, closeReason) {
    const now = new Date();
    if (offer.status !== OFFER_STATE.PENDING) throw new ConflictError(OFFER_MESSAGES.NOT_PENDING);
    if (await expiredNow(offer, now)) throw new ConflictError(OFFER_MESSAGES.EXPIRED);
    const closed = await offerRepository.transition(offer._id, [OFFER_STATE.PENDING], { status, closeReason, closedAt: now, respondedAt: now });
    if (!closed) throw new ConflictError(OFFER_MESSAGES.NOT_PENDING);
    return viewOf(offer._id, actor);
  },
};
