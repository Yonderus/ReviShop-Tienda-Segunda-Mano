import { Injectable, computed, inject, signal } from '@angular/core';
import { PendingStore } from '../../../core/activity/pending.store';
import { AuthStore } from '../../../core/auth/auth.store';
import { ApiError, isAbortError, toApiError } from '../../../core/models/api-error.model';
import { Offer, OfferInput, OfferPage, OfferView, ROLE_OF_OFFER_VIEW, offerNeedsMe } from '../models/offer.model';
import { OffersService } from '../services/offers.service';

/**
 * Las ofertas del usuario, con signals:
 * - la página que se está viendo en Mi actividad (enviadas o recibidas), con carga cancelable;
 * - mis ofertas vivas como comprador, por variante, para que la ficha diga «Oferta enviada» o «Reservado para ti ·
 *   Pagar ahora» (se piden una vez y otra vez tras cada cambio).
 * Todo se vacía al cerrar sesión. Después de cada acción se refresca el aviso del menú.
 */
@Injectable({ providedIn: 'root' })
export class OffersStore {
  private readonly service = inject(OffersService);
  private readonly pending = inject(PendingStore);
  private readonly auth = inject(AuthStore);

  private readonly _page = signal<OfferPage | null>(null);
  private readonly _error = signal<ApiError | null>(null);
  private readonly _busyId = signal<string | null>(null);
  private readonly _mine = signal<ReadonlyMap<string, Offer> | null>(null);

  readonly page = this._page.asReadonly();
  readonly error = this._error.asReadonly();
  /** La oferta sobre la que hay una acción en marcha (sus botones se desactivan). */
  readonly busyId = this._busyId.asReadonly();
  /** Las que esperan algo de mí, arriba (dentro de la página; la API ordena por fecha). */
  readonly items = computed(() => [...(this._page()?.items ?? [])].sort((a, b) => Number(offerNeedsMe(b)) - Number(offerNeedsMe(a))));

  private controller: AbortController | null = null;
  private mineRequest: Promise<void> | null = null;

  constructor() {
    this.auth.onSessionEnd(() => {
      this.controller?.abort();
      this._page.set(null);
      this._error.set(null);
      this.forgetMine();
    });
  }

  /** Una página de enviadas o recibidas. Al cambiar de vista o de página se cancela la anterior. */
  async load(view: OfferView, page = 1, limit = 20): Promise<void> {
    this.controller?.abort();
    const controller = (this.controller = new AbortController());
    this._page.set(null);
    this._error.set(null);
    try {
      this._page.set(await this.service.mine({ as: ROLE_OF_OFFER_VIEW[view], page, limit }, controller.signal));
    } catch (error) {
      if (!isAbortError(error)) this._error.set(toApiError(error));
    }
  }

  /** Hacer una oferta. Los errores (importe, ya tienes una…) suben al diálogo, que los pinta. */
  async create(input: OfferInput): Promise<Offer> {
    try {
      const offer = await this.service.create(input);
      this._mine.update((mine) => mine && new Map(mine).set(offer.variantId, offer));
      return offer;
    } catch (error) {
      // «Ya tienes una oferta…» (otra pestaña): se vuelve a pedir para que la ficha la enseñe.
      if (error instanceof ApiError && error.isConflict) this.forgetMine();
      throw toApiError(error);
    } finally {
      void this.pending.refresh();
    }
  }

  accept(offer: Offer): Promise<Offer | null> {
    return this.act(offer, () => this.service.accept(offer._id));
  }

  reject(offer: Offer): Promise<Offer | null> {
    return this.act(offer, () => this.service.reject(offer._id));
  }

  withdraw(offer: Offer): Promise<Offer | null> {
    return this.act(offer, () => this.service.withdraw(offer._id));
  }

  /**
   * Mi oferta viva (pendiente o aceptada) por esta variante, o null. Se piden mis ofertas vivas una sola vez (y otra
   * vez tras cada cambio); mientras tanto, null.
   */
  liveFor(variantId: string | null | undefined): Offer | null {
    if (!variantId || !this.auth.isAuthenticated()) return null;
    void this.loadMine();
    const offer = this._mine()?.get(variantId) ?? null;
    // Una que ya ha vencido no cuenta (la API la caducará al leerla).
    return offer && new Date(offer.expiresAt).getTime() > Date.now() ? offer : null;
  }

  /** Algo ha cambiado fuera (se ha pagado una oferta): la próxima vez se vuelven a pedir. */
  forgetMine(): void {
    this._mine.set(null);
    this.mineRequest = null;
  }

  /**
   * Una acción: la oferta se sustituye por la que devuelve la API. Si falla (409: ya no estaba pendiente, el artículo
   * ya no está libre…), el errorInterceptor ya ha avisado y se recarga para enseñar cómo está de verdad.
   */
  private async act(offer: Offer, request: () => Promise<Offer>): Promise<Offer | null> {
    this._busyId.set(offer._id);
    const view: OfferView = offer.role === 'buyer' ? 'enviadas' : 'recibidas';
    try {
      const updated = await request();
      this._page.update((page) => page && { ...page, items: page.items.map((item) => (item._id === updated._id ? updated : item)) });
      // Aceptar una rechaza las demás de ese artículo, que pueden estar en la misma página: se recarga en segundo plano.
      if (updated.status === 'accepted') void this.reloadQuietly(view);
      return updated;
    } catch {
      void this.reloadQuietly(view);
      return null;
    } finally {
      this._busyId.set(null);
      this.forgetMine();
      void this.pending.refresh();
    }
  }

  /** Recarga sin vaciar la lista (para que no parpadee). */
  private async reloadQuietly(view: OfferView): Promise<void> {
    const current = this._page()?.pagination;
    try {
      this._page.set(await this.service.mine({ as: ROLE_OF_OFFER_VIEW[view], page: current?.page ?? 1, limit: current?.limit ?? 20 }));
    } catch {
      // Si falla, se queda lo que había.
    }
  }

  private loadMine(): Promise<void> {
    return (this.mineRequest ??= Promise.all([
      this.service.mine({ as: 'buyer', status: 'pending', limit: 50 }),
      this.service.mine({ as: 'buyer', status: 'accepted', limit: 50 }),
    ])
      .then(([pending, accepted]) => this._mine.set(new Map([...pending.items, ...accepted.items].map((offer) => [offer.variantId, offer]))))
      .catch(() => this._mine.set(new Map())));
  }
}
