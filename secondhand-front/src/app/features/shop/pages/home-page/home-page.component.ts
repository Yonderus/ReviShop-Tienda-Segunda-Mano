import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiError, toApiError } from '../../../../core/models/api-error.model';
import { CarouselComponent } from '../../../../shared/components/carousel/carousel.component';
import { ErrorStateComponent } from '../../../../shared/components/error-state/error-state.component';
import { SkeletonComponent } from '../../../../shared/components/skeleton/skeleton.component';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { ProductCardComponent } from '../../../products/components/product-card/product-card.component';
import { Product } from '../../../products/models/product.model';
import { HeroCarouselComponent } from '../../components/hero-carousel/hero-carousel.component';
import { CategoryCardComponent } from '../../components/category-card/category-card.component';
import { LocationCardComponent } from '../../components/location-card/location-card.component';
import { SellerCardComponent } from '../../components/seller-card/seller-card.component';
import { EMPTY_SHOP_FILTERS, ShopCategory, ShopLocation, ShopSeller } from '../../models/shop.model';
import { ShopService } from '../../services/shop.service';
import { ShopStore } from '../../store/shop.store';

/** Cuántos productos enseña "Lo último". */
const LATEST = 8;

/**
 * Home: portada con tres piezas recién publicadas, lo último y tres carruseles (categorías, vendedores y ubicaciones). Cada card lleva al shop
 * ya filtrado (`/shop?category=…`): deep-link, así que el filtro sobrevive a recargar o compartir el enlace.
 * Los datos de los carruseles son los mismos que usan los filtros del shop (ShopStore, una sola petición).
 */
