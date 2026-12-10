import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { PendingStore } from '../../../../core/activity/pending.store';
import { AlertService } from '../../../../core/services/alert.service';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../../shared/components/error-state/error-state.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { SkeletonComponent } from '../../../../shared/components/skeleton/skeleton.component';
import { AvatarComponent } from '../../../../shared/ui/avatar.component';
import { BadgeComponent } from '../../../../shared/ui/badge.component';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { PricePipe } from '../../../../shared/utils/price.pipe';
import { RelativeTimePipe } from '../../../../shared/utils/relative-time.pipe';
import { ProductImageComponent } from '../../../products/components/product-image/product-image.component';
import { RESERVATION_STATE_LABELS, RESERVATION_STATE_TONES, Reservation, ReservationView, needsMe } from '../../models/reservation.model';
import { ReservationsStore } from '../../store/reservations.store';

const PAGE_SIZE = 20;

/**
 * Mi actividad → Reservas: las que he pedido y las que me han pedido (`?tab=reservas&vista=recibidas`).
 *
 * - Pedidas: a quién, qué, el estado y la cuenta atrás; «Cancelar» mientras esté viva.
 * - Recibidas: «Aceptar» / «Rechazar» la pendiente; en la aceptada, «Marcar como vendida» (crea la venta, que el
 *   comprador confirma en Compras) o «Anular».
 * - Cerradas: por qué (rechazada, para otra persona, caducada…), con el texto que da la API.
 *
 * Qué botones salen lo decide la API (`reservation.can`).
 */
