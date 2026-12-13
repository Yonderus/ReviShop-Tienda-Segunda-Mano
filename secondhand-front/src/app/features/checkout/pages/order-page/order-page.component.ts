import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PendingStore } from '../../../../core/activity/pending.store';
import { ApiError, isAbortError, toApiError } from '../../../../core/models/api-error.model';
import { AlertService } from '../../../../core/services/alert.service';
import { ErrorStateComponent } from '../../../../shared/components/error-state/error-state.component';
import { PageNotFoundComponent } from '../../../../shared/components/page-not-found/page-not-found.component';
import { SkeletonComponent } from '../../../../shared/components/skeleton/skeleton.component';
import { BadgeComponent } from '../../../../shared/ui/badge.component';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { PricePipe } from '../../../../shared/utils/price.pipe';
import { ProductImageComponent } from '../../../products/components/product-image/product-image.component';
import { SalesService } from '../../../sales/services/sales.service';
import { ORDER_STATE_LABELS, ORDER_STATE_TONES, Order, OrderItem, PAYMENT_STATE_LABELS } from '../../models/order.model';
import { OrdersService } from '../../services/orders.service';

/**
 * El comprobante de un pedido (`/orders/:id`, solo con sesión; el comprador, sus vendedores o un admin): número,
 * fecha, artículos con su vendedor, importe y estado del pago. Si está pagado, «Confirmar recepción» de cada
 * artículo: la venta de siempre, que abre la ventana para valoraros. Se puede imprimir.
 */
