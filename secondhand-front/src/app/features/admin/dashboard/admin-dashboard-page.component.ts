import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { SkeletonComponent } from '../../../shared/components/skeleton/skeleton.component';
import { BadgeComponent } from '../../../shared/ui/badge.component';
import { IconComponent } from '../../../shared/ui/icon.component';
import { StatCardComponent } from '../../../shared/ui/stat-card.component';
import { PricePipe } from '../../../shared/utils/price.pipe';
import { ProductStatus, STATUS_LABELS, STATUS_TONES } from '../../products/models/product.model';
import { primaryImage } from '../../products/models/product.utils';
import { ProductsStore } from '../../products/store/products.store';
import { PLATFORM_MODULES } from '../admin-nav.config';
import { AdminThumbComponent } from '../components/admin-thumb/admin-thumb.component';
import { AdminOrdersService, OrderStats } from '../orders/admin-orders.service';
import { ModerationService } from '../reports/moderation.service';

const STATUS_BAR: Record<ProductStatus, string> = {
  disponible: 'bg-success',
  reservado: 'bg-reserve',
  vendido: 'bg-neutral',
};

const pct = (part: number, total: number) => (total ? Math.round((part / total) * 1000) / 10 : 0);

@Component({
  selector: 'app-admin-dashboard-page',
  standalone: true,
  imports: [
    RouterLink,
    PricePipe,
    BadgeComponent,
    IconComponent,
    StatCardComponent,
    SkeletonComponent,
    ErrorStateComponent,
    AdminThumbComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-dashboard-page.component.html',
})
export class AdminDashboardPageComponent implements OnInit {
  protected readonly store = inject(ProductsStore);
  private readonly moderation = inject(ModerationService);
  private readonly orders = inject(AdminOrdersService);

  protected readonly modules = PLATFORM_MODULES;
  protected readonly primaryImage = primaryImage;
  protected readonly statusLabels = STATUS_LABELS;
  protected readonly statusTones = STATUS_TONES;

  protected readonly error = computed(
    () =>
      this.store.collection('active').error() ??
      this.store.collection('inactive').error() ??
      this.store.collection('trash').error(),
  );

  /** Reparto del inventario completo (incluida la papelera) para la barra proporcional. */
  protected readonly inventorySplit = computed(() => {
    const { active, inactive, trashed } = this.store.stats();
    const total = active + inactive + trashed;
    return {
      active: pct(active, total),
      inactive: pct(inactive, total),
      trashed: pct(trashed, total),
      label: `Activos ${active}, inactivos ${inactive}, en papelera ${trashed}`,
    };
  });

  protected readonly statusRows = computed(() => {
    const rows = this.store.statusBreakdown();
    const max = Math.max(1, ...rows.map((r) => r.count));
    return rows.map((r) => ({ ...r, width: pct(r.count, max), bar: STATUS_BAR[r.key] }));
  });

  protected readonly categoryRows = computed(() => {
    const rows = this.store.categoryBreakdown();
    const max = Math.max(1, ...rows.map((r) => r.count));
    return rows.map((r) => ({ ...r, width: pct(r.count, max) }));
  });

  /** Denuncias abiertas (0 si no se pudieron pedir: es un aviso, no algo que tenga que fallar delante del admin). */
  protected readonly openReports = signal(0);
  /** Ya se sabe cuántas hay: el resumen no se pinta antes, para que el aviso no empuje lo de debajo al llegar (CLS). */
  protected readonly reportsChecked = signal(false);

  /**
   * Pedidos y pagos del mes (CP7). null si no se pudieron pedir: esa sección dice que no se ha podido cargar y el
   * resto del resumen sale igual.
   */
  protected readonly orderStats = signal<OrderStats | null>(null);
  protected readonly ordersChecked = signal(false);
  /** «diciembre»: el mes de las cifras. */
  protected readonly monthName = computed(() => {
    const since = this.orderStats()?.since;
    return since ? new Intl.DateTimeFormat('es-ES', { month: 'long' }).format(new Date(since)) : '';
  });
  protected readonly euros = (amount: number) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(amount);

  ngOnInit(): void {
    void this.store.loadCollections();
    void this.loadReports();
    void this.loadOrderStats();
  }

  protected retry(): void {
    void this.store.loadCollections({ force: true });
    void this.loadReports();
    void this.loadOrderStats();
  }

  private async loadOrderStats(): Promise<void> {
    try {
      this.orderStats.set(await this.orders.stats());
    } catch {
      this.orderStats.set(null);
    } finally {
      this.ordersChecked.set(true);
    }
  }

  private async loadReports(): Promise<void> {
    try {
      this.openReports.set((await this.moderation.counts()).open);
    } catch {
      this.openReports.set(0);
    } finally {
      this.reportsChecked.set(true);
    }
  }
}
