import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BadgeComponent } from '../../../../shared/ui/badge.component';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { PricePipe } from '../../../../shared/utils/price.pipe';
import { RelativeTimePipe } from '../../../../shared/utils/relative-time.pipe';
import { ReviewCardComponent } from '../../../reviews/components/review-card/review-card.component';
import { StarRatingComponent } from '../../../reviews/components/star-rating/star-rating.component';
import { PublicReview } from '../../../reviews/models/review.model';
import { CLOSE_REASON_TEXT, SALE_STATE_LABELS, SALE_STATE_TONES, Sale, otherPartyName } from '../../models/sale.model';

/**
 * Una compra o una venta de Mi actividad: el producto, con quién, su estado y lo que se puede hacer con ella.
 * - Pendiente: el comprador la confirma o la rechaza; el vendedor puede cancelarla.
 * - Confirmada: valorar (sistema ciego), lo que te valoraron (y responder) y tu valoración.
 * - Cerrada: por qué, contado desde cada lado.
 *
 * Solo pinta: qué botones salen lo decide la API (`sale.can`) y las acciones las hace la página (los outputs).
 */
@Component({
  selector: 'app-sale-card',
  standalone: true,
  imports: [RouterLink, DatePipe, PricePipe, RelativeTimePipe, BadgeComponent, IconComponent, ReviewCardComponent, StarRatingComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (sale(); as sale) {
      <article
        class="rounded-2xl border bg-surface p-4 shadow-card sm:p-5"
        [class]="sale.can.confirm || sale.can.review ? 'border-amber-300 ring-1 ring-amber-200' : 'border-line'"
      >
        <div class="flex gap-4">
          <div class="size-16 shrink-0 overflow-hidden rounded-xl bg-canvas sm:size-20">
            @if (sale.product.imageUrl) {
              <img [src]="sale.product.imageUrl" alt="" class="size-full object-cover" loading="lazy" width="80" height="80" />
            } @else {
              <span class="flex size-full items-center justify-center text-ink-muted"><app-icon name="imageOff" [size]="22" /></span>
            }
          </div>

          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div class="min-w-0">
                <a [routerLink]="['/shop', sale.product.slug]" class="font-semibold text-ink hover:text-primary-700 hover:underline">{{ sale.product.title }}</a>
                @if (sale.product.variantLabel) {
                  <p class="text-sm text-ink-muted">{{ sale.product.variantLabel }}</p>
                }
              </div>
              <app-badge [tone]="stateTones[sale.status]">{{ stateLabels[sale.status] }}</app-badge>
            </div>

            <p class="mt-1 text-sm text-ink">
              <span class="font-semibold tabular-nums">{{ sale.product.price | price }}</span>
              ·
              @if (sale.role === 'buyer') {
                Vendido por <span class="font-medium">{{ sale.seller?.name ?? 'Usuario de Revishop' }}</span>
              } @else {
                Vendido a <span class="font-medium">{{ sale.buyer?.name ?? 'Usuario de Revishop' }}</span>
              }
              ·
              <time class="text-ink-muted" [attr.datetime]="sale.createdAt" [title]="sale.createdAt | date: 'medium' : undefined : 'es-ES'">{{ sale.createdAt | relativeTime }}</time>
            </p>

            <!-- Qué pasa con ella y qué se puede hacer -->
            @switch (sale.status) {
              @case ('pending') {
                @if (sale.role === 'buyer') {
                  <p class="mt-3 text-sm text-ink">
                    {{ sale.seller?.name }} dice que te ha vendido esto. ¿Lo has comprado? Tienes hasta el
                    <time [attr.datetime]="sale.expiresAt">{{ sale.expiresAt | date: "d 'de' MMMM" : undefined : 'es-ES' }}</time>.
                  </p>
                  <div class="mt-3 flex flex-col gap-2 sm:flex-row">
                    @if (sale.can.confirm) {
                      <button type="button" class="btn btn-primary min-h-10" [disabled]="busy()" (click)="confirm.emit()">
                        <app-icon name="checkCircle" [size]="18" />
                        Sí, la he comprado
                      </button>
                    }
                    @if (sale.can.reject) {
                      <button type="button" class="btn btn-secondary min-h-10" [disabled]="busy()" (click)="reject.emit()">No he sido yo</button>
                    }
                  </div>
                } @else {
                  <p class="mt-3 text-sm text-ink-muted">
                    Esperando a que {{ sale.buyer?.name }} la confirme (hasta el
                    <time [attr.datetime]="sale.expiresAt">{{ sale.expiresAt | date: "d 'de' MMMM" : undefined : 'es-ES' }}</time>).
                  </p>
                  @if (sale.can.cancel) {
                    <button type="button" class="btn btn-secondary mt-3 min-h-10" [disabled]="busy()" (click)="cancel.emit()">Cancelar la venta</button>
                  }
                }
              }
              @case ('confirmed') {
                <p class="mt-3 text-sm text-ink-muted">
                  Confirmada el <time [attr.datetime]="sale.confirmedAt">{{ sale.confirmedAt | date: "d 'de' MMMM" : undefined : 'es-ES' }}</time>.
                </p>

                <!-- Valorar (sistema ciego: la del otro no se ve hasta que valores tú o pasen las 72 h) -->
                @if (sale.can.review) {
                  <div class="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
                    <p>
                      @if (sale.reviews.theirsSubmitted) {
                        <strong>{{ otherName() }} ya te ha valorado.</strong> Valora tú para ver las dos.
                      } @else {
                        ¿Qué tal con {{ otherName() }}? Valórale.
                      }
                      <span class="font-semibold tabular-nums">{{ timeLeft() }}</span>
                    </p>
                    <button type="button" class="btn btn-primary mt-2 min-h-10" (click)="review.emit()">
                      <app-icon name="star" [size]="18" />
                      Valorar a {{ otherName() }}
                    </button>
                  </div>
                } @else if (sale.reviews.mine && !sale.reviews.mine.isPublished) {
                  <p class="mt-3 text-sm text-ink">
                    Ya has valorado a {{ otherName() }} ({{ sale.reviews.mine.rating }} ★). Se publicará cuando te valore o el
                    <time [attr.datetime]="sale.reviews.mine.visibleAt">{{ sale.reviews.mine.visibleAt | date: "d 'de' MMMM, HH:mm" : undefined : 'es-ES' }}</time>.
                  </p>
                } @else if (!sale.reviews.mine) {
                  <p class="mt-3 text-sm text-ink-muted">El plazo para valorar esta venta ya terminó.</p>
                }

                @if (sale.reviews.theirs; as theirs) {
                  <p class="mt-4 text-xs font-semibold uppercase tracking-wide text-ink-muted">{{ otherName() }} te valoró</p>
                  <app-review-card class="mt-1 block" [review]="theirs" [canReply]="true" [showProduct]="false" (replied)="theirsReplied.emit($event)" />
                }
                @if (sale.reviews.mine?.isPublished) {
                  <p class="mt-4 text-xs font-semibold uppercase tracking-wide text-ink-muted">Tu valoración</p>
                  <div class="mt-1 rounded-2xl border border-line p-3 text-sm">
                    <app-star-rating [value]="sale.reviews.mine!.rating" size="sm" />
                    @if (sale.reviews.mine!.comment) {
                      <p class="mt-1 whitespace-pre-line break-words text-ink">{{ sale.reviews.mine!.comment }}</p>
                    }
                    @if (sale.reviews.mine!.reply; as reply) {
                      <p class="mt-2 border-l-4 border-primary-200 pl-2 text-ink-muted">Respuesta: {{ reply.text }}</p>
                    }
                  </div>
                }
              }
              @default {
                @if (sale.closeReason) {
                  <p class="mt-3 text-sm text-ink-muted">{{ closeReasons[sale.closeReason][sale.role] }}</p>
                }
              }
            }
          </div>
        </div>
      </article>
    }
  `,
})
export class SaleCardComponent {
  readonly sale = input.required<Sale>();
  /** Hay una acción en curso sobre esta venta: los botones, deshabilitados. */
  readonly busy = input(false);
  /** La hora de ahora (la refresca la página cada minuto) para la cuenta atrás de la valoración. */
  readonly now = input.required<number>();

  readonly confirm = output<void>();
  readonly reject = output<void>();
  readonly cancel = output<void>();
  /** Abrir el diálogo para valorar. */
  readonly review = output<void>();
  /** Has respondido a la valoración que te dejaron. */
  readonly theirsReplied = output<PublicReview>();

  protected readonly stateLabels = SALE_STATE_LABELS;
  protected readonly stateTones = SALE_STATE_TONES;
  protected readonly closeReasons = CLOSE_REASON_TEXT;

  protected readonly otherName = computed(() => otherPartyName(this.sale()));
  /** «Quedan 41 h» / «Quedan 25 min» hasta que se cierre la ventana para valorar. */
  protected readonly timeLeft = computed(() => {
    const until = this.sale().reviewWindowEndsAt;
    if (!until) return '';
    const minutes = Math.max(0, Math.round((new Date(until).getTime() - this.now()) / 60_000));
    return minutes >= 60 ? `Quedan ${Math.floor(minutes / 60)} h.` : `Quedan ${minutes} min.`;
  });
}