@Component({
  selector: 'app-order-page',
  standalone: true,
  imports: [RouterLink, DatePipe, PricePipe, BadgeComponent, IconComponent, ProductImageComponent, SkeletonComponent, ErrorStateComponent, PageNotFoundComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (notFound()) {
      <app-page-not-found title="Pedido no encontrado" message="Puede que el enlace no sea correcto o que el pedido no sea tuyo." />
    } @else {
      <div class="container-page max-w-3xl pb-16 pt-8 sm:pt-10">
        <a routerLink="/activity" class="tap mb-3 inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink print:hidden">
          <app-icon name="arrowLeft" [size]="16" />
          Mi actividad
        </a>

        @if (justPaid()) {
          <div class="alert alert-success mb-6 flex items-start gap-3 print:hidden" role="status">
            <app-icon name="checkCircle" [size]="20" class="mt-0.5 shrink-0" />
            <p><strong>¡Pagado!</strong> Ya es tuyo. Cuando lo tengas en tus manos, confírmalo aquí abajo y podréis valoraros.</p>
          </div>
        }

        @if (error(); as err) {
          <app-error-state title="No hemos podido cargar el pedido" [error]="err" (retry)="load()" />
        } @else if (!order()) {
          <app-skeleton variant="detail" label="Cargando el pedido…" />
        } @else {
          @let o = order()!;
          <article class="card p-5 sm:p-7" aria-labelledby="order-title">
            <header class="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
              <div>
                <p class="text-xs font-semibold uppercase tracking-wider text-ink-muted">Comprobante de compra · Revishop</p>
                <h1 id="order-title" class="mt-1 text-2xl font-semibold tabular-nums text-ink">{{ o.number }}</h1>
                <p class="mt-1 text-sm text-ink-muted">
                  <time [attr.datetime]="o.createdAt">{{ o.createdAt | date: "d 'de' MMMM 'de' y, HH:mm" : undefined : 'es-ES' }}</time>
                </p>
              </div>
              <app-badge [tone]="tones[o.status]">{{ labels[o.status] }}</app-badge>
            </header>

            <dl class="grid grid-cols-[9rem_minmax(0,1fr)] gap-y-2 border-b border-line py-4 text-sm">
              <dt class="text-ink-muted">Comprador</dt>
              <dd class="text-ink">{{ o.buyer.name }}</dd>
              <dt class="text-ink-muted">Pago</dt>
              <dd class="text-ink">
                {{ o.payment ? paymentLabels[o.payment.status] : '—' }}
                @if (o.paidAt) {
                  · <time [attr.datetime]="o.paidAt">{{ o.paidAt | date: "d/MM/y HH:mm" : undefined : 'es-ES' }}</time>
                }
              </dd>
              @if (o.closeReasonText) {
                <dt class="text-ink-muted">Nota</dt>
                <dd class="text-ink">{{ o.closeReasonText }}</dd>
              }
            </dl>

            <ul class="divide-y divide-line" aria-label="Artículos">
              @for (item of o.items; track item._id) {
                <li class="flex flex-wrap items-center gap-3 py-3.5">
                  <app-product-image class="h-[4.5rem] w-14 shrink-0 overflow-hidden rounded" [src]="item.imageUrl ?? undefined" [alt]="item.title" sizes="3.5rem" [compact]="true" />
                  <div class="min-w-0 flex-1">
                    <p class="truncate font-medium text-ink">{{ item.title }}</p>
                    <p class="text-xs text-ink-muted">
                      {{ item.variantLabel ?? 'Única' }} · Vendido por
                      @if (item.seller.slug) {
                        <a [routerLink]="['/sellers', item.seller.slug]" class="tap underline underline-offset-2 hover:text-ink">{{ item.seller.name }}</a>
                      } @else {
                        {{ item.seller.name }}
                      }
                    </p>
                    @if (o.role === 'buyer' && o.status === 'paid') {
                      <p class="mt-1 text-xs print:hidden" [class]="item.saleStatus === 'pending' ? 'font-medium text-warning' : 'text-ink-muted'">{{ saleText(item) }}</p>
                    }
                  </div>
                  <div class="flex shrink-0 flex-col items-end gap-2">
                    <span class="font-semibold tabular-nums">{{ item.unitPrice | price }}</span>
                    @if (o.role === 'buyer' && item.saleStatus === 'pending' && item.saleId) {
                      <button type="button" class="btn btn-primary btn-sm print:hidden" [disabled]="busyId() === item._id" (click)="confirmReceived(item)">
                        <app-icon name="checkCircle" [size]="16" />
                        Confirmar recepción
                      </button>
                    }
                  </div>
                </li>
              }
            </ul>

            <div class="flex items-baseline justify-between gap-3 border-t border-line pt-4">
              <span class="font-semibold text-ink">Total{{ o.offerId ? ' (precio de tu oferta)' : '' }}</span>
              <span class="text-[1.75rem] font-semibold tabular-nums tracking-tight text-ink">{{ o.total | price }}</span>
            </div>

            <footer class="mt-6 flex flex-wrap gap-2 print:hidden">
              @if (o.can.pay) {
                <a [routerLink]="['/checkout', o._id]" class="btn btn-primary">
                  <app-icon name="card" [size]="18" />
                  Pagar ahora
                </a>
              }
              @if (canReview()) {
                <a routerLink="/activity" [queryParams]="{ tab: 'compras', vista: 'confirmar' }" class="btn btn-secondary">
                  <app-icon name="star" [size]="18" />
                  Valorar al vendedor
                </a>
              }
              <button type="button" class="btn btn-ghost" (click)="print()">Imprimir</button>
            </footer>
          </article>
        }
      </div>
    }
  `,
})
export class OrderPageComponent implements OnDestroy {
  private readonly orders = inject(OrdersService);
  private readonly sales = inject(SalesService);
  private readonly alert = inject(AlertService);
  private readonly pending = inject(PendingStore);

  /** Parámetro de la ruta y `?pagado=1` al llegar desde el pago (`withComponentInputBinding`). */
  readonly id = input.required<string>();
  readonly pagado = input<string | undefined>(undefined);

  protected readonly labels = ORDER_STATE_LABELS;
  protected readonly tones = ORDER_STATE_TONES;
  protected readonly paymentLabels = PAYMENT_STATE_LABELS;
  protected readonly order = signal<Order | null>(null);
  protected readonly error = signal<ApiError | null>(null);
  protected readonly notFound = signal(false);
  protected readonly busyId = signal<string | null>(null);
  /** Recién pagado y aún con algo por confirmar (cuando ya está todo confirmado, el aviso sobra). */
  protected readonly justPaid = computed(() => Boolean(this.pagado()) && this.order()?.status === 'paid' && (this.order()?.items.some((item) => item.saleStatus === 'pending') ?? false));
  /** Algún artículo ya confirmado: se puede valorar desde Mi actividad. */
  protected readonly canReview = computed(() => this.order()?.role === 'buyer' && (this.order()?.items.some((item) => item.saleStatus === 'confirmed') ?? false));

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
    this.notFound.set(false);
    try {
      this.order.set(await this.orders.get(this.id(), controller.signal));
    } catch (raw) {
      if (isAbortError(raw)) return;
      const error = toApiError(raw);
      if (error.isNotFound || error.status === 422) this.notFound.set(true);
      else this.error.set(error);
    }
  }

  protected saleText(item: OrderItem): string {
    switch (item.saleStatus) {
      case 'pending':
        return 'Confirma que lo has recibido para poder valoraros.';
      case 'confirmed':
        return 'Recibido. Ya podéis valoraros.';
      case 'rejected':
        return 'Dijiste que no lo habías recibido.';
      default:
        return '';
    }
  }

  /** La venta del artículo: «sí, lo tengo». Se recarga el pedido para enseñar cómo queda. */
  protected async confirmReceived(item: OrderItem): Promise<void> {
    if (!item.saleId) return;
    const ok = await this.alert.confirm({
      title: '¿Lo has recibido?',
      text: `Confirma que tienes «${item.title}». Después podréis valoraros durante 72 horas.`,
      confirmText: 'Sí, lo tengo',
      cancelText: 'Todavía no',
    });
    if (!ok) return;
    this.busyId.set(item._id);
    try {
      await this.sales.confirm(item.saleId);
      void this.alert.success('Recepción confirmada. Ya podéis valoraros.');
    } catch {
      // El errorInterceptor ya ha avisado (ya estaba confirmada…).
    } finally {
      this.busyId.set(null);
      void this.pending.refresh();
      await this.load();
    }
  }

  protected print(): void {
    window.print();
  }
}
