import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { ShopCategory } from '../../models/shop.model';

/** Card de categoría del Home: lleva al shop filtrado por ella (con sus subcategorías). */
@Component({
  selector: 'app-category-card',
  standalone: true,
  imports: [RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block h-full' },
  template: `
    <a
      routerLink="/shop"
      [queryParams]="{ category: category().slug }"
      class="group flex h-full min-h-28 flex-col justify-between gap-6 rounded-lg border border-line bg-surface p-5 transition-colors duration-fast hover:border-ink"
    >
      <span class="block truncate text-lg font-semibold tracking-tight text-ink">{{ category().name }}</span>
      <span class="flex items-center justify-between gap-2 text-sm text-ink-muted">
        <span class="tabular-nums">{{ countLabel() }}</span>
        <app-icon name="chevronRight" [size]="18" class="text-ink-muted transition-transform duration-fast group-hover:translate-x-0.5 group-hover:text-ink" />
      </span>
    </a>
  `,
})
export class CategoryCardComponent {
  readonly category = input.required<ShopCategory>();

  protected readonly countLabel = computed(() => anuncios(this.category().productsCount));
}

/** "1 anuncio" / "5 anuncios" (lo comparten las cards del Home). */
export const anuncios = (count: number): string => `${count} ${count === 1 ? 'anuncio' : 'anuncios'}`;
