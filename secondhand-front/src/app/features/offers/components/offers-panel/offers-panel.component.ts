import { ChangeDetectionStrategy, Component, OnDestroy, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { PendingStore } from '../../../../core/activity/pending.store';
import { ApiError } from '../../../../core/models/api-error.model';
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
import { timeLeftText } from '../../../../shared/utils/time-left';
import { CheckoutStore } from '../../../checkout/store/checkout.store';
import { ProductImageComponent } from '../../../products/components/product-image/product-image.component';
import { OFFER_STATE_LABELS, OFFER_STATE_TONES, Offer, OfferView, offerNeedsMe } from '../../models/offer.model';
import { OffersStore } from '../../store/offers.store';

const PAGE_SIZE = 20;

/**
 * Mi actividad → Ofertas: las que he hecho y las que me han hecho (`?tab=ofertas&vista=recibidas`).
 *
 * - Enviadas: a quién, por cuánto y el estado. «Retirar» mientras esté pendiente; aceptada, «Pagar ahora · quedan
 *   23 h» (crea el pedido y lleva a la página de pago).
 * - Recibidas: «Aceptar» (el artículo queda reservado para ese comprador y las demás ofertas se rechazan) o «Rechazar».
 * - Cerradas: por qué, con el texto de la API.
 *
 * Qué botones salen lo decide la API (`offer.can`).
 */
@Component({
  selector: 'app-offers-panel',
  standalone: true,
  imports: [
    RouterLink,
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
    <nav class="mb-5 flex gap-2" aria-label="Ofertas enviadas o recibidas">
      @for (item of views; track item.id) {
        <a
          [routerLink]="[]"
          [queryParams]="{ tab: 'ofertas', vista: item.id, page: null }"
          class="inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold transition-colors sm:min-h-9"
          [class]="view() === item.id ? 'bg-brand-600 text-white' : 'bg-canvas text-ink-muted hover:text-ink'"
          [attr.aria-current]="view() === item.id ? 'page' : null"
        >
          {{ item.label }}
          @if (badgeOf(item.id); as count) {
            <span class="ml-1 rounded-full bg-reserve-soft px-1.5 text-xs font-semibold tabular-nums text-reserve-strong">{{ count }}</span>
          }
        </a>
      }
    </nav>

    @if (store.error(); as err) {
      <app-error-state title="No hemos podido cargar tus ofertas" [error]="err" (retry)="load()" />
    } @else if (!store.page()) {
      <app-skeleton variant="table" [count]="3" label="Cargando tus ofertas…" />
    } @else if (store.items().length === 0) {
      @if (view() === 'enviadas') {
        <app-empty-state icon="tag" title="Aún no has hecho ofertas" message="¿Algo te parece caro? En la ficha del anuncio, «Hacer oferta»: el vendedor tiene 3 días para contestar." />
        <div class="mt-4 flex justify-center"><a routerLink="/shop" class="btn btn-primary">Ir a la tienda</a></div>
      } @else {
        <app-empty-state icon="tag" title="Nadie te ha hecho una oferta todavía" message="Cuando alguien te ofrezca un precio por uno de tus anuncios, la verás aquí para aceptarla o rechazarla." />
      }
    } @else {
      <ul class="space-y-3" [attr.aria-label]="view() === 'enviadas' ? 'Ofertas que has hecho' : 'Ofertas que te han hecho'">
        @for (o of store.items(); track o._id) {
          <li class="rounded-lg border bg-surface p-4 sm:p-5" [class]="highlight(o) ? 'border-warning-line ring-1 ring-warning-line' : 'border-line'">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="flex items-center gap-3">
                <app-avatar [name]="other(o).name" [src]="other(o).avatarUrl" size="sm" />
                <div>
                  <p class="text-xs text-ink-muted">{{ o.role === 'buyer' ? 'Oferta a' : 'Oferta de' }}</p>
                  @if (other(o).slug) {
                    <a [routerLink]="['/sellers', other(o).slug]" class="tap font-semibold text-ink underline decoration-line-strong underline-offset-4 hover:decoration-accent">{{ other(o).name }}</a>
                  } @else {
                    <span class="font-semibold text-ink">{{ other(o).name }}</span>
                  }
                </div>
              </div>
              <div class="flex flex-col items-end gap-1">
                <app-badge [tone]="tones[o.status]">{{ labels[o.status] }}</app-badge>
                <span class="text-xs text-ink-muted">{{ o.createdAt | relativeTime }}</span>
              </div>
            </div>

            <div class="mt-3 flex items-center gap-3 border-y border-line py-2">
              <app-product-image class="h-[3.75rem] w-12 shrink-0 overflow-hidden rounded" [src]="o.imageUrl ?? undefined" [alt]="o.product.title" sizes="3rem" [compact]="true" />
              <div class="min-w-0 flex-1">
                @if (o.product.slug) {
                  <a [routerLink]="['/shop', o.product.slug]" class="tap block truncate text-sm font-medium text-ink hover:underline">{{ o.product.title }}</a>
                } @else {
                  <span class="block truncate text-sm font-medium text-ink">{{ o.product.title }}</span>
                }
                <span class="text-xs text-ink-muted">{{ o.variantLabel ?? 'Única' }}</span>
              </div>
              <div class="shrink-0 text-right">
                <p class="text-base font-semibold tabular-nums text-ink">{{ o.amount | price }}</p>
                <p class="text-xs tabular-nums text-ink-muted"><s>{{ o.listPrice | price }}</s> · −{{ o.discountPercent }} %</p>
              </div>
            </div>

            @if (o.message) {
              <blockquote class="mt-3 rounded-lg bg-canvas px-3 py-2 text-sm text-ink">
                <span class="block text-xs text-ink-muted">{{ o.role === 'seller' ? 'Mensaje de ' + o.buyer.name : 'Tu mensaje' }}</span>
                «{{ o.message }}»
              </blockquote>
            }

            <p class="mt-3 text-sm" [class]="highlight(o) ? 'font-medium text-warning' : 'text-ink-muted'">
              @switch (o.status) {
                @case ('pending') {
                  @if (o.role === 'seller') {
                    Tienes {{ timeLeft(o.expiresAt) }} para contestar. Si la aceptas, el artículo queda reservado para {{ o.buyer.name }} hasta que lo pague.
                  } @else {
                    Esperando a {{ o.seller.name }}: tiene {{ timeLeft(o.expiresAt) }} para contestar. Mientras, el anuncio sigue a la venta.
                  }
                }
                @case ('accepted') {
                  @if (o.role === 'buyer') {
                    {{ o.seller.name }} la ha aceptado y te lo guarda: págalo antes de {{ timeLeft(o.expiresAt) }} o volverá a estar a la venta.
                  } @else {
                    Reservado para {{ o.buyer.name }}: tiene {{ timeLeft(o.expiresAt) }} para pagarlo. Si no, volverá a estar a la venta.
                  }
                }
                @case ('used') {
                  @if (o.role === 'buyer') {
                    Comprado a este precio.
                    @if (o.orderId) {
                      <a [routerLink]="['/orders', o.orderId]" class="tap font-semibold text-ink underline underline-offset-4">Ver el pedido</a>
                    }
                  } @else {
                    {{ o.buyer.name }} lo ha comprado a este precio. Lo verás en Ventas cuando se cobre.
                  }
                }
                @default {
                  {{ o.closeReasonText }}
                }
              }
            </p>

            @if (o.can.accept || o.can.reject || o.can.withdraw || o.can.pay) {
              <div class="mt-4 flex flex-wrap gap-2">
                @if (o.can.pay) {
                  <button type="button" class="btn btn-primary !py-2 text-sm" [disabled]="busy(o)" [attr.aria-busy]="checkout.starting() === o._id" (click)="pay(o)">
                    <app-icon name="card" [size]="16" />
                    {{ checkout.starting() === o._id ? 'Preparando el pago…' : 'Pagar ahora · quedan ' + timeLeft(o.expiresAt) }}
                  </button>
                }
                @if (o.can.accept) {
                  <button type="button" class="btn btn-primary !py-2 text-sm" [disabled]="busy(o)" (click)="accept(o)">
                    <app-icon name="checkCircle" [size]="16" />
                    Aceptar {{ o.amount | price }}
                  </button>
                }
                @if (o.can.reject) {
                  <button type="button" class="btn btn-secondary !py-2 text-sm" [disabled]="busy(o)" (click)="reject(o)">Rechazar</button>
                }
                @if (o.can.withdraw) {
                  <button type="button" class="btn btn-secondary !py-2 text-sm" [disabled]="busy(o)" (click)="withdraw(o)">Retirar oferta</button>
                }
              </div>
              @if (payError()?.id === o._id) {
                <p class="mt-2 text-sm font-medium text-danger" role="alert">{{ payError()?.text }}</p>
              }
            }
          </li>
        }
      </ul>

      @if (store.page()!.pagination.totalPages > 1) {
        <div class="mt-6">
          <app-pagination [page]="store.page()!.pagination.page" [totalPages]="store.page()!.pagination.totalPages" label="Páginas de tus ofertas" (pageChange)="goToPage($event)" />
        </div>
      }
    }
  `,
})
export class OffersPanelComponent implements OnDestroy {
  protected readonly store = inject(OffersStore);
  protected readonly checkout = inject(CheckoutStore);
  private readonly alert = inject(AlertService);
  private readonly router = inject(Router);
  private readonly pending = inject(PendingStore);

  readonly view = input.required<OfferView>();
  readonly page = input(1);

  protected readonly views: { id: OfferView; label: string }[] = [
    { id: 'enviadas', label: 'Enviadas' },
    { id: 'recibidas', label: 'Recibidas' },
  ];
  protected readonly labels = OFFER_STATE_LABELS;
  protected readonly tones = OFFER_STATE_TONES;
  protected readonly highlight = offerNeedsMe;
  /** «Pagar ahora» que ha fallado (ya no está libre…): el motivo, debajo de esa oferta. */
  protected readonly payError = signal<{ id: string; text: string } | null>(null);

  /** La hora, refrescada cada minuto: las cuentas atrás se mantienen al día solas. */
  private readonly now = signal(Date.now());
  private readonly clock = setInterval(() => this.now.set(Date.now()), 60_000);

  constructor() {
    // Cambia la vista o la página: se pide (y la anterior se cancela en el store).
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

  /** El número de cada vista: lo que me toca hacer (contestar o pagar). */
  protected badgeOf(view: OfferView): number {
    const counts = this.pending.counts();
    return (view === 'recibidas' ? counts?.offersToAnswer : counts?.offersToPay) ?? 0;
  }

  /** La otra parte: el vendedor si la he hecho yo; el comprador si me la han hecho. */
  protected other(offer: Offer) {
    return offer.role === 'buyer' ? offer.seller : offer.buyer;
  }

  protected busy(offer: Offer): boolean {
    return this.store.busyId() === offer._id || this.checkout.starting() !== null;
  }

  protected timeLeft(until: string): string {
    return timeLeftText(until, this.now());
  }

  protected goToPage(page: number): void {
    void this.router.navigate([], { queryParams: { page: page > 1 ? page : null }, queryParamsHandling: 'merge' });
  }

  protected async pay(offer: Offer): Promise<void> {
    this.payError.set(null);
    try {
      await this.checkout.payOffer(offer._id);
    } catch (error) {
      this.payError.set({ id: offer._id, text: error instanceof ApiError ? (error.errors[0]?.message ?? error.message) : 'No se ha podido preparar el pago.' });
      this.load();
    }
  }

  protected async accept(offer: Offer): Promise<void> {
    const ok = await this.alert.confirm({
      title: `¿Aceptar ${new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(offer.amount)}?`,
      text: `«${offer.product.title}» queda reservado para ${offer.buyer.name}, que tendrá 24 h para pagarlo con tarjeta. Las demás ofertas por este artículo se rechazarán.`,
      confirmText: 'Aceptar oferta',
      cancelText: 'Volver',
    });
    if (ok && (await this.store.accept(offer))) void this.alert.success(`Oferta aceptada. Reservado para ${offer.buyer.name}`);
  }

  protected async reject(offer: Offer): Promise<void> {
    const ok = await this.alert.confirm({
      title: '¿Rechazar la oferta?',
      text: `Le diremos a ${offer.buyer.name} que no la aceptas. Podrá hacerte otra. El anuncio sigue a la venta.`,
      confirmText: 'Rechazar',
      cancelText: 'Volver',
      danger: true,
    });
    if (ok && (await this.store.reject(offer))) void this.alert.success('Oferta rechazada');
  }

  protected async withdraw(offer: Offer): Promise<void> {
    const ok = await this.alert.confirm({
      title: '¿Retirar la oferta?',
      text: `${offer.seller.name} ya no podrá aceptarla. Puedes hacerle otra cuando quieras.`,
      confirmText: 'Retirar',
      cancelText: 'Volver',
      danger: true,
    });
    if (ok && (await this.store.withdraw(offer))) void this.alert.success('Oferta retirada');
  }
}
