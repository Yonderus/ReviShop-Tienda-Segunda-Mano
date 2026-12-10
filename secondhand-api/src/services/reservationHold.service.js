import { RESERVATION_CLOSE_REASON, RESERVATION_MESSAGES, RESERVATION_STATE } from "../constants/reservation.constants.js";
import { productVariantRepository } from "../repositories/productVariant.repository.js";
import { reservationRepository } from "../repositories/reservation.repository.js";
import { ConflictError } from "../utils/AppError.js";
import { assertVariantNotHeld } from "./orderHold.service.js";
import { recalculateProductsStatus } from "./productStatus.service.js";

/*
 * Lo que una reserva le hace a las variantes: retenerlas (`reservado`) al aceptarla y liberarlas al anularla, al
 * caducar o si algo deja de existir. Vive aparte y solo importa repositories (y productStatus.service) porque lo
 * necesitan los services de productos, variantes, usuarios y ventas, y si importaran reservation.service se cerraría
 * un círculo (reservas → ventas → productos → reservas).
 */

/** De qué productos son unas variantes (para recalcular su estado). */
async function productIdsOf(variantIds) {
  return (await productVariantRepository.findByIdsIncludingDeleted(variantIds)).map((variant) => variant.productId);
}

const variantIdsOf = (reservation) => reservation.items.map((item) => item.variantId);

/**
 * ⭐ Retiene todas las variantes (`disponible` → `reservado`) o ninguna. Cada una con una operación atómica; si una ya
 * no se puede, se devuelven las que se habían retenido. Devuelve `{ ok: true }` o `{ ok: false, variantId }` (la que
 * falló). Recalcula el estado de los productos.
 */
export async function holdVariants(variantIds) {
  const held = [];
  for (const variantId of variantIds) {
    if (await productVariantRepository.holdIfAvailable(variantId)) {
      held.push(variantId);
      continue;
    }
    if (held.length) await productVariantRepository.releaseHeld(held);
    await recalculateProductsStatus(await productIdsOf(held));
    return { ok: false, variantId };
  }
  await recalculateProductsStatus(await productIdsOf(variantIds));
  return { ok: true };
}

/** Las devuelve a `disponible` (solo las que sigan `reservado`) y recalcula sus productos. */
export async function releaseVariants(variantIds) {
  if (!variantIds.length) return;
  await productVariantRepository.releaseHeld(variantIds);
  await recalculateProductsStatus(await productIdsOf(variantIds));
}

/**
 * ⭐ Caducidad sin tareas programadas: las reservas vivas cuyo plazo ya pasó se marcan `expired` cuando alguien las va
 * a leer o a usar. Las pendientes, de golpe; las aceptadas, una a una y de forma atómica, porque hay que liberar sus
 * variantes (y solo debe hacerlo quien la caduque). `filter` acota cuáles.
 */
export async function expireOverdueReservations(filter, now = new Date()) {
  await reservationRepository.expirePendingOverdue(filter, now);
  for (const reservation of await reservationRepository.findAcceptedOverdue(filter, now)) {
    const expired = await reservationRepository.updateIfStatus(reservation._id, RESERVATION_STATE.ACCEPTED, {
      status: RESERVATION_STATE.EXPIRED,
      closedAt: now,
      closeReason: RESERVATION_CLOSE_REASON.EXPIRED,
    });
    if (expired) await releaseVariants(variantIdsOf(reservation));
  }
}

/**
 * Integridad: cancela las reservas vivas que cumplen `filter` (una variante o un producto que deja de estar a la venta,
 * una cuenta que ya no puede entrar…) y libera las variantes de las que estaban aceptadas. Devuelve cuántas.
 */
export async function cancelLiveReservations(filter, reason, now = new Date()) {
  let cancelled = 0;
  for (const reservation of await reservationRepository.findLive(filter)) {
    // `previous`: cómo estaba justo antes de cancelarla (si la aceptaron entre medias, también hay que liberar).
    const before = await reservationRepository.updateIfStatus(
      reservation._id,
      [RESERVATION_STATE.PENDING, RESERVATION_STATE.ACCEPTED],
      { status: RESERVATION_STATE.CANCELLED, closedAt: now, closeReason: reason },
      { previous: true },
    );
    if (!before) continue;
    cancelled++;
    if (before.status === RESERVATION_STATE.ACCEPTED) await releaseVariants(variantIdsOf(before));
  }
  return cancelled;
}

/**
 * Una variante retenida por una reserva aceptada no cambia de estado a mano ni se vende por otro camino (registrar la
 * venta por email): se marca como vendida desde la reserva o se anula. 409 si la tiene.
 */
export async function assertNoAcceptedReservation(variantId) {
  await expireOverdueReservations({ "items.variantId": variantId });
  if (await reservationRepository.findAcceptedByVariant(variantId)) throw new ConflictError(RESERVATION_MESSAGES.VARIANT_RESERVED);
  // Lo mismo si la retiene un pedido que se está pagando o una oferta aceptada (CP2).
  await assertVariantNotHeld(variantId);
}
