import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { APP_NAME } from '../../../core/config/app.constants';
import { IconComponent } from '../../ui/icon.component';
import { UserMenuComponent } from '../user-menu/user-menu.component';

@Component({
  selector: 'app-navbar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, IconComponent, UserMenuComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'close()' },
  template: `
    <header class="sticky top-0 z-50 border-b border-white/10 bg-brand-900 text-white">
      <nav class="container-page flex h-16 items-center justify-between gap-4" aria-label="Principal">
        <a routerLink="/" class="flex min-h-11 items-center gap-2.5 rounded font-bold" (click)="close()">
          <img src="assets/logo.svg" alt="" width="34" height="34" class="size-[34px]" />
          <span class="text-xl tracking-[-0.02em]">{{ appName }}</span>
        </a>

        <div class="flex items-center gap-1">
          <div class="hidden items-center gap-5 md:flex">
            <a
              routerLink="/"
              routerLinkActive="!text-white underline decoration-2 underline-offset-[6px]"
              [routerLinkActiveOptions]="{ exact: true }"
              ariaCurrentWhenActive="page"
              class="rounded flex min-h-11 items-center text-[0.9375rem] font-medium text-brand-100 transition-colors duration-fast hover:text-white"
            >Inicio</a>
            <a
              routerLink="/shop"
              routerLinkActive="!text-white underline decoration-2 underline-offset-[6px]"
              ariaCurrentWhenActive="page"
              class="rounded flex min-h-11 items-center text-[0.9375rem] font-medium text-brand-100 transition-colors duration-fast hover:text-white"
            >Tienda</a>
            <a routerLink="/products/new" class="btn btn-primary btn-sm mr-1">
              <app-icon name="plus" [size]="18" />
              Publicar producto
            </a>
          </div>

          <!-- Lo que el layout quiera poner junto a la sesión (el carrito): el navbar no depende de ninguna feature. -->
          <ng-content select="[navbarActions]" />

          <!-- La sesión se ve siempre, también en móvil (solo la foto). -->
          <app-user-menu tone="dark" (click)="close()" />

          <button
            type="button"
            class="inline-flex size-11 items-center justify-center rounded-md text-white hover:bg-white/10 md:hidden"
            [attr.aria-expanded]="open()"
            aria-controls="mobile-menu"
            [attr.aria-label]="open() ? 'Cerrar menú' : 'Abrir menú'"
            (click)="open.set(!open())"
          >
            <app-icon [name]="open() ? 'close' : 'menu'" [size]="22" />
          </button>
        </div>
      </nav>

      @if (open()) {
        <div id="mobile-menu" class="border-t border-white/10 md:hidden">
          <div class="container-page flex flex-col gap-1 py-3">
            <a
              routerLink="/"
              routerLinkActive="bg-white/10"
              [routerLinkActiveOptions]="{ exact: true }"
              class="rounded-md px-3 py-2.5 font-medium text-brand-50 hover:bg-white/10"
              (click)="close()"
            >Inicio</a>
            <a
              routerLink="/shop"
              routerLinkActive="bg-white/10"
              class="rounded-md px-3 py-2.5 font-medium text-brand-50 hover:bg-white/10"
              (click)="close()"
            >Tienda</a>
            <a routerLink="/products/new" class="btn btn-primary mt-1 w-full" (click)="close()">
              <app-icon name="plus" [size]="18" />
              Publicar producto
            </a>
          </div>
        </div>
      }
    </header>
  `,
})
export class NavbarComponent {
  protected readonly appName = APP_NAME;
  protected readonly open = signal(false);

  protected close(): void {
    this.open.set(false);
  }
}
