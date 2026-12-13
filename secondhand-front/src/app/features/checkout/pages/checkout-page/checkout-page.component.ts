import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { Stripe, StripeElements, StripePaymentElement } from '@stripe/stripe-js';
import { AlertService } from '../../../../core/services/alert.service';
import { ErrorStateComponent } from '../../../../shared/components/error-state/error-state.component';
import { SkeletonComponent } from '../../../../shared/components/skeleton/skeleton.component';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { PricePipe } from '../../../../shared/utils/price.pipe';
import { clockText } from '../../../../shared/utils/time-left';
import { ProductImageComponent } from '../../../products/components/product-image/product-image.component';
import { PaymentsService } from '../../services/payments.service';
import { CheckoutStore } from '../../store/checkout.store';

/** Por debajo de esto, la cuenta atrás se pinta en ámbar: queda poco. */
const HURRY_SECONDS = 120;

/**
 * Pagar un pedido (`/checkout/:orderId`, solo con sesión). Pizarra ③:
 *
 * 1. El pedido (con la foto de lo que se compra) y la **cuenta atrás** de la retención: mientras corre, nadie más
 *    puede comprar esos artículos.
 * 2. El **Payment Element** de Stripe (la tarjeta se escribe en un iframe de Stripe: nunca pasa por nuestra API).
 * 3. «Pagar»: `stripe.confirmPayment` (sin redirecciones si no hacen falta) y después `/confirm`, que comprueba con
 *    Stripe y cierra el pedido. El botón se desactiva mientras tanto: un doble clic no cobra dos veces.
 *
 * Recargar o volver más tarde recupera el pedido por la URL y reutiliza el mismo PaymentIntent. Si Stripe vuelve
 * aquí después de un paso extra (`?payment_intent=…`), se confirma solo.
 */
