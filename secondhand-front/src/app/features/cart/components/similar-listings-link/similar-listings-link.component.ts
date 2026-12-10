import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { Params, RouterLink } from '@angular/router';
import { isAbortError } from '../../../../core/models/api-error.model';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { ShopService } from '../../../shop/services/shop.service';
import { CartItem, similarFilters, similarParams } from '../../models/cart.model';

interface Similar {
  count: number;
  params: Params;
  text: string;
}

/**
 * Para un artículo que ya no está disponible: cuántos anuncios **parecidos** hay a la venta y un enlace a la tienda
 * con esa búsqueda. No es un stock (en segunda mano cada anuncio es único): es un recuento de alternativas, con el
 * total que da `GET /shop/products`.
 *
 * Primero misma categoría y su título; si no sale nada, toda la categoría. Si tampoco, no se enseña nada.
 */
@Component({
  selector: 'app-similar-listings-link',
  standalone: true,
  imports: [RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (similar(); as s) {
      <a routerLink="/shop" [queryParams]="s.params" class="tap inline-flex items-center gap-1 text-sm font-semibold text-ink underline decoration-line-strong underline-offset-4 hover:decoration-accent">
        <app-icon name="search" [size]="15" />
        {{ s.text }}
      </a>
    }
  `,
})
export class SimilarListingsLinkComponent {
  private readonly shop = inject(ShopService);

  readonly item = input.required<CartItem>();

  protected readonly similar = signal<Similar | null>(null);
  private controller: AbortController | null = null;

  constructor() {
    effect(() => {
      const item = this.item();
      untracked(() => void this.load(item));
    });
    inject(DestroyRef).onDestroy(() => this.controller?.abort());
  }

  private async load(item: CartItem): Promise<void> {
    this.controller?.abort();
    const controller = new AbortController();
    this.controller = controller;
    this.similar.set(null);
    try {
      for (const withSearch of [true, false]) {
        const filters = similarFilters(item, withSearch);
        if (!filters) return;
        const { pagination } = await this.shop.products(filters, controller.signal);
        if (pagination.total > 0) {
          const count = pagination.total;
          const what = withSearch ? (count === 1 ? 'anuncio parecido' : 'anuncios parecidos') : `${count === 1 ? 'anuncio' : 'anuncios'} en ${item.product.category?.name}`;
          this.similar.set({ count, params: similarParams(filters), text: `Ver ${count} ${what}` });
          return;
        }
      }
    } catch (error) {
      // Es una ayuda: si falla, simplemente no sale.
      if (!isAbortError(error)) this.similar.set(null);
    }
  }
}
