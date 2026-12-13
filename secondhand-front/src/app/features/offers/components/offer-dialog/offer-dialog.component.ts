import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ApiError } from '../../../../core/models/api-error.model';
import { FormFieldErrorComponent } from '../../../../shared/components/form-field-error/form-field-error.component';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { applyServerErrors } from '../../../../shared/utils/form-errors';
import { PricePipe } from '../../../../shared/utils/price.pipe';
import { ProductImageComponent } from '../../../products/components/product-image/product-image.component';
import { OFFER_MESSAGE_MAX, Offer, minOfferFor } from '../../models/offer.model';
import { OffersStore } from '../../store/offers.store';

/** Lo que el diálogo necesita saber del artículo: lo elegido en la ficha. */
export interface OfferTarget {
  variantId: string;
  title: string;
  variantLabel: string | null;
  imageUrl: string | null;
  price: number;
  sellerName: string;
}

/** Atajos de descuento: un clic pone el importe. */
const QUICK_DISCOUNTS = [5, 10, 20] as const;

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * Hacer una oferta, en un `<dialog>` nativo (encierra el foco, Escape lo cierra y el fondo no se toca). Reactive Form
 * con el importe (entre la mitad del precio y el precio, con céntimos como mucho) y un mensaje opcional. Lo mismo lo
 * vuelve a comprobar la API: sus errores salen junto a su campo.
 *
 * Emite `created` con la oferta o `closed` si se cierra sin enviarla.
 */
