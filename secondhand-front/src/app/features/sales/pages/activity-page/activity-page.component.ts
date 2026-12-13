import { ChangeDetectionStrategy, Component, OnChanges, OnDestroy, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { PendingStore, offersToDo } from '../../../../core/activity/pending.store';
import { ApiError, isAbortError, toApiError } from '../../../../core/models/api-error.model';
import { AlertService } from '../../../../core/services/alert.service';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../../shared/components/error-state/error-state.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { SkeletonComponent } from '../../../../shared/components/skeleton/skeleton.component';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { RelativeTimePipe } from '../../../../shared/utils/relative-time.pipe';
import { clockText } from '../../../../shared/utils/time-left';
import { OrdersPanelComponent } from '../../../checkout/components/orders-panel/orders-panel.component';
import { Order } from '../../../checkout/models/order.model';
import { OrdersService } from '../../../checkout/services/orders.service';
import { OffersPanelComponent } from '../../../offers/components/offers-panel/offers-panel.component';
import { OfferView } from '../../../offers/models/offer.model';
import { UnansweredQuestion } from '../../../questions/models/question.model';
import { QuestionsService } from '../../../questions/services/questions.service';
import { ReviewDialogComponent } from '../../../reviews/components/review-dialog/review-dialog.component';
import { OwnReview, PublicReview } from '../../../reviews/models/review.model';
import { SaleCardComponent } from '../../components/sale-card/sale-card.component';
import { Sale, SalePage, SaleRole, otherPartyName } from '../../models/sale.model';
import { SalesService } from '../../services/sales.service';

/**
 * Las pestañas y vistas van en la URL (`?tab=ofertas&vista=recibidas`): recargar o compartir el enlace deja la misma.
 * - Compras: `pedidos` (lo comprado con «Comprar ya» u ofertas, con su comprobante) o `confirmar` (confirmar que lo
 *   has recibido y valorar: las ventas, como siempre).
 * - Ventas: lo que has vendido (se crea solo al cobrarse un pedido, o lo registras tú desde el anuncio).
 * - Ofertas: `enviadas` o `recibidas`.
 */
type Tab = 'compras' | 'ventas' | 'ofertas';
type PurchasesView = 'pedidos' | 'confirmar';
const PAGE_SIZE = 20;

/**
 * Mi actividad: compras, ventas y ofertas. Cada venta es una SaleCardComponent; los pedidos y las ofertas tienen su
 * propio panel (OrdersPanelComponent, OffersPanelComponent). Aquí, los avisos, las pestañas, la carga de las ventas y
 * sus acciones.
 *
 * Qué botones salen lo decide la API (`can`). Después de cada acción se sustituye la venta por la que devuelve la API
 * y se refresca el aviso del menú.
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
    SaleCardComponent,
    OrdersPanelComponent,
    OffersPanelComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-page max-w-4xl pb-16 pt-8 sm:pt-10">
      <header class="border-b border-line pb-5">
        <h1 class="page-title">Mi actividad</h1>
        <p class="mt-1.5 max-w-prose text-[0.9375rem] text-ink-muted">Tus compras, tus ventas y tus ofertas. Cuando confirmas que has recibido algo, podéis valoraros durante 72 horas.</p>
      </header>

      <!-- Avisos, pestañas y lista llegan juntos: si el aviso de preguntas llegara después, empujaría todo (CLS). -->
      @if (!unansweredChecked()) {
        <div class="mt-6"><app-skeleton variant="table" [count]="4" label="Cargando tu actividad…" /></div>
      } @else {
      @if (pendingOrder(); as order) {
        <a [routerLink]="['/checkout', order._id]" class="alert alert-warning mt-5 flex items-start gap-3 hover:border-warning">
          <app-icon name="card" [size]="20" class="mt-0.5 shrink-0" />
          <span>
            Tienes un pago pendiente (<span class="tabular-nums">{{ clock(pendingSeconds()) }}</span>): {{ order.number }}.
            <strong class="underline">Págalo</strong> antes de que se libere.
          </span>
        </a>
      }

      @if (pending.counts()?.offersToAnswer; as count) {
        <a [routerLink]="[]" [queryParams]="{ tab: 'ofertas', vista: 'recibidas', page: null }" class="alert alert-warning mt-5 flex items-start gap-3 hover:border-warning">
          <app-icon name="tag" [size]="20" class="mt-0.5 shrink-0" />
          <span>
            {{ count === 1 ? 'Te han hecho 1 oferta.' : 'Te han hecho ' + count + ' ofertas.' }}
            <strong class="underline">{{ count === 1 ? 'Contéstala' : 'Contéstalas' }}</strong> antes de que caduquen.
          </span>
        </a>
      }

      @if (pending.counts()?.offersToPay; as count) {
        <a [routerLink]="[]" [queryParams]="{ tab: 'ofertas', vista: 'enviadas', page: null }" class="alert alert-reserve mt-5 flex items-start gap-3">
          <app-icon name="checkCircle" [size]="20" class="mt-0.5 shrink-0" />
          <span>
            {{ count === 1 ? 'Te han aceptado 1 oferta.' : 'Te han aceptado ' + count + ' ofertas.' }}
            <strong class="underline">{{ count === 1 ? 'Págala' : 'Págalas' }}</strong> antes de que el artículo vuelva a la venta.
          </span>
        </a>
      }

      @if (pending.counts()?.salesToConfirm; as count) {
        <a [routerLink]="[]" [queryParams]="{ tab: null, vista: 'confirmar', page: null }" class="alert alert-warning mt-5 flex items-start gap-3 hover:border-warning">
          <app-icon name="package" [size]="20" class="mt-0.5 shrink-0" />
          <span>
            {{ count === 1 ? 'Tienes 1 compra por confirmar.' : 'Tienes ' + count + ' compras por confirmar.' }}
            <strong class="underline">Confírmala</strong> cuando la tengas: así podréis valoraros.
          </span>
        </a>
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

      <nav class="tabs mt-6" aria-label="Compras, ventas u ofertas">
        @for (item of tabs; track item.id) {
          <a
            [routerLink]="[]"
            [queryParams]="{ tab: item.id === 'compras' ? null : item.id, vista: null, page: null }"
            class="tab"
            [class.is-active]="activeTab() === item.id"
            [attr.aria-current]="activeTab() === item.id ? 'page' : null"
          >
            {{ item.label }}
            @if (item.id === 'compras' && purchasesToDo()) {
              <span class="rounded-full bg-warning-soft px-1.5 text-xs font-semibold tabular-nums text-warning">{{ purchasesToDo() }}</span>
            }
            @if (item.id === 'ofertas' && offersToDo()) {
              <span class="rounded-full bg-reserve-soft px-1.5 text-xs font-semibold tabular-nums text-reserve-strong">{{ offersToDo() }}</span>
            }
          </a>
        }
      </nav>

      <div class="mt-6">
        @if (activeTab() === 'compras') {
          <nav class="mb-5 flex gap-2" aria-label="Pedidos o compras por confirmar">
            @for (item of purchaseViews; track item.id) {
              <a
                [routerLink]="[]"
                [queryParams]="{ tab: null, vista: item.id === 'pedidos' ? null : item.id, page: null }"
                class="inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold transition-colors sm:min-h-9"
                [class]="purchasesView() === item.id ? 'bg-brand-600 text-white' : 'bg-canvas text-ink-muted hover:text-ink'"
                [attr.aria-current]="purchasesView() === item.id ? 'page' : null"
              >
                {{ item.label }}
                @if (item.id === 'confirmar' && pending.counts()?.salesToConfirm) {
                  <span class="ml-1 rounded-full bg-warning-soft px-1.5 text-xs font-semibold tabular-nums text-warning">{{ pending.counts()?.salesToConfirm }}</span>
                }
              </a>
            }
          </nav>
        }

        @if (activeTab() === 'ofertas') {
          <app-offers-panel [view]="offerView()" [page]="pageNumber()" />
        } @else if (activeTab() === 'compras' && purchasesView() === 'pedidos') {
          <app-orders-panel [page]="pageNumber()" />
        } @else if (error()) {
          <app-error-state [title]="'No hemos podido cargar tus ' + salesNoun()" [error]="error()" (retry)="load()" />
        } @else if (!data()) {
          <app-skeleton variant="table" [count]="4" [label]="'Cargando tus ' + salesNoun() + '…'" />
        } @else if (data()!.items.length === 0) {
          @if (activeTab() === 'compras') {
            <app-empty-state icon="package" title="Nada por confirmar" message="Cuando pagues un pedido (o un vendedor registre que te ha vendido algo), aparecerá aquí para que confirmes que lo has recibido y podáis valoraros." />
          } @else {
            <app-empty-state icon="store" title="Aún no has vendido nada" message="Cuando alguien pague uno de tus anuncios, la venta aparecerá aquí. También puedes registrar desde el anuncio una venta hecha en persona." />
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
              <app-pagination [page]="data()!.pagination.page" [totalPages]="data()!.pagination.totalPages" [label]="'Páginas de tus ' + salesNoun()" (pageChange)="goToPage($event)" />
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
  private readonly orders = inject(OrdersService);
  private readonly alert = inject(AlertService);
  private readonly router = inject(Router);
  private readonly questions = inject(QuestionsService);
  protected readonly pending = inject(PendingStore);

  /** Query params (`withComponentInputBinding`). */
  readonly tab = input<string | undefined>();
  readonly page = input<string | undefined>();
  /** Dentro de Compras: 'pedidos' o 'confirmar'; dentro de Ofertas: 'enviadas' o 'recibidas'. */
  readonly vista = input<string | undefined>();

  protected readonly tabs: { id: Tab; label: string }[] = [
    { id: 'compras', label: 'Compras' },
    { id: 'ventas', label: 'Ventas' },
    { id: 'ofertas', label: 'Ofertas' },
  ];
  protected readonly purchaseViews: { id: PurchasesView; label: string }[] = [
    { id: 'pedidos', label: 'Pedidos' },
    { id: 'confirmar', label: 'Confirmar y valorar' },
  ];

  protected readonly activeTab = computed<Tab>(() => (this.tab() === 'ventas' || this.tab() === 'ofertas' ? (this.tab() as Tab) : 'compras'));
  protected readonly purchasesView = computed<PurchasesView>(() => (this.vista() === 'confirmar' ? 'confirmar' : 'pedidos'));
  /** Las ventas que se ven: las mías como vendedor (Ventas) o como comprador (Compras → Confirmar y valorar). */
  private readonly salesRole = computed<SaleRole | null>(() => {
    if (this.activeTab() === 'ventas') return 'seller';
    return this.activeTab() === 'compras' && this.purchasesView() === 'confirmar' ? 'buyer' : null;
  });
  protected readonly salesNoun = computed(() => (this.salesRole() === 'seller' ? 'ventas' : 'compras'));

  protected readonly offersToDo = computed(() => offersToDo(this.pending.counts()));
  protected readonly purchasesToDo = computed(() => (this.pending.counts()?.salesToConfirm ?? 0) + (this.pending.counts()?.ordersToPay ?? 0));
  /** Sin `vista` en la URL: las recibidas si tengo alguna por contestar; si no, las que he hecho. */
  protected readonly offerView = computed<OfferView>(() => {
    const vista = this.vista();
    if (vista === 'enviadas' || vista === 'recibidas') return vista;
    return this.defaultOfferView() ?? ((this.pending.counts()?.offersToAnswer ?? 0) > 0 ? 'recibidas' : 'enviadas');
  });
  /**
   * La vista por defecto se decide UNA vez al entrar en Ofertas (cuando ya se sabe si hay algo por contestar) y se
   * mantiene: si no, al contestar la última el contador baja a 0 y la pantalla saltaría sola a «Enviadas».
   */
  private readonly defaultOfferView = signal<OfferView | null>(null);
  private readonly fixDefaultView = effect(() => {
    const onOffers = this.activeTab() === 'ofertas';
    const counts = this.pending.counts();
    untracked(() => {
      if (!onOffers) this.defaultOfferView.set(null);
      else if (!this.defaultOfferView() && counts) this.defaultOfferView.set(counts.offersToAnswer > 0 ? 'recibidas' : 'enviadas');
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

  /** El pedido pendiente de pago (el aviso «Tienes un pago pendiente (12:34)»), con su cuenta atrás. */
  protected readonly pendingOrder = signal<Order | null>(null);
  private readonly pendingOrderAt = signal(0);
  protected readonly clock = clockText;
  protected readonly pendingSeconds = computed(() => {
    const order = this.pendingOrder();
    return order ? Math.max(0, order.secondsLeft - Math.floor((this.tick() - this.pendingOrderAt()) / 1000)) : 0;
  });
  private readonly loadPendingOrder = effect(() => {
    const count = this.pending.counts()?.ordersToPay ?? 0;
    untracked(() => void this.findPendingOrder(count));
  });

  /** La hora: cada minuto para las tarjetas («Quedan 41 h») y cada segundo para la cuenta atrás del pago. */
  protected readonly now = signal(Date.now());
  private readonly tick = signal(Date.now());
  private readonly clockTimer = setInterval(() => {
    this.tick.set(Date.now());
    if (this.tick() - this.now() >= 60_000) this.now.set(this.tick());
    // Se acabó el tiempo: el aviso desaparece y se pregunta a la API cómo queda.
    if (this.pendingOrder() && this.pendingSeconds() === 0) {
      this.pendingOrder.set(null);
      void this.pending.refresh();
    }
  }, 1000);
  private controller: AbortController | null = null;

  ngOnChanges(): void {
    void this.load();
    void this.loadUnanswered();
  }

  ngOnDestroy(): void {
    this.controller?.abort();
    clearInterval(this.clockTimer);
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

  private async findPendingOrder(count: number): Promise<void> {
    if (!count) return this.pendingOrder.set(null);
    try {
      const page = await this.orders.mine({ status: 'pending_payment', limit: 1 });
      const order = page.items.find((item) => item.can.pay) ?? null;
      this.pendingOrderAt.set(Date.now());
      this.pendingOrder.set(order);
    } catch {
      this.pendingOrder.set(null); // un aviso: si falla, no se enseña
    }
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
    const role = this.salesRole();
    // Pedidos y ofertas los carga su panel.
    if (!role) return;
    try {
      const page = await this.sales.mine({ as: role, page: this.pageNumber(), limit: PAGE_SIZE }, controller.signal);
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
