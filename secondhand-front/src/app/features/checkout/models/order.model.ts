import type { BadgeTone } from '../../../shared/ui/badge.component';
import type { Cart } from '../../cart/models/cart.model';
import type { Pagination } from '../../shop/models/shop.model';

/*
 * Pedidos y pagos tal como los devuelve la API (`/api/checkout`, `/api/orders`, `/api/payments`). Los importes, los
 * plazos y lo que se puede hacer (`can`) los decide la API: el front solo los enseña.
 */

export const ORDER_STATES = ['pending_payment', 'paid', 'expired', 'cancelled', 'refunded'] as const;
export type OrderState = (typeof ORDER_STATES)[number];
export type PaymentState = 'pending' | 'paid' | 'failed' | 'cancelled' | 'refunded';
export type SaleState = 'pending' | 'confirmed' | 'rejected' | 'cancelled' | 'expired';

export const ORDER_STATE_LABELS: Record<OrderState, string> = {
  pending_payment: 'Pendiente de pago',
  paid: 'Pagado',
  expired: 'Caducado',
  cancelled: 'Cancelado',
  refunded: 'Reembolsado',
};

export const ORDER_STATE_TONES: Record<OrderState, BadgeTone> = {
  pending_payment: 'warning',
  paid: 'success',
  expired: 'neutral',
  cancelled: 'neutral',
  refunded: 'info',
};

export const PAYMENT_STATE_LABELS: Record<PaymentState, string> = {
  pending: 'Pendiente',
  paid: 'Cobrado con tarjeta',
  failed: 'Rechazado',
  cancelled: 'Cancelado',
  refunded: 'Devuelto',
};

/** Comprador o vendedor. Si su cuenta ya no está activa: «Usuario de Revishop», sin slug ni avatar. */
export interface OrderParty {
  _id: string | null;
  name: string;
  slug: string | null;
  avatarUrl: string | null;
}

/** Un artículo, con la foto del anuncio de cuando se compró. */
export interface OrderItem {
  _id: string;
  variantId: string;
  productId: string;
  unitPrice: number;
  quantity: number;
  title: string;
  slug: string;
  variantLabel: string | null;
  imageUrl: string | null;
  seller: OrderParty;
  /** La venta que se crea al cobrarse (para confirmar que lo has recibido y valoraros). */
  saleId: string | null;
  saleStatus: SaleState | null;
}

export interface Order {
  _id: string;
  /** «RV-2026-000123». */
  number: string;
  status: OrderState;
  role: 'buyer' | 'seller' | 'admin';
  buyer: OrderParty;
  items: OrderItem[];
  subtotal: number;
  total: number;
  currency: string;
  totalItems: number;
  offerId: string | null;
  createdAt: string;
  /** Hasta cuándo están retenidos los artículos (t_reserva). */
  expiresAt: string;
  secondsLeft: number;
  paidAt: string | null;
  closedAt: string | null;
  closeReason: string | null;
  closeReasonText: string | null;
  payment: { status: PaymentState; paidAt: string | null; lastError: string | null } | null;
  can: { pay: boolean; cancel: boolean };
}

export interface OrderPage {
  items: Order[];
  pagination: Pagination;
}

/** `POST /checkout`: el pedido y el carrito como queda (sin lo comprado). */
export interface CheckoutResult {
  order: Order;
  cart: Cart;
}

/** Lo que se compra: unos artículos del carrito, una oferta aceptada o (vacío) todo lo disponible del carrito. */
export type CheckoutRequest = { items: string[] } | { offerId: string } | Record<string, never>;

/** `GET /payments/config`: si los pagos están configurados y la clave publicable (nunca la secreta). */
export interface PaymentConfig {
  enabled: boolean;
  publishableKey: string | null;
  currency: string;
}

/** `POST /payments/:orderId/intent`: el PaymentIntent del pedido (uno por pedido, reutilizable). */
export interface PaymentIntentInfo {
  orderId: string;
  status: string;
  /** null si ya no hace falta (ya cobrado): entonces se confirma directamente. */
  clientSecret: string | null;
  amount: number;
  currency: string;
  expiresAt: string;
  secondsLeft: number;
}

export type PaymentResult = 'paid' | 'processing' | 'requires_action' | 'failed' | 'refunded';

/** `POST /payments/:orderId/confirm`. */
export interface ConfirmResult {
  result: PaymentResult;
  order: Order;
}
