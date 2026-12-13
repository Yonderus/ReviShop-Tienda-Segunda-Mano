import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnChanges, computed, inject, input, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { AuthStore } from '../../../../core/auth/auth.store';
import { APP_NAME } from '../../../../core/config/app.constants';
import { ApiError, toApiError } from '../../../../core/models/api-error.model';
import { ErrorStateComponent } from '../../../../shared/components/error-state/error-state.component';
import { PageNotFoundComponent } from '../../../../shared/components/page-not-found/page-not-found.component';
import { SkeletonComponent } from '../../../../shared/components/skeleton/skeleton.component';
import { AvatarComponent } from '../../../../shared/ui/avatar.component';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { LevelMeterComponent } from '../../../../shared/ui/level-meter.component';
import { PricePipe } from '../../../../shared/utils/price.pipe';
import { ProductGalleryComponent } from '../../../products/components/product-gallery/product-gallery.component';
import { ProductImageComponent } from '../../../products/components/product-image/product-image.component';
import { ProductVariantPickerComponent } from '../../../products/components/product-variant-picker/product-variant-picker.component';
import { ProductVariant } from '../../../products/models/product-variant.model';
import { CONDITION_LABELS, CONDITION_LEVEL, Product, ProductStatus, STATUS_LABELS } from '../../../products/models/product.model';
import { sellerIdOf, variantPrice } from '../../../products/models/product.utils';
import { ShopService } from '../../services/shop.service';
import { StarRatingComponent } from '../../../reviews/components/star-rating/star-rating.component';
import { formatRating } from '../../../reviews/models/review.model';
import { ProductQuestionsComponent } from '../../../questions/components/product-questions/product-questions.component';
import { responseTimeText } from '../../../questions/models/question.model';
import { PurchaseActionsComponent } from '../../../checkout/components/purchase-actions/purchase-actions.component';

type Status = 'loading' | 'ready' | 'not-found' | 'error';

/**
 * Details de la tienda (`/shop/:slug`): el producto y sus variantes, con los dos endpoints del details pedidos
 * en paralelo. Solo productos a la venta (uno inactivo da 404; su vendedor lo ve en `/products/:slug`).
 * Vendedor, categoría y ubicación llevan al shop filtrado. Con la variante elegida: «Comprar ya», «Hacer oferta» o
 * «Añadir al carrito» (PurchaseActionsComponent).
 */
