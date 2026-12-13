import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiError, isAbortError, toApiError } from '../../../core/models/api-error.model';
import { AlertService } from '../../../core/services/alert.service';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { SkeletonComponent } from '../../../shared/components/skeleton/skeleton.component';
import { BadgeComponent } from '../../../shared/ui/badge.component';
import { IconComponent } from '../../../shared/ui/icon.component';
import { PricePipe } from '../../../shared/utils/price.pipe';
import { ORDER_STATE_LABELS, ORDER_STATE_TONES, Order, PAYMENT_STATE_LABELS, SALE_STATE_LABELS } from '../../checkout/models/order.model';
import { AdminThumbComponent } from '../components/admin-thumb/admin-thumb.component';
import { AdminOrdersService } from './admin-orders.service';

/**
 * Un pedido en el panel (`/admin/orders/:id`): sus artículos con la venta de cada uno, el comprador, el pago con sus
 * ids de Stripe (y el enlace al dashboard en modo de prueba) y la historia (creado, pagado, cerrado).
 *
 * Lo único que se puede hacer: **Reembolsar** un pedido pagado. Pide confirmación explicando qué pasará; la API lo
 * hace idempotente (dos clics, una devolución) y aquí se recarga para enseñar cómo queda.
 */
@Component({
  selector: 'app-admin-order-page',
  standalone: true,
  imports: [RouterLink, DatePipe, PricePipe, BadgeComponent, IconComponent, SkeletonComponent, ErrorStateComponent, AdminThumbComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-5xl">
      <a routerLink="/admin/orders" class="tap mb-3 inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink">
        <app-icon name="arrowLeft" [size]="16" />
        Pedidos
      </a>

      @if (error(); as err) {
        <app-error-state [title]="err.isNotFound ? 'Este pedido no existe' : 'No hemos podido cargar el pedido'" [error]="err" (retry)="load()" />
      } @else if (!order()) {
        <app-skeleton variant="detail" label="Cargando el pedido…" />
      } @else {
        @let o = order()!;
        <header class="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 class="page-title font-mono">{{ o.number }}</h1>
            <p class="mt-1 text-sm text-ink-muted">
              <time [attr.datetime]="o.createdAt">{{ o.createdAt | date: "d 'de' MMMM 'de' y, HH:mm" : undefined : 'es-ES' }}</time>
              · {{ o.buyer.name }}{{ o.offerId ? ' · desde una oferta' : '' }}
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <app-badge [tone]="tones[o.status]">{{ labels[o.status] }}</app-badge>
            @if (o.can.refund) {
              <button type="button" class="btn btn-danger min-h-11 px-3 text-sm sm:min-h-9" [disabled]="refunding()" [attr.aria-busy]="refunding()" (click)="refund(o)">
                <app-icon name="restore" [size]="16" />
                {{ refunding() ? 'Reembolsando…' : 'Reembolsar ' + (o.total | price) }}
              </button>
            }
          </div>
        </header>

        @if (o.closeReasonText) {
          <p class="alert mb-5" [class]="o.status === 'refunded' ? 'alert-info' : 'alert-warning'">{{ o.closeReasonText }}</p>
        }

        <div class="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <!-- Artículos y su venta -->
          <section class="rounded-lg border border-line bg-surface" aria-labelledby="items-title">
            <h2 id="items-title" class="border-b border-line px-5 py-3 text-sm font-semibold text-ink">Artículos</h2>
            <ul class="divide-y divide-line">
              @for (item of o.items; track item._id) {
                <li class="flex flex-wrap items-center gap-3 px-5 py-3">
                  <app-admin-thumb [src]="item.imageUrl ?? undefined" [title]="item.title" />
                  <div class="min-w-0 flex-1">
                    <a [routerLink]="['/shop', item.slug]" target="_blank" class="tap block truncate font-medium text-ink hover:underline">{{ item.title }}</a>
                    <p class="text-xs text-ink-muted">{{ item.variantLabel ?? 'Única' }} · Vendedor: {{ item.seller.name }}</p>
                  </div>
                  <div class="flex flex-col items-end gap-1">
                    <span class="font-semibold tabular-nums text-ink">{{ item.unitPrice | price }}</span>
                    @if (item.saleStatus) {
                      <span class="text-xs text-ink-muted">Venta: {{ saleLabels[item.saleStatus] }}</span>
                    } @else if (o.status === 'paid' || o.status === 'refunded') {
                      <span class="text-xs text-ink-muted">Sin venta</span>
                    }
                  </div>
                </li>
              }
            </ul>
            <div class="flex items-baseline justify-between border-t border-line px-5 py-3">
              <span class="text-sm font-semibold text-ink">Total</span>
              <span class="text-xl font-semibold tabular-nums text-ink">{{ o.total | price }}</span>
            </div>
          </section>

          <div class="space-y-5">
            <!-- El pago -->
            <section class="rounded-lg border border-line bg-surface p-5" aria-labelledby="payment-title">
              <h2 id="payment-title" class="text-sm font-semibold text-ink">Pago</h2>
              @if (o.admin?.payment; as p) {
                <dl class="mt-3 space-y-2 text-sm">
                  <div class="flex justify-between gap-3"><dt class="text-ink-muted">Estado</dt><dd class="font-medium text-ink">{{ paymentLabels[p.status] }}</dd></div>
                  <div class="flex justify-between gap-3"><dt class="text-ink-muted">Importe</dt><dd class="tabular-nums text-ink">{{ p.amount | price }}</dd></div>
                  <div>
                    <dt class="text-ink-muted">PaymentIntent</dt>
                    <dd class="mt-0.5 break-all font-mono text-xs text-ink">
                      @if (p.stripePaymentIntentId) {
                        @if (o.admin?.stripeDashboardUrl; as url) {
                          <a [href]="url" target="_blank" rel="noopener noreferrer" class="tap underline underline-offset-2 hover:text-brand-600">{{ p.stripePaymentIntentId }} ↗</a>
                        } @else {
                          {{ p.stripePaymentIntentId }}
                        }
                      } @else {
                        <span class="font-sans text-ink-muted">Aún no se ha empezado a pagar</span>
                      }
                    </dd>
                  </div>
                  @if (p.stripeRefundId) {
                    <div>
                      <dt class="text-ink-muted">Reembolso</dt>
                      <dd class="mt-0.5 break-all font-mono text-xs text-ink">{{ p.stripeRefundId }}</dd>
                    </div>
                  }
                  @if (p.lastError) {
                    <div><dt class="text-ink-muted">Último error</dt><dd class="mt-0.5 text-danger">{{ p.lastError }}</dd></div>
                  }
                </dl>
                @if (o.admin?.stripeDashboardUrl) {
                  <p class="mt-3 text-xs text-ink-muted">El enlace abre el pago en el dashboard de Stripe, en modo de prueba.</p>
                }
              } @else {
                <p class="mt-2 text-sm text-ink-muted">Este pedido no tiene pago.</p>
              }
            </section>

            <!-- Historia -->
            <section class="rounded-lg border border-line bg-surface p-5" aria-labelledby="history-title">
              <h2 id="history-title" class="text-sm font-semibold text-ink">Historia</h2>
              <ol class="mt-3 space-y-2 text-sm">
                <li class="flex justify-between gap-3"><span class="text-ink-muted">Creado</span><span class="tabular-nums text-ink">{{ o.createdAt | date: 'd/MM/y HH:mm' : undefined : 'es-ES' }}</span></li>
                @if (o.status === 'pending_payment') {
                  <li class="flex justify-between gap-3"><span class="text-ink-muted">Se puede pagar hasta</span><span class="tabular-nums text-ink">{{ o.expiresAt | date: 'd/MM/y HH:mm' : undefined : 'es-ES' }}</span></li>
                }
                @if (o.paidAt) {
                  <li class="flex justify-between gap-3"><span class="text-ink-muted">Pagado</span><span class="tabular-nums text-ink">{{ o.paidAt | date: 'd/MM/y HH:mm' : undefined : 'es-ES' }}</span></li>
                }
                @if (o.admin?.payment?.refundedAt) {
                  <li class="flex justify-between gap-3"><span class="text-ink-muted">Reembolsado</span><span class="tabular-nums text-ink">{{ o.admin!.payment!.refundedAt | date: 'd/MM/y HH:mm' : undefined : 'es-ES' }}</span></li>
                } @else if (o.closedAt) {
                  <li class="flex justify-between gap-3"><span class="text-ink-muted">Cerrado</span><span class="tabular-nums text-ink">{{ o.closedAt | date: 'd/MM/y HH:mm' : undefined : 'es-ES' }}</span></li>
                }
              </ol>
            </section>
          </div>
        </div>
      }
    </div>
  `,
})
export class AdminOrderPageComponent implements OnDestroy {
  private readonly orders = inject(AdminOrdersService);
  private readonly alert = inject(AlertService);

  /** Parámetro de la ruta (`withComponentInputBinding`). */
  readonly id = input.required<string>();

  protected readonly labels = ORDER_STATE_LABELS;
  protected readonly tones = ORDER_STATE_TONES;
  protected readonly paymentLabels = PAYMENT_STATE_LABELS;
  protected readonly saleLabels = SALE_STATE_LABELS;
  protected readonly order = signal<Order | null>(null);
  protected readonly error = signal<ApiError | null>(null);
  protected readonly refunding = signal(false);
  /** Ventas que aún esperan al comprador: son las que el reembolso cancela (sus artículos vuelven a la venta). */
  private readonly pendingSales = computed(() => this.order()?.items.filter((item) => item.saleStatus === 'pending').length ?? 0);

  private controller: AbortController | null = null;

  constructor() {
    effect(() => {
      this.id();
      untracked(() => void this.load());
    });
  }

  ngOnDestroy(): void {
    this.controller?.abort();
  }

  protected async load(): Promise<void> {
    this.controller?.abort();
    const controller = (this.controller = new AbortController());
    this.error.set(null);
    try {
      this.order.set(await this.orders.get(this.id(), controller.signal));
    } catch (raw) {
      if (!isAbortError(raw)) this.error.set(toApiError(raw));
    }
  }

  /** ⭐ La única escritura del panel de pedidos. La confirmación dice exactamente qué va a pasar. */
  protected async refund(order: Order): Promise<void> {
    const pending = this.pendingSales();
    const amount = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(order.total);
    const confirmed = await this.alert.confirm({
      title: `¿Reembolsar ${amount}?`,
      text:
        `Stripe le devolverá ${amount} a ${order.buyer.name} y el pedido ${order.number} quedará reembolsado. ` +
        (pending
          ? `${pending === 1 ? 'La venta que aún no ha confirmado se cancela y su artículo vuelve' : `Las ${pending} ventas que aún no ha confirmado se cancelan y sus artículos vuelven`} a estar a la venta. `
          : '') +
        'Las ventas ya confirmadas se quedan como están. No se puede deshacer.',
      confirmText: 'Reembolsar',
      cancelText: 'Volver',
      danger: true,
    });
    if (!confirmed) return;
    this.refunding.set(true);
    try {
      this.order.set(await this.orders.refund(order._id));
      void this.alert.success(`Pedido ${order.number} reembolsado`);
    } catch {
      // El errorInterceptor ya ha avisado (409: ya no está pagado; 503: Stripe no responde). Se recarga para ver cómo está.
      void this.load();
    } finally {
      this.refunding.set(false);
    }
  }
}
