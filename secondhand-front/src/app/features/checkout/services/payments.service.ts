import { Injectable, inject } from '@angular/core';
import type { Stripe } from '@stripe/stripe-js';
import { ApiService } from '../../../core/services/api.service';
import { ConfirmResult, PaymentConfig, PaymentIntentInfo } from '../models/order.model';

/** Los errores los pinta la página de pago (su propio estado), sin modal. */
const PAGE_OPTIONS = { skipErrorAlert: true, skipGlobalLoader: true } as const;

/**
 * Solo HTTP: `/api/payments`, y la carga de Stripe.js. El cobro lo hace Stripe en su iframe (la tarjeta nunca pasa
 * por nuestra API); la API solo crea el PaymentIntent y, después, comprueba con Stripe si se ha cobrado.
 */
@Injectable({ providedIn: 'root' })
export class PaymentsService {
  private readonly api = inject(ApiService);
  private config$: Promise<PaymentConfig> | null = null;
  private stripe$: Promise<Stripe | null> | null = null;

  /** Si los pagos están configurados y la clave publicable. Se pide una vez (si falla, se vuelve a pedir). */
  config(): Promise<PaymentConfig> {
    return (this.config$ ??= this.api.get<PaymentConfig>('/payments/config', PAGE_OPTIONS).catch((error) => {
      this.config$ = null;
      throw error;
    }));
  }

  /**
   * Stripe.js, cargado solo cuando hace falta (la primera vez que se abre la página de pago) y una sola vez. Viene
   * de js.stripe.com, como exige Stripe (no se puede empaquetar).
   */
  stripe(publishableKey: string): Promise<Stripe | null> {
    return (this.stripe$ ??= import('@stripe/stripe-js')
      .then(({ loadStripe }) => loadStripe(publishableKey))
      .catch((error) => {
        this.stripe$ = null;
        throw error;
      }));
  }

  /** ② El PaymentIntent del pedido: uno por pedido (recargar la página reutiliza el mismo). */
  intent(orderId: string): Promise<PaymentIntentInfo> {
    return this.api.post<PaymentIntentInfo>(`/payments/${orderId}/intent`, {}, PAGE_OPTIONS);
  }

  /** ④ Después de Stripe.js: la API pregunta a Stripe y, si se ha cobrado, cierra el pedido y crea las ventas. */
  confirm(orderId: string): Promise<ConfirmResult> {
    return this.api.post<ConfirmResult>(`/payments/${orderId}/confirm`, {}, PAGE_OPTIONS);
  }
}
