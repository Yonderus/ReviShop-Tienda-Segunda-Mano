import { ChangeDetectionStrategy, Component, OnChanges, OnDestroy, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { PendingStore } from '../../../../core/activity/pending.store';
import { ApiError, isAbortError, toApiError } from '../../../../core/models/api-error.model';
import { AlertService } from '../../../../core/services/alert.service';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../../shared/components/error-state/error-state.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { SkeletonComponent } from '../../../../shared/components/skeleton/skeleton.component';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { RelativeTimePipe } from '../../../../shared/utils/relative-time.pipe';
import { SaleCardComponent } from '../../components/sale-card/sale-card.component';
import { Sale, SalePage, SaleRole, otherPartyName } from '../../models/sale.model';
import { SalesService } from '../../services/sales.service';
import { UnansweredQuestion } from '../../../questions/models/question.model';
import { QuestionsService } from '../../../questions/services/questions.service';
import { ReviewDialogComponent } from '../../../reviews/components/review-dialog/review-dialog.component';
import { OwnReview, PublicReview } from '../../../reviews/models/review.model';
import { reservationsToDo } from '../../../../core/activity/pending.store';
import { ReservationsPanelComponent } from '../../../reservations/components/reservations-panel/reservations-panel.component';
import { ReservationView } from '../../../reservations/models/reservation.model';

/** Las pestañas van en la URL (`?tab=ventas`, `?tab=reservas&vista=recibidas`): recargar o compartir el enlace deja la misma. */
type Tab = 'compras' | 'ventas' | 'reservas';
const ROLE_OF: Record<Exclude<Tab, 'reservas'>, SaleRole> = { compras: 'buyer', ventas: 'seller' };
const PAGE_SIZE = 20;

/**
 * Mi actividad: mis compras, mis ventas y mis reservas. Cada compra o venta es una SaleCardComponent (qué pasa con
 * ella y sus botones) y las reservas van en su propio panel (ReservationsPanelComponent). Aquí, los avisos, las
 * pestañas, la carga y las acciones.
 *
 * Qué botones salen lo decide la API (`sale.can`). Después de cada acción se sustituye la venta por la que devuelve
 * la API y se refresca el aviso del menú.
 */
@Component({
  selector: 'app-activity-page',
  standalone: true,
  imports: [
    RouterLink,
    RelativeTimePipe,
    IconComponent,
    SkeletonComponent,
    ErrorStateComponent,
    EmptyStateComponent,
    PaginationComponent,
    ReviewDialogComponent,
    ReservationsPanelComponent,
    SaleCardComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-page max-w-4xl pb-16 pt-8 sm:pt-10">
      <header class="border-b border-line pb-5">
        <h1 class="page-title">Mi actividad</h1>
        <p class="mt-1.5 max-w-prose text-[0.9375rem] text-ink-muted">Tus compras, tus ventas y tus reservas. Cuando una venta se confirma, podéis valoraros durante 72 horas.</p>
      </header>

      <!-- Avisos, pestañas y lista llegan juntos: si el aviso de preguntas llegara después, empujaría todo (CLS). -->
      @if (!unansweredChecked()) {
        <div class="mt-6"><app-skeleton variant="table" [count]="4" label="Cargando tu actividad…" /></div>
      } @else {
      @if (pending.counts()?.reservationsToAnswer; as count) {
        <a
          [routerLink]="[]"
          [queryParams]="{ tab: 'reservas', vista: 'recibidas', page: null }"
          class="alert alert-warning mt-5 flex items-start gap-3 hover:border-warning"
        >
          <app-icon name="calendarCheck" [size]="20" class="mt-0.5 shrink-0" />
          <span>
            {{ count === 1 ? 'Te han pedido 1 reserva.' : 'Te han pedido ' + count + ' reservas.' }}
            <strong class="underline">Contéstala</strong> antes de que pasen 48 h.
          </span>
        </a>
      }

      @if (pending.counts()?.salesToConfirm; as count) {
        <p class="alert alert-warning mt-5 flex items-start gap-3" role="status">
          <app-icon name="package" [size]="20" class="mt-0.5 shrink-0" />
          <span>
            {{ count === 1 ? 'Tienes 1 compra por confirmar.' : 'Tienes ' + count + ' compras por confirmar.' }}
            Confírmala si de verdad la has hecho: así podréis valoraros.
          </span>
        </p>
      }

      <!-- Preguntas sin responder en mis anuncios: cada una lleva a la sección de preguntas de su ficha -->
      @if (unanswered().length) {
        <section class="alert alert-warning mt-5" aria-labelledby="unanswered-title">
          <h2 id="unanswered-title" class="font-semibold">
            {{ unanswered().length === 1 ? '1 pregunta sin responder' : unanswered().length + ' preguntas sin responder' }} en tus anuncios
          </h2>
          <ul class="mt-2 space-y-1.5">
            @for (q of unanswered(); track q._id) {
              <li>
                @if (q.product) {
                  <a [routerLink]="['/shop', q.product.slug]" fragment="preguntas" class="tap hover:underline">
                    <span class="font-medium">{{ q.product.title }}:</span> «{{ q.text }}»
                  </a>
                } @else {
                  <span>«{{ q.text }}»</span>
                }
                <span class="text-warning"> · {{ q.createdAt | relativeTime }}</span>
              </li>
            }
          </ul>
        </section>
      }

      <nav class="tabs mt-6" aria-label="Compras, ventas o reservas">
        @for (item of tabs; track item.id) {
          <a
            [routerLink]="[]"
            [queryParams]="{ tab: item.id === 'compras' ? null : item.id, vista: null, page: null }"
            class="tab"
            [class.is-active]="activeTab() === item.id"
            [attr.aria-current]="activeTab() === item.id ? 'page' : null"
          >
            {{ item.label }}
            @if (item.id === 'compras' && pending.counts()?.salesToConfirm) {
              <span class="rounded-full bg-warning-soft px-1.5 text-xs font-semibold tabular-nums text-warning">{{ pending.counts()?.salesToConfirm }}</span>
            }
            @if (item.id === 'reservas' && reservationsToDo()) {
              <span class="rounded-full bg-reserve-soft px-1.5 text-xs font-semibold tabular-nums text-reserve-strong">{{ reservationsToDo() }}</span>
            }
          </a>
        }
      </nav>

      <div class="mt-6">
        @if (activeTab() === 'reservas') {
          <app-reservations-panel [view]="reservationView()" [page]="pageNumber()" />
        } @else if (error()) {
          <app-error-state [title]="'No hemos podido cargar tus ' + activeTab()" [error]="error()" (retry)="load()" />
        } @else if (!data()) {
          <app-skeleton variant="table" [count]="4" [label]="'Cargando tus ' + activeTab() + '…'" />
        } @else if (data()!.items.length === 0) {
          @if (activeTab() === 'compras') {
            <app-empty-state icon="package" title="Aún no tienes compras" message="Cuando un vendedor registre que te ha vendido algo, aparecerá aquí para que lo confirmes." />
          } @else {
            <app-empty-state icon="store" title="Aún no has registrado ventas" message="Cuando vendas algo, regístralo desde tu anuncio con el email de la cuenta del comprador." />
          }
        } @else {
          <ul class="space-y-3" [attr.aria-label]="activeTab() === 'compras' ? 'Tus compras' : 'Tus ventas'">
            @for (sale of data()!.items; track sale._id) {
              <li>
                <app-sale-card
                  [sale]="sale"
                  [busy]="busyId() === sale._id"
                  [now]="now()"
                  (confirm)="confirm(sale)"
                  (reject)="reject(sale)"
                  (cancel)="cancel(sale)"
                  (review)="reviewing.set(sale)"
                  (theirsReplied)="replaceTheirs(sale, $event)"
                />
              </li>
            }
          </ul>

          @if (data()!.pagination.totalPages > 1) {
            <div class="mt-6">
              <app-pagination [page]="data()!.pagination.page" [totalPages]="data()!.pagination.totalPages" [label]="'Páginas de tus ' + activeTab()" (pageChange)="goToPage($event)" />
            </div>
          }
        }
      </div>
      }
    </div>

    @if (reviewing(); as sale) {
      <app-review-dialog [sale]="sale" (reviewed)="onReviewed(sale, $event)" (closed)="reviewing.set(null)" />
    }
  `,
})
export class ActivityPageComponent implements OnChanges, OnDestroy {
  private readonly sales = inject(SalesService);
  private readonly alert = inject(AlertService);
  private readonly router = inject(Router);
  private readonly questions = inject(QuestionsService);
  protected readonly pending = inject(PendingStore);

  /** Query params (`withComponentInputBinding`). */
  readonly tab = input<string | undefined>();
  readonly page = input<string | undefined>();
  /** Dentro de Reservas: 'pedidas' o 'recibidas'. */
  readonly vista = input<string | undefined>();

  protected readonly tabs: { id: Tab; label: string }[] = [
    { id: 'compras', label: 'Compras' },
    { id: 'ventas', label: 'Ventas' },
    { id: 'reservas', label: 'Reservas' },
  ];

  protected readonly activeTab = computed<Tab>(() => (this.tab() === 'ventas' || this.tab() === 'reservas' ? (this.tab() as Tab) : 'compras'));
  /** Contestar y vender reservas (el número de la pestaña). */
  protected readonly reservationsToDo = computed(() => reservationsToDo(this.pending.counts()));
  /** Sin `vista` en la URL: las recibidas si tengo alguna por hacer; si no, las que he pedido. */
  protected readonly reservationView = computed<ReservationView>(() => {
    const vista = this.vista();
    if (vista === 'pedidas' || vista === 'recibidas') return vista;
    return this.defaultView() ?? (this.reservationsToDo() > 0 ? 'recibidas' : 'pedidas');
  });
  /**
   * La vista por defecto se decide UNA vez al entrar en Reservas (cuando ya se sabe si hay algo por hacer) y se
   * mantiene: si no, al contestar la última reserva el contador baja a 0 y la pantalla saltaría sola a «Pedidas».
   */
  private readonly defaultView = signal<ReservationView | null>(null);
  private readonly fixDefaultView = effect(() => {
    const onReservations = this.activeTab() === 'reservas';
    const counts = this.pending.counts();
    untracked(() => {
      if (!onReservations) this.defaultView.set(null);
      else if (!this.defaultView() && counts) this.defaultView.set(reservationsToDo(counts) > 0 ? 'recibidas' : 'pedidas');
    });
  });
  protected readonly pageNumber = computed(() => Math.max(1, Number.parseInt(this.page() ?? '1', 10) || 1));

  protected readonly data = signal<SalePage | null>(null);
  protected readonly error = signal<ApiError | null>(null);
  protected readonly busyId = signal<string | null>(null);
  /** Preguntas sin responder en mis anuncios (se piden solo si el aviso dice que hay alguna). */
  protected readonly unanswered = signal<UnansweredQuestion[]>([]);
  /** Ya se ha preguntado una vez (aunque fallara): hasta entonces la página enseña el esqueleto. */
  protected readonly unansweredChecked = signal(false);
  /** La venta que se está valorando (abre el diálogo). */
  protected readonly reviewing = signal<Sale | null>(null);
  /** La hora, refrescada cada minuto: las cuentas atrás («Quedan 41 h») de las tarjetas se mantienen al día solas. */
  protected readonly now = signal(Date.now());
  private readonly clock = setInterval(() => this.now.set(Date.now()), 60_000);
  private controller: AbortController | null = null;

  ngOnChanges(): void {
    void this.load();
    void this.loadUnanswered();
  }

  private async loadUnanswered(): Promise<void> {
    try {
      this.unanswered.set(await this.questions.mineUnanswered());
    } catch {
      this.unanswered.set([]); // un aviso: si falla, no se enseña
    } finally {
      this.unansweredChecked.set(true);
    }
  }

  ngOnDestroy(): void {
    this.controller?.abort();
    clearInterval(this.clock);
  }

  /**
   * Valoración enviada: se recarga la lista, porque si el otro ya había valorado ahora se ven las dos (lo decide
   * la API), y se refresca el aviso del menú.
   */
  protected onReviewed(sale: Sale, review: OwnReview): void {
    void this.alert.success(
      review.isPublished ? 'Valoración publicada. Ya podéis ver las dos.' : `Valoración guardada. Se publicará cuando ${otherPartyName(sale)} te valore.`,
    );
    void this.load();
  }

  /** Has respondido a la valoración que te dejaron: se sustituye en la venta. */
  protected replaceTheirs(sale: Sale, updated: PublicReview): void {
    this.data.update((page) =>
      page && { ...page, items: page.items.map((item) => (item._id === sale._id ? { ...item, reviews: { ...item.reviews, theirs: updated } } : item)) },
    );
  }

  /** Al cambiar de pestaña o de página se cancela la petición anterior: no puede llegar tarde y pisar la nueva. */
  protected async load(): Promise<void> {
    this.controller?.abort();
    const controller = (this.controller = new AbortController());
    this.data.set(null);
    this.error.set(null);
    void this.pending.refresh();
    const tab = this.activeTab();
    // Las reservas las carga su panel.
    if (tab === 'reservas') return;
    try {
      const page = await this.sales.mine({ as: ROLE_OF[tab], page: this.pageNumber(), limit: PAGE_SIZE }, controller.signal);
      // Las que esperan algo de mí, arriba (dentro de la página; el orden de la API es por fecha).
      page.items = [...page.items].sort((a, b) => Number(needsMe(b)) - Number(needsMe(a)));
      this.data.set(page);
    } catch (raw) {
      if (!isAbortError(raw)) this.error.set(toApiError(raw));
    }
  }

  protected goToPage(page: number): void {
    void this.router.navigate([], { queryParams: { page: page > 1 ? page : null }, queryParamsHandling: 'merge' });
  }

  protected confirm(sale: Sale): Promise<void> {
    return this.act(sale, () => this.sales.confirm(sale._id), 'Compra confirmada. Ya podéis valoraros.');
  }

  protected async reject(sale: Sale): Promise<void> {
    const confirmed = await this.alert.confirm({
      title: '¿No has sido tú?',
      text: `Le diremos a ${sale.seller?.name ?? 'el vendedor'} que no has comprado "${sale.product.title}". No podréis valoraros por esta venta.`,
      confirmText: 'No he sido yo',
      cancelText: 'Volver',
      danger: true,
    });
    if (confirmed) await this.act(sale, () => this.sales.reject(sale._id), 'Hemos avisado al vendedor');
  }

  protected async cancel(sale: Sale): Promise<void> {
    const confirmed = await this.alert.confirm({
      title: '¿Cancelar la venta?',
      text: `${sale.buyer?.name ?? 'El comprador'} ya no podrá confirmarla y la variante volverá al estado que tenía.`,
      confirmText: 'Cancelar la venta',
      cancelText: 'Volver',
      danger: true,
    });
    if (confirmed) await this.act(sale, () => this.sales.cancel(sale._id), 'Venta cancelada');
  }

  /** Una acción sobre una venta: se sustituye por la que devuelve la API. Si falla (409: ya no estaba pendiente), se recarga. */
  private async act(sale: Sale, request: () => Promise<Sale>, done: string): Promise<void> {
    this.busyId.set(sale._id);
    try {
      const updated = await request();
      this.data.update((page) => page && { ...page, items: page.items.map((item) => (item._id === updated._id ? updated : item)) });
      void this.alert.success(done);
    } catch {
      // El errorInterceptor ya ha avisado; se recarga para enseñar cómo está de verdad.
      void this.load();
    } finally {
      this.busyId.set(null);
      void this.pending.refresh();
    }
  }
}

/** Espera algo del usuario: confirmarla, rechazarla o cancelarla. */
const needsMe = (sale: Sale): boolean => sale.can.confirm || sale.can.cancel || sale.can.review;
