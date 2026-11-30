import type { BadgeTone } from '../../../shared/ui/badge.component';
import type { Pagination } from '../../shop/models/shop.model';

/*
 * Una reserva tal como la devuelve la API (`/api/reservations`): vista por una de sus partes (`role`) y con lo que
 * puede hacer (`can`). Las reglas (quién acepta, quién cancela, plazos) las decide la API.
 */

export const RESERVATION_STATES = ['pending', 'accepted', 'rejected', 'cancelled', 'completed', 'expired'] as const;
export type ReservationState = (typeof RESERVATION_STATES)[number];
export type ReservationRole = 'buyer' | 'seller';

/** Pestañas de Reservas en Mi actividad: las que he pedido y las que me han pedido. */
export type ReservationView = 'pedidas' | 'recibidas';
export const ROLE_OF_VIEW: Record<ReservationView, ReservationRole> = { pedidas: 'buyer', recibidas: 'seller' };

export const RESERVATION_STATE_LABELS: Record<ReservationState, string> = {
  pending: 'Pendiente',
  accepted: 'Reservada',
  rejected: 'Rechazada',
  cancelled: 'Cancelada',
  completed: 'Vendida',
  expired: 'Caducada',
};

export const RESERVATION_STATE_TONES: Record<ReservationState, BadgeTone> = {
  pending: 'warning',
  accepted: 'info',
  rejected: 'neutral',
  cancelled: 'neutral',
  completed: 'success',
  expired: 'neutral',
};

/** Comprador o vendedor. Si su cuenta ya no está activa: «Usuario de Revishop», sin slug ni avatar. */
export interface ReservationParty {
  _id: string | null;
  name: string;
  slug: string | null;
  avatarUrl: string | null;
}

/** Un artículo, con la foto del anuncio de cuando se pidió. */
export interface ReservationItem {
  variantId: string;
  productId: string;
  quantity: number;
  unitPrice: number;
  title: string;
  slug: string;
  variantLabel: string | null;
  imageUrl: string | null;
}

export interface Reservation {
  _id: string;
  status: ReservationState;
  role: ReservationRole;
  buyer: ReservationParty;
  seller: ReservationParty;
  items: ReservationItem[];
  total: number;
  totalItems: number;
  message: string | null;
  createdAt: string;
  /** pending: hasta cuándo puede contestar el vendedor · accepted: hasta cuándo dura la reserva. */
  expiresAt: string;
  respondedAt: string | null;
  completedAt: string | null;
  closedAt: string | null;
  closeReason: string | null;
  /** El motivo en palabras («Se ha reservado para otra persona»). */
  closeReasonText: string | null;
  saleIds: string[];
  can: { accept: boolean; reject: boolean; complete: boolean; cancel: boolean };
}

export interface ReservationPage {
  items: Reservation[];
  pagination: Pagination;
}

/** Lo que espera algo de mí (sale arriba y resaltado). */
export const needsMe = (reservation: Reservation): boolean =>
  reservation.can.accept || reservation.can.complete || (reservation.role === 'buyer' && reservation.status === 'accepted');
