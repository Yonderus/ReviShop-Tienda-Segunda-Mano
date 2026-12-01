import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { ApiError } from '../../../../core/models/api-error.model';
import { AvatarComponent } from '../../../../shared/ui/avatar.component';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { PricePipe } from '../../../../shared/utils/price.pipe';
import type { Reservation } from '../../../reservations/models/reservation.model';
import { SellerGroup } from '../../models/cart.model';
import { CartStore } from '../../store/cart.store';

const MESSAGE_MAX = 300;

/**
 * Una clave de idempotencia nueva (un UUID). `crypto.randomUUID` solo existe en contextos seguros (https o
 * localhost); fuera de ellos, una alternativa con `getRandomValues`, que vale igual (solo tiene que ser única).
 */
function newIdempotencyKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Pedir reserva, en un `<dialog>` nativo (encierra el foco, Escape lo cierra y el fondo no se toca). Enseña lo que se
 * va a pedir a cada vendedor (solo lo disponible) con su subtotal, y deja escribir un mensaje opcional («¿Te va bien
 * el sábado?»). Pedirla no paga nada ni bloquea el anuncio: el vendedor tiene 48 h para aceptarla.
 *
 * Con un vendedor pide solo lo suyo; con varios («Pedir todo»), una reserva por vendedor. Emite `requested` con las
 * reservas creadas o `closed` si se cierra sin pedir.
 */