@Component({
  selector: 'app-shop-detail-page',
  standalone: true,
  imports: [
    RouterLink,
    DatePipe,
    PricePipe,
    StarRatingComponent,
    ProductQuestionsComponent,
    AvatarComponent,
    IconComponent,
    LevelMeterComponent,
    ProductImageComponent,
    ProductGalleryComponent,
    ProductVariantPickerComponent,
    SkeletonComponent,
    ErrorStateComponent,
    PageNotFoundComponent,
    PurchaseActionsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (status()) {
      @case ('not-found') {
        <app-page-not-found title="Producto no encontrado" message="Puede que el anuncio se haya vendido, retirado o que el enlace no sea correcto." />
      }
      @case ('error') {
        <div class="container-page">
          <app-error-state title="No hemos podido cargar el anuncio" [error]="error()" (retry)="load()" />
        </div>
      }
      @default {
        <div class="container-page pb-16 pt-5 sm:pt-6">
          <nav aria-label="Ruta de navegación" class="mb-5">
            <ol class="flex min-w-0 items-center gap-2 whitespace-nowrap text-[0.8125rem] text-ink-muted">
              <li><a routerLink="/shop" class="tap rounded hover:text-ink hover:underline">Tienda</a></li>
              @if (product(); as p) {
                <li aria-hidden="true">/</li>
                <li>
                  <a routerLink="/shop" [queryParams]="{ category: p.category.slug }" class="tap rounded hover:text-ink hover:underline">{{ p.category.name }}</a>
                </li>
                <li aria-hidden="true">/</li>
                <li class="min-w-0 truncate text-ink sm:max-w-[16rem]" aria-current="page">{{ p.title }}</li>
              }
            </ol>
          </nav>

          @if (product(); as p) {
            <article>
              <!-- La foto no pasa de 27rem de ancho (≈34rem de alto en 4:5): cabe entera en una pantalla y deja sitio a los datos -->
              <div class="grid gap-8 lg:grid-cols-[minmax(0,27rem)_minmax(0,1fr)] lg:gap-14">
                <div class="mx-auto w-full max-w-md space-y-3 lg:sticky lg:top-24 lg:max-w-none lg:self-start">
                  <app-product-image
                    class="aspect-square rounded sm:aspect-[4/5]"
                    [class.grayscale]="currentStatus() === 'vendido'"
                    [src]="activePhoto()?.url"
                    [alt]="activePhoto()?.alt || p.title"
                    [priority]="true"
                    [large]="true"
                    sizes="(min-width: 1024px) 27rem, 100vw"
                    [style.view-transition-name]="'product-' + p._id"
                  />
                  @if (p.images.length > 1) {
                    @defer (on idle) {
                      <app-product-gallery [images]="p.images" [active]="activeImage()" (select)="activeImage.set($event)" />
                    } @placeholder {
                      <div class="h-[5.25rem] sm:h-[5.5rem]" aria-hidden="true"></div>
                    }
                  }
                </div>

                <div class="flex flex-col gap-7">
                  <div>
                    <h1 class="text-3xl font-semibold leading-[1.1] tracking-[-0.02em] text-ink sm:text-[2.125rem]">{{ p.title }}</h1>
                    <p class="mt-3 text-price tabular-nums text-ink" aria-live="polite">{{ currentPrice() | price }}</p>
                    <p class="mt-2 flex items-center gap-2 text-sm font-medium" [class]="statusText[currentStatus()]">
                      <span class="size-2 rounded-full bg-current" aria-hidden="true"></span>
                      {{ statusLabels[currentStatus()] }}
                    </p>
                  </div>

                  @if (variants().length > 1) {
                    <app-product-variant-picker [variants]="variants()" [selectedId]="selectedVariant()?._id" [basePrice]="p.basePrice" (selected)="selectedVariantId.set($event._id)" />
                  }

                  <div class="card flex flex-col gap-3 p-5 [&_.btn]:w-full">
                    <!-- Lo tuyo no se compra: el vendedor ve sus botones de gestión. -->
                    @if (!isOwner()) {
                      <app-purchase-actions [product]="p" [variant]="selectedVariant()" />
                    }
                    @if (canManage()) {
                      <a [routerLink]="['/products', p.slug, 'edit']" class="btn btn-secondary">
                        <app-icon name="pencil" [size]="18" />
                        Editar anuncio
                      </a>
                    }
                    @if (isOwner()) {
                      <a [routerLink]="['/products', p.slug]" fragment="ventas" class="btn btn-secondary">
                        <app-icon name="checkCircle" [size]="18" />
                        Registrar venta
                      </a>
                    }
                    @if (!isOwner()) {
                      <p class="text-[0.8125rem] leading-relaxed text-ink-muted">Pago seguro con tarjeta (Stripe): mientras pagas, el artículo queda apartado para ti. ¿Te parece caro? Haz una oferta: el vendedor tiene 3 días para contestar.</p>
                    }
                  </div>

                  <section aria-labelledby="report-title" class="flex flex-col gap-4">
                    <h2 id="report-title" class="text-lg font-semibold text-ink">Informe de estado</h2>
                    <app-level-meter [value]="conditionLevel()" [label]="conditionLabels[p.condition]" caption="Condición" [steps]="conditionSteps" />
                    <dl class="grid grid-cols-[8.5rem_minmax(0,1fr)] text-sm tabular-nums">
                      <dt class="border-t border-line py-2.5 text-ink-muted">Categoría</dt>
                      <dd class="border-t border-line py-2.5">
                        <a routerLink="/shop" [queryParams]="{ category: p.category.slug }" class="tap text-ink underline decoration-line-strong underline-offset-4 hover:decoration-accent">{{ p.category.name }}</a>
                      </dd>
                      @if (p.location) {
                        <dt class="border-t border-line py-2.5 text-ink-muted">Ubicación</dt>
                        <dd class="border-t border-line py-2.5">
                          @if (p.locationSlug) {
                            <a routerLink="/shop" [queryParams]="{ location: p.locationSlug }" class="tap text-ink underline decoration-line-strong underline-offset-4 hover:decoration-accent">{{ p.location }}</a>
                          } @else {
                            {{ p.location }}
                          }
                        </dd>
                      }
                      <dt class="border-y border-line py-2.5 text-ink-muted">Publicado</dt>
                      <dd class="border-y border-line py-2.5"><time [attr.datetime]="p.createdAt">{{ p.createdAt | date: 'd MMMM y' : undefined : 'es-ES' }}</time></dd>
                    </dl>
                  </section>

                  <section aria-labelledby="seller-title" class="flex items-start gap-3.5">
                    <app-avatar size="ml" [name]="p.seller.name" />
                    <div class="min-w-0 text-sm">
                      <h2 id="seller-title" class="text-base font-semibold text-ink">
                        <span class="sr-only">Vendedor: </span>
                        <a [routerLink]="['/sellers', p.seller.slug]" class="tap hover:underline">{{ p.seller.name }}</a>
                      </h2>
                      <!-- Su nota como vendedor: lo que más pesa al decidir si fiarse -->
                      <a [routerLink]="['/sellers', p.seller.slug]" class="tap mt-1 flex items-center gap-1.5 text-ink-muted hover:text-ink">
                        @if (p.seller.rating?.count) {
                          <app-star-rating [value]="p.seller.rating!.average" size="sm" />
                          <span class="tabular-nums"><strong class="font-semibold text-ink">{{ ratingText(p.seller.rating!.average) }}</strong> · {{ p.seller.rating!.count === 1 ? '1 valoración' : p.seller.rating!.count + ' valoraciones' }}</span>
                        } @else {
                          <span>Aún sin valoraciones</span>
                        }
                      </a>
                      @if (responseText(p.seller.responseMinutes); as text) {
                        <p class="mt-0.5 text-ink-muted">{{ text }}</p>
                      }
                    </div>
                  </section>
                </div>
              </div>

              <div class="mt-12 grid gap-10 border-t border-line pt-10 lg:grid-cols-2 lg:gap-14">
                <section aria-labelledby="desc-title">
                  <h2 id="desc-title" class="text-xl font-semibold text-ink">Descripción</h2>
                  <p class="mt-3 max-w-[65ch] whitespace-pre-line text-base leading-relaxed text-ink">{{ p.description }}</p>
                </section>
                <app-product-questions [productId]="p._id" [slug]="p.slug" [sellerId]="sellerOf(p)" [sellerName]="p.seller.name" [sold]="p.status === 'vendido'" />
              </div>
            </article>
          } @else {
            <app-skeleton variant="detail" label="Cargando anuncio…" />
          }
        </div>
      }
    }
  `,
})
export class ShopDetailPageComponent implements OnChanges {
  private readonly shop = inject(ShopService);
  private readonly auth = inject(AuthStore);
  private readonly title = inject(Title);

  readonly slug = input.required<string>();

  protected readonly status = signal<Status>('loading');
  protected readonly error = signal<ApiError | null>(null);
  protected readonly product = signal<Product | null>(null);
  protected readonly variants = signal<ProductVariant[]>([]);
  protected readonly activeImage = signal(0);
  protected readonly selectedVariantId = signal<string | null>(null);

  protected readonly conditionLabels = CONDITION_LABELS;
  protected readonly statusLabels = STATUS_LABELS;
  /** Del mejor al peor, como la escala. */
  protected readonly conditionSteps = Object.values(CONDITION_LABELS);
  /** Un color, un trabajo: el azul es la reserva. */
  protected readonly statusText: Record<ProductStatus, string> = { disponible: 'text-success', reservado: 'text-reserve', vendido: 'text-neutral' };

  /** Cada carga lleva su número: si cambias de producto antes de que llegue, la respuesta vieja se descarta. */
  private request = 0;

  protected readonly activePhoto = computed(() => this.product()?.images[this.activeImage()]);
  /** La elegida, o la primera disponible, o la primera. */
  protected readonly selectedVariant = computed<ProductVariant | undefined>(() => {
    const variants = this.variants();
    return variants.find((v) => v._id === this.selectedVariantId()) ?? variants.find((v) => v.status === 'disponible') ?? variants[0];
  });
  protected readonly currentPrice = computed(() => {
    const product = this.product();
    const variant = this.selectedVariant();
    return product ? (variant ? variantPrice(product, variant) : product.basePrice) : 0;
  });
  protected readonly currentStatus = computed(() => this.selectedVariant()?.status ?? this.product()?.status ?? 'disponible');
  protected readonly conditionLevel = computed(() => {
    const product = this.product();
    return product ? CONDITION_LEVEL[product.condition] : 0;
  });
  protected readonly canManage = computed(() => {
    const product = this.product();
    return !!product && this.auth.isOwnerOrAdmin(sellerIdOf(product));
  });
  /** Registrar una venta: solo el vendedor (se hace en la ficha de gestión, sección Ventas). */
  protected readonly ratingText = formatRating;
  protected readonly responseText = responseTimeText;
  protected readonly sellerOf = sellerIdOf;
  protected readonly isOwner = computed(() => {
    const product = this.product();
    return !!product && this.auth.user()?._id === sellerIdOf(product);
  });

  ngOnChanges(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    const request = ++this.request;
    const slug = this.slug();
    this.status.set('loading');
    this.error.set(null);
    this.product.set(null);
    this.activeImage.set(0);
    this.selectedVariantId.set(null);
    try {
      const [product, variants] = await Promise.all([this.shop.product(slug), this.shop.variants(slug)]);
      if (request !== this.request) return;
      this.product.set(product);
      this.variants.set(variants);
      this.status.set('ready');
      this.title.setTitle(`${product.title} · ${APP_NAME}`);
    } catch (raw) {
      if (request !== this.request) return;
      const error = toApiError(raw);
      this.error.set(error);
      this.status.set(error.isNotFound ? 'not-found' : 'error');
    }
  }
}