@Component({
  selector: 'app-home-page',
  standalone: true,
  imports: [
    RouterLink,
    CarouselComponent,
    CategoryCardComponent,
    SellerCardComponent,
    LocationCardComponent,
    ProductCardComponent,
    SkeletonComponent,
    ErrorStateComponent,
    IconComponent,
    HeroCarouselComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="bg-brand-900 text-white">
      <div class="container-page grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-14">
        <div>
          <h1 class="max-w-xl text-4xl font-semibold leading-[1.05] tracking-[-0.03em] sm:text-display">Dale una segunda vida a lo que ya no usas</h1>
          <p class="mt-4 max-w-md text-base leading-relaxed text-brand-100">
            Cada anuncio con su estado a la vista. Encuentra por categoría, por vendedor o cerca de ti.
          </p>
          <div class="mt-7 flex flex-wrap gap-3">
            <a routerLink="/shop" class="btn btn-primary btn-lg">
              <app-icon name="search" [size]="18" />
              Ver la tienda
            </a>
            <a routerLink="/products/new" class="btn btn-lg border-white/30 text-white hover:border-white/60 hover:bg-white/10">Publicar un producto</a>
          </div>
          <dl class="mt-10 grid max-w-lg grid-cols-3 gap-4 border-t border-white/15 pt-5 text-sm">
            @for (fact of facts; track fact.term) {
              <div>
                <dt class="font-mono text-xs font-medium tabular-nums text-brand-200">{{ fact.term }}</dt>
                <dd class="mt-1 leading-snug text-brand-50">{{ fact.text }}</dd>
              </div>
            }
          </dl>
        </div>

        <!-- Carrusel de recién llegados: disponibles y con foto, de uno en uno -->
        <app-hero-carousel class="block" [products]="heroSlides()" />
      </div>
    </section>

    <div class="container-page space-y-14 py-12 sm:py-14">
      <section aria-labelledby="latest-title">
        <div class="mb-6 flex items-end justify-between gap-4 border-b border-line pb-4">
          <div>
            <h2 id="latest-title" class="text-2xl font-semibold tracking-tight text-ink">Lo último</h2>
            <p class="mt-1 text-sm text-ink-muted">Recién publicado</p>
          </div>
          <a routerLink="/shop" class="tap text-sm font-semibold text-ink underline decoration-line-strong underline-offset-4 hover:decoration-accent">Ver todo</a>
        </div>
        @if (latestError(); as error) {
          <app-error-state title="No hemos podido cargar lo último" [error]="error" (retry)="loadLatest()" />
        } @else if (latest() === null) {
          <app-skeleton variant="cards" [count]="4" label="Cargando lo último…" />
        } @else {
          <ul class="tile-grid">
            @for (product of latest(); track product._id; let i = $index) {
              <li><app-product-card [product]="product" [priority]="i < 4" detailBase="/shop" [actions]="false" /></li>
            }
          </ul>
        }
      </section>

      @if (store.facetsError(); as error) {
        <app-error-state title="No hemos podido cargar las categorías, los vendedores y las ubicaciones" [error]="error" (retry)="store.loadFacets(true)" />
      } @else {
        <app-carousel class="block" label="Categorías" subtitle="Elige por qué empezar" [items]="categories()" [loading]="firstLoad()" itemWidth="min(14rem, 62vw)">
          <ng-template let-item><app-category-card [category]="item" /></ng-template>
        </app-carousel>

        <app-carousel class="block" label="Vendedores" subtitle="Quién tiene más cosas a la venta" [items]="sellers()" [loading]="firstLoad()" itemWidth="min(18rem, 80vw)">
          <ng-template let-item><app-seller-card [seller]="item" /></ng-template>
        </app-carousel>

        <app-carousel class="block" label="Ubicaciones" subtitle="Lo que se vende cerca de ti" [items]="locations()" [loading]="firstLoad()" itemWidth="min(15rem, 70vw)">
          <ng-template let-item><app-location-card [location]="item" /></ng-template>
        </app-carousel>
      }
    </div>
  `,
})
export class HomePageComponent implements OnInit {
  protected readonly store = inject(ShopStore);
  private readonly shop = inject(ShopService);

  // Solo lo que tiene algo a la venta: una card que lleva a un shop vacío no ayuda.
  protected readonly categories = computed<ShopCategory[]>(() => this.store.mainCategories().filter((c) => c.productsCount > 0));
  protected readonly sellers = computed<ShopSeller[]>(() => this.store.sellers());
  protected readonly locations = computed<ShopLocation[]>(() => this.store.locations());
  /** Skeleton solo si aún no hay nada que enseñar (al volver al Home se refresca sin parpadear). */
  protected readonly firstLoad = computed(() => this.store.facetsLoading() && this.store.categories().length === 0);

  protected readonly latest = signal<Product[] | null>(null);
  /** Los del carrusel: hasta 6 disponibles, primero los que tienen foto. `null` mientras carga. */
  protected readonly heroSlides = computed<Product[] | null>(() => {
    const latest = this.latest();
    if (latest === null) return null;
    return latest
      .filter((product) => product.status === 'disponible')
      .sort((a, b) => Number(b.images.length > 0) - Number(a.images.length > 0))
      .slice(0, 6);
  });
  /** Hechos del producto, no eslóganes: lo que de verdad pasa al ofertar y al valorar. */
  protected readonly facts = [
    { term: '5 estados', text: 'Del nuevo al mejorable, a la vista.' },
    { term: '3 días', text: 'Para que el vendedor conteste tu oferta.' },
    { term: '★ 1–5', text: 'Solo valora quien ha comprado o vendido.' },
  ];
  protected readonly latestError = signal<ApiError | null>(null);

  ngOnInit(): void {
    // Siempre al día (alguien puede haber publicado): sin parpadeo, porque el skeleton solo sale la primera vez.
    void this.store.loadFacets(true);
    void this.loadLatest();
  }

  protected async loadLatest(): Promise<void> {
    this.latestError.set(null);
    try {
      const page = await this.shop.products(EMPTY_SHOP_FILTERS);
      this.latest.set(page.items.slice(0, LATEST));
    } catch (error) {
      this.latestError.set(toApiError(error));
    }
  }
}
