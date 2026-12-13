import { Injectable, inject } from '@angular/core';
import { ApiService } from '../../../core/services/api.service';
import { Cart } from '../models/cart.model';

/**
 * Concurrencia optimista: la versión del carrito que conocemos va en `If-Match`. Si mientras tanto ha cambiado (otra
 * pestaña), la API responde 412 y no cambia nada. Sin versión (aún no se ha cargado), no se manda.
 */
const ifMatch = (version: number | undefined): Record<string, string> => (version === undefined ? {} : { 'If-Match': String(version) });

/**
 * Solo HTTP: `/api/cart`. Todas las respuestas son el carrito entero recalculado por la API (artículos, totales y
 * `version`), así que el store solo tiene que guardarlo.
 */
@Injectable({ providedIn: 'root' })
export class CartService {
  private readonly api = inject(ApiService);

  /** La carga pinta su error en la página (con Reintentar), sin modal ni la carga global. */
  get(signal?: AbortSignal): Promise<Cart> {
    return this.api.get<Cart>('/cart', { signal, skipErrorAlert: true, skipGlobalLoader: true });
  }

  /** 404 (ya no existe), 409 (ya está, lleno o bloqueado), 412 (cambió) y 422 (no se puede comprar) los pinta el botón. */
  add(variantId: string, quantity = 1, version?: number): Promise<Cart> {
    return this.api.post<Cart>('/cart/items', { variantId, quantity }, { inlineErrorStatuses: [404, 409, 412, 422], headers: ifMatch(version) });
  }

  updateQuantity(itemId: string, quantity: number, version?: number): Promise<Cart> {
    return this.api.patch<Cart>(`/cart/items/${itemId}`, { quantity }, { inlineErrorStatuses: [404, 422], headers: ifMatch(version) });
  }

  /** Optimista en el store: sin la carga global. Un 404 (ya no estaba) lo resuelve el store recargando. */
  remove(itemId: string, version?: number): Promise<Cart> {
    return this.api.delete<Cart>(`/cart/items/${itemId}`, { inlineErrorStatuses: [404], skipGlobalLoader: true, headers: ifMatch(version) });
  }

  removeUnavailable(version?: number): Promise<Cart> {
    return this.api.delete<Cart>('/cart/items', { params: { unavailable: 'true' }, blocking: true, headers: ifMatch(version) });
  }

  clear(version?: number): Promise<Cart> {
    return this.api.delete<Cart>('/cart', { blocking: true, headers: ifMatch(version) });
  }
}
