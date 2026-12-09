import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { ShopLocation } from '../../models/shop.model';
import { anuncios } from '../category-card/category-card.component';

/** Card de ubicación del Home: lleva al shop con lo que se vende allí. */
@Component({
  selector: 'app-location-card',
  standalone: true,
  imports: [RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block h-full' },
  template: `
    <a
      routerLink="/shop"
      [queryParams]="{ location: location().slug }"
      class="group flex h-full items-center gap-3.5 rounded-lg border border-line bg-surface p-5 transition-colors duration-fast hover:border-ink"
    >
      <span class="inline-flex size-10 shrink-0 items-center justify-center rounded-md bg-canvas text-ink" aria-hidden="true">
        <app-icon name="pin" [size]="20" />
      </span>
      <span class="min-w-0">
        <span class="block truncate font-semibold text-ink">{{ location().name }}</span>
        <span class="mt-0.5 block text-sm tabular-nums text-ink-muted">{{ countLabel() }}</span>
      </span>
    </a>
  `,
})
export class LocationCardComponent {
  readonly location = input.required<ShopLocation>();

  protected readonly countLabel = computed(() => anuncios(this.location().productsCount));
}