@Component({
  selector: 'app-reservations-panel',
  standalone: true,
  imports: [
    RouterLink,
    DatePipe,
    PricePipe,
    RelativeTimePipe,
    BadgeComponent,
    IconComponent,
    AvatarComponent,
    ProductImageComponent,
    SkeletonComponent,
    ErrorStateComponent,
    EmptyStateComponent,
    PaginationComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="mb-5 flex gap-2" aria-label="Reservas pedidas o recibidas">
      @for (item of views; track item.id) {
        <a
          [routerLink]="[]"
          [queryParams]="{ tab: 'reservas', vista: item.id, page: null }"
          class="rounded-full px-4 inline-flex min-h-11 items-center sm:min-h-9 text-sm font-semibold transition-colors"
          [class]="view() === item.id ? 'bg-brand-600 text-white' : 'bg-canvas text-ink-muted hover:text-ink'"
          [attr.aria-current]="view() === item.id ? 'page' : null"
        >
          {{ item.label }}
          @if (item.id === 'recibidas' && toAnswer()) {
            <span class="ml-1 rounded-full bg-reserve-soft px-1.5 text-xs font-semibold tabular-nums text-reserve-strong">{{ toAnswer() }}</span>
          }
        </a>
      }
    </nav>

    @if (store.error(); as err) {
      <app-error-state title="No hemos podido cargar tus reservas" [error]="err" (retry)="load()" />
    } @else if (!store.page()) {
      <app-skeleton variant="table" [count]="3" label="Cargando tus reservas…" />
    } @else if (store.items().length === 0) {
      @if (view() === 'pedidas') {
        <app-empty-state icon="calendarCheck" title="Aún no has pedido reservas" message="Añade lo que te guste al carrito y, desde allí, pídele la reserva a cada vendedor." />
        <div class="mt-4 flex justify-center"><a routerLink="/cart" class="btn btn-primary">Ir al carrito</a></div>
      } @else {
        <app-empty-state icon="calendarCheck" title="Nadie te ha pedido una reserva todavía" message="Cuando alguien pida una reserva de tus anuncios, la verás aquí para aceptarla o rechazarla." />
      }
    } @else {
      <ul class="space-y-3" [attr.aria-label]="view() === 'pedidas' ? 'Reservas que has pedido' : 'Reservas que te han pedido'">
        @for (r of store.items(); track r._id) {
          <li class="rounded-lg border bg-surface p-4 sm:p-5" [class]="highlight(r) ? 'border-warning-line ring-1 ring-warning-line' : 'border-line'">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="flex items-center gap-3">
                <app-avatar [name]="other(r).name" [src]="other(r).avatarUrl" size="sm" />
                <div>
                  <p class="text-xs text-ink-muted">{{ r.role === 'buyer' ? 'Pedida a' : 'Te la pide' }}</p>
                  @if (other(r).slug) {
                    <a [routerLink]="['/sellers', other(r).slug]" class="tap font-semibold text-ink underline decoration-line-strong underline-offset-4 hover:decoration-accent">{{ other(r).name }}</a>
                  } @else {
                    <span class="font-semibold text-ink">{{ other(r).name }}</span>
                  }
                </div>
              </div>
              <div class="flex flex-col items-end gap-1">
                <app-badge [tone]="tones[r.status]">{{ labels[r.status] }}</app-badge>
                <span class="text-xs text-ink-muted">{{ r.createdAt | relativeTime }}</span>
              </div>
            </div>

            <ul class="mt-3 divide-y divide-line border-y border-line">
              @for (item of r.items; track item.variantId) {
                <li class="flex items-center gap-3 py-2">
                  <app-product-image class="h-[3.75rem] w-12 shrink-0 overflow-hidden rounded" [src]="item.imageUrl ?? undefined" [alt]="item.title" sizes="3rem" [compact]="true" />
                  <div class="min-w-0 flex-1">
                    <a [routerLink]="['/shop', item.slug]" class="tap block truncate text-sm font-medium text-ink hover:underline">{{ item.title }}</a>
                    <span class="text-xs text-ink-muted">{{ item.variantLabel ?? 'Única' }}</span>
                  </div>
                  <span class="shrink-0 text-sm font-semibold tabular-nums">{{ item.unitPrice | price }}</span>
                </li>
              }
            </ul>
            <p class="mt-2 flex justify-between text-sm">
              <span class="text-ink-muted">{{ r.totalItems === 1 ? '1 artículo' : r.totalItems + ' artículos' }}</span>
              <span class="font-semibold tabular-nums">Total {{ r.total | price }}</span>
            </p>

            @if (r.message) {
              <blockquote class="mt-3 rounded-lg bg-canvas px-3 py-2 text-sm text-ink">
                <span class="block text-xs text-ink-muted">{{ r.role === 'seller' ? 'Mensaje de ' + r.buyer.name : 'Tu mensaje' }}</span>
                «{{ r.message }}»
              </blockquote>
            }

            <p class="mt-3 text-sm" [class]="highlight(r) ? 'font-medium text-warning' : 'text-ink-muted'">
              @switch (r.status) {
                @case ('pending') {
                  @if (r.role === 'seller') {
                    Tienes {{ timeLeft(r.expiresAt) }} para contestar. Si la aceptas, sus artículos quedan reservados 7 días.
                  } @else {
                    Esperando a {{ r.seller.name }}: tiene {{ timeLeft(r.expiresAt) }} para contestar. El anuncio sigue a la venta.
                  }
                }
                @case ('accepted') {
                  @if (r.role === 'seller') {
                    Reservada para {{ r.buyer.name }} hasta el {{ r.expiresAt | date: "d 'de' MMMM" : undefined : 'es-ES' }} ({{ timeLeft(r.expiresAt) }}). Cuando se la entregues, márcala como vendida.
                  } @else {
                    {{ r.seller.name }} te la ha reservado hasta el {{ r.expiresAt | date: "d 'de' MMMM" : undefined : 'es-ES' }}. Quedad para la entrega; después tendrás que confirmar la compra.
                  }
                }
                @case ('completed') {
                  @if (r.role === 'buyer') {
                    Vendida. <a [routerLink]="[]" [queryParams]="{ tab: null, vista: null, page: null }" class="tap font-semibold text-ink underline underline-offset-4">Confirma la compra en Compras</a> para poder valoraros.
                  } @else {
                    Vendida. {{ r.buyer.name }} tiene que confirmar la compra; después podréis valoraros.
                  }
                }
                @default {
                  {{ r.closeReasonText }}
                }
              }
            </p>

            @if (r.can.accept || r.can.reject || r.can.complete || r.can.cancel) {
              <div class="mt-4 flex flex-wrap gap-2">
                @if (r.can.accept) {
                  <button type="button" class="btn btn-primary !py-2 text-sm" [disabled]="store.busyId() === r._id" (click)="accept(r)">
                    <app-icon name="checkCircle" [size]="16" />
                    Aceptar
                  </button>
                }
                @if (r.can.complete) {
                  <button type="button" class="btn btn-primary !py-2 text-sm" [disabled]="store.busyId() === r._id" (click)="complete(r)">
                    <app-icon name="checkCircle" [size]="16" />
                    Marcar como vendida
                  </button>
                }
                @if (r.can.reject) {
                  <button type="button" class="btn btn-secondary !py-2 text-sm" [disabled]="store.busyId() === r._id" (click)="reject(r)">Rechazar</button>
                }
                @if (r.can.cancel) {
                  <button type="button" class="btn btn-secondary !py-2 text-sm" [disabled]="store.busyId() === r._id" (click)="cancel(r)">
                    {{ r.role === 'seller' ? 'Anular reserva' : 'Cancelar reserva' }}
                  </button>
                }
              </div>
            }
          </li>
        }
      </ul>

      @if (store.page()!.pagination.totalPages > 1) {
        <div class="mt-6">
          <app-pagination [page]="store.page()!.pagination.page" [totalPages]="store.page()!.pagination.totalPages" label="Páginas de tus reservas" (pageChange)="goToPage($event)" />
        </div>
      }
    }
  `,
})
export class ReservationsPanelComponent implements OnDestroy {
  protected readonly store = inject(ReservationsStore);
  private readonly alert = inject(AlertService);
  private readonly router = inject(Router);
  private readonly pending = inject(PendingStore);

  readonly view = input.required<ReservationView>();
  readonly page = input(1);

  protected readonly views: { id: ReservationView; label: string }[] = [
    { id: 'pedidas', label: 'Pedidas' },
    { id: 'recibidas', label: 'Recibidas' },
  ];
  protected readonly labels = RESERVATION_STATE_LABELS;
  protected readonly tones = RESERVATION_STATE_TONES;
  protected readonly highlight = needsMe;
  protected readonly toAnswer = () => this.pending.counts()?.reservationsToAnswer ?? 0;

  /** La hora, refrescada cada minuto: las cuentas atrás se mantienen al día solas. */
  private readonly now = signal(Date.now());
  private readonly clock = setInterval(() => this.now.set(Date.now()), 60_000);

  constructor() {
    // Cambia la pestaña o la página: se pide (y la anterior se cancela en el store).
    effect(() => {
      const view = this.view();
      const page = this.page();
      untracked(() => void this.store.load(view, page, PAGE_SIZE));
    });
  }

  ngOnDestroy(): void {
    clearInterval(this.clock);
  }

  protected load(): void {
    void this.store.load(this.view(), this.page(), PAGE_SIZE);
  }

  /** La otra parte: el vendedor si la he pedido yo; el comprador si me la han pedido. */
  protected other(reservation: Reservation) {
    return reservation.role === 'buyer' ? reservation.seller : reservation.buyer;
  }

  /** «41 h» / «25 min» / «5 días» hasta `until`. */
  protected timeLeft(until: string): string {
    const minutes = Math.max(0, Math.round((new Date(until).getTime() - this.now()) / 60_000));
    if (minutes >= 48 * 60) return `${Math.floor(minutes / (24 * 60))} días`;
    if (minutes >= 60) return `${Math.floor(minutes / 60)} h`;
    return `${minutes} min`;
  }

  protected goToPage(page: number): void {
    void this.router.navigate([], { queryParams: { page: page > 1 ? page : null }, queryParamsHandling: 'merge' });
  }

  protected async accept(r: Reservation): Promise<void> {
    const ok = await this.alert.confirm({
      title: `¿Aceptar la reserva de ${r.buyer.name}?`,
      text: `${r.items.length === 1 ? 'El artículo queda reservado' : 'Los artículos quedan reservados'} para ${r.buyer.name} durante 7 días y se rechazarán las demás solicitudes de ${r.items.length === 1 ? 'ese artículo' : 'esos artículos'}.`,
      confirmText: 'Aceptar',
      cancelText: 'Volver',
    });
    if (ok && (await this.store.accept(r))) void this.alert.success(`Reservado para ${r.buyer.name}`);
  }

  protected async reject(r: Reservation): Promise<void> {
    const ok = await this.alert.confirm({
      title: '¿Rechazar la reserva?',
      text: `Le diremos a ${r.buyer.name} que no la has aceptado. El anuncio sigue a la venta.`,
      confirmText: 'Rechazar',
      cancelText: 'Volver',
      danger: true,
    });
    if (ok && (await this.store.reject(r))) void this.alert.success('Reserva rechazada');
  }

  protected async complete(r: Reservation): Promise<void> {
    const ok = await this.alert.confirm({
      title: '¿Marcar como vendida?',
      text: `Se registrará la venta a ${r.buyer.name}. ${r.buyer.name} la confirmará en Mi actividad y después podréis valoraros.`,
      confirmText: 'Marcar como vendida',
      cancelText: 'Volver',
    });
    if (ok && (await this.store.complete(r))) void this.alert.success(`Venta registrada. Falta que ${r.buyer.name} la confirme`);
  }

  protected async cancel(r: Reservation): Promise<void> {
    const seller = r.role === 'seller';
    const ok = await this.alert.confirm({
      title: seller ? '¿Anular la reserva?' : '¿Cancelar la reserva?',
      text: seller
        ? `${r.buyer.name} perderá la reserva y los artículos volverán a estar a la venta.`
        : `${r.seller.name} verá que la has cancelado${r.status === 'accepted' ? ' y los artículos volverán a estar a la venta' : ''}.`,
      confirmText: seller ? 'Anular' : 'Cancelar reserva',
      cancelText: 'Volver',
      danger: true,
    });
    if (ok && (await this.store.cancel(r))) void this.alert.success(seller ? 'Reserva anulada' : 'Reserva cancelada');
  }
}
