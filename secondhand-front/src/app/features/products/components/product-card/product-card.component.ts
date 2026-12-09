import { PricePipe } from '../../../../shared/utils/price.pipe';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthStore } from '../../../../core/auth/auth.store';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { LevelMeterComponent } from '../../../../shared/ui/level-meter.component';
import {
  CONDITION_LABELS,
  CONDITION_LEVEL,
  Product,
  STATUS_LABELS,
} from '../../models/product.model';
import { displayPrice, primaryImage, sellerIdOf } from '../../models/product.utils';
import { ProductImageComponent } from '../product-image/product-image.component';

@Component({
  selector: 'app-product-card',
  standalone: true,
  imports: [RouterLink, PricePipe, IconComponent, LevelMeterComponent, ProductImageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block h-full' },
  template: `
    <article class="group relative flex h-full flex-col gap-2.5" [class.opacity-60]="deleting()">
      <div class="relative">
        <app-product-image
          class="photo-zoom aspect-[4/5] rounded"
          [class.grayscale]="product().status === 'vendido'"
          [src]="cover()?.url"
          [alt]="cover()?.alt || product().title"
          [priority]="priority()"
          sizes="(min-width: 1280px) 18rem, (min-width: 640px) 33vw, 50vw"
          [style.view-transition-name]="'product-' + product()._id"
        />
        @if (product().status !== 'disponible') {
          <span class="stamp absolute left-2.5 top-2.5 bg-surface/95" [class]="product().status === 'reservado' ? 'text-reserve' : 'text-ink'">
            {{ statusLabels[product().status] }}
          </span>
        }
      </div>

      <div class="flex flex-col gap-0.5">
        <p class="text-xl font-semibold tabular-nums tracking-tight text-ink">
          @if (price().from) {
            <span class="text-xs font-medium text-ink-muted">desde </span>
          }{{ price().amount | price }}
        </p>
        <h3 class="line-clamp-2 text-[0.9375rem] font-medium leading-snug text-ink">
          <a [routerLink]="link()" class="outline-none after:absolute after:inset-0 after:rounded after:content-[''] focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-offset-4 focus-visible:after:outline-brand-400">
            {{ product().title }}
          </a>
        </h3>
        <p class="truncate text-[0.8125rem] text-ink-muted">
          {{ product().category.name }}@if (product().location) { · {{ product().location }}}@if (product().variantsCount > 1) { · {{ product().variantsCount }} variantes}
        </p>
      </div>

      <div class="mt-auto flex min-h-9 items-center justify-between gap-2 border-t border-line pt-2">
        <app-level-meter class="min-w-0" [value]="conditionLevel()" [label]="conditionLabels[product().condition]" caption="Condición" />
        @if (actions() && canManage()) {
          <div class="relative z-10 -my-1 flex gap-0.5">
            <a
              [routerLink]="['/products', product().slug, 'edit']"
              class="icon-btn size-9"
              [attr.aria-label]="'Editar ' + product().title"
              title="Editar"
            >
              <app-icon name="pencil" [size]="17" />
            </a>
            <button
              type="button"
              class="icon-btn size-9 hover:!bg-danger-soft hover:!text-danger"
              [attr.aria-label]="'Eliminar ' + product().title"
              title="Eliminar"
              [disabled]="deleting()"
              (click)="remove.emit(product())"
            >
              <app-icon name="trash" [size]="17" />
            </button>
          </div>
        }
      </div>
    </article>
  `,
})
export class ProductCardComponent {
  private readonly auth = inject(AuthStore);

  readonly product = input.required<Product>();
  readonly deleting = input(false);
  readonly priority = input(false);
  /** Adónde lleva la card: `/shop` (ficha pública de la tienda) o `/products` (vista del vendedor). */
  readonly detailBase = input<'/shop' | '/products'>('/products');
  /** Botones Editar/Eliminar (solo para su vendedor o un admin). La tienda no los enseña. */
  readonly actions = input(true);
  readonly remove = output<Product>();

  protected readonly conditionLabels = CONDITION_LABELS;
  protected readonly statusLabels = STATUS_LABELS;

  protected readonly link = computed(() => `${this.detailBase()}/${this.product().slug}`);
  /** Editar y eliminar: solo su vendedor o un admin (la API lo vuelve a comprobar). */
  protected readonly canManage = computed(() => this.auth.isOwnerOrAdmin(sellerIdOf(this.product())));
  protected readonly conditionLevel = computed(() => CONDITION_LEVEL[this.product().condition]);
  protected readonly cover = computed(() => primaryImage(this.product()));
  protected readonly price = computed(() => displayPrice(this.product()));
}