@Component({
  selector: 'app-reservation-request-dialog',
  standalone: true,
  imports: [PricePipe, IconComponent, AvatarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    dialog::backdrop {
      background: rgb(15 23 42 / 0.55);
    }
  `,
  template: `
    <dialog
      #dialog
      class="m-auto w-[min(34rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl border border-line bg-surface p-0 text-ink shadow-lift"
      aria-labelledby="reserve-title"
      (close)="closed.emit()"
    >
      <form class="p-5 sm:p-6" (submit)="$event.preventDefault(); submit()" novalidate>
        <div class="flex items-start justify-between gap-3">
          <div>
            <h2 id="reserve-title" class="text-lg font-semibold">{{ title() }}</h2>
            <p class="mt-1 text-sm text-ink-muted">
              No pagas nada ahora. {{ groups().length === 1 ? 'El vendedor tiene' : 'Cada vendedor tiene' }} 48 h para aceptarla; mientras, el anuncio sigue a la venta.
            </p>
          </div>
          <button type="button" class="icon-btn -mr-2 -mt-1" aria-label="Cerrar sin pedir la reserva" (click)="close()">
            <app-icon name="close" [size]="20" />
          </button>
        </div>

        <div class="mt-5 space-y-4">
          @for (group of groups(); track group.seller._id) {
            <section class="rounded-xl border border-line p-3" [attr.aria-label]="'Reserva a ' + group.seller.name">
              <div class="flex items-center justify-between gap-3">
                <div class="flex items-center gap-2">
                  <app-avatar [name]="group.seller.name" [src]="group.seller.avatarUrl" size="sm" />
                  <span class="text-sm font-semibold">{{ group.seller.name }}</span>
                </div>
                <span class="text-sm font-semibold tabular-nums">{{ group.subtotal | price }}</span>
              </div>
              <ul class="mt-2 space-y-1 text-sm text-ink-muted">
                @for (item of availableOf(group); track item._id) {
                  <li class="flex justify-between gap-3">
                    <span class="truncate">{{ item.product.title }}@if (item.variant.label) { · {{ item.variant.label }} }</span>
                    <span class="shrink-0 tabular-nums">{{ item.currentPrice | price }}</span>
                  </li>
                }
              </ul>
              @if (group.unavailableCount) {
                <p class="mt-2 text-xs text-ink-muted">{{ group.unavailableCount === 1 ? '1 artículo no disponible no se incluye.' : group.unavailableCount + ' artículos no disponibles no se incluyen.' }}</p>
              }
            </section>
          }

          @if (groups().length > 1) {
            <p class="flex justify-between text-sm font-semibold">
              <span>Total</span>
              <span class="tabular-nums">{{ total() | price }}</span>
            </p>
          }

          <div>
            <label for="reserve-message" class="field-label">Mensaje para {{ groups().length === 1 ? groups()[0].seller.name : 'los vendedores' }} <span class="font-normal text-ink-muted">(opcional)</span></label>
            <textarea
              id="reserve-message"
              class="field-control"
              rows="3"
              [attr.maxlength]="messageMax"
              placeholder="¿Te va bien el sábado por la mañana? ¿Dónde quedamos?"
              [value]="message()"
              (input)="message.set($any($event.target).value)"
              aria-describedby="reserve-message-hint"
            ></textarea>
            <p id="reserve-message-hint" class="field-hint flex justify-between">
              <span>Solo lo verá {{ groups().length === 1 ? 'el vendedor' : 'cada vendedor' }}.</span>
              <span class="tabular-nums">{{ message().length }}/{{ messageMax }}</span>
            </p>
          </div>

          @if (error(); as text) {
            <p class="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{{ text }}</p>
          }
        </div>

        <div class="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" class="btn btn-secondary" (click)="close()">Cancelar</button>
          <button type="submit" class="btn btn-accent" [disabled]="sending()" [attr.aria-busy]="sending()">
            <app-icon name="calendarCheck" [size]="18" />
            {{ sending() ? 'Enviando…' : groups().length === 1 ? 'Pedir reserva' : 'Pedir ' + groups().length + ' reservas' }}
          </button>
        </div>
      </form>
    </dialog>
  `,
})
export class ReservationRequestDialogComponent implements AfterViewInit {
  private readonly cart = inject(CartStore);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  /** Uno (el bloque de un vendedor) o varios («Pedir todo»). Solo con algo disponible. */
  readonly groups = input.required<SellerGroup[]>();

  readonly requested = output<Reservation[]>();
  readonly closed = output<void>();

  protected readonly messageMax = MESSAGE_MAX;
  /** Idempotencia: una clave por intento de envío (ver `submit`). */
  private idempotencyKey = newIdempotencyKey();
  protected readonly message = signal('');
  protected readonly sending = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly title = computed(() => {
    const groups = this.groups();
    return groups.length === 1 ? `Pedir reserva a ${groups[0].seller.name}` : `Pedir reserva a ${groups.length} vendedores`;
  });
  protected readonly total = computed(() => Math.round(this.groups().reduce((sum, group) => sum + group.subtotal, 0) * 100) / 100);
  protected readonly availableOf = (group: SellerGroup) => group.items.filter((item) => item.available);

  ngAfterViewInit(): void {
    this.dialog().nativeElement.showModal();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected async submit(): Promise<void> {
    if (this.sending()) return;
    this.sending.set(true);
    this.error.set(null);
    const groups = this.groups();
    try {
      const reservations = await this.cart.checkout(groups.length === 1 ? groups[0].seller._id : null, this.message(), this.idempotencyKey);
      this.requested.emit(reservations);
      this.close();
    } catch (error) {
      // Sin respuesta (sin red, tiempo agotado) no se sabe si llegó: el reintento lleva LA MISMA clave, y si ya se
      // habían creado las reservas, la API devuelve esas en vez de crearlas otra vez. Con una respuesta del servidor
      // (409, 422…) el intento ya terminó: el siguiente es otro intento, con otra clave.
      if (!(error instanceof ApiError && (error.kind === 'network' || error.kind === 'timeout'))) this.idempotencyKey = newIdempotencyKey();
      // 409 (ya la pediste), 422 (ya no queda nada disponible), 429: el mensaje de la API, aquí mismo.
      this.error.set(error instanceof ApiError ? (error.errors[0]?.message ?? error.message) : 'No se ha podido pedir la reserva. Inténtalo de nuevo.');
    } finally {
      this.sending.set(false);
    }
  }
}
