import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { IconComponent } from '../../ui/icon.component';

export interface FilterOption {
  value: string;
  label: string;
  /** Cuántos resultados tiene (se muestra entre paréntesis si llega). */
  count?: number;
}

/** Un grupo de opciones que se pueden marcar varias a la vez (se combinan con O). */
export interface FilterGroup {
  key: string;
  label: string;
  options: readonly FilterOption[];
}

export interface PriceRange {
  min: number | null;
  max: number | null;
}

/**
 * Panel de filtros genérico: grupos de casillas (selección múltiple) y, opcionalmente, un rango de precio.
 * No sabe de productos: recibe la configuración y lo seleccionado, y emite los cambios. En móvil se pliega
 * detrás de un botón "Filtros (n)".
 */
@Component({
  selector: 'app-filter-panel',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="rounded-lg border border-line bg-surface lg:border-0 lg:bg-transparent" aria-labelledby="filters-title">
      <div class="flex items-center justify-between gap-3 px-4 py-3 lg:px-0 lg:pt-0">
        <h2 id="filters-title" class="flex items-center gap-2 text-base font-semibold text-ink">
          Filtros
          @if (activeCount()) {
            <span class="min-w-5 rounded bg-ink px-1.5 text-center text-xs font-semibold tabular-nums leading-5 text-canvas">{{ activeCount() }}</span>
          }
        </h2>
        <div class="flex items-center gap-2">
          @if (activeCount()) {
            <button type="button" class="text-[0.8125rem] text-ink-muted underline underline-offset-[3px] hover:text-ink" (click)="clear.emit()">Quitar todos</button>
          }
          <button
            type="button"
            class="icon-btn lg:hidden"
            [attr.aria-expanded]="open()"
            aria-controls="filters-body"
            [attr.aria-label]="open() ? 'Ocultar filtros' : 'Mostrar filtros'"
            (click)="open.set(!open())"
          >
            <app-icon [name]="open() ? 'close' : 'sliders'" [size]="18" />
          </button>
        </div>
      </div>

      <div id="filters-body" class="space-y-7 border-t border-line px-4 py-5 lg:block lg:border-0 lg:px-0 lg:py-2" [class.hidden]="!open()">
        @if (price(); as range) {
          <fieldset>
            <legend class="mb-2.5 text-sm font-semibold text-ink">Precio</legend>
            <div class="grid grid-cols-2 gap-2">
              <label class="flex flex-col gap-1 text-xs text-ink-muted" for="filter-min-price">
                Mínimo (€)
                <input #minInput id="filter-min-price" type="number" min="0" inputmode="decimal" placeholder="0" class="field-control min-h-11 sm:min-h-10 tabular-nums"
                  [value]="range.min ?? ''" (change)="changePrice(minInput.value, maxInput.value)" />
              </label>
              <label class="flex flex-col gap-1 text-xs text-ink-muted" for="filter-max-price">
                Máximo (€)
                <input #maxInput id="filter-max-price" type="number" min="0" inputmode="decimal" placeholder="Sin límite" class="field-control min-h-11 sm:min-h-10 tabular-nums"
                  [value]="range.max ?? ''" (change)="changePrice(minInput.value, maxInput.value)" />
              </label>
            </div>
            @if (range.min !== null && range.max !== null && range.min > range.max) {
              <p class="field-error" role="alert">El mínimo no puede ser mayor que el máximo.</p>
            }
          </fieldset>
        }

        @for (group of groups(); track group.key) {
          @if (group.options.length) {
            <fieldset>
              <legend class="mb-1.5 text-sm font-semibold text-ink">{{ group.label }}</legend>
              <ul class="-mx-1.5">
                @for (option of group.options; track option.value) {
                  <li>
                    <button
                      type="button"
                      class="group flex min-h-11 lg:min-h-9 w-full items-center gap-2.5 rounded px-1.5 text-left text-sm text-ink transition-colors duration-fast hover:bg-brand-50"
                      [attr.aria-pressed]="isSelected(group.key, option.value)"
                      (click)="toggleOption(group.key, option.value)"
                    >
                      <span
                        class="grid size-4 shrink-0 place-items-center rounded-sm border transition-colors duration-fast"
                        [class]="isSelected(group.key, option.value) ? 'border-accent bg-accent text-white' : 'border-line-strong bg-surface text-transparent'"
                        aria-hidden="true"
                      ><app-icon name="check" [size]="12" /></span>
                      <span class="flex-1" [class.font-medium]="isSelected(group.key, option.value)">{{ option.label }}</span>
                      @if (option.count !== undefined) {
                        <span class="font-mono text-xs tabular-nums text-ink-muted">{{ option.count }}</span>
                      }
                    </button>
                  </li>
                }
              </ul>
            </fieldset>
          }
        }
      </div>
    </section>
  `,
})
export class FilterPanelComponent {
  readonly groups = input.required<readonly FilterGroup[]>();
  readonly selected = input.required<Readonly<Record<string, readonly string[]>>>();
  /** Sin rango (`null`), no se pinta el precio. */
  readonly price = input<PriceRange | null>(null);
  readonly toggle = output<{ key: string; values: string[] }>();
  readonly priceChange = output<PriceRange>();
  readonly clear = output<void>();

  /** Solo en móvil: en escritorio el panel está siempre abierto. */
  protected readonly open = signal(false);

  protected readonly activeCount = computed(() => {
    const chips = Object.values(this.selected()).reduce((sum, values) => sum + values.length, 0);
    const range = this.price();
    return chips + (range?.min !== null && range?.min !== undefined ? 1 : 0) + (range?.max !== null && range?.max !== undefined ? 1 : 0);
  });

  protected isSelected(key: string, value: string): boolean {
    return this.selected()[key]?.includes(value) ?? false;
  }

  protected toggleOption(key: string, value: string): void {
    const current = this.selected()[key] ?? [];
    const values = current.includes(value) ? current.filter((item) => item !== value) : [...current, value];
    this.toggle.emit({ key, values });
  }

  /**
   * Se leen los dos campos a la vez (y no el valor que llegó por `price`): si se cambian seguidos, el segundo
   * cambio aún no tendría el primero.
   */
  protected changePrice(rawMin: string, rawMax: string): void {
    this.priceChange.emit({ min: parsePrice(rawMin), max: parsePrice(rawMax) });
  }
}

/** Vacío, negativo o no numérico = sin límite. */
function parsePrice(raw: string): number | null {
  if (raw.trim() === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : null;
}
