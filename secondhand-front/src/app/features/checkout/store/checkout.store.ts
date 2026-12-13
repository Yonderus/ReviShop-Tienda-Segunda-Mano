import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { PendingStore } from '../../../core/activity/pending.store';
import { AuthStore } from '../../../core/auth/auth.store';
import { ApiError, toApiError } from '../../../core/models/api-error.model';
import { newIdempotencyKey } from '../../../shared/utils/idempotency-key';
import { CartStore } from '../../cart/store/cart.store';
import { OffersStore } from '../../offers/store/offers.store';
import { CheckoutRequest, Order, PaymentResult } from '../models/order.model';
import { OrdersService } from '../services/orders.service';
import { PaymentsService } from '../services/payments.service';

/**
 * En qué punto está la página de pago:
 * - loading: pidiendo el pedido, la configuración y el PaymentIntent;
 * - disabled: los pagos no están configurados en este servidor (faltan las claves de Stripe);
 * - ready: el formulario de Stripe, esperando a «Pagar»;
 * - paying: Stripe está cobrando (el botón, desactivado: nada de doble clic);
 * - processing: Stripe aún no lo ha resuelto; se vuelve a preguntar solo;
 * - paid · refunded · expired · cancelled: terminado (refunded: el pago llegó tarde y se ha devuelto);
 * - error: no se ha podido cargar (con Reintentar).
 * Un pago rechazado vuelve a `ready` con el motivo en `message`: se puede reintentar mientras no caduque.
 */
export type PaymentPhase = 'loading' | 'disabled' | 'ready' | 'paying' | 'processing' | 'paid' | 'refunded' | 'expired' | 'cancelled' | 'error';

/** Cuántas veces (y cada cuánto) se vuelve a preguntar si Stripe dice «processing». */
const PROCESSING_RETRIES = 10;
const PROCESSING_EVERY_MS = 3000;

const ERROR_TEXT = 'No hemos podido completar el pago. Inténtalo de nuevo.';
const messageOf = (error: unknown, fallback = ERROR_TEXT) =>
  error instanceof ApiError ? (error.errors[0]?.message ?? error.message) : error instanceof Error && error.message ? error.message : fallback;

/**
 * El checkout, con signals:
 *
 * 1. **Empezar una compra** (`buyNow`, `payCart`, `payOffer`): `POST /checkout` con una `Idempotency-Key` por
 *    intento (un doble clic o un reintento tras un corte de red devuelven el mismo pedido) y a `/checkout/:id`.
 * 2. **La página de pago** (`open`, `confirm`, `cancel`): el pedido, la fase y la cuenta atrás de la retención
 *    (t_reserva). El estado sale siempre de la API: recargar la página lo recupera tal cual.
 */
