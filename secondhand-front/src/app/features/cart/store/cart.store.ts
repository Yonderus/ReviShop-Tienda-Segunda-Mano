import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { AuthStore } from '../../../core/auth/auth.store';
import { ApiError, isAbortError, toApiError } from '../../../core/models/api-error.model';
import type { Reservation } from '../../reservations/models/reservation.model';
import { Cart, CartItem, EMPTY_TOTALS, groupsOf } from '../models/cart.model';
import { CartService } from '../services/cart.service';

/**
 * El carrito, con signals (privados y expuestos de solo lectura). Solo existe con sesión:
 *
 * - se pide al iniciar sesión (o al recuperarla al recargar) y se vacía al cerrarla (`onSessionEnd`);
 * - cada operación devuelve el carrito entero recalculado por la API y se guarda tal cual: el front no repite reglas
 *   (disponibilidad, precio, totales);
 * - quitar un artículo es **optimista**: desaparece al momento y vuelve si la API falla.
 *
 * Lo usan el botón del navbar (contador), el de la ficha («Añadir al carrito») y la página `/cart`.
 */
@Injectable({ providedIn: 'root' })
export class CartStore {
  private readonly service = inject(CartService);
  private readonly auth = inject(AuthStore);

  private readonly _cart = signal<Cart | null>(null);
  private readonly _loading = signal(false);
  private readonly _error = signal<ApiError | null>(null);
  /** Ids que se están quitando (optimista): ya no se pintan. */
  private readonly _removing = signal<ReadonlySet<string>>(new Set());

  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();
  /** Ya hay una respuesta (para distinguir «cargando por primera vez» de «recargando»). */
  readonly loaded = computed(() => this._cart() !== null);

  readonly items = computed<CartItem[]>(() => (this._cart()?.items ?? []).filter((item) => !this._removing().has(item._id)));
  readonly totals = computed(() => this._cart()?.totals ?? EMPTY_TOTALS);
  /** Un bloque por vendedor, con sus artículos. */
  readonly groups = computed(() => groupsOf(this.items(), this.totals()));
  readonly total = computed(() => this.totals().total);
  readonly totalItems = computed(() => this.totals().totalItems);
  readonly unavailableCount = computed(() => this.items().filter((item) => !item.available).length);
  /** El número del navbar: los artículos que hay en el carrito (también los que ya no están disponibles). */
  readonly count = computed(() => this.items().length);
  readonly isEmpty = computed(() => this.loaded() && this.items().length === 0);

  private readonly variantIds = computed(() => new Set(this.items().map((item) => item.variantId)));
  /** El id del usuario, memorizado: cambiar su foto no es «otro usuario» y no recarga el carrito. */
  private readonly userId = computed(() => this.auth.user()?._id ?? null);

  private inFlight: Promise<void> | null = null;
  private controller: AbortController | null = null;

  constructor() {
    effect(() => {
      const userId = this.userId();
      untracked(() => (userId ? void this.load(true) : this.reset()));
    });
    this.auth.onSessionEnd(() => this.reset());
  }

  /** ¿Esta variante ya está en el carrito? (el botón de la ficha). */
  inCart(variantId: string | null | undefined): boolean {
    return !!variantId && this.variantIds().has(variantId);
  }

  /** Dos llamadas seguidas comparten la petición; `force` la repite aunque ya esté cargado. */
  load(force = false): Promise<void> {
    if (!this.auth.isAuthenticated()) return Promise.resolve();
    if (this.inFlight) return this.inFlight;
    if (this.loaded() && !force) return Promise.resolve();
    return (this.inFlight = this.fetch().finally(() => (this.inFlight = null)));
  }