@Component({
  selector: 'app-checkout-page',
  standalone: true,
  imports: [RouterLink, PricePipe, IconComponent, ProductImageComponent, SkeletonComponent, ErrorStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-page max-w-5xl pb-16 pt-8 sm:pt-10">
      <header class="mb-6 border-b border-line pb-5">
        <a routerLink="/activity" class="tap mb-3 inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink">
          <app-icon name="arrowLeft" [size]="16" />
          Mi actividad
        </a>
        <h1 class="page-title">Pagar tu compra</h1>
        @if (store.order(); as o) {
          <p class="mt-1.5 text-sm tabular-nums text-ink-muted">Pedido {{ o.number }}</p>
        }
      </header>

      @switch (store.phase()) {
        @case ('error') {
          <app-error-state title="No hemos podido cargar el pago" [error]="store.error()" (retry)="open()" />
        }
        @case ('loading') {
          <app-skeleton variant="detail" label="Preparando el pago…" />
        }
        @default {
          @if (store.order(); as o) {
            <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
              <section class="card p-5 sm:p-6" aria-labelledby="pay-title">
                @switch (store.phase()) {
                  @case ('expired') {
                    <h2 id="pay-title" class="flex items-center gap-2 text-lg font-semibold"><app-icon name="calendar" [size]="20" /> Se acabó el tiempo para pagar</h2>
                    <p class="mt-2 text-sm text-ink-muted">
                      {{ o.offerId ? 'Si tu oferta sigue en plazo, puedes volver a pagarla desde Mi actividad.' : 'No se ha cobrado nada y los artículos vuelven a estar a la venta: si siguen libres, puedes volver a comprarlos.' }}
                    </p>
                    <div class="mt-5 flex flex-wrap gap-2">
                      @if (o.offerId) {
                        <a routerLink="/activity" [queryParams]="{ tab: 'ofertas', vista: 'enviadas' }" class="btn btn-primary">Ver mis ofertas</a>
                      } @else if (o.items.length && o.items[0].slug) {
                        <a [routerLink]="['/shop', o.items[0].slug]" class="btn btn-primary">Volver al anuncio</a>
                      }
                      <a routerLink="/activity" class="btn btn-secondary">Mis pedidos</a>
                    </div>
                  }
                  @case ('cancelled') {
                    <h2 id="pay-title" class="text-lg font-semibold">Has cancelado la compra</h2>
                    <p class="mt-2 text-sm text-ink-muted">No se ha cobrado nada{{ o.offerId ? '. Tu oferta aceptada sigue en pie mientras esté en plazo.' : ' y los artículos vuelven a estar a la venta.' }}</p>
                    <div class="mt-5 flex flex-wrap gap-2">
                      @if (o.offerId) {
                        <a routerLink="/activity" [queryParams]="{ tab: 'ofertas', vista: 'enviadas' }" class="btn btn-primary">Ver mis ofertas</a>
                      }
                      <a routerLink="/shop" class="btn btn-secondary">Seguir mirando</a>
                    </div>
                  }
                  @case ('refunded') {
                    <h2 id="pay-title" class="text-lg font-semibold">Te hemos devuelto el dinero</h2>
                    <p class="mt-2 text-sm text-ink-muted">{{ o.closeReasonText }}</p>
                    <a [routerLink]="['/orders', o._id]" class="btn btn-secondary mt-5">Ver el pedido</a>
                  }
                  @case ('paid') {
                    <h2 id="pay-title" class="flex items-center gap-2 text-lg font-semibold text-success"><app-icon name="checkCircle" [size]="20" /> Pagado</h2>
                    <a [routerLink]="['/orders', o._id]" class="btn btn-primary mt-5">Ver el comprobante</a>
                  }
                  @case ('disabled') {
                    <h2 id="pay-title" class="text-lg font-semibold">El pago con tarjeta no está disponible</h2>
                    <p class="alert alert-info mt-3">
                      Este servidor aún no tiene configuradas las claves de Stripe. Los artículos siguen apartados para ti
                      {{ clock(store.secondsLeft()) }} min; si no se puede pagar, se liberan solos.
                    </p>
                    <button type="button" class="btn btn-secondary mt-5" (click)="cancel()">Cancelar la compra</button>
                  }
                  @default {
                    <!-- ready · paying · processing -->
                    <div class="flex flex-wrap items-center justify-between gap-3">
                      <h2 id="pay-title" class="text-lg font-semibold">Tarjeta</h2>
                      <p
                        class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium tabular-nums"
                        [class]="hurry() ? 'bg-warning-soft text-warning' : 'bg-canvas text-ink-muted'"
                        role="timer"
                        [attr.aria-label]="'Quedan ' + clock(store.secondsLeft()) + ' minutos para pagar'"
                      >
                        <app-icon name="lock" [size]="14" />
                        Apartado para ti {{ clock(store.secondsLeft()) }}
                      </p>
                    </div>
                    <p class="mt-1 text-sm text-ink-muted">Mientras corre el tiempo nadie más puede comprarlo. El pago lo procesa Stripe: tu tarjeta nunca pasa por Revishop.</p>

                    <!-- Aquí monta Stripe su iframe. Se queda en el DOM aunque cambie la fase, para no perder lo escrito. -->
                    <div class="relative mt-5 min-h-[12rem]" [class.hidden]="loadFailed()">
                      <div #paymentHost [class.invisible]="!mounted()"></div>
                      @if (!mounted() && !loadFailed()) {
                        <div class="absolute inset-0"><app-skeleton variant="table" [count]="2" label="Cargando el formulario de pago…" /></div>
                      }
                    </div>

                    @if (testMode()) {
                      <p class="mt-3 rounded-md bg-canvas px-3 py-2 text-xs text-ink-muted">
                        <strong>Modo de prueba:</strong> tarjeta <span class="tabular-nums">4242 4242 4242 4242</span>, cualquier fecha futura y cualquier CVC. No se cobra nada de verdad.
                      </p>
                    }

                    @if (store.message(); as text) {
                      <p class="alert alert-danger mt-4" role="alert">{{ text }}</p>
                    }
                    @if (store.phase() === 'processing') {
                      <p class="alert alert-info mt-4" role="status">Tu banco aún está confirmando el pago. No cierres la página: lo comprobamos solos cada pocos segundos.</p>
                    }

                    <div class="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <button type="button" class="btn btn-ghost" [disabled]="store.phase() !== 'ready'" (click)="cancel()">Cancelar la compra</button>
                      <button
                        type="button"
                        class="btn btn-primary btn-lg"
                        [disabled]="store.phase() !== 'ready' || !mounted()"
                        [attr.aria-busy]="store.phase() === 'paying' || store.phase() === 'processing'"
                        (click)="pay()"
                      >
                        <app-icon name="lock" [size]="18" />
                        @switch (store.phase()) {
                          @case ('paying') { Pagando… }
                          @case ('processing') { Confirmando… }
                          @default { Pagar {{ o.total | price }} }
                        }
                      </button>
                    </div>
                  }
                }
              </section>

              <aside class="card p-5 lg:sticky lg:top-24" aria-labelledby="order-summary">
                <h2 id="order-summary" class="text-base font-semibold text-ink">Tu pedido</h2>
                <ul class="mt-3 divide-y divide-line">
                  @for (item of o.items; track item._id) {
                    <li class="flex items-center gap-3 py-2.5">
                      <app-product-image class="h-[3.75rem] w-12 shrink-0 overflow-hidden rounded" [src]="item.imageUrl ?? undefined" [alt]="item.title" sizes="3rem" [compact]="true" />
                      <div class="min-w-0 flex-1">
                        <p class="truncate text-sm font-medium text-ink">{{ item.title }}</p>
                        <p class="text-xs text-ink-muted">{{ item.variantLabel ?? 'Única' }} · {{ item.seller.name }}</p>
                      </div>
                      <span class="shrink-0 text-sm font-semibold tabular-nums">{{ item.unitPrice | price }}</span>
                    </li>
                  }
                </ul>
                <div class="mt-3 flex items-baseline justify-between gap-3 border-t border-line pt-3">
                  <span class="font-semibold text-ink">Total</span>
                  <span class="text-[1.75rem] font-semibold tabular-nums tracking-tight text-ink">{{ o.total | price }}</span>
                </div>
                @if (o.offerId) {
                  <p class="mt-2 text-xs text-ink-muted">Al precio de la oferta que te aceptaron.</p>
                }
                <p class="mt-4 text-xs leading-relaxed text-ink-muted">Cuando se cobre, cada vendedor verá la venta. Tú confirmarás que lo has recibido y podréis valoraros.</p>
              </aside>
            </div>
          }
        }
      }
    </div>
  `,
})
export class CheckoutPageComponent implements OnDestroy {
  protected readonly store = inject(CheckoutStore);
  private readonly payments = inject(PaymentsService);
  private readonly alert = inject(AlertService);
  private readonly router = inject(Router);
  private readonly paymentHost = viewChild<ElementRef<HTMLDivElement>>('paymentHost');

  /** Parámetro de la ruta y query params de vuelta de Stripe (`withComponentInputBinding`). */
  readonly orderId = input.required<string>();
  readonly paymentIntent = input<string | undefined>(undefined, { alias: 'payment_intent' });

  protected readonly clock = clockText;
  protected readonly mounted = signal(false);
  /** Stripe no ha podido cargar el formulario: fuera el esqueleto, queda el mensaje. */
  protected readonly loadFailed = signal(false);
  protected readonly hurry = computed(() => this.store.secondsLeft() <= HURRY_SECONDS);
  /** Claves de prueba de Stripe: se enseña la tarjeta de prueba. */
  protected readonly testMode = computed(() => this.store.publishableKey()?.startsWith('pk_test_') ?? false);

  private stripe: Stripe | null = null;
  private elements: StripeElements | null = null;
  private element: StripePaymentElement | null = null;
  private mounting: string | null = null;

  constructor() {
    // Otro pedido en la URL (o el primero): se abre. Volviendo de Stripe, se confirma y se limpia la URL.
    effect(() => {
      const id = this.orderId();
      const returned = Boolean(this.paymentIntent());
      untracked(() => {
        this.destroyElement();
        void this.store.open(id, returned);
        if (returned) void this.router.navigate([], { queryParams: {}, replaceUrl: true });
      });
    });
    // Hay client_secret y sitio donde ponerlo: se monta el Payment Element (una vez por intent).
    effect(() => {
      const host = this.paymentHost()?.nativeElement;
      const secret = this.store.clientSecret();
      const key = this.store.publishableKey();
      if (host && secret && key && this.mounting !== secret) untracked(() => void this.mount(host, secret, key));
    });
  }

  ngOnDestroy(): void {
    this.store.close();
    this.destroyElement();
  }

  protected open(): void {
    void this.store.open(this.orderId());
  }

  /**
   * ③ Pagar. Stripe cobra en el navegador (con 3-D Secure si el banco lo pide, en una ventana suya) y después se
   * pregunta a la API (④), que es quien de verdad cierra el pedido: lo que diga el navegador no basta.
   */
  protected async pay(): Promise<void> {
    if (this.store.phase() !== 'ready' || !this.stripe || !this.elements) return;
    this.store.markPaying();
    try {
      const { error } = await this.stripe.confirmPayment({
        elements: this.elements,
        redirect: 'if_required',
        confirmParams: { return_url: `${location.origin}/checkout/${this.orderId()}` },
      });
      if (error) {
        // Tarjeta rechazada o datos incompletos: el mensaje de Stripe, en español, y se puede reintentar.
        this.store.paymentFailed(error.message ?? 'No se ha podido cobrar. Revisa los datos de la tarjeta.');
        return;
      }
      await this.store.confirm();
    } catch {
      // Sin red a mitad: no se sabe si se cobró. La API lo sabe: se le pregunta.
      await this.store.confirm();
    }
  }

  protected async cancel(): Promise<void> {
    const ok = await this.alert.confirm({
      title: '¿Cancelar la compra?',
      text: 'No se te cobrará nada y los artículos dejarán de estar apartados para ti.',
      confirmText: 'Cancelar la compra',
      cancelText: 'Seguir pagando',
      danger: true,
    });
    if (ok) await this.store.cancel();
  }

  private async mount(host: HTMLDivElement, clientSecret: string, publishableKey: string): Promise<void> {
    this.mounting = clientSecret;
    this.destroyElement();
    try {
      this.stripe = await this.payments.stripe(publishableKey);
      if (!this.stripe || this.mounting !== clientSecret) return;
      // El color de la marca (en styles.scss va como «45 68 140», para Tailwind): Stripe lo quiere como rgb().
      const brand = getComputedStyle(document.documentElement).getPropertyValue('--color-brand-600').trim().split(/\s+/).filter(Boolean);
      const colorPrimary = brand.length === 3 ? `rgb(${brand.join(', ')})` : '#2d448c';
      this.elements = this.stripe.elements({
        clientSecret,
        locale: 'es',
        appearance: {
          theme: 'stripe',
          variables: { colorPrimary, borderRadius: '8px', fontFamily: 'system-ui, sans-serif' },
        },
      });
      this.element = this.elements.create('payment', { layout: 'tabs' });
      this.element.on('ready', () => this.mounted.set(true));
      // Stripe no ha podido cargar el formulario (clave no válida, sin conexión con Stripe…): que se diga, no un esqueleto eterno.
      this.element.on('loaderror', () => {
        this.loadFailed.set(true);
        this.store.paymentFailed('No hemos podido cargar el formulario de pago de Stripe. Recarga la página o inténtalo más tarde.');
      });
      this.element.mount(host);
    } catch {
      this.mounting = null;
      this.loadFailed.set(true);
      this.store.paymentFailed('No hemos podido cargar el formulario de pago de Stripe. Revisa tu conexión y recarga la página.');
    }
  }

  private destroyElement(): void {
    this.element?.destroy();
    this.element = null;
    this.elements = null;
    this.mounted.set(false);
    this.loadFailed.set(false);
  }
}
