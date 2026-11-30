import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthStore } from '../../../../core/auth/auth.store';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { CartStore } from '../../store/cart.store';

/**
 * Layout: el carrito en el navbar, con cuántos artículos tiene. Solo con sesión (sin login no hay carrito). Lo pone
 * el layout dentro del hueco `navbarActions` del navbar.
 */
@Component({
  selector: 'app-cart-nav-button',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (auth.isAuthenticated()) {
      <a
        routerLink="/cart"
        routerLinkActive="!bg-white/10"
        class="relative inline-flex size-10 items-center justify-center rounded-lg text-white transition-colors hover:bg-white/10"
        [attr.aria-label]="label()"
      >
        <app-icon name="cart" [size]="22" />
        @if (cart.count() > 0) {
          <span
            class="absolute -right-0.5 -top-0.5 inline-flex min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[0.6875rem] font-bold leading-5 text-white ring-2 ring-primary-900 tabular-nums"
            aria-hidden="true"
          >{{ cart.count() > 99 ? '99+' : cart.count() }}</span>
        }
      </a>
    }
  `,
})
export class CartNavButtonComponent {
  protected readonly auth = inject(AuthStore);
  protected readonly cart = inject(CartStore);

  protected readonly label = computed(() => {
    const count = this.cart.count();
    return count === 0 ? 'Carrito, vacío' : `Carrito, ${count === 1 ? '1 artículo' : `${count} artículos`}`;
  });
}
