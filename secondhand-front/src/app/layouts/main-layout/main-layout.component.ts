import { ChangeDetectionStrategy, Component, ViewEncapsulation } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { APP_NAME } from '../../core/config/app.constants';
import { LoaderComponent } from '../../shared/components/loader/loader.component';
import { NavbarComponent } from '../../shared/components/navbar/navbar.component';
import { AssistantWidgetComponent } from '../../features/assistant/components/assistant-widget/assistant-widget.component';
import { CartNavButtonComponent } from '../../features/cart/components/cart-nav-button/cart-nav-button.component';

@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [RouterOutlet, RouterLink, NavbarComponent, LoaderComponent, AssistantWidgetComponent, CartNavButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Globales a propósito: los pseudo-elementos de View Transitions viven en la raíz del documento.
  encapsulation: ViewEncapsulation.None,
  styles: `
    ::view-transition-group(*) {
      animation-duration: 280ms;
      animation-timing-function: cubic-bezier(0.16, 1, 0.3, 1);
    }
    @media (prefers-reduced-motion: reduce) {
      ::view-transition-group(*),
      ::view-transition-old(*),
      ::view-transition-new(*) {
        animation: none !important;
      }
    }
  `,
  host: { class: 'flex min-h-screen flex-col' },
  template: `
    <a
      href="#contenido"
      class="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-md focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-ink focus:shadow-lift"
    >Saltar al contenido</a>
    <app-loader />
    <app-navbar>
      <app-cart-nav-button navbarActions />
    </app-navbar>

    <!-- Al menos una pantalla: así el pie empieza fuera de la vista y no salta cuando llega la página (CLS). -->
    <main id="contenido" class="min-h-[calc(100dvh-4rem)] flex-1" tabindex="-1">
      <router-outlet />
    </main>

    <footer class="border-t border-line bg-surface">
      <div class="container-page grid gap-8 py-10 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
        <div>
          <p class="flex items-center gap-2 text-lg font-bold tracking-[-0.02em] text-ink">
            <img src="assets/logo.svg" alt="" width="24" height="24" class="size-6 rounded-sm ring-1 ring-line" />
            {{ appName }}
          </p>
          <p class="mt-2 max-w-xs text-sm leading-relaxed text-ink-muted">Cada objeto merece una segunda vida. Compra y vende entre particulares, con el estado de cada pieza a la vista.</p>
        </div>
        <nav aria-label="Pie de página">
          <ul class="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <li><a routerLink="/" class="tap text-ink-muted hover:text-ink hover:underline">Inicio</a></li>
            <li><a routerLink="/shop" class="tap text-ink-muted hover:text-ink hover:underline">Tienda</a></li>
            <li><a routerLink="/products/new" class="tap text-ink-muted hover:text-ink hover:underline">Publicar un producto</a></li>
            <li><a routerLink="/cart" class="tap text-ink-muted hover:text-ink hover:underline">Carrito</a></li>
          </ul>
        </nav>
      </div>
      <div class="border-t border-line">
        <p class="container-page py-4 font-mono text-xs tabular-nums text-ink-muted">{{ appName }} · {{ year }}</p>
      </div>
    </footer>

    <!-- Asistente de compra (IA): solo en la tienda, no en el panel admin. -->
    <app-assistant-widget />
  `,
})
export class MainLayoutComponent {
  protected readonly appName = APP_NAME;
  protected readonly year = new Date().getFullYear();
}
