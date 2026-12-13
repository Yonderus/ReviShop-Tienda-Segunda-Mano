import type { BadgeTone } from '../../../shared/ui/badge.component';
import type { Pagination } from '../../shop/models/shop.model';

/*
 * Una oferta tal como la devuelve la API (`/api/offers`): vista por una de sus partes (`role`) y con lo que puede
 * hacer (`can`). Las reglas (importe, plazos, quién acepta) las decide la API.
 */

export const OFFER_STATES = ['pending', 'accepted', 'rejected', 'withdrawn', 'expired', 'used'] as const;
export type OfferState = (typeof OFFER_STATES)[number];
export type OfferRole = 'buyer' | 'seller';

/** Vistas de Ofertas en Mi actividad: las que he hecho y las que me han hecho. */
export type OfferView = 'enviadas' | 'recibidas';
export const ROLE_OF_OFFER_VIEW: Record<OfferView, OfferRole> = { enviadas: 'buyer', recibidas: 'seller' };

/** La oferta mínima, como fracción del precio (la API lo vuelve a comprobar). */
export const OFFER_MIN_RATIO = 0.5;
export const OFFER_MESSAGE_MAX = 500;

export const OFFER_STATE_LABELS: Record<OfferState, string> = {
  pending: 'Pendiente',
  accepted: 'Aceptada',
  rejected: 'Rechazada',
  withdrawn: 'Retirada',
  expired: 'Caducada',
  used: 'Comprada',
};

export const OFFER_STATE_TONES: Record<OfferState, BadgeTone> = {
  pending: 'warning',
  accepted: 'reserve',
  rejected: 'neutral',
  withdrawn: 'neutral',
  expired: 'neutral',
  used: 'success',
};

/** Comprador o vendedor. Si su cuenta ya no está activa: «Usuario de Revishop», sin slug ni avatar. */
export interface OfferParty {
  _id: string | null;
  name: string;
  slug: string | null;
  avatarUrl: string | null;
}

export interface Offer {
  _id: string;
  status: OfferState;
  role: OfferRole;
  amount: number;
  /** El precio del anuncio cuando se hizo la oferta. */
  listPrice: number;
  discountPercent: number;
  message: string | null;
  variantId: string;
  productId: string;
  /** `slug` null si el anuncio ya no está a la venta. */
  product: { title: string; slug: string | null };
  variantLabel: string | null;
  imageUrl: string | null;
  buyer: OfferParty;
  seller: OfferParty;
  createdAt: string;
  /** pending: hasta cuándo puede contestar el vendedor · accepted: hasta cuándo puede pagar el comprador. */
  expiresAt: string;
  secondsLeft: number;
  respondedAt: string | null;
  closedAt: string | null;
  closeReason: string | null;
  /** El motivo en palabras («El vendedor aceptó otra oferta»). */
  closeReasonText: string | null;
  /** El pedido con el que se pagó (`used`). */
  orderId: string | null;
  can: { accept: boolean; reject: boolean; withdraw: boolean; pay: boolean };
}

export interface OfferPage {
  items: Offer[];
  pagination: Pagination;
}

export interface OfferInput {
  variantId: string;
  amount: number;
  message?: string;
}

/** Lo que espera algo de mí (sale arriba y resaltado): contestarla o pagarla. */
export const offerNeedsMe = (offer: Offer): boolean => offer.can.accept || offer.can.pay;

/** La oferta mínima para un precio, redondeada hacia arriba al céntimo. */
export const minOfferFor = (price: number): number => Math.ceil(price * OFFER_MIN_RATIO * 100) / 100;