@Component({
  selector: 'app-offer-dialog',
  standalone: true,
  imports: [ReactiveFormsModule, PricePipe, IconComponent, FormFieldErrorComponent, ProductImageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog #dialog class="dialog" aria-labelledby="offer-title" (close)="closed.emit()">
      <form class="p-5 sm:p-6" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="flex items-start justify-between gap-3">
          <div>
            <h2 id="offer-title" class="text-lg font-semibold">Hacer una oferta</h2>
            <p class="mt-1 text-sm text-ink-muted">
              {{ target().sellerName }} tiene 3 días para contestar. Si la acepta, el artículo queda reservado para ti y lo pagas con tarjeta a este precio.
            </p>
          </div>
          <button type="button" class="icon-btn -mr-2 -mt-1" aria-label="Cerrar sin hacer la oferta" (click)="close()">
            <app-icon name="close" [size]="20" />
          </button>
        </div>

        <div class="mt-5 flex items-center gap-3 rounded-md border border-line p-3">
          <app-product-image class="h-[3.75rem] w-12 shrink-0 overflow-hidden rounded" [src]="target().imageUrl ?? undefined" [alt]="target().title" sizes="3rem" [compact]="true" />
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-medium text-ink">{{ target().title }}</p>
            <p class="text-xs text-ink-muted">{{ target().variantLabel ?? 'Única' }}</p>
          </div>
          <p class="shrink-0 text-sm text-ink-muted">Precio <strong class="tabular-nums text-ink">{{ target().price | price }}</strong></p>
        </div>

        <div class="mt-5 space-y-4">
          <div>
            <label for="offer-amount" class="field-label">Tu oferta (€)</label>
            <div class="flex flex-wrap items-center gap-2">
              <input
                id="offer-amount"
                type="number"
                inputmode="decimal"
                class="field-control max-w-[10rem] tabular-nums"
                formControlName="amount"
                [min]="min()"
                [max]="target().price"
                step="0.01"
                aria-describedby="offer-amount-hint offer-amount-error"
                [attr.aria-invalid]="showError('amount')"
              />
              @for (percent of quickDiscounts; track percent) {
                <button type="button" class="btn btn-secondary btn-sm !w-auto tabular-nums" (click)="setDiscount(percent)">−{{ percent }} %</button>
              }
            </div>
            <p id="offer-amount-hint" class="field-hint">
              Entre {{ min() | price }} (la mitad) y {{ target().price | price }}.
              @if (discount() > 0) {
                <span class="font-medium text-ink">Un {{ discount() }} % menos.</span>
              }
            </p>
            <app-form-field-error errorId="offer-amount-error" label="La oferta" [errors]="form.controls.amount.errors" [show]="showError('amount')" />
          </div>

          <div>
            <label for="offer-message" class="field-label">Mensaje para {{ target().sellerName }} <span class="font-normal text-ink-muted">(opcional)</span></label>
            <textarea
              id="offer-message"
              class="field-control"
              rows="3"
              formControlName="message"
              [attr.maxlength]="messageMax"
              placeholder="¿Te va bien si lo recojo este fin de semana?"
              aria-describedby="offer-message-hint offer-message-error"
            ></textarea>
            <p id="offer-message-hint" class="field-hint flex justify-between">
              <span>Solo lo verá el vendedor.</span>
              <span class="tabular-nums">{{ form.controls.message.value.length }}/{{ messageMax }}</span>
            </p>
            <app-form-field-error errorId="offer-message-error" label="El mensaje" [errors]="form.controls.message.errors" [show]="showError('message')" />
          </div>

          @if (error(); as text) {
            <p class="alert alert-danger" role="alert">{{ text }}</p>
          }
        </div>

        <div class="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" class="btn btn-secondary" (click)="close()">Cancelar</button>
          <button type="submit" class="btn btn-primary" [disabled]="sending()" [attr.aria-busy]="sending()">
            <app-icon name="tag" [size]="18" />
            {{ sending() ? 'Enviando…' : 'Enviar oferta' }}
          </button>
        </div>
      </form>
    </dialog>
  `,
})
export class OfferDialogComponent implements AfterViewInit {
  private readonly store = inject(OffersStore);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  readonly target = input.required<OfferTarget>();
  readonly created = output<Offer>();
  readonly closed = output<void>();

  protected readonly messageMax = OFFER_MESSAGE_MAX;
  protected readonly quickDiscounts = QUICK_DISCOUNTS;
  protected readonly min = computed(() => minOfferFor(this.target().price));
  protected readonly sending = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly submitted = signal(false);

  protected readonly form = this.fb.group({
    amount: this.fb.control<number | null>(null),
    message: this.fb.control('', [Validators.maxLength(OFFER_MESSAGE_MAX)]),
  });

  /** El importe que se está escribiendo, como signal (para el «Un 15 % menos»). */
  private readonly amount = signal<number | null>(null);
  protected readonly discount = computed(() => {
    const amount = this.amount();
    const price = this.target().price;
    return amount && price > 0 && amount < price ? Math.round((1 - amount / price) * 100) : 0;
  });

  constructor() {
    this.form.controls.amount.valueChanges.subscribe((value) => this.amount.set(value));
  }

  ngAfterViewInit(): void {
    // Los límites dependen del precio (un input): se ponen ahora, con un importe de partida del −10 %.
    const { price } = this.target();
    this.form.controls.amount.setValidators([Validators.required, Validators.min(this.min()), Validators.max(price), Validators.pattern(/^\d+(\.\d{1,2})?$/)]);
    this.setDiscount(10);
    this.dialog().nativeElement.showModal();
  }

  protected setDiscount(percent: number): void {
    this.form.controls.amount.setValue(Math.max(this.min(), round(this.target().price * (1 - percent / 100))));
    this.form.controls.amount.markAsDirty();
  }

  protected showError(name: 'amount' | 'message'): boolean {
    const control = this.form.controls[name];
    return control.invalid && (control.touched || this.submitted());
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected async submit(): Promise<void> {
    this.submitted.set(true);
    if (this.sending() || this.form.invalid) return;
    this.sending.set(true);
    this.error.set(null);
    const { amount, message } = this.form.getRawValue();
    try {
      const offer = await this.store.create({ variantId: this.target().variantId, amount: round(amount ?? 0), ...(message.trim() && { message: message.trim() }) });
      this.created.emit(offer);
      this.close();
    } catch (error) {
      // 422 en `amount` o `message`: junto al campo. El resto (409 ya tienes una, 422 en `variantId`: ya no se puede
      // comprar, 429…), arriba de los botones.
      const unplaced = error instanceof ApiError ? applyServerErrors(this.form, error.errors) : [];
      const placed = error instanceof ApiError && error.errors.length > unplaced.length;
      if (!placed) this.error.set(error instanceof ApiError ? (unplaced[0]?.message ?? error.message) : 'No se ha podido enviar la oferta. Inténtalo de nuevo.');
    } finally {
      this.sending.set(false);
    }
  }
}