  /**
   * Añade una variante. Los errores (ya está, vendido, es tuyo…) los pinta quien lo llama; si el carrito cambió, se recarga.
   * Un 412 aquí solo dice que la versión que conocíamos estaba vieja (el carrito cambió en otra pestaña): añadir no pisa
   * nada de lo que hubiera, así que se recarga y se reintenta una vez sin molestar al usuario.
   */
  async add(variantId: string, quantity = 1): Promise<void> {
    try {
      this.save(await this.service.add(variantId, quantity, this.version()));
    } catch (error) {
      if (error instanceof ApiError && error.status === 412) {
        await this.load(true);
        try {
          this.save(await this.service.add(variantId, quantity, this.version()));
          return;
        } catch (retryError) {
          await this.recoverFrom(retryError);
          throw toApiError(retryError);
        }
      }
      await this.recoverFrom(error);
      throw toApiError(error);
    }
  }

  async updateQuantity(item: CartItem, quantity: number): Promise<void> {
    try {
      this.save(await this.service.updateQuantity(item._id, quantity, this.version()));
    } catch (error) {
      await this.recoverFrom(error);
      throw toApiError(error);
    }
  }

  /** Optimista: desaparece al momento; si la API falla, vuelve. Si ya no estaba (404), se recarga. */
  async remove(item: CartItem): Promise<void> {
    this.setRemoving(item._id, true);
    try {
      this.save(await this.service.remove(item._id, this.version()));
    } catch (error) {
      await this.recoverFrom(error);
      if (!(error instanceof ApiError && error.isNotFound)) throw toApiError(error);
    } finally {
      this.setRemoving(item._id, false);
    }
  }

  /** Quita los que ya no están disponibles. Devuelve cuántos. */
  async removeUnavailable(): Promise<number> {
    try {
      const cart = await this.service.removeUnavailable(this.version());
      this.save(cart);
      return cart.removed ?? 0;
    } catch (error) {
      await this.recoverFrom(error);
      throw toApiError(error);
    }
  }

  /**
   * Pedir reserva (de un vendedor, o de todos con `null`): lo reservado sale del carrito, que se guarda tal como lo
   * devuelve la API. Devuelve las reservas creadas. Si falla, se recarga (algo pudo cambiar) y el error sube.
   * `idempotencyKey`: la misma en un reintento del mismo envío (ver el diálogo).
   */
  async checkout(sellerId: string | null, message: string, idempotencyKey: string): Promise<Reservation[]> {
    try {
      const { reservations, cart } = await this.service.checkout(sellerId, message, idempotencyKey, this.version());
      this.save(cart);
      return reservations;
    } catch (error) {
      await this.load(true);
      throw toApiError(error);
    }
  }

  async clear(): Promise<void> {
    try {
      this.save(await this.service.clear(this.version()));
    } catch (error) {
      await this.recoverFrom(error);
      throw toApiError(error);
    }
  }

  /** La versión del carrito que conocemos (para `If-Match`). */
  private version(): number | undefined {
    return this._cart()?.version;
  }

  private async fetch(): Promise<void> {
    this.controller?.abort();
    const controller = new AbortController();
    this.controller = controller;
    this._loading.set(true);
    this._error.set(null);
    try {
      this.save(await this.service.get(controller.signal));
    } catch (error) {
      if (!isAbortError(error)) this._error.set(toApiError(error));
    } finally {
      if (this.controller === controller) {
        this.controller = null;
        this._loading.set(false);
      }
    }
  }

  private save(cart: Cart): void {
    this._cart.set(cart);
    this._error.set(null);
  }

  /**
   * El carrito ha cambiado por otro lado y hay que enseñar el de verdad: 404 o 422 (lo quitó otra pestaña, el vendedor
   * lo vendió), 412 (concurrencia optimista: la versión ya no era esa) o 409 (ya está, o un checkout lo tiene bloqueado).
   */
  private async recoverFrom(error: unknown): Promise<void> {
    if (error instanceof ApiError && [404, 409, 412, 422].includes(error.status)) await this.load(true);
  }

  private setRemoving(id: string, removing: boolean): void {
    this._removing.update((ids) => {
      const next = new Set(ids);
      if (removing) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  private reset(): void {
    this.controller?.abort();
    this.controller = null;
    this._cart.set(null);
    this._error.set(null);
    this._loading.set(false);
    this._removing.set(new Set());
  }
}
