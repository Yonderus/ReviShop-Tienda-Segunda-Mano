import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * Escala de estado (la firma de «Informe de estado»). Pinta la escala entera y marca SOLO la casilla de la pieza,
 * como un informe de tasación: se ve a la vez dónde está y lo que hay por encima y por debajo. Se lee como la lista
 * de filtros: el mejor estado a la izquierda (`value` = max) y el peor a la derecha (`value` = 1).
 *
 * - `size="sm"`: casillas fijas y la etiqueta al lado, en mono (tarjetas, tablas).
 * - `size="lg"` con `steps`: ocupa todo el ancho y pone el nombre de cada paso debajo (ficha).
 *
 * Para lectores de pantalla es una sola imagen con su frase.
 */
@Component({
  selector: 'app-level-meter',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (steps().length) {
      <div class="flex flex-col gap-2" role="img" [attr.aria-label]="ariaLabel()">
        <div class="grid gap-1" [style.grid-template-columns]="columns()" aria-hidden="true">
          @for (marked of segments(); track $index) {
            <span class="h-1.5 rounded-sm" [class.bg-ink]="marked" [class.bg-line]="!marked"></span>
          }
        </div>
        <div class="grid gap-1 font-mono text-[0.6875rem] leading-tight text-ink-muted" [style.grid-template-columns]="columns()" aria-hidden="true">
          @for (step of steps(); track $index) {
            <span class="max-sm:min-h-[2.5em]" [class.font-medium]="segments()[$index]" [class.text-ink]="segments()[$index]">{{ step }}</span>
          }
        </div>
      </div>
    } @else {
      <span class="flex min-w-0 items-center gap-2" role="img" [attr.aria-label]="ariaLabel()">
        <span class="flex shrink-0 gap-[3px]" aria-hidden="true">
          @for (marked of segments(); track $index) {
            <span
              class="rounded-sm transition-colors duration-base"
              [class]="size() === 'lg' ? 'h-2.5 w-7' : 'h-1 w-2.5 sm:w-4'"
              [class.bg-ink]="marked"
              [class.bg-line]="!marked"
            ></span>
          }
        </span>
        @if (showLabel()) {
          <span class="truncate font-mono text-[0.6875rem] font-medium text-ink-muted" aria-hidden="true">{{ label() }}</span>
        }
      </span>
    }
  `,
})
export class LevelMeterComponent {
  readonly value = input.required<number>();
  readonly max = input(5);
  readonly label = input.required<string>();
  readonly caption = input('Nivel');
  readonly size = input<'sm' | 'lg'>('sm');
  readonly showLabel = input(true);
  /** Los nombres de cada paso, del mejor al peor. Si se pasan, la escala va a todo el ancho con su leyenda. */
  readonly steps = input<readonly string[]>([]);

  protected readonly segments = computed(() => Array.from({ length: this.max() }, (_, i) => i === this.max() - this.value()));
  protected readonly columns = computed(() => `repeat(${this.max()}, minmax(0, 1fr))`);
  protected readonly ariaLabel = computed(() => `${this.caption()}: ${this.label()} (${this.value()} de ${this.max()})`);
}
