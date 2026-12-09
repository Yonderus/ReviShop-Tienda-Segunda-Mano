import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * Escala de estado (la firma de «Informe de estado»). Pinta la escala entera y marca SOLO la casilla de la pieza,
 * como un informe de tasación: se ve a la vez dónde está y cuánto le queda por arriba y por abajo. El texto va en
 * mono porque es un dato medido. Para lectores de pantalla es una sola imagen con su frase.
 */
@Component({
  selector: 'app-level-meter',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="flex items-center gap-2.5" role="img" [attr.aria-label]="ariaLabel()">
      <span class="flex gap-[3px]" aria-hidden="true">
        @for (marked of segments(); track $index) {
          <span
            class="rounded-sm transition-colors duration-base"
            [class]="size() === 'lg' ? 'h-2.5 w-7' : 'h-1.5 w-4'"
            [class.bg-ink]="marked"
            [class.bg-line]="!marked"
          ></span>
        }
      </span>
      @if (showLabel()) {
        <span class="whitespace-nowrap font-mono text-[0.6875rem] font-medium uppercase tracking-[0.04em] text-ink-muted" aria-hidden="true">{{ label() }}</span>
      }
    </span>
  `,
})
export class LevelMeterComponent {
  readonly value = input.required<number>();
  readonly max = input(5);
  readonly label = input.required<string>();
  readonly caption = input('Nivel');
  readonly size = input<'sm' | 'lg'>('sm');
  readonly showLabel = input(true);

  protected readonly segments = computed(() => Array.from({ length: this.max() }, (_, i) => i + 1 === this.value()));
  protected readonly ariaLabel = computed(() => `${this.caption()}: ${this.label()} (${this.value()} de ${this.max()})`);
}
