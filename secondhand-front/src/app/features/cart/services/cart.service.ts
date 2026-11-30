import { Injectable, inject } from '@angular/core';
import { ApiService } from '../../../core/services/api.service';
import { Cart } from '../models/cart.model';

/**
 * Solo HTTP: `/api/cart`. Todas las respuestas son el carrito entero recalculado por la API (artículos y totales), así
 * que el store solo tiene que guardarlo.
 */
@Injectable({ providedIn: 'root' })
export class CartService {
  private readonly api = inject(ApiService);

  /** La carga pinta su error en la página (con Reintentar), sin modal ni la carga global. */
  get(signal?: AbortSignal): Promise<Cart> {
    return this.api.get<Cart>('/cart', { signal, skipErrorAlert: true, skipGlobalLoader: true });
  }

  /** 404 (ya no existe), 409 (ya está o el carrito está lleno) y 422 (no se puede comprar) los pinta el botón. */
  add(variantId: string, quantity = 1): Promise<Cart> {
    return this.api.post<Cart>('/cart/items', { variantId, quantity }, { inlineErrorStatuses: [404, 409, 422] });
  }

  updateQuantity(itemId: string, quantity: number): Promise<Cart> {
    return this.api.patch<Cart>(`/cart/items/${itemId}`, { quantity }, { inlineErrorStatuses: [404, 422] });
  }

  /** Optimista en el store: sin la carga global. Un 404 (ya no estaba) lo resuelve el store recargando. */
  remove(itemId: string): Promise<Cart> {
    return this.api.delete<Cart>(`/cart/items/${itemId}`, { inlineErrorStatuses: [404], skipGlobalLoader: true });
  }

  removeUnavailable(): Promise<Cart> {
    return this.api.delete<Cart>('/cart/items', { params: { unavailable: 'true' }, blocking: true });
  }

  clear(): Promise<Cart> {
    return this.api.delete<Cart>('/cart', { blocking: true });
  }
}
