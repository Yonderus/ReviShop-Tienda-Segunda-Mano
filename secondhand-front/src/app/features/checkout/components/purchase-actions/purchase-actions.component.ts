import { ChangeDetectionStrategy, Component, OnDestroy, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthStore } from '../../../../core/auth/auth.store';
import { ApiError } from '../../../../core/models/api-error.model';
import { AlertService } from '../../../../core/services/alert.service';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { PricePipe } from '../../../../shared/utils/price.pipe';
import { timeLeftText } from '../../../../shared/utils/time-left';
import { AddToCartButtonComponent } from '../../../cart/components/add-to-cart-button/add-to-cart-button.component';
import { OfferDialogComponent, OfferTarget } from '../../../offers/components/offer-dialog/offer-dialog.component';
import { Offer } from '../../../offers/models/offer.model';
import { OffersStore } from '../../../offers/store/offers.store';
import { ProductVariant } from '../../../products/models/product-variant.model';
import { Product, STATUS_LABELS } from '../../../products/models/product.model';
import { primaryImage, variantLabel, variantPrice } from '../../../products/models/product.utils';
import { CheckoutStore } from '../../store/checkout.store';

/**
 * Lo que puede hacer un comprador en la ficha (pizarra ③), con la variante elegida:
 *
 * 1. **«Comprar ya»** (principal): un pedido solo con ese artículo y a pagar.
 * 2. **«Hacer oferta»** (secundaria): otro precio, en un diálogo. Si ya tienes una pendiente, se enseña.
 * 3. «Añadir al carrito» (tercera).
 *
 * Si el vendedor te aceptó una oferta, el artículo está reservado para ti: «Pagar ahora» a ese precio. Vendido o
 * reservado para otro: desactivado, diciendo por qué. Sin sesión, al login y vuelta a la ficha. La API lo vuelve a
 * comprobar todo; si rechaza algo (lo ha comprado otro mientras mirabas…), el motivo sale debajo, sin modal.
 */
