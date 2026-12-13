import { Injectable, inject } from '@angular/core';
import { ApiService } from '../../../core/services/api.service';
import { READ_OPTIONS } from '../../../core/services/entity-api.service';
import { Order, OrderPage, OrderState } from '../../checkout/models/order.model';

/** Los filtros del listado (también van en la URL). Comprador y vendedor: parte del nombre o del email. */
export interface AdminOrderFilters {
  status?: OrderState;
  number?: string;
  buyer?: string;
  seller?: string;
  /** AAAA-MM-DD, las dos incluidas. */
  from?: string;
  to?: string;
  page?: number;
}

/** `GET /orders/stats`: el mes en curso y ahora mismo. */
export interface OrderStats {
  since: string;
  month: { sales: number; paidOrders: number; collected: number; refunded: number; refundedOrders: number; expiredOrders: number };
  now: { pendingOrders: number; acceptedOffers: number };
  currency: string;
}

export const ADMIN_ORDERS_LIMIT = 20;

/** Solo HTTP: pedidos y pagos del panel (CP7). Todo es lectura salvo «Reembolsar». */
@Injectable({ providedIn: 'root' })
export class AdminOrdersService {
  private readonly api = inject(ApiService);

  list(filters: AdminOrderFilters, signal?: AbortSignal): Promise<OrderPage> {
    // ApiService no envía los vacíos: un filtro sin rellenar no llega a la URL.
    return this.api.get<OrderPage>('/orders', { ...READ_OPTIONS, params: { ...filters, limit: ADMIN_ORDERS_LIMIT }, signal });
  }

  get(id: string, signal?: AbortSignal): Promise<Order> {
    return this.api.get<Order>(`/orders/${id}`, { ...READ_OPTIONS, signal });
  }

  stats(): Promise<OrderStats> {
    return this.api.get<OrderStats>('/orders/stats', READ_OPTIONS);
  }

  /** Idempotente en la API: dos clics, una devolución. 409 / 503 los avisa el errorInterceptor. */
  refund(id: string): Promise<Order> {
    return this.api.post<Order>(`/orders/${id}/refund`, {}, { blocking: true });
  }
}
