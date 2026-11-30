import { Injectable, inject } from '@angular/core';
import { ApiService } from '../../../core/services/api.service';
import { Reservation, ReservationPage, ReservationRole, ReservationState } from '../models/reservation.model';

/**
 * Solo HTTP: `/api/reservations`. Pedirlas va por el carrito (`CartService.checkout`). Cada acción devuelve la reserva
 * tal como queda; un 409 (ya no estaba pendiente, algo ya no está disponible…) lo avisa el errorInterceptor con el
 * mensaje de la API.
 */
@Injectable({ providedIn: 'root' })
export class ReservationsService {
  private readonly api = inject(ApiService);

  /** La carga pinta su error en la pantalla (con Reintentar), sin modal. */
  mine(query: { as: ReservationRole; status?: ReservationState; page?: number; limit?: number }, signal?: AbortSignal): Promise<ReservationPage> {
    return this.api.get<ReservationPage>('/reservations/mine', { params: { ...query }, signal, skipErrorAlert: true, skipGlobalLoader: true });
  }

  accept(id: string): Promise<Reservation> {
    return this.api.post<Reservation>(`/reservations/${id}/accept`, {}, { blocking: true });
  }

  reject(id: string): Promise<Reservation> {
    return this.api.post<Reservation>(`/reservations/${id}/reject`, {}, { blocking: true });
  }

  cancel(id: string): Promise<Reservation> {
    return this.api.post<Reservation>(`/reservations/${id}/cancel`, {}, { blocking: true });
  }

  complete(id: string): Promise<Reservation> {
    return this.api.post<Reservation>(`/reservations/${id}/complete`, {}, { blocking: true });
  }
}
