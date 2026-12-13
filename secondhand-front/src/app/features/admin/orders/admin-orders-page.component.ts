import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnChanges, OnDestroy, computed, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiError, isAbortError, toApiError } from '../../../core/models/api-error.model';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { PaginationComponent } from '../../../shared/components/pagination/pagination.component';
import { SkeletonComponent } from '../../../shared/components/skeleton/skeleton.component';
import { BadgeComponent } from '../../../shared/ui/badge.component';
import { IconComponent } from '../../../shared/ui/icon.component';
import { PricePipe } from '../../../shared/utils/price.pipe';
import { ORDER_STATES, ORDER_STATE_LABELS, ORDER_STATE_TONES, Order, OrderPage, OrderState, PAYMENT_STATE_LABELS } from '../../checkout/models/order.model';
import { AdminOrderFilters, AdminOrdersService } from './admin-orders.service';

const isOrderState = (value: string | undefined): value is OrderState => ORDER_STATES.includes(value as OrderState);

/**
 * Pedidos (`/admin/orders`, pizarra ⑤): todos, los más recientes primero, con filtros por estado, número, comprador,
 * vendedor y fechas. Los filtros van en la URL (`?status=paid&buyer=juan`): recargar o compartir el enlace deja lo
 * mismo. Solo lectura: cada fila lleva a su detalle, donde está «Reembolsar».
 */
