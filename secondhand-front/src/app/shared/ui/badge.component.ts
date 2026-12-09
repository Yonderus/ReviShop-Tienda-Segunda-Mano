import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type BadgeTone = 'success' | 'warning' | 'neutral' | 'info' | 'reserve' | 'danger';

/** Combinaciones con contraste AA (≥ 4.5:1) para texto de 12 px. */
const TONES: Record<BadgeTone, string> = {
  success: 'bg-success-soft text-success ring-success/20',
  warning: 'bg-warning-soft text-warning ring-warning/25',
  neutral: 'bg-neutral-soft text-neutral ring-neutral/20',
  info: 'bg-brand-50 text-brand-700 ring-brand-600/20',
  reserve: 'bg-reserve-soft text-reserve-strong ring-reserve/25',
  danger: 'bg-danger-soft text-danger ring-danger/20',
};

@Component({
  selector: 'app-badge',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span [class]="classes()">
      <span class="size-1.5 rounded-full bg-current" aria-hidden="true"></span>
      <ng-content />
    </span>
  `,
})
export class BadgeComponent {
  readonly tone = input<BadgeTone>('neutral');

  protected readonly classes = computed(
    () =>
      `inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${TONES[this.tone()]}`,
  );
}
