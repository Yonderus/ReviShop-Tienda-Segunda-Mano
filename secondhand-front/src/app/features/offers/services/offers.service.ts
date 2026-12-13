import { Injectable, inject } from '@angular/core';
import { ApiService } from '../../../core/services/api.service';
import { READ_OPTIONS } from '../../../core/services/entity-api.service';
import { Offer, OfferInput, OfferPage, OfferRole, OfferState } from '../models/offer.model';

/**
 * Solo HTTP: `/api/offers`. Cada acción devuelve la oferta tal como queda. Un 409 de una acción (ya no estaba
 * pendiente, el artículo ya no está libre…) lo avisa el errorInterceptor con el mensaje de la API.
 */
@Injectable({ providedIn: 'root' })
export class OffersService {
  private readonly api = inject(ApiService);

  /** La carga pinta su error en la pantalla (con Reintentar), sin modal. */
  mine(query: { as: OfferRole; status?: OfferState; page?: number; limit?: number }, signal?: AbortSignal): Promise<OfferPage> {
    return this.api.get<OfferPage>('/offers/mine', { ...READ_OPTIONS, params: { ...query }, signal });
  }

  /** 404 (ya no existe), 409 (ya tienes una), 422 (importe fuera de rango, no se puede comprar) y 429 los pinta el diálogo. */
  create(input: OfferInput): Promise<Offer> {
    return this.api.post<Offer>('/offers', input, { inlineErrorStatuses: [404, 409, 422, 429], blocking: true });
  }

  accept(id: string): Promise<Offer> {
    return this.api.post<Offer>(`/offers/${id}/accept`, {}, { blocking: true });
  }

  reject(id: string): Promise<Offer> {
    return this.api.post<Offer>(`/offers/${id}/reject`, {}, { blocking: true });
  }

  withdraw(id: string): Promise<Offer> {
    return this.api.post<Offer>(`/offers/${id}/withdraw`, {}, { blocking: true });
  }
}
