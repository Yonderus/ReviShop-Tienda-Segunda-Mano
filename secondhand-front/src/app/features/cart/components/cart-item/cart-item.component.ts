import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BadgeComponent } from '../../../../shared/ui/badge.component';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { PricePipe } from '../../../../shared/utils/price.pipe';
import { ProductImageComponent } from '../../../products/components/product-image/product-image.component';
import { CONDITION_LABELS } from '../../../products/models/product.model';
import { CartItem } from '../../models/cart.model';
import { SimilarListingsLinkComponent } from '../similar-listings-link/similar-listings-link.component';

/**
 * Un artículo del carrito. Lo que ya no se puede comprar se ve **en gris** (foto en escala de grises, título tachado y
 * el bloque atenuado) y con un badge del motivo: el color nunca va solo, el texto dice qué ha pasado. Debajo, los
 * anuncios parecidos que sí están a la venta.
 */
@Component({
  selector: 'app-cart-item',
  standalone: true,
  imports: [RouterLink, PricePipe, BadgeComponent, IconComponent, ProductImageComponent, SimilarListingsLinkComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let it = item();
    <article class="flex gap-3 py-4 sm:gap-4" [attr.aria-label]="it.product.title + (it.available ? '' : ', no disponible')">
      <app-product-image
        class="size-20 shrink-0 overflow-hidden rounded-xl border border-line transition sm:size-24"
        [class.grayscale]="!it.available"
        [class.opacity-50]="!it.available"
        [src]="it.imageUrl ?? undefined"
        [alt]="it.product.title"
        sizes="(min-width: 640px) 10vw, 25vw"
      />

      <div class="min-w-0 flex-1">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0" [class.opacity-60]="!it.available">
            @if (it.product.slug) {
              <a [routerLink]="['/shop', it.product.slug]" class="font-semibold text-ink hover:text-primary-700 hover:underline" [class.line-through]="!it.available">{{ it.product.title }}</a>
            } @else {
              <span class="font-semibold text-ink line-through">{{ it.product.title }}</span>
            }
            <p class="mt-0.5 text-sm text-ink-muted">
              {{ it.variant.label ?? 'Única' }}@if (it.product.condition) { · {{ conditionLabels[it.product.condition] }} }
            </p>
          </div>

          <div class="shrink-0 text-right">
            <p class="font-semibold tabular-nums" [class.text-ink]="it.available" [class.text-ink-muted]="!it.available" [class.line-through]="!it.available">
              {{ it.currentPrice | price }}
            </p>
            @if (it.priceChanged; as change) {
              <p class="text-xs text-ink-muted tabular-nums">Antes <s>{{ change.from | price }}</s></p>
            }
          </div>
        </div>

        <div class="mt-2 flex flex-wrap items-center gap-2">
          @if (!it.available) {
            <app-badge tone="warning">{{ it.reasonText }}</app-badge>
          } @else if (it.priceChanged) {
            <app-badge [tone]="priceWentDown() ? 'success' : 'warning'">
              {{ priceWentDown() ? 'Ha bajado de precio' : 'Ha subido de precio' }}
            </app-badge>
          }

          @if (it.available) {
            @if (it.maxQuantity > 1) {
              <label class="flex items-center gap-2 text-sm text-ink-muted">
                Cantidad
                <select
                  class="field-control !w-auto !py-1"
                  [value]="it.quantity"
                  [disabled]="busy()"
                  (change)="quantityChange.emit(+$any($event.target).value)"
                >
                  @for (n of quantities(); track n) {
                    <option [value]="n">{{ n }}</option>
                  }
                </select>
              </label>
            } @else {
              <span class="text-sm text-ink-muted">Pieza única</span>
            }
            @if (it.quantityLimited) {
              <span class="text-sm font-medium text-amber-800">Solo hay {{ it.maxQuantity }} disponible{{ it.maxQuantity === 1 ? '' : 's' }}</span>
            }
          }
        </div>

        @if (!it.available) {
          <div class="mt-2">
            <app-similar-listings-link [item]="it" />
          </div>
        }

        <button
          type="button"
          class="mt-2 inline-flex items-center gap-1.5 rounded text-sm font-medium text-ink-muted hover:text-red-700 disabled:opacity-50"
          [disabled]="busy()"
          [attr.aria-label]="'Quitar ' + it.product.title + ' del carrito'"
          (click)="remove.emit()"
        >
          <app-icon name="trash" [size]="16" />
          Quitar
        </button>
      </div>
    </article>
  `,
})
export class CartItemComponent {
  readonly item = input.required<CartItem>();
  readonly busy = input(false);

  readonly remove = output<void>();
  readonly quantityChange = output<number>();

  protected readonly conditionLabels = CONDITION_LABELS;
  protected readonly priceWentDown = computed(() => {
    const change = this.item().priceChanged;
    return !!change && change.to < change.from;
  });
  protected readonly quantities = computed(() => Array.from({ length: this.item().maxQuantity }, (_, i) => i + 1));
}
