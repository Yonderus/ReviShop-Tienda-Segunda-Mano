import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { LevelMeterComponent } from '../../../../shared/ui/level-meter.component';
import { PricePipe } from '../../../../shared/utils/price.pipe';
import { ProductImageComponent } from '../../../products/components/product-image/product-image.component';
import { CONDITION_LABELS, CONDITION_LEVEL, Product } from '../../../products/models/product.model';
import { displayPrice, primaryImage } from '../../../products/models/product.utils';

/** Lo que tarda en pasar al siguiente anuncio. */
const SLIDE_MS = 6000;

/**
 * Carrusel de la portada: los anuncios recién llegados de uno en uno, con foto, precio, estado y condición. Pasa
 * solo cada 6 s; la barra de abajo enseña cuánto falta y es la que marca el paso (al acabar su animación).
 *
 * Accesible (patrón de carrusel de la APG): se para con el ratón encima, con el foco dentro y con el botón de pausa
 * (WCAG 2.2.2). Con «reducir movimiento» no pasa solo. Los anuncios ocultos son `inert`. En móvil, se desliza.
 * Todas las diapositivas ocupan la misma celda de la rejilla: la altura no cambia al pasar (sin saltos).
 */
@Component({
  selector: 'app-hero-carousel',
  standalone: true,
  imports: [RouterLink, IconComponent, LevelMeterComponent, PricePipe, ProductImageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .progress {
      transform-origin: left;
      animation: hero-progress var(--slide-ms) linear forwards;
    }
    .progress.is-paused {
      animation-play-state: paused;
    }
    @keyframes hero-progress {
      from { transform: scaleX(0); }
      to { transform: scaleX(1); }
    }
  `,
  template: `
    <section
      class="overflow-hidden rounded-2xl bg-surface text-ink shadow-lift"
      aria-roledescription="carrusel"
      aria-labelledby="hero-carousel-title"
      [style.--slide-ms]="slideMs + 'ms'"
      (mouseenter)="hovered.set(true)"
      (mouseleave)="hovered.set(false)"
      (focusin)="onFocusIn($event)"
      (focusout)="onFocusOut($event)"
      (touchstart)="onTouchStart($event)"
      (touchend)="onTouchEnd($event)"
    >
      <div class="flex items-center justify-between gap-3 px-4 pt-3 sm:px-5">
        <h2 id="hero-carousel-title" class="whitespace-nowrap text-base font-semibold tracking-tight">
          Recién llegados
          @if (count() > 0) {
            <span class="ml-1.5 font-mono text-xs font-medium tabular-nums text-ink-muted">{{ index() + 1 }} / {{ count() }}</span>
          }
        </h2>
        @if (count() > 1) {
          <div class="flex items-center gap-1">
            <button type="button" class="icon-btn" aria-label="Anuncio anterior" (click)="prev()">
              <app-icon name="chevronLeft" [size]="18" />
            </button>
            @if (canAutoplay) {
              <button type="button" class="icon-btn" [attr.aria-label]="playing() ? 'Pausar el carrusel' : 'Reanudar el carrusel'" (click)="playing.set(!playing())">
                <app-icon [name]="playing() ? 'pause' : 'play'" [size]="16" />
              </button>
            }
            <button type="button" class="icon-btn" aria-label="Anuncio siguiente" (click)="next()">
              <app-icon name="chevronRight" [size]="18" />
            </button>
          </div>
        }
      </div>

      @if (products(); as list) {
        <div class="grid" [attr.aria-live]="running() ? 'off' : 'polite'">
          @for (product of list; track product._id; let i = $index) {
            <div
              class="col-start-1 row-start-1 transition-[opacity,transform] duration-500 ease-out"
              [class.opacity-0]="i !== index()"
              [class.translate-x-3]="i !== index()"
              [class.pointer-events-none]="i !== index()"
              [inert]="i !== index()"
              role="group"
              aria-roledescription="anuncio"
              [attr.aria-label]="i + 1 + ' de ' + list.length"
            >
              <a
                [routerLink]="['/shop', product.slug]"
                class="group grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)] gap-4 p-4 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] sm:gap-5 sm:p-5"
              >
                <app-product-image
                  class="photo-zoom aspect-[4/5] rounded-lg"
                  [src]="cover(product)?.url"
                  [alt]="cover(product)?.alt || product.title"
                  [priority]="i === 0"
                  sizes="(min-width: 640px) 13rem, 8.5rem"
                />
                <span class="flex min-w-0 flex-col">
                  <span class="w-fit rounded-sm bg-success-soft px-1.5 py-0.5 text-xs font-semibold text-success">Disponible</span>
                  <span class="mt-2 line-clamp-2 text-lg font-semibold leading-snug tracking-tight group-hover:underline sm:text-xl">{{ product.title }}</span>
                  <span class="mt-1 text-2xl font-semibold tabular-nums tracking-tight sm:text-3xl">
                    @if (price(product).from) {<span class="text-base font-medium text-ink-muted">desde </span>}{{ price(product).amount | price }}
                  </span>
                  <span class="mt-1 truncate text-sm text-ink-muted">{{ product.category.name }}@if (product.location) { · {{ product.location }}}</span>
                  <span class="mt-3 hidden items-center gap-2 sm:flex">
                    <app-level-meter [value]="conditionLevel[product.condition]" [label]="conditionLabels[product.condition]" caption="Condición" [showLabel]="false" />
                    <span class="text-xs text-ink-muted" aria-hidden="true">{{ conditionLabels[product.condition] }}</span>
                  </span>
                  <span class="mt-auto inline-flex items-center gap-1 pt-3 text-sm font-semibold text-accent">
                    Ver anuncio <app-icon name="chevronRight" [size]="16" />
                  </span>
                </span>
              </a>
            </div>
          }
        </div>

        @if (count() > 1) {
          @if (canAutoplay) {
            <span class="mx-4 block h-0.5 overflow-hidden rounded-full bg-line sm:mx-5" aria-hidden="true">
              @for (step of [index()]; track step) {
                <span class="progress block h-full bg-accent" [class.is-paused]="!running()" (animationend)="next()"></span>
              }
            </span>
          }
          <div class="flex items-center px-2.5 py-1 sm:px-3.5">
            @for (product of list; track product._id; let i = $index) {
              <button
                type="button"
                class="group/dot flex size-11 items-center justify-center sm:size-6"
                [attr.aria-label]="'Ir al anuncio ' + (i + 1) + ': ' + product.title"
                [attr.aria-current]="i === index() ? 'true' : null"
                (click)="go(i)"
              >
                <span
                  class="block h-1.5 rounded-full transition-[width,background-color] duration-300"
                  [class]="i === index() ? 'w-5 bg-accent' : 'w-1.5 bg-line-strong group-hover/dot:bg-ink-muted'"
                ></span>
              </button>
            }
          </div>
        }
      } @else {
        <div class="grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)] gap-4 p-4 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] sm:gap-5 sm:p-5" aria-hidden="true">
          <span class="block aspect-[4/5] animate-pulse rounded-lg bg-line/70"></span>
          <span class="flex flex-col gap-2">
            <span class="h-5 w-20 animate-pulse rounded bg-line/70"></span>
            <span class="h-6 w-full animate-pulse rounded bg-line/70"></span>
            <span class="h-8 w-24 animate-pulse rounded bg-line/70"></span>
            <span class="h-4 w-3/4 animate-pulse rounded bg-line/70"></span>
          </span>
        </div>
        <div class="h-[3.375rem] sm:h-[2.125rem]" aria-hidden="true"></div>
      }
    </section>
  `,
})
export class HeroCarouselComponent {
  /** `null` mientras carga (esqueleto del mismo tamaño). */
  readonly products = input<Product[] | null>(null);

  protected readonly slideMs = SLIDE_MS;
  /** Con «reducir movimiento» no pasa solo ni hay botón de reproducir: se navega a mano. */
  protected readonly canAutoplay = typeof matchMedia === 'function' && !matchMedia('(prefers-reduced-motion: reduce)').matches;

  protected readonly index = signal(0);
  protected readonly playing = signal(true);
  protected readonly hovered = signal(false);
  protected readonly focused = signal(false);
  /** Pasa solo si se puede, no está en pausa y nadie lo está mirando de cerca (ratón o foco dentro). */
  protected readonly running = computed(() => this.canAutoplay && this.playing() && !this.hovered() && !this.focused());
  protected readonly count = computed(() => this.products()?.length ?? 0);

  protected readonly cover = primaryImage;
  protected readonly price = displayPrice;
  protected readonly conditionLevel = CONDITION_LEVEL;
  protected readonly conditionLabels = CONDITION_LABELS;

  private touchX: number | null = null;

  protected go(i: number): void {
    const n = this.count();
    if (n > 0) this.index.set(((i % n) + n) % n);
  }

  protected next(): void {
    this.go(this.index() + 1);
  }

  protected prev(): void {
    this.go(this.index() - 1);
  }

  /** Solo el foco de teclado lo para: con un clic del ratón el foco se quedaría dentro y no volvería a pasar. */
  protected onFocusIn(event: FocusEvent): void {
    if ((event.target as HTMLElement).matches(':focus-visible')) this.focused.set(true);
  }

  /** El foco sale de verdad del carrusel (no salta de un botón a otro dentro). */
  protected onFocusOut(event: FocusEvent): void {
    const to = event.relatedTarget as Node | null;
    if (!to || !(event.currentTarget as HTMLElement).contains(to)) this.focused.set(false);
  }

  protected onTouchStart(event: TouchEvent): void {
    this.touchX = event.touches[0]?.clientX ?? null;
  }

  /** Deslizar en móvil: más de 40 px a un lado pasa de anuncio. */
  protected onTouchEnd(event: TouchEvent): void {
    const end = event.changedTouches[0]?.clientX;
    if (this.touchX === null || end === undefined) return;
    const dx = end - this.touchX;
    this.touchX = null;
    if (Math.abs(dx) > 40) dx < 0 ? this.next() : this.prev();
  }
}