@Component({
  selector: 'app-admin-orders-page',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, DatePipe, PricePipe, BadgeComponent, IconComponent, SkeletonComponent, ErrorStateComponent, EmptyStateComponent, PaginationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-6xl">
      <header class="mb-5">
        <h1 class="page-title">Pedidos</h1>
        <p class="mt-1 text-sm text-ink-muted">Todas las compras de la tienda y su pago con Stripe (modo de prueba). Abre uno para ver sus ventas o reembolsarlo.</p>
      </header>

      <!-- Filtros: al enviarlos van a la URL, y la URL es la que manda -->
      <form [formGroup]="form" (ngSubmit)="apply()" class="mb-5 grid gap-3 rounded-lg border border-line bg-surface p-4 sm:grid-cols-3 xl:grid-cols-6" aria-label="Filtrar pedidos">
        <div>
          <label for="f-status" class="field-label">Estado</label>
          <select id="f-status" class="field-control" formControlName="status">
            <option value="">Todos</option>
            @for (state of states; track state) {
              <option [value]="state">{{ labels[state] }}</option>
            }
          </select>
        </div>
        <div>
          <label for="f-number" class="field-label">Número</label>
          <input id="f-number" class="field-control font-mono" formControlName="number" placeholder="RV-2026-…" autocomplete="off" />
        </div>
        <div>
          <label for="f-buyer" class="field-label">Comprador</label>
          <input id="f-buyer" class="field-control" formControlName="buyer" placeholder="Nombre o email" autocomplete="off" />
        </div>
        <div>
          <label for="f-seller" class="field-label">Vendedor</label>
          <input id="f-seller" class="field-control" formControlName="seller" placeholder="Nombre o email" autocomplete="off" />
        </div>
        <div>
          <label for="f-from" class="field-label">Desde</label>
          <input id="f-from" type="date" class="field-control" formControlName="from" />
        </div>
        <div>
          <label for="f-to" class="field-label">Hasta</label>
          <input id="f-to" type="date" class="field-control" formControlName="to" [min]="form.controls.from.value" />
        </div>
        <div class="flex flex-wrap items-center gap-2 sm:col-span-3 xl:col-span-6">
          <button type="submit" class="btn btn-primary min-h-11 px-4 sm:min-h-9">
            <app-icon name="search" [size]="17" />
            Filtrar
          </button>
          @if (hasFilters()) {
            <button type="button" class="btn btn-ghost min-h-11 px-3 sm:min-h-9" (click)="clear()">Quitar filtros</button>
          }
          @if (data(); as page) {
            <span class="ml-auto text-sm tabular-nums text-ink-muted" role="status">{{ page.pagination.total === 1 ? '1 pedido' : page.pagination.total + ' pedidos' }}</span>
          }
        </div>
      </form>

      @if (error(); as err) {
        <app-error-state title="No hemos podido cargar los pedidos" [error]="err" (retry)="load()" />
      } @else if (!data()) {
        <app-skeleton variant="table" [count]="6" label="Cargando pedidos…" />
      } @else if (data()!.items.length === 0) {
        @if (hasFilters()) {
          <app-empty-state icon="search" title="Ningún pedido con esos filtros" message="Prueba con otras fechas o quita algún filtro." />
        } @else {
          <app-empty-state icon="card" title="Todavía no hay pedidos" message="Cuando alguien use «Comprar ya» o pague una oferta, el pedido aparecerá aquí." />
        }
      } @else {
        <!-- Escritorio: tabla -->
        <div class="hidden overflow-x-auto rounded-lg border border-line bg-surface md:block">
          <table class="w-full text-left text-sm">
            <caption class="sr-only">Pedidos</caption>
            <thead class="border-b border-line bg-canvas/70 text-xs font-medium text-ink-muted">
              <tr>
                <th scope="col" class="py-3 pl-5 pr-3 font-medium">Pedido</th>
                <th scope="col" class="px-3 py-3 font-medium">Comprador</th>
                <th scope="col" class="hidden px-3 py-3 font-medium lg:table-cell">Vendedores</th>
                <th scope="col" class="px-3 py-3 text-right font-medium">Total</th>
                <th scope="col" class="px-3 py-3 font-medium">Estado</th>
                <th scope="col" class="hidden px-3 py-3 font-medium xl:table-cell">Pago</th>
                <th scope="col" class="py-3 pl-3 pr-5"><span class="sr-only">Ver</span></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-line">
              @for (order of data()!.items; track order._id) {
                <tr class="transition-colors duration-150 hover:bg-canvas/60">
                  <td class="py-2.5 pl-5 pr-3">
                    <a [routerLink]="['/admin/orders', order._id]" class="tap font-mono font-medium text-ink hover:underline">{{ order.number }}</a>
                    <p class="text-xs text-ink-muted">
                      <time [attr.datetime]="order.createdAt">{{ order.createdAt | date: 'd MMM y, HH:mm' : undefined : 'es-ES' }}</time>
                      · {{ order.totalItems === 1 ? '1 artículo' : order.totalItems + ' artículos' }}
                    </p>
                  </td>
                  <td class="px-3 text-ink">{{ order.buyer.name }}</td>
                  <td class="hidden max-w-[14rem] truncate px-3 text-ink-muted lg:table-cell" [title]="sellersOf(order)">{{ sellersOf(order) }}</td>
                  <td class="px-3 text-right font-semibold tabular-nums text-ink">{{ order.total | price }}</td>
                  <td class="px-3"><app-badge [tone]="tones[order.status]">{{ labels[order.status] }}</app-badge></td>
                  <td class="hidden px-3 text-ink-muted xl:table-cell">{{ order.admin?.payment ? paymentLabels[order.admin!.payment!.status] : '—' }}</td>
                  <td class="py-2.5 pl-3 pr-5 text-right">
                    <a [routerLink]="['/admin/orders', order._id]" class="btn btn-ghost min-h-11 px-3 text-sm sm:min-h-9" [attr.aria-label]="'Ver el pedido ' + order.number">
                      Ver
                      <app-icon name="chevronRight" [size]="16" />
                    </a>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <!-- Móvil: tarjetas -->
        <ul class="space-y-3 md:hidden">
          @for (order of data()!.items; track order._id) {
            <li>
              <a [routerLink]="['/admin/orders', order._id]" class="block rounded-lg border border-line bg-surface p-4 transition-colors hover:bg-canvas/60">
                <div class="flex items-start justify-between gap-3">
                  <div class="min-w-0">
                    <p class="font-mono font-medium text-ink">{{ order.number }}</p>
                    <p class="text-xs text-ink-muted">{{ order.createdAt | date: 'd MMM y, HH:mm' : undefined : 'es-ES' }} · {{ order.buyer.name }}</p>
                  </div>
                  <app-badge [tone]="tones[order.status]">{{ labels[order.status] }}</app-badge>
                </div>
                <div class="mt-2 flex items-baseline justify-between gap-3 text-sm">
                  <span class="truncate text-ink-muted">{{ sellersOf(order) }}</span>
                  <span class="font-semibold tabular-nums text-ink">{{ order.total | price }}</span>
                </div>
              </a>
            </li>
          }
        </ul>

        @if (data()!.pagination.totalPages > 1) {
          <div class="mt-6">
            <app-pagination label="Páginas de pedidos" [page]="pageNumber()" [totalPages]="data()!.pagination.totalPages" (pageChange)="goTo($event)" />
          </div>
        }
      }
    </div>
  `,
})
export class AdminOrdersPageComponent implements OnChanges, OnDestroy {
  private readonly orders = inject(AdminOrdersService);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);

  /** Query params (`withComponentInputBinding`). */
  readonly status = input<string | undefined>();
  readonly number = input<string | undefined>();
  readonly buyer = input<string | undefined>();
  readonly seller = input<string | undefined>();
  readonly from = input<string | undefined>();
  readonly to = input<string | undefined>();
  readonly page = input<string | undefined>();

  protected readonly states = ORDER_STATES;
  protected readonly labels = ORDER_STATE_LABELS;
  protected readonly tones = ORDER_STATE_TONES;
  protected readonly paymentLabels = PAYMENT_STATE_LABELS;

  protected readonly form = this.fb.group({ status: '', number: '', buyer: '', seller: '', from: '', to: '' });
  protected readonly data = signal<OrderPage | null>(null);
  protected readonly error = signal<ApiError | null>(null);
  protected readonly pageNumber = computed(() => Math.max(1, Number.parseInt(this.page() ?? '1', 10) || 1));
  protected readonly hasFilters = computed(() => Object.values(this.filters()).some((value) => value !== undefined));

  /** Los filtros tal como están en la URL (lo que manda). Un estado desconocido se ignora. */
  private readonly filters = computed<Omit<AdminOrderFilters, 'page'>>(() => ({
    status: isOrderState(this.status()) ? (this.status() as OrderState) : undefined,
    number: this.number() || undefined,
    buyer: this.buyer() || undefined,
    seller: this.seller() || undefined,
    from: this.from() || undefined,
    to: this.to() || undefined,
  }));

  private controller: AbortController | null = null;

  ngOnChanges(): void {
    const f = this.filters();
    this.form.setValue({ status: f.status ?? '', number: f.number ?? '', buyer: f.buyer ?? '', seller: f.seller ?? '', from: f.from ?? '', to: f.to ?? '' });
    void this.load();
  }

  ngOnDestroy(): void {
    this.controller?.abort();
  }

  /** Al cambiar de filtros o de página se cancela la petición anterior: no puede llegar tarde y pisar la nueva. */
  protected async load(): Promise<void> {
    this.controller?.abort();
    const controller = (this.controller = new AbortController());
    this.data.set(null);
    this.error.set(null);
    try {
      this.data.set(await this.orders.list({ ...this.filters(), page: this.pageNumber() }, controller.signal));
    } catch (raw) {
      if (!isAbortError(raw)) this.error.set(toApiError(raw));
    }
  }

  /** Los filtros del formulario, a la URL (vacíos fuera) y a la página 1. */
  protected apply(): void {
    const value = this.form.getRawValue();
    const queryParams = Object.fromEntries(Object.entries(value).map(([key, text]) => [key, text.trim() || null]));
    void this.router.navigate([], { queryParams: { ...queryParams, page: null } });
  }

  protected clear(): void {
    void this.router.navigate([], { queryParams: {} });
  }

  protected goTo(page: number): void {
    void this.router.navigate([], { queryParams: { page: page > 1 ? page : null }, queryParamsHandling: 'merge' });
  }

  protected sellersOf(order: Order): string {
    return (order.admin?.sellers ?? []).map((seller) => seller.name).join(', ') || '—';
  }
}
