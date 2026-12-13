import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AlertService } from '../../../../core/services/alert.service';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../../shared/components/error-state/error-state.component';
import { SkeletonComponent } from '../../../../shared/components/skeleton/skeleton.component';
import { AvatarComponent } from '../../../../shared/ui/avatar.component';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { PricePipe } from '../../../../shared/utils/price.pipe';
import { ApiError } from '../../../../core/models/api-error.model';
import { CheckoutStore } from '../../../checkout/store/checkout.store';
import { CartItemComponent } from '../../components/cart-item/cart-item.component';
import { CartItem, SellerGroup } from '../../models/cart.model';
import { CartStore } from '../../store/cart.store';

const items = (n: number) => (n === 1 ? '1 artículo' : `${n} artículos`);

/**
 * PageCart (`/cart`, solo con sesión): un bloque por vendedor con sus artículos y su subtotal, y el resumen con el
 * total. Al entrar se vuelve a pedir el carrito: la API lo recalcula (si algo se ha vendido o ha cambiado de precio
 * desde la última vez, aquí se ve).
 *
 * «Pagar (n)» compra todo lo disponible en un pedido (cada vendedor cobra lo suyo); con varios vendedores, cada
 * bloque tiene además «Comprar solo esto». Los dos llevan a la página de pago (CheckoutStore).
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
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-page pb-16 pt-8 sm:pt-10">
      <header class="mb-8 flex flex-wrap items-end justify-between gap-3 border-b border-line pb-5">
        <div>
          <h1 class="page-title">Tu carrito</h1>
          @if (store.loaded() && !store.isEmpty()) {
            <p class="mt-1.5 text-sm tabular-nums text-ink-muted">{{ countText() }}</p>
          }
        </div>
        @if (store.loaded() && !store.isEmpty()) {
          <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy()" (click)="clear()">
            <app-icon name="trash" [size]="16" />
            Vaciar carrito
          </button>
        }
      </header>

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
          <div class="alert alert-warning mb-6 flex flex-wrap items-center justify-between gap-3">
            <p class="flex items-center gap-2">
              <app-icon name="eyeOff" [size]="18" />
              <span><strong>{{ unavailableText() }}</strong> ya no {{ store.unavailableCount() === 1 ? 'está disponible' : 'están disponibles' }} y no cuenta{{ store.unavailableCount() === 1 ? '' : 'n' }} en el total.</span>
            </p>
            <button type="button" class="btn btn-secondary btn-sm" [disabled]="busy()" (click)="removeUnavailable()">
              Quitar{{ store.unavailableCount() === 1 ? 'lo' : 'los' }}
            </button>
          </div>
        }

        <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
          <div class="space-y-5" [class.opacity-70]="store.loading()">
            @for (group of store.groups(); track group.seller._id) {
              <section class="card p-4 sm:p-5" [attr.aria-label]="'Artículos de ' + group.seller.name">
                <header class="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
                  <div class="flex items-center gap-3">
                    <app-avatar [name]="group.seller.name" [src]="group.seller.avatarUrl" size="sm" />
                    <div>
                      <p class="text-xs text-ink-muted">Vendedor</p>
                      @if (group.seller.slug) {
                        <a [routerLink]="['/sellers', group.seller.slug]" class="tap font-semibold text-ink underline decoration-line-strong underline-offset-4 hover:decoration-accent">{{ group.seller.name }}</a>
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
                  <p class="text-xs text-ink-muted">{{ group.availableCount > 0 ? 'Pagas con tarjeta y ' + group.seller.name + ' lo prepara para la entrega.' : 'Nada de este vendedor se puede comprar ahora.' }}</p>
                  @if (group.availableCount > 0 && payable().length > 1) {
                    <button type="button" class="btn btn-secondary btn-sm" [disabled]="busy() || checkout.starting() !== null" (click)="payGroup(group)">
                      <app-icon name="card" [size]="16" />
                      {{ checkout.starting() === targetOf(group) ? 'Preparando…' : 'Comprar solo esto' }}
                    </button>
                  }
                </footer>
              </section>
            }
          </div>

          <aside class="card p-5 lg:sticky lg:top-24" aria-labelledby="cart-summary">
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
                <dd class="text-[1.75rem] font-semibold tabular-nums tracking-tight text-ink">{{ store.total() | price }}</dd>
              </div>
            </dl>
            @if (store.totalItems() > 0) {
              <button type="button" class="btn btn-primary btn-lg mt-5 w-full" [disabled]="busy() || checkout.starting() !== null" [attr.aria-busy]="checkout.starting() === 'cart'" (click)="payAll()">
                <app-icon name="card" [size]="18" />
                {{ checkout.starting() === 'cart' ? 'Preparando el pago…' : 'Pagar (' + itemsText(store.totalItems()) + ')' }}
              </button>
            }
            @if (payError(); as text) {
              <p class="mt-3 text-sm font-medium text-danger" role="alert">{{ text }}</p>
            }
            <p class="mt-4 text-xs leading-relaxed text-ink-muted">
              Pago seguro con tarjeta (Stripe). Mientras pagas, los artículos quedan apartados para ti unos minutos.
              Los precios se comprueban cada vez que abres el carrito.
            </p>
          </aside>
        </div>

        <!-- El lector de pantalla oye el total cuando cambia (quitar, vaciar…). -->
        <p class="sr-only" aria-live="polite">Total {{ store.total() | price }}, {{ itemsText(store.totalItems()) }} disponibles.</p>
      }
    </div>

  `,
})
export class CartPageComponent implements OnInit {
  protected readonly store = inject(CartStore);
  private readonly alert = inject(AlertService);
  protected readonly checkout = inject(CheckoutStore);

  /** Una operación de todo el carrito en marcha (vaciar, quitar los no disponibles). */
  protected readonly busy = signal(false);
  protected readonly itemsText = items;
  protected readonly countText = computed(() => `${items(this.store.count())} de ${this.store.groups().length === 1 ? '1 vendedor' : `${this.store.groups().length} vendedores`}`);
  protected readonly unavailableText = computed(() => items(this.store.unavailableCount()));

  /** Los bloques con algo que se pueda comprar. */
  protected readonly payable = computed(() => this.store.groups().filter((group) => group.availableCount > 0));
  /** Por qué no se ha podido empezar el pago (algo ya no está libre, el carrito cambió…). */
  protected readonly payError = signal<string | null>(null);

  /** Lo que se compra de un vendedor: sus artículos disponibles. */
  private readonly itemsOf = (group: SellerGroup) => group.items.filter((item) => item.available).map((item) => item.variantId);
  protected readonly targetOf = (group: SellerGroup) => `cart:${this.itemsOf(group).join(',')}`;

  /** ⭐ «Pagar»: todo lo disponible, en un pedido, y a la página de pago. */
  protected payAll(): Promise<void> {
    return this.pay(() => this.checkout.payCart());
  }

  protected payGroup(group: SellerGroup): Promise<void> {
    return this.pay(() => this.checkout.payCart(this.itemsOf(group)));
  }

  private async pay(action: () => Promise<void>): Promise<void> {
    this.payError.set(null);
    try {
      await action();
    } catch (error) {
      this.payError.set(error instanceof ApiError ? (error.errors[0]?.message ?? error.message) : 'No se ha podido preparar el pago. Inténtalo de nuevo.');
    }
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
