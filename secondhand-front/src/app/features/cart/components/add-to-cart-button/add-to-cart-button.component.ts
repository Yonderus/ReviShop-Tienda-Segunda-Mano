import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthStore } from '../../../../core/auth/auth.store';
import { ApiError } from '../../../../core/models/api-error.model';
import { AlertService } from '../../../../core/services/alert.service';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { ProductVariant } from '../../../products/models/product-variant.model';
import { STATUS_LABELS } from '../../../products/models/product.model';
import { ReservationsStore } from '../../../reservations/store/reservations.store';
import { CartStore } from '../../store/cart.store';

/**
 * Details: «Añadir al carrito» con la variante elegida en la ficha.
 *
 * - Sin sesión: lleva al login y vuelve a la ficha (sin login no hay carrito).
 * - Tu propio anuncio: no sale (lo decide la ficha con `hidden`), y la API también lo impide.
 * - Vendido o reservado: desactivado, diciendo por qué.
 * - Ya en el carrito: «En tu carrito» y enlace al carrito.
 * - Reservado para mí (una reserva mía aceptada): «Reservado para ti» y enlace a la reserva.
 * - Si la API lo rechaza (lo ha comprado otro mientras mirabas…), el motivo sale debajo, sin modal.
 */
@Component({
  selector: 'app-add-to-cart-button',
  standalone: true,
  imports: [RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
      @if (inCart()) {
        <a routerLink="/cart" class="btn btn-secondary">
          <app-icon name="checkCircle" [size]="18" class="text-emerald-600" />
          En tu carrito · Ver carrito
        </a>
      } @else if (heldForMe()) {
        <a routerLink="/activity" [queryParams]="{ tab: 'reservas', vista: 'pedidas' }" class="btn btn-secondary">
          <app-icon name="calendarCheck" [size]="18" class="text-primary-600" />
          Reservado para ti · Ver reserva
        </a>
      } @else if (unavailableText()) {
        <button type="button" class="btn btn-accent" disabled>
          <app-icon name="cart" [size]="18" />
          {{ unavailableText() }}
        </button>
      } @else {
        <button type="button" class="btn btn-accent" [disabled]="adding()" [attr.aria-busy]="adding()" (click)="add()">
          <app-icon name="cart" [size]="18" />
          {{ adding() ? 'Añadiendo…' : 'Añadir al carrito' }}
        </button>
      }
    </div>
    @if (error(); as message) {
      <p class="mt-2 text-sm font-medium text-red-700" role="alert">{{ message }}</p>
    }
  `,
})
export class AddToCartButtonComponent {
  private readonly auth = inject(AuthStore);
  private readonly cart = inject(CartStore);
  private readonly reservations = inject(ReservationsStore);
  private readonly alert = inject(AlertService);
  private readonly router = inject(Router);

  /** La variante elegida en la ficha (la única, si no hay opciones). */
  readonly variant = input<ProductVariant | undefined>(undefined);

  protected readonly adding = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly inCart = computed(() => this.cart.inCart(this.variant()?._id));

  /** Reservada… ¿para mí? (una reserva mía aceptada). Solo se pregunta si la variante está reservada. */
  protected readonly heldForMe = computed(() => {
    const variant = this.variant();
    return variant?.status === 'reservado' && this.reservations.isHeldForMe(variant._id);
  });

  /** Por qué no se puede añadir (o null si se puede). La API lo vuelve a comprobar al añadir. */
  protected readonly unavailableText = computed(() => {
    const variant = this.variant();
    if (!variant) return 'No disponible';
    return variant.status === 'disponible' ? null : STATUS_LABELS[variant.status];
  });

  constructor() {
    // Otra variante elegida: el error de la anterior ya no aplica.
    effect(() => {
      this.variant();
      untracked(() => this.error.set(null));
    });
  }

  protected async add(): Promise<void> {
    const variant = this.variant();
    if (!variant || this.adding()) return;
    if (!this.auth.isAuthenticated()) {
      void this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } });
      return;
    }
    this.adding.set(true);
    this.error.set(null);
    try {
      await this.cart.add(variant._id);
      void this.alert.success('Añadido al carrito');
    } catch (error) {
      // El motivo concreto viene en el error del campo (`variantId` o `quantity`) o en el mensaje.
      this.error.set(error instanceof ApiError ? (error.errors[0]?.message ?? error.message) : 'No se ha podido añadir. Inténtalo de nuevo.');
      // «Ya está en tu carrito» (desde otra pestaña): se recarga para que el botón lo diga.
      if (error instanceof ApiError && error.isConflict) void this.cart.load(true);
    } finally {
      this.adding.set(false);
    }
  }
}
