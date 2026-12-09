import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AvatarComponent } from '../../../../shared/ui/avatar.component';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { ShopSeller } from '../../models/shop.model';
import { anuncios } from '../category-card/category-card.component';

/** Card de vendedor del Home: su foto (o iniciales), dónde está y cuánto vende; lleva a su perfil (valoraciones y anuncios). */
@Component({
  selector: 'app-seller-card',
  standalone: true,
  imports: [RouterLink, AvatarComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block h-full' },
  template: `
    <a
      [routerLink]="['/sellers', seller().slug]"
      class="group flex h-full items-center gap-4 rounded-lg border border-line bg-surface p-5 transition-colors duration-fast hover:border-ink"
    >
      <app-avatar size="ml" [name]="seller().name" [src]="seller().avatarUrl" />
      <span class="min-w-0 flex-1">
        <span class="block truncate font-semibold text-ink">{{ seller().name }}</span>
        @if (seller().location) {
          <span class="mt-0.5 flex items-center gap-1 text-sm text-ink-muted">
            <app-icon name="pin" [size]="14" />
            {{ seller().location }}
          </span>
        }
        <span class="mt-1.5 block font-mono text-xs tabular-nums text-ink-muted">{{ countLabel() }}</span>
      </span>
    </a>
  `,
})
export class SellerCardComponent {
  readonly seller = input.required<ShopSeller>();

  protected readonly countLabel = computed(() => anuncios(this.seller().productsCount));
}
