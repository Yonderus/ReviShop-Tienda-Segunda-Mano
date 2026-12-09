import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, input, signal } from '@angular/core';

const STOPWORDS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'con', 'para', 'y', 'en', 'a', 'un', 'una']);

@Component({
  selector: 'app-product-image',
  standalone: true,
  imports: [NgOptimizedImage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'relative block overflow-hidden bg-neutral-soft' },
  template: `
    @if (src() && failedSrc() !== src()) {
      <img
        [ngSrc]="src()!"
        [alt]="alt()"
        fill
        [sizes]="sizes()"
        [priority]="eager"
        class="object-cover"
        (error)="failedSrc.set(src() ?? null)"
      />
    } @else {
      <div class="absolute inset-0 flex flex-col items-end justify-between" [class]="compact() ? 'p-2' : 'p-4'" role="img" [attr.aria-label]="alt() + ' (sin foto)'">
        @if (!compact()) {
        <span [class.max-sm:hidden]="!large()" class="rounded-sm bg-surface/90 px-1.5 py-0.5 font-mono text-[0.625rem] uppercase tracking-[0.06em] text-ink-muted" aria-hidden="true">
          Sin foto
        </span>
        }
        <span
          class="mt-auto line-clamp-3 self-start before:content-[attr(data-word)] break-words font-semibold uppercase leading-[0.95] tracking-tight text-line-strong/40"
          [class]="large() ? 'text-5xl sm:text-7xl' : compact() ? 'text-xs' : 'text-xl sm:text-[2rem]'"
          [attr.data-word]="word()"
          aria-hidden="true"
        ></span>
      </div>
    }
  `,
})
export class ProductImageComponent implements OnInit {
  readonly src = input<string | undefined>(undefined);
  readonly alt = input.required<string>();
  readonly sizes = input('(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw');
  readonly priority = input(false);
  readonly large = input(false);
  /** Miniatura (carrito, listas): sin la etiqueta «Sin foto» y con la palabra pequeña. */
  readonly compact = input(false);

  /**
   * NgOptimizedImage no admite que `priority` cambie después de crearse (NG02953). En las listas paginadas
   * una tarjeta se reutiliza (`track` por id) y puede pasar de los primeros puestos a otro, así que se
   * toma el valor de la primera vez.
   */
  protected eager = false;

  protected readonly failedSrc = signal<string | null>(null);
  protected readonly word = computed(() =>
    this.alt()
      .split(/\s+/)
      .filter((w) => !STOPWORDS.has(w.toLowerCase()))
      .slice(0, 2)
      .join(' '),
  );

  ngOnInit(): void {
    this.eager = this.priority();
  }
}
