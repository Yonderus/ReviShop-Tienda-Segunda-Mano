import { Injectable, inject } from '@angular/core';
import { ApiService } from '../../../core/services/api.service';
import { READ_OPTIONS } from '../../../core/services/entity-api.service';
import { CheckoutRequest, CheckoutResult, Order, OrderPage, OrderState } from '../models/order.model';

/** Concurrencia optimista: la versión del carrito que conocemos, si la hay (412 si cambió en otra pestaña). */
const ifMatch = (version: number | undefined): Record<string, string> => (version === undefined ? {} : { 'If-Match': String(version) });

/** Solo HTTP: `/api/checkout` y `/api/orders`. */
@Injectable({ providedIn: 'root' })
export class OrdersService {
  private readonly api = inject(ApiService);

  /**
   * ⭐ Crea el pedido y retiene sus artículos (pizarra ①). `idempotencyKey` es obligatoria: la misma clave en un
   * reintento devuelve el mismo pedido en vez de crear otro (doble clic, corte de red). 409 (ya no está libre, el
   * carrito está ocupado), 412 (el carrito cambió), 422 (algo no se puede comprar) y 429 los pinta quien llama.
   */
  checkout(request: CheckoutRequest, idempotencyKey: string, cartVersion?: number): Promise<CheckoutResult> {
    return this.api.post<CheckoutResult>('/checkout', request, {
      inlineErrorStatuses: [404, 409, 412, 422, 429],
      blocking: true,
      headers: { 'Idempotency-Key': idempotencyKey, ...ifMatch(cartVersion) },
    });
  }

  /** Las cargas pintan su error en la pantalla (con Reintentar), sin modal. */
  mine(query: { status?: OrderState; page?: number; limit?: number }, signal?: AbortSignal): Promise<OrderPage> {
    return this.api.get<OrderPage>('/orders/mine', { ...READ_OPTIONS, params: { ...query }, signal });
  }

  get(id: string, signal?: AbortSignal): Promise<Order> {
    return this.api.get<Order>(`/orders/${id}`, { ...READ_OPTIONS, signal });
  }

  /** Soltar lo retenido antes de pagar. 409 (ya no estaba pendiente: se pagó o caducó) lo pinta la página. */
  cancel(id: string): Promise<Order> {
    return this.api.post<Order>(`/orders/${id}/cancel`, {}, { inlineErrorStatuses: [409], blocking: true });
  }
}
