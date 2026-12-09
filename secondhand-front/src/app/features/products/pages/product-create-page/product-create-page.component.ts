import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiError } from '../../../../core/models/api-error.model';
import { AlertService } from '../../../../core/services/alert.service';
import { ProductFormComponent } from '../../components/product-form/product-form.component';
import { ProductInput } from '../../models/product.model';
import { ProductsStore } from '../../store/products.store';
import { INLINE_FORM_STATUSES } from '../../../../core/config/app.constants';

@Component({
  selector: 'app-product-create-page',
  standalone: true,
  imports: [RouterLink, ProductFormComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-page max-w-3xl pb-16 pt-8 sm:pt-10">
      <nav aria-label="Ruta de navegación" class="mb-5 text-[0.8125rem] text-ink-muted">
        <a routerLink="/shop" class="tap hover:underline">Tienda</a>
        <span aria-hidden="true"> / </span>
        <span class="text-ink" aria-current="page">Publicar</span>
      </nav>
      <header class="border-b border-line pb-5">
        <h1 class="page-title">Publicar producto</h1>
        <p class="mt-1.5 max-w-prose text-[0.9375rem] text-ink-muted">Cuéntalo bien y encontrará antes su segunda vida.</p>
      </header>

      <div class="mt-8">
        <app-product-form [saving]="store.saving()" [serverError]="serverError()" (submitted)="create($event)" />
      </div>
    </div>
  `,
})
export class ProductCreatePageComponent {
  protected readonly store = inject(ProductsStore);
  private readonly router = inject(Router);
  private readonly alert = inject(AlertService);

  protected readonly serverError = signal<ApiError | null>(null);

  protected async create(input: ProductInput): Promise<void> {
    this.serverError.set(null);
    try {
      const product = await this.store.create(input);
      void this.alert.success('Producto publicado');
      void this.router.navigate(['/products', product.slug]);
    } catch (error) {
      if (error instanceof ApiError && INLINE_FORM_STATUSES.includes(error.status)) this.serverError.set(error);
    }
  }
}
