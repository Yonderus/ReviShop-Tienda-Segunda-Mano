import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiError, isAbortError, toApiError } from '../../../../core/models/api-error.model';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../../shared/components/error-state/error-state.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { SkeletonComponent } from '../../../../shared/components/skeleton/skeleton.component';
import { BadgeComponent } from '../../../../shared/ui/badge.component';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { PricePipe } from '../../../../shared/utils/price.pipe';
import { clockText } from '../../../../shared/utils/time-left';
import { ProductImageComponent } from '../../../products/components/product-image/product-image.component';
import { ORDER_STATE_LABELS, ORDER_STATE_TONES, Order, OrderPage } from '../../models/order.model';
import { OrdersService } from '../../services/orders.service';

const PAGE_SIZE = 10;

/** Pagado, con algún artículo que el comprador aún tiene que confirmar que ha recibido. */
const toConfirm = (order: Order) => order.status === 'paid' && order.items.some((item) => item.saleStatus === 'pending');

/**
 * Mi actividad → Compras → Pedidos: lo que he comprado con «Comprar ya» o pagando una oferta, del más reciente al más
 * antiguo. Pendiente de pago: «Pagar ahora» con su cuenta atrás; el resto, su comprobante (`/orders/:id`).
 */
@Component({
  selector: 'app-orders-panel',
  standalone: true,
  imports: [RouterLink, DatePipe, PricePipe, BadgeComponent, IconComponent, ProductImageComponent, SkeletonComponent, ErrorStateComponent, EmptyStateComponent, PaginationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (error(); as err) {
      <app-error-state title="No hemos podido cargar tus pedidos" [error]="err" (retry)="load()" />
    } @else if (!data()) {
      <app-skeleton variant="table" [count]="3" label="Cargando tus pedidos…" />
    } @else if (data()!.items.length === 0) {
      <app-empty-state icon="package" title="Aún no has comprado nada" message="Con «Comprar ya» en la ficha de un anuncio, o pagando una oferta que te acepten, tus pedidos aparecerán aquí con su comprobante." />
      <div class="mt-4 flex justify-center"><a routerLink="/shop" class="btn btn-primary">Ir a la tienda</a></div>
    } @else {
      <ul class="space-y-3" aria-label="Tus pedidos">
        @for (o of data()!.items; track o._id) {
          <li class="rounded-lg border bg-surface p-4 sm:p-5" [class]="needsMe(o) ? 'border-warning-line ring-1 ring-warning-line' : 'border-line'">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p class="font-semibold tabular-nums text-ink">{{ o.number }}</p>
                <p class="text-xs text-ink-muted"><time [attr.datetime]="o.createdAt">{{ o.createdAt | date: "d 'de' MMMM 'de' y, HH:mm" : undefined : 'es-ES' }}</time></p>
              </div>
              <app-badge [tone]="tones[o.status]">{{ labels[o.status] }}</app-badge>
            </div>

            <ul class="mt-3 divide-y divide-line border-y border-line">
              @for (item of o.items; track item._id) {
                <li class="flex items-center gap-3 py-2">
                  <app-product-image class="h-[3.75rem] w-12 shrink-0 overflow-hidden rounded" [src]="item.imageUrl ?? undefined" [alt]="item.title" sizes="3rem" [compact]="true" />
                  <div class="min-w-0 flex-1">
                    <p class="truncate text-sm font-medium text-ink">{{ item.title }}</p>
                    <p class="text-xs text-ink-muted">{{ item.variantLabel ?? 'Única' }} · {{ item.seller.name }}</p>
                  </div>
                  <span class="shrink-0 text-sm font-semibold tabular-nums">{{ item.unitPrice | price }}</span>
                </li>
              }
            </ul>

            <div class="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p class="text-sm">
                <span class="text-ink-muted">Total</span>
                <strong class="ml-1 text-base tabular-nums text-ink">{{ o.total | price }}</strong>
                @if (o.offerId) {
                  <span class="ml-2 text-xs text-ink-muted">· precio de tu oferta</span>
                }
              </p>
              <div class="flex flex-wrap gap-2">
                @if (o.can.pay && secondsLeft(o) > 0) {
                  <a [routerLink]="['/checkout', o._id]" class="btn btn-primary btn-sm">
                    <app-icon name="card" [size]="16" />
                    Pagar ahora · <span class="tabular-nums">{{ clock(secondsLeft(o)) }}</span>
                  </a>
                } @else {
                  <a [routerLink]="['/orders', o._id]" class="btn btn-secondary btn-sm">
                    <app-icon name="package" [size]="16" />
                    {{ toConfirm(o) ? 'Confirmar recepción' : 'Ver comprobante' }}
                  </a>
                }
              </div>
            </div>
            @if (o.closeReasonText && o.status !== 'paid') {
              <p class="mt-2 text-sm text-ink-muted">{{ o.closeReasonText }}</p>
            }
          </li>
        }
      </ul>

      @if (data()!.pagination.totalPages > 1) {
        <div class="mt-6">
          <app-pagination [page]="data()!.pagination.page" [totalPages]="data()!.pagination.totalPages" label="Páginas de tus pedidos" (pageChange)="goToPage($event)" />
        </div>
      }
    }
  `,
})
export class OrdersPanelComponent implements OnDestroy {
  private readonly orders = inject(OrdersService);
  private readonly router = inject(Router);

  readonly page = input(1);

  protected readonly labels = ORDER_STATE_LABELS;
  protected readonly tones = ORDER_STATE_TONES;
  protected readonly clock = clockText;
  protected readonly toConfirm = toConfirm;
  protected readonly data = signal<OrderPage | null>(null);
  protected readonly error = signal<ApiError | null>(null);

  /** Cada segundo, para la cuenta atrás de los pendientes de pago. */
  private readonly now = signal(Date.now());
  private readonly loadedAt = signal(Date.now());
  private readonly timer = setInterval(() => this.now.set(Date.now()), 1000);
  private controller: AbortController | null = null;

  constructor() {
    effect(() => {
      const page = this.page();
      untracked(() => void this.load(page));
    });
  }

  ngOnDestroy(): void {
    this.controller?.abort();
    clearInterval(this.timer);
  }

  protected async load(page = this.page()): Promise<void> {
    this.controller?.abort();
    const controller = (this.controller = new AbortController());
    this.data.set(null);
    this.error.set(null);
    try {
      const result = await this.orders.mine({ page, limit: PAGE_SIZE }, controller.signal);
      this.loadedAt.set(Date.now());
      this.data.set(result);
    } catch (error) {
      if (!isAbortError(error)) this.error.set(toApiError(error));
    }
  }

  /** Lo que queda para pagarlo, contado desde que llegó la respuesta (con los segundos del servidor). */
  protected secondsLeft(order: Order): number {
    return Math.max(0, order.secondsLeft - Math.floor((this.now() - this.loadedAt()) / 1000));
  }

  protected needsMe(order: Order): boolean {
    return (order.can.pay && this.secondsLeft(order) > 0) || toConfirm(order);
  }

  protected goToPage(page: number): void {
    void this.router.navigate([], { queryParams: { page: page > 1 ? page : null }, queryParamsHandling: 'merge' });
  }
}
