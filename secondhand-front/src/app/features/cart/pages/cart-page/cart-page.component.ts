import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AlertService } from '../../../../core/services/alert.service';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../../shared/components/error-state/error-state.component';
import { SkeletonComponent } from '../../../../shared/components/skeleton/skeleton.component';
import { AvatarComponent } from '../../../../shared/ui/avatar.component';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { PricePipe } from '../../../../shared/utils/price.pipe';
import { PendingStore } from '../../../../core/activity/pending.store';
import type { Reservation } from '../../../reservations/models/reservation.model';
import { CartItemComponent } from '../../components/cart-item/cart-item.component';
import { ReservationRequestDialogComponent } from '../../components/reservation-request-dialog/reservation-request-dialog.component';
import { CartItem, SellerGroup } from '../../models/cart.model';
import { CartStore } from '../../store/cart.store';

const items = (n: number) => (n === 1 ? '1 artículo' : `${n} artículos`);

/**
 * PageCart (`/cart`, solo con sesión): un bloque por vendedor con sus artículos y su subtotal, y el resumen con el
 * total. Al entrar se vuelve a pedir el carrito: la API lo recalcula (si algo se ha vendido o ha cambiado de precio
 * desde la última vez, aquí se ve).
 */
@Component({
  selector: 'app-cart-page',
  standalone: true,
  imports: [
    RouterLink,
    PricePipe,
    IconComponent,
    AvatarComponent,
    CartItemComponent,
    SkeletonComponent,
    ErrorStateComponent,
    EmptyStateComponent,
    ReservationRequestDialogComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-page py-6 sm:py-10">
      <header class="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Tu carrito</h1>
          @if (store.loaded() && !store.isEmpty()) {
            <p class="mt-1 text-sm text-ink-muted">{{ countText() }}</p>
          }
        </div>
        @if (store.loaded() && !store.isEmpty()) {
          <button type="button" class="btn btn-ghost text-sm" [disabled]="busy()" (click)="clear()">
            <app-icon name="trash" [size]="16" />
            Vaciar carrito
          </button>
        }
      </header>

      @if (sentTo(); as names) {
        <div class="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900" role="status">
          <p class="flex items-center gap-2">
            <app-icon name="checkCircle" [size]="18" />
            <span>{{ sentCount() === 1 ? 'Reserva enviada' : 'Reservas enviadas' }} a <strong>{{ names }}</strong>. Lo verás en Mi actividad cuando {{ sentCount() === 1 ? 'conteste' : 'contesten' }}.</span>
          </p>
          <a routerLink="/activity" [queryParams]="{ tab: 'reservas' }" class="font-semibold text-emerald-900 underline">Ver mis reservas</a>
        </div>
      }

      @if (!store.loaded() && store.error()) {
        <app-error-state title="No hemos podido cargar tu carrito" [error]="store.error()" (retry)="store.load(true)" />
      } @else if (!store.loaded()) {
        <app-skeleton variant="table" label="Cargando tu carrito…" />
      } @else if (store.isEmpty()) {
        <app-empty-state icon="cart" title="Tu carrito está vacío" message="Añade lo que te interese desde la ficha de cada anuncio y aquí lo tendrás agrupado por vendedor." />
        <div class="mt-4 flex justify-center">
          <a routerLink="/shop" class="btn btn-primary">
            <app-icon name="store" [size]="18" />
            Ir a la tienda
          </a>
        </div>
      } @else {
        @if (store.unavailableCount() > 0) {
          <div class="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p class="flex items-center gap-2">
              <app-icon name="eyeOff" [size]="18" />
              <span><strong>{{ unavailableText() }}</strong> ya no {{ store.unavailableCount() === 1 ? 'está disponible' : 'están disponibles' }} y no cuenta{{ store.unavailableCount() === 1 ? '' : 'n' }} en el total.</span>
            </p>
            <button type="button" class="btn btn-secondary !py-1.5 text-sm" [disabled]="busy()" (click)="removeUnavailable()">
              Quitar{{ store.unavailableCount() === 1 ? 'lo' : 'los' }}
            </button>
          </div>
        }

        <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
          <div class="space-y-5" [class.opacity-70]="store.loading()">
            @for (group of store.groups(); track group.seller._id) {
              <section class="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5" [attr.aria-label]="'Artículos de ' + group.seller.name">
                <header class="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
                  <div class="flex items-center gap-3">
                    <app-avatar [name]="group.seller.name" [src]="group.seller.avatarUrl" size="sm" />
                    <div>
                      <p class="text-xs text-ink-muted">Vendedor</p>
                      @if (group.seller.slug) {
                        <a [routerLink]="['/sellers', group.seller.slug]" class="font-semibold text-primary-700 hover:underline">{{ group.seller.name }}</a>
                      } @else {
                        <span class="font-semibold text-ink">{{ group.seller.name }}</span>
                      }
                    </div>
                  </div>
                  <p class="text-sm text-ink-muted">
                    Subtotal <strong class="ml-1 text-base text-ink tabular-nums">{{ group.subtotal | price }}</strong>
                  </p>
                </header>

                <ul class="divide-y divide-line">
                  @for (item of group.items; track item._id) {
                    <li>
                      <app-cart-item [item]="item" [busy]="busy()" (remove)="remove(item)" (quantityChange)="updateQuantity(item, $event)" />
                    </li>
                  }
                </ul>

                <footer class="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
                  <p class="text-xs text-ink-muted">{{ group.availableCount > 0 ? 'Le pides la reserva a ' + group.seller.name + ' y, si la acepta, acordáis el pago y la entrega.' : 'Nada de este vendedor se puede comprar ahora.' }}</p>
                  @if (group.availableCount > 0) {
                    <button type="button" class="btn btn-accent !py-2 text-sm" [disabled]="busy()" (click)="requesting.set([group])">
                      <app-icon name="calendarCheck" [size]="16" />
                      Pedir reserva
                    </button>
                  }
                </footer>
              </section>
            }
          </div>

          <aside class="rounded-2xl border border-line bg-surface p-5 shadow-card lg:sticky lg:top-24" aria-labelledby="cart-summary">
            <h2 id="cart-summary" class="text-base font-semibold text-ink">Resumen</h2>
            <dl class="mt-4 space-y-2 text-sm">
              <div class="flex justify-between gap-3">
                <dt class="text-ink-muted">Artículos disponibles</dt>
                <dd class="font-medium tabular-nums text-ink">{{ store.totalItems() }}</dd>
              </div>
              @if (store.unavailableCount() > 0) {
                <div class="flex justify-between gap-3">
                  <dt class="text-ink-muted">No disponibles</dt>
                  <dd class="font-medium tabular-nums text-ink-muted">{{ store.unavailableCount() }}</dd>
                </div>
              }
              <div class="flex justify-between gap-3">
                <dt class="text-ink-muted">Vendedores</dt>
                <dd class="font-medium tabular-nums text-ink">{{ store.groups().length }}</dd>
              </div>
              <div class="flex items-baseline justify-between gap-3 border-t border-line pt-3">
                <dt class="font-semibold text-ink">Total</dt>
                <dd class="text-2xl font-bold tabular-nums text-ink">{{ store.total() | price }}</dd>
              </div>
            </dl>
            @if (reservable().length > 1) {
              <button type="button" class="btn btn-accent mt-5 w-full" [disabled]="busy()" (click)="requesting.set(reservable())">
                <app-icon name="calendarCheck" [size]="18" />
                Pedir todo ({{ reservable().length }} reservas)
              </button>
            }
            <p class="mt-4 text-xs leading-relaxed text-ink-muted">
              En Revishop no se paga desde la web: cada vendedor acepta tu reserva y acordáis el pago y la entrega.
              Los precios se comprueban cada vez que abres el carrito.
            </p>
          </aside>
        </div>

        <!-- El lector de pantalla oye el total cuando cambia (quitar, vaciar…). -->
        <p class="sr-only" aria-live="polite">Total {{ store.total() | price }}, {{ itemsText(store.totalItems()) }} disponibles.</p>
      }
    </div>

    @if (requesting(); as groups) {
      <app-reservation-request-dialog [groups]="groups" (requested)="onRequested($event)" (closed)="requesting.set(null)" />
    }
  `,
})
export class CartPageComponent implements OnInit {
  protected readonly store = inject(CartStore);
  private readonly alert = inject(AlertService);
  private readonly pending = inject(PendingStore);

  /** Una operación de todo el carrito en marcha (vaciar, quitar los no disponibles). */
  protected readonly busy = signal(false);
  protected readonly itemsText = items;
  protected readonly countText = computed(() => `${items(this.store.count())} de ${this.store.groups().length === 1 ? '1 vendedor' : `${this.store.groups().length} vendedores`}`);
  protected readonly unavailableText = computed(() => items(this.store.unavailableCount()));

  /** Los bloques a los que se les está pidiendo la reserva (abre el diálogo). */
  protected readonly requesting = signal<SellerGroup[] | null>(null);
  /** A quién se ha enviado la última (el aviso verde con el enlace a Mi actividad). */
  protected readonly sentTo = signal<string | null>(null);
  protected readonly sentCount = signal(0);
  /** Los bloques con algo que se pueda reservar. */
  protected readonly reservable = computed(() => this.store.groups().filter((group) => group.availableCount > 0));

  protected onRequested(reservations: Reservation[]): void {
    const names = reservations.map((reservation) => reservation.seller.name);
    const text = names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names.at(-1)}` : names[0];
    this.sentTo.set(text);
    this.sentCount.set(names.length);
    void this.alert.success(names.length > 1 ? `Reservas enviadas a ${text}` : `Reserva enviada a ${text}`);
    void this.pending.refresh();
  }

  ngOnInit(): void {
    // Siempre al día: lo que se vendió o cambió de precio desde la última vez.
    void this.store.load(true);
  }

  protected async remove(item: CartItem): Promise<void> {
    try {
      await this.store.remove(item);
    } catch {
      // El errorInterceptor ya ha avisado y el artículo ha vuelto a su sitio.
    }
  }

  protected async updateQuantity(item: CartItem, quantity: number): Promise<void> {
    try {
      await this.store.updateQuantity(item, quantity);
    } catch (error) {
      void this.alert.error(error instanceof Error ? error.message : 'No se ha podido cambiar la cantidad');
    }
  }

  protected async removeUnavailable(): Promise<void> {
    await this.run(async () => {
      const removed = await this.store.removeUnavailable();
      if (removed) void this.alert.success(removed === 1 ? 'Se ha quitado 1 artículo' : `Se han quitado ${removed} artículos`);
    });
  }

  protected async clear(): Promise<void> {
    const confirmed = await this.alert.confirm({
      title: '¿Vaciar el carrito?',
      text: 'Se quitarán todos los artículos. Los anuncios siguen en la tienda.',
      confirmText: 'Vaciar',
      danger: true,
    });
    if (confirmed) await this.run(() => this.store.clear());
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    try {
      await action();
    } catch {
      // El errorInterceptor ya ha avisado.
    } finally {
      this.busy.set(false);
    }
  }
}