@Component({
  selector: 'app-purchase-actions',
  standalone: true,
  imports: [RouterLink, PricePipe, IconComponent, AddToCartButtonComponent, OfferDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-3' },
  template: `
    @let v = variant();
    @if (myOffer(); as offer) {
      @if (offer.status === 'accepted') {
        <!-- Reservado para mí: mi oferta aceptada -->
        <button type="button" class="btn btn-primary" [disabled]="busy()" [attr.aria-busy]="starting()" (click)="payOffer(offer)">
          <app-icon name="card" [size]="18" />
          {{ starting() ? 'Preparando el pago…' : 'Reservado para ti · Pagar ' + (offer.amount | price) }}
        </button>
        <p class="text-[0.8125rem] text-ink-muted">{{ offer.seller.name }} aceptó tu oferta. Tienes {{ timeLeft(offer.expiresAt) }} para pagarla; si no, volverá a estar a la venta.</p>
      }
    }

    @if (!heldForMe()) {
      @if (!v || unavailableText()) {
        <button type="button" class="btn btn-primary" disabled>
          <app-icon name="cart" [size]="18" />
          {{ unavailableText() ?? 'No disponible' }}
        </button>
      } @else {
        <button type="button" class="btn btn-primary" [disabled]="busy()" [attr.aria-busy]="starting()" (click)="buyNow(v)">
          <app-icon name="card" [size]="18" />
          {{ starting() ? 'Preparando el pago…' : 'Comprar ya' }}
        </button>

        @if (pendingOffer(); as offer) {
          <a routerLink="/activity" [queryParams]="{ tab: 'ofertas', vista: 'enviadas' }" class="btn btn-secondary">
            <app-icon name="tag" [size]="18" />
            Oferta enviada · {{ offer.amount | price }} · Ver
          </a>
        } @else {
          <button type="button" class="btn btn-secondary" [disabled]="busy()" (click)="openOffer()">
            <app-icon name="tag" [size]="18" />
            Hacer oferta
          </button>
        }

        <app-add-to-cart-button [variant]="v" appearance="ghost" />
      }
    }

    @if (error(); as message) {
      <p class="text-sm font-medium text-danger" role="alert">{{ message }}</p>
    }

    @if (offerTarget(); as target) {
      <app-offer-dialog [target]="target" (created)="onOfferCreated($event)" (closed)="offerTarget.set(null)" />
    }
  `,
})
export class PurchaseActionsComponent implements OnDestroy {
  private readonly auth = inject(AuthStore);
  private readonly checkout = inject(CheckoutStore);
  private readonly offers = inject(OffersStore);
  private readonly alert = inject(AlertService);
  private readonly router = inject(Router);

  readonly product = input.required<Product>();
  /** La variante elegida en la ficha (la única, si no hay opciones). */
  readonly variant = input<ProductVariant | undefined>(undefined);

  protected readonly error = signal<string | null>(null);
  protected readonly offerTarget = signal<OfferTarget | null>(null);

  /** Mi oferta viva por esta variante (pendiente o aceptada). */
  protected readonly myOffer = computed<Offer | null>(() => this.offers.liveFor(this.variant()?._id));
  protected readonly pendingOffer = computed(() => (this.myOffer()?.status === 'pending' ? this.myOffer() : null));
  /** Está reservada para mí: mi oferta aceptada la retiene. */
  protected readonly heldForMe = computed(() => this.myOffer()?.status === 'accepted');

  /** Por qué no se puede comprar (o null si se puede). La API lo vuelve a comprobar. */
  protected readonly unavailableText = computed(() => {
    const variant = this.variant();
    if (!variant) return 'No disponible';
    return variant.status === 'disponible' ? null : STATUS_LABELS[variant.status];
  });

  /** Esta compra se está preparando (su botón dice «Preparando…»); cualquier otra, desactiva los botones. */
  protected readonly starting = computed(() => {
    const target = this.checkout.starting();
    return target !== null && (target === this.variant()?._id || target === this.myOffer()?._id);
  });
  protected readonly busy = computed(() => this.checkout.starting() !== null);

  /** La hora, cada minuto (el «tienes 22 h para pagarla»). */
  private readonly now = signal(Date.now());
  private readonly clock = setInterval(() => this.now.set(Date.now()), 60_000);

  constructor() {
    // Otra variante elegida: el error de la anterior ya no aplica.
    effect(() => {
      this.variant();
      untracked(() => this.error.set(null));
    });
  }

  ngOnDestroy(): void {
    clearInterval(this.clock);
  }

  protected timeLeft(until: string): string {
    return timeLeftText(until, this.now());
  }

  protected async buyNow(variant: ProductVariant): Promise<void> {
    if (!this.requireLogin()) return;
    await this.run(() => this.checkout.buyNow(variant._id));
  }

  protected async payOffer(offer: Offer): Promise<void> {
    if (!this.requireLogin()) return;
    await this.run(() => this.checkout.payOffer(offer._id));
  }

  protected openOffer(): void {
    const variant = this.variant();
    if (!variant || !this.requireLogin()) return;
    const product = this.product();
    this.error.set(null);
    this.offerTarget.set({
      variantId: variant._id,
      title: product.title,
      variantLabel: variant.options.length ? variantLabel(variant) : null,
      imageUrl: primaryImage(product)?.url ?? null,
      price: variantPrice(product, variant),
      sellerName: product.seller.name,
    });
  }

  protected onOfferCreated(offer: Offer): void {
    void this.alert.success(`Oferta de ${new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(offer.amount)} enviada a ${offer.seller.name}`);
  }

  /** Sin sesión no se compra: al login y de vuelta a la ficha. */
  private requireLogin(): boolean {
    if (this.auth.isAuthenticated()) return true;
    void this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } });
    return false;
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.error.set(null);
    try {
      await action();
    } catch (error) {
      // El motivo concreto viene en el error del campo (`items`, `offerId`) o en el mensaje.
      this.error.set(error instanceof ApiError ? (error.errors[0]?.message ?? error.message) : 'No se ha podido preparar la compra. Inténtalo de nuevo.');
      this.offers.forgetMine();
    }
  }
}