@Injectable({ providedIn: 'root' })
export class CheckoutStore {
  private readonly orders = inject(OrdersService);
  private readonly payments = inject(PaymentsService);
  private readonly cart = inject(CartStore);
  private readonly offers = inject(OffersStore);
  private readonly pending = inject(PendingStore);
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);

  // ── Empezar
  private readonly _starting = signal<string | null>(null);
  /** Qué se está comprando ahora mismo ('cart', una variante o una oferta): sus botones se desactivan. */
  readonly starting = this._starting.asReadonly();
  /** Una clave por intento y por cosa (ver `newIdempotencyKey`). */
  private readonly keys = new Map<string, string>();

  // ── La página de pago
  private readonly _order = signal<Order | null>(null);
  private readonly _phase = signal<PaymentPhase>('loading');
  private readonly _message = signal<string | null>(null);
  private readonly _error = signal<ApiError | null>(null);
  private readonly _clientSecret = signal<string | null>(null);
  private readonly _publishableKey = signal<string | null>(null);
  private readonly _now = signal(Date.now());
  /** Cuándo se acaba la retención, en la hora de este navegador (a partir de `secondsLeft` del servidor). */
  private readonly _deadline = signal<number | null>(null);

  readonly order = this._order.asReadonly();
  readonly phase = this._phase.asReadonly();
  /** Por qué no se ha cobrado (tarjeta rechazada…) o qué ha pasado. */
  readonly message = this._message.asReadonly();
  readonly error = this._error.asReadonly();
  readonly clientSecret = this._clientSecret.asReadonly();
  readonly publishableKey = this._publishableKey.asReadonly();
  /** Segundos que quedan para pagar (la cuenta atrás de la página). */
  readonly secondsLeft = computed(() => {
    const deadline = this._deadline();
    return deadline === null ? 0 : Math.max(0, Math.ceil((deadline - this._now()) / 1000));
  });

  private clock: ReturnType<typeof setInterval> | null = null;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  /** Cambia cada vez que se abre un pedido: lo que llegue tarde de otro se ignora. */
  private session = 0;

  constructor() {
    this.auth.onSessionEnd(() => {
      this.close();
      this.keys.clear();
    });
  }

  // ───────────────────────────── Empezar una compra

  /** «Comprar ya» en la ficha: al carrito (si no estaba) y un pedido solo con ese artículo. */
  async buyNow(variantId: string): Promise<void> {
    this._starting.set(variantId);
    try {
      if (!this.cart.inCart(variantId)) {
        try {
          await this.cart.add(variantId);
        } catch (error) {
          // Ya estaba (otra pestaña): da igual, se compra igual.
          if (!(error instanceof ApiError && error.isConflict && this.cart.inCart(variantId))) throw error;
        }
      }
      await this.start(variantId, { items: [variantId] }, true);
    } finally {
      this._starting.set(null);
    }
  }

  /** «Pagar» en el carrito: todo lo disponible o solo unos artículos (lo de un vendedor). */
  async payCart(items?: string[]): Promise<void> {
    const target = items ? `cart:${items.join(',')}` : 'cart';
    this._starting.set(target);
    try {
      await this.start(target, items ? { items } : {}, true);
    } finally {
      this._starting.set(null);
    }
  }

  /** «Pagar ahora» de una oferta aceptada: un pedido a su precio. */
  async payOffer(offerId: string): Promise<void> {
    this._starting.set(offerId);
    try {
      await this.start(offerId, { offerId }, false);
    } finally {
      this._starting.set(null);
    }
  }

  /**
   * ⭐ El pedido: retiene los artículos durante el plazo de pago y lleva a la página de pago. Los errores suben a
   * quien llama (los pinta junto al botón). Si no hubo respuesta, la clave se guarda para el reintento.
   */
  private async start(target: string, request: CheckoutRequest, fromCart: boolean): Promise<void> {
    const key = this.keys.get(target) ?? newIdempotencyKey();
    this.keys.set(target, key);
    try {
      const { order, cart } = await this.orders.checkout(request, key, fromCart ? this.cart.version() : undefined);
      this.keys.delete(target);
      this.cart.apply(cart);
      this.offers.forgetMine();
      void this.pending.refresh();
      await this.router.navigate(['/checkout', order._id]);
    } catch (error) {
      const apiError = toApiError(error);
      if (apiError.kind !== 'network' && apiError.kind !== 'timeout') this.keys.delete(target);
      // 409/412/422: el carrito ha cambiado por otro lado; que se vea el de verdad.
      if (fromCart && [409, 412, 422].includes(apiError.status)) void this.cart.load(true);
      throw apiError;
    }
  }

  // ───────────────────────────── La página de pago

  /**
   * Abre el pedido (al entrar en `/checkout/:id` o al recargar). Si Stripe vuelve aquí tras un paso extra
   * (`?payment_intent=…`), se confirma directamente: no hay que volver a pagar.
   */
  async open(orderId: string, returnedFromStripe = false): Promise<void> {
    const session = ++this.session;
    this.stopTimers();
    this._order.set(null);
    this._phase.set('loading');
    this._message.set(null);
    this._error.set(null);
    this._clientSecret.set(null);
    this._deadline.set(null);
    this.clock = setInterval(() => this.tick(), 1000);
    try {
      const order = await this.orders.get(orderId);
      if (session !== this.session) return;
      this.showOrder(order);
      if (!order.can.pay) return;
      if (returnedFromStripe) return void (await this.confirm());

      const config = await this.payments.config();
      if (session !== this.session) return;
      if (!config.enabled || !config.publishableKey) return this._phase.set('disabled');
      this._publishableKey.set(config.publishableKey);

      // ② Uno por pedido: recargar la página reutiliza el mismo PaymentIntent.
      const intent = await this.payments.intent(orderId);
      if (session !== this.session) return;
      this._deadline.set(Date.now() + intent.secondsLeft * 1000);
      // Ya cobrado (pagó y cerró la pestaña antes de volver): solo falta confirmarlo.
      if (!intent.clientSecret) return void (await this.confirm());
      this._clientSecret.set(intent.clientSecret);
      this._phase.set('ready');
    } catch (error) {
      if (session !== this.session) return;
      const apiError = toApiError(error);
      // 409 del intent: el pedido ya no se puede pagar (caducó o se canceló mientras tanto): se enseña cómo está.
      if (apiError.isConflict) return void (await this.refresh(session));
      this._error.set(apiError);
      this._phase.set('error');
    }
  }

  /** Stripe ha empezado a cobrar (después de «Pagar»): el botón se desactiva hasta que termine. */
  markPaying(): void {
    this._message.set(null);
    this._phase.set('paying');
  }

  /** Stripe ha rechazado el pago en el navegador (tarjeta denegada, datos incompletos…): se puede reintentar. */
  paymentFailed(message: string): void {
    this._message.set(message);
    this._phase.set(this.secondsLeft() > 0 ? 'ready' : 'expired');
  }

  /**
   * ④ Pregunta a la API, que comprueba con Stripe. Pagado → comprobante; «processing» → se vuelve a preguntar solo;
   * rechazado → reintentar; devuelto → se explica. Es idempotente: llamarlo dos veces no cobra ni vende dos veces.
   */
  async confirm(attempt = 0): Promise<void> {
    const session = this.session;
    try {
      const { result, order } = await this.payments.confirm(this.order()?._id ?? '');
      if (session !== this.session) return;
      this.showOrder(order);
      this.afterConfirm(result, order, attempt);
    } catch (error) {
      if (session !== this.session) return;
      this._message.set(messageOf(error));
      this._phase.set(this.order()?.can.pay ? 'ready' : 'error');
    }
  }

  /** «Cancelar compra»: suelta lo retenido. Si se acaba de pagar o caducar (409), se enseña cómo ha quedado. */
  async cancel(): Promise<void> {
    const order = this.order();
    if (!order) return;
    try {
      this.showOrder(await this.orders.cancel(order._id));
    } catch {
      await this.refresh(this.session);
    } finally {
      this.offers.forgetMine();
      void this.pending.refresh();
    }
  }

  /** Al salir de la página: se paran los relojes (el pedido sigue en la API; se puede volver por la URL). */
  close(): void {
    this.session++;
    this.stopTimers();
  }

  private afterConfirm(result: PaymentResult, order: Order, attempt: number): void {
    switch (result) {
      case 'paid':
        this.offers.forgetMine();
        void this.pending.refresh();
        return void this.router.navigate(['/orders', order._id], { queryParams: { pagado: 1 }, replaceUrl: true });
      case 'processing':
        this._phase.set('processing');
        if (attempt < PROCESSING_RETRIES) this.pollTimer = setTimeout(() => void this.confirm(attempt + 1), PROCESSING_EVERY_MS);
        return;
      case 'failed':
        return this.paymentFailed(order.payment?.lastError ?? 'El banco ha rechazado el pago. Prueba con otra tarjeta.');
      case 'requires_action':
        // Aún no se ha enviado (o falta un paso): el formulario sigue ahí.
        return this._phase.set(order.can.pay ? 'ready' : 'expired');
      case 'refunded':
        return this._phase.set('refunded');
    }
  }

  /** El pedido tal como está (y la fase que le corresponde si ya no se puede pagar). */
  private showOrder(order: Order): void {
    this._order.set(order);
    if (order.can.pay) {
      this._deadline.set(Date.now() + order.secondsLeft * 1000);
      return;
    }
    this._deadline.set(null);
    this._clientSecret.set(null);
    const phases: Record<Order['status'], PaymentPhase> = {
      pending_payment: 'expired',
      paid: 'paid',
      expired: 'expired',
      cancelled: 'cancelled',
      refunded: 'refunded',
    };
    this._phase.set(phases[order.status]);
  }

  private async refresh(session: number): Promise<void> {
    const id = this.order()?._id;
    if (!id) return;
    try {
      const order = await this.orders.get(id);
      if (session === this.session) this.showOrder(order);
    } catch (error) {
      if (session !== this.session) return;
      this._error.set(toApiError(error));
      this._phase.set('error');
    }
  }

  /** Cada segundo: la cuenta atrás. Al llegar a 0 se pregunta a la API cómo ha quedado (la API lo caduca). */
  private tick(): void {
    this._now.set(Date.now());
    const phase = this._phase();
    if (this._deadline() !== null && this.secondsLeft() === 0 && (phase === 'ready' || phase === 'disabled')) {
      this._deadline.set(null);
      this._clientSecret.set(null);
      this._phase.set('expired');
      void this.refresh(this.session);
    }
  }

  private stopTimers(): void {
    if (this.clock) clearInterval(this.clock);
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.clock = null;
    this.pollTimer = null;
  }
}
