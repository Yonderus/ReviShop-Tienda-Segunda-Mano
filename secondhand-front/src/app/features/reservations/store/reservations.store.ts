import { Injectable, computed, inject, signal } from '@angular/core';
import { PendingStore } from '../../../core/activity/pending.store';
import { AuthStore } from '../../../core/auth/auth.store';
import { ApiError, isAbortError, toApiError } from '../../../core/models/api-error.model';
import { Reservation, ReservationPage, ReservationView, ROLE_OF_VIEW, needsMe } from '../models/reservation.model';
import { ReservationsService } from '../services/reservations.service';

/**
 * Las reservas del usuario, con signals:
 * - la página que se está viendo en Mi actividad (pedidas o recibidas), con carga cancelable;
 * - las variantes que tengo reservadas (aceptadas como comprador), para que la ficha diga «Reservado para ti».
 * Todo se vacía al cerrar sesión. Después de cada acción se refresca el aviso del menú.
 */
@Injectable({ providedIn: 'root' })
export class ReservationsStore {
  private readonly service = inject(ReservationsService);
  private readonly pending = inject(PendingStore);
  private readonly auth = inject(AuthStore);

  private readonly _page = signal<ReservationPage | null>(null);
  private readonly _error = signal<ApiError | null>(null);
  private readonly _busyId = signal<string | null>(null);
  private readonly _heldForMe = signal<ReadonlySet<string> | null>(null);

  readonly page = this._page.asReadonly();
  readonly error = this._error.asReadonly();
  /** La reserva sobre la que hay una acción en marcha (sus botones se desactivan). */
  readonly busyId = this._busyId.asReadonly();
  /** Las que esperan algo de mí, arriba (dentro de la página; la API ordena por fecha). */
  readonly items = computed(() => [...(this._page()?.items ?? [])].sort((a, b) => Number(needsMe(b)) - Number(needsMe(a))));

  private controller: AbortController | null = null;
  private heldRequest: Promise<void> | null = null;

  constructor() {
    this.auth.onSessionEnd(() => {
      this.controller?.abort();
      this._page.set(null);
      this._error.set(null);
      this._heldForMe.set(null);
      this.heldRequest = null;
    });
  }

  /** Una página de pedidas o recibidas. Al cambiar de pestaña o página se cancela la anterior. */
  async load(view: ReservationView, page = 1, limit = 20): Promise<void> {
    this.controller?.abort();
    const controller = (this.controller = new AbortController());
    this._page.set(null);
    this._error.set(null);
    try {
      this._page.set(await this.service.mine({ as: ROLE_OF_VIEW[view], page, limit }, controller.signal));
    } catch (error) {
      if (!isAbortError(error)) this._error.set(toApiError(error));
    }
  }

  accept(reservation: Reservation): Promise<Reservation | null> {
    return this.act(reservation, () => this.service.accept(reservation._id));
  }

  reject(reservation: Reservation): Promise<Reservation | null> {
    return this.act(reservation, () => this.service.reject(reservation._id));
  }

  cancel(reservation: Reservation): Promise<Reservation | null> {
    return this.act(reservation, () => this.service.cancel(reservation._id));
  }

  complete(reservation: Reservation): Promise<Reservation | null> {
    return this.act(reservation, () => this.service.complete(reservation._id));
  }

  /**
   * ¿Esta variante la tengo reservada yo? Se piden mis reservas aceptadas una sola vez (y otra vez tras cada acción);
   * mientras tanto, false.
   */
  isHeldForMe(variantId: string | null | undefined): boolean {
    if (!variantId || !this.auth.isAuthenticated()) return false;
    void this.loadHeld();
    return this._heldForMe()?.has(variantId) ?? false;
  }

  /**
   * Una acción: la reserva se sustituye por la que devuelve la API. Si falla (409: ya no estaba pendiente, algo ya no
   * está disponible…), el errorInterceptor ya ha avisado y se recarga para enseñar cómo está de verdad. Devuelve la
   * reserva actualizada o null.
   */
  private async act(reservation: Reservation, request: () => Promise<Reservation>): Promise<Reservation | null> {
    this._busyId.set(reservation._id);
    const view: ReservationView = reservation.role === 'buyer' ? 'pedidas' : 'recibidas';
    try {
      const updated = await request();
      this._page.update((page) => page && { ...page, items: page.items.map((item) => (item._id === updated._id ? updated : item)) });
      // Aceptar una puede rechazar otras de la misma página: se recarga en segundo plano.
      if (updated.status === 'accepted' && reservation.role === 'seller') void this.reloadQuietly(view);
      return updated;
    } catch {
      void this.reloadQuietly(view);
      return null;
    } finally {
      this._busyId.set(null);
      this._heldForMe.set(null);
      this.heldRequest = null;
      void this.pending.refresh();
    }
  }

  /** Recarga sin vaciar la lista (para que no parpadee). */
  private async reloadQuietly(view: ReservationView): Promise<void> {
    const current = this._page()?.pagination;
    try {
      this._page.set(await this.service.mine({ as: ROLE_OF_VIEW[view], page: current?.page ?? 1, limit: current?.limit ?? 20 }));
    } catch {
      // Si falla, se queda lo que había.
    }
  }

  private loadHeld(): Promise<void> {
    return (this.heldRequest ??= this.service
      .mine({ as: 'buyer', status: 'accepted', limit: 50 })
      .then((page) => this._heldForMe.set(new Set(page.items.flatMap((reservation) => reservation.items.map((item) => item.variantId)))))
      .catch(() => this._heldForMe.set(new Set())));
  }
}
