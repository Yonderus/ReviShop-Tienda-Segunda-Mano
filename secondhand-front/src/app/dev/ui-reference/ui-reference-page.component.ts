import { ChangeDetectionStrategy, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { AlertService } from '../../core/services/alert.service';
import { StarRatingComponent } from '../../features/reviews/components/star-rating/star-rating.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../shared/components/error-state/error-state.component';
import { SkeletonComponent } from '../../shared/components/skeleton/skeleton.component';
import { AvatarComponent } from '../../shared/ui/avatar.component';
import { BadgeComponent, BadgeTone } from '../../shared/ui/badge.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { LevelMeterComponent } from '../../shared/ui/level-meter.component';
import { ToggleSwitchComponent } from '../../shared/ui/toggle-switch.component';

interface Swatch {
  token: string;
  hex: string;
  use: string;
  dark?: boolean;
}

/**
 * Referencia del sistema de diseño «Informe de estado» (P5). Solo existe en desarrollo (`/dev/ui`): ver
 * `dev.routes.ts`. Cada bloque usa las clases y componentes reales, así que si algo se rompe aquí, se rompe en la app.
 */
@Component({
  selector: 'app-ui-reference-page',
  standalone: true,
  imports: [
    AvatarComponent,
    BadgeComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    IconComponent,
    LevelMeterComponent,
    SkeletonComponent,
    StarRatingComponent,
    ToggleSwitchComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-page py-10">
      <h1 class="page-title">Sistema de diseño</h1>
      <p class="mt-2 max-w-2xl text-[0.9375rem] leading-relaxed text-ink-muted">
        «Informe de estado». Tokens en <code class="font-mono text-[0.8125rem]">styles.scss</code> y
        <code class="font-mono text-[0.8125rem]">tailwind.config.js</code>; esta página solo existe en desarrollo.
      </p>

      <nav class="mt-6 flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label="Secciones">
        @for (s of sections; track s.id) {
          <a [href]="'#' + s.id" class="font-medium text-ink-muted underline decoration-line-strong hover:text-ink">{{ s.label }}</a>
        }
      </nav>

      <!-- Color -->
      <section id="color" class="mt-12" aria-labelledby="h-color">
        <h2 id="h-color" class="text-lg font-semibold">Color</h2>
        <p class="mt-1 text-sm text-ink-muted">Un color, un trabajo. El azul es solo para lo reservado.</p>
        <ul class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          @for (c of swatches; track c.token) {
            <li class="card overflow-hidden">
              <div class="flex h-16 items-end p-2 font-mono text-[0.6875rem]" [style.background]="c.hex" [class.text-white]="c.dark" [class.text-ink]="!c.dark">
                {{ c.hex }}
              </div>
              <div class="p-2.5">
                <p class="font-mono text-xs font-medium">{{ c.token }}</p>
                <p class="mt-0.5 text-xs text-ink-muted">{{ c.use }}</p>
              </div>
            </li>
          }
        </ul>
      </section>

      <!-- Tipografía -->
      <section id="tipo" class="mt-12" aria-labelledby="h-tipo">
        <h2 id="h-tipo" class="text-lg font-semibold">Tipografía</h2>
        <p class="mt-1 text-sm text-ink-muted">Schibsted Grotesk para todo; Azeret Mono solo para datos medidos. Cifras tabulares.</p>
        <div class="card mt-4 divide-y divide-line">
          <div class="flex flex-wrap items-baseline gap-x-6 gap-y-1 p-4"><span class="w-28 font-mono text-xs text-ink-muted">display</span><span class="text-display">Cámara réflex</span></div>
          <div class="flex flex-wrap items-baseline gap-x-6 gap-y-1 p-4"><span class="w-28 font-mono text-xs text-ink-muted">price</span><span class="text-price tabular-nums">1.240,00 €</span></div>
          <div class="flex flex-wrap items-baseline gap-x-6 gap-y-1 p-4"><span class="w-28 font-mono text-xs text-ink-muted">.page-title</span><span class="page-title">Mis anuncios</span></div>
          <div class="flex flex-wrap items-baseline gap-x-6 gap-y-1 p-4"><span class="w-28 font-mono text-xs text-ink-muted">h2 · lg</span><span class="text-lg font-semibold">Preguntas sobre la pieza</span></div>
          <div class="flex flex-wrap items-baseline gap-x-6 gap-y-1 p-4"><span class="w-28 font-mono text-xs text-ink-muted">cuerpo</span><span class="text-[0.9375rem] leading-relaxed">Funciona perfectamente, con funda y cargador original.</span></div>
          <div class="flex flex-wrap items-baseline gap-x-6 gap-y-1 p-4"><span class="w-28 font-mono text-xs text-ink-muted">sm · muted</span><span class="text-sm text-ink-muted">Publicado hace 3 días · Valencia</span></div>
          <div class="flex flex-wrap items-baseline gap-x-6 gap-y-1 p-4"><span class="w-28 font-mono text-xs text-ink-muted">mono</span><span class="font-mono text-xs uppercase tracking-[0.04em]">Como nuevo · 48 h</span></div>
        </div>
      </section>

      <!-- Botones -->
      <section id="botones" class="mt-12" aria-labelledby="h-botones">
        <h2 id="h-botones" class="text-lg font-semibold">Botones</h2>
        <div class="card mt-4 space-y-5 p-5">
          <div class="flex flex-wrap items-center gap-3">
            <button type="button" class="btn btn-primary">Guardar</button>
            <button type="button" class="btn btn-reserve">Reservar 48 h</button>
            <button type="button" class="btn btn-secondary">Cancelar</button>
            <button type="button" class="btn btn-ghost">Ver más</button>
            <button type="button" class="btn btn-danger">Eliminar</button>
          </div>
          <div class="flex flex-wrap items-center gap-3">
            <button type="button" class="btn btn-primary btn-sm">Pequeño</button>
            <button type="button" class="btn btn-primary">Normal</button>
            <button type="button" class="btn btn-primary btn-lg">Grande</button>
          </div>
          <div class="flex flex-wrap items-center gap-3">
            <button type="button" class="btn btn-primary"><app-icon name="plus" [size]="18" />Con icono</button>
            <button type="button" class="btn btn-secondary" [attr.aria-busy]="busy()" [disabled]="busy()" (click)="fakeBusy()">
              {{ busy() ? 'Guardando…' : 'Cargando (pulsa)' }}
            </button>
            <button type="button" class="btn btn-primary" disabled>Desactivado</button>
            <button type="button" class="icon-btn" aria-label="Editar"><app-icon name="pencil" [size]="18" /></button>
          </div>
          <div class="-mx-5 -mb-5 flex flex-wrap items-center gap-3 rounded-b-lg bg-brand-900 p-5">
            <button type="button" class="btn btn-inverse">Sobre la cabecera</button>
          </div>
        </div>
      </section>

      <!-- Campos -->
      <section id="campos" class="mt-12" aria-labelledby="h-campos">
        <h2 id="h-campos" class="text-lg font-semibold">Campos</h2>
        <div class="card mt-4 grid gap-5 p-5 sm:grid-cols-2">
          <div>
            <label class="field-label" for="ui-title">Título</label>
            <input id="ui-title" class="field-control" placeholder="Cámara Canon AE-1" aria-describedby="ui-title-hint" />
            <p id="ui-title-hint" class="field-hint">Entre 5 y 80 caracteres.</p>
          </div>
          <div>
            <label class="field-label" for="ui-price">Precio</label>
            <input id="ui-price" class="field-control" value="-3" aria-invalid="true" aria-describedby="ui-price-error" />
            <p id="ui-price-error" class="field-error">El precio no puede ser negativo.</p>
          </div>
          <div>
            <label class="field-label" for="ui-cond">Estado</label>
            <select id="ui-cond" class="field-control">
              <option>Nuevo</option>
              <option selected>Como nuevo</option>
              <option>Bueno</option>
            </select>
          </div>
          <div>
            <p class="field-label">Visible en la tienda</p>
            <app-toggle-switch [checked]="visible()" label="Visible en la tienda" (toggled)="visible.set($event)" />
          </div>
          <div class="sm:col-span-2">
            <label class="field-label" for="ui-desc">Descripción</label>
            <textarea id="ui-desc" class="field-control" rows="3">Funciona perfectamente.</textarea>
          </div>
        </div>
      </section>

      <!-- Tarjeta, insignias, sellos y escala -->
      <section id="piezas" class="mt-12" aria-labelledby="h-piezas">
        <h2 id="h-piezas" class="text-lg font-semibold">Tarjeta, insignias, sellos y escala de estado</h2>
        <div class="mt-4 grid gap-5 lg:grid-cols-[18rem_minmax(0,1fr)]">
          <article class="card p-4">
            <div class="aspect-[4/3] rounded bg-canvas"></div>
            <p class="mt-3 text-xs text-ink-muted">Fotografía</p>
            <h3 class="mt-1 font-semibold">Cámara Canon AE-1</h3>
            <app-level-meter class="mt-2.5" [value]="4" label="Como nuevo" caption="Condición" />
            <p class="mt-3 text-lg font-semibold tabular-nums">180,00 €</p>
          </article>
          <div class="card space-y-5 p-5">
            <div class="flex flex-wrap gap-2">
              @for (t of tones; track t) {
                <app-badge [tone]="t">{{ t }}</app-badge>
              }
            </div>
            <div class="flex flex-wrap items-center gap-4">
              <span class="stamp text-reserve">En espera</span>
              <span class="stamp text-ink">Comprada</span>
              <span class="stamp text-warning">Caducada</span>
              <span class="stamp text-ink-muted">Cancelada</span>
            </div>
            <ul class="space-y-2">
              @for (c of conditions; track c.value) {
                <li><app-level-meter [value]="c.value" [label]="c.label" caption="Condición" size="lg" /></li>
              }
            </ul>
          </div>
        </div>
      </section>

      <!-- Pestañas -->
      <section id="pestanas" class="mt-12" aria-labelledby="h-pestanas">
        <h2 id="h-pestanas" class="text-lg font-semibold">Pestañas</h2>
        <div class="card mt-4 p-5">
          <div class="tabs" role="tablist" aria-label="Actividad" (keydown)="onTabKey($event)">
            @for (t of tabNames; track t; let i = $index) {
              <button
                type="button"
                class="tab"
                role="tab"
                [id]="'ui-tab-' + i"
                [attr.aria-selected]="tab() === i"
                [attr.aria-controls]="'ui-panel-' + i"
                [tabIndex]="tab() === i ? 0 : -1"
                (click)="tab.set(i)"
              >
                {{ t }}
              </button>
            }
          </div>
          <div class="pt-4 text-sm text-ink-muted" role="tabpanel" [id]="'ui-panel-' + tab()" [attr.aria-labelledby]="'ui-tab-' + tab()" tabindex="0">
            Contenido de «{{ tabNames[tab()] }}». Las flechas cambian de pestaña.
          </div>
        </div>
      </section>

      <!-- Avisos, diálogo y alertas -->
      <section id="avisos" class="mt-12" aria-labelledby="h-avisos">
        <h2 id="h-avisos" class="text-lg font-semibold">Avisos, diálogo y alertas</h2>
        <div class="mt-4 grid gap-3 sm:grid-cols-2">
          <p class="alert alert-danger">No hemos podido guardar los cambios.</p>
          <p class="alert alert-warning">Tienes 2 ventas por confirmar.</p>
          <p class="alert alert-success">Anuncio publicado.</p>
          <p class="alert alert-info">La IA solo sugiere; tú decides qué publicar.</p>
          <p class="alert alert-reserve sm:col-span-2">Reservado para ti hasta el jueves a las 18:00.</p>
        </div>
        <div class="mt-4 flex flex-wrap gap-3">
          <button type="button" class="btn btn-secondary" (click)="openDialog()">Abrir diálogo</button>
          <button type="button" class="btn btn-secondary" (click)="alerts.success('Cambios guardados')">Toast</button>
          <button type="button" class="btn btn-secondary" (click)="alerts.error('No se ha podido guardar', ['El título es obligatorio'])">Alerta de error</button>
          <button type="button" class="btn btn-secondary" (click)="confirmDanger()">Confirmar borrado</button>
        </div>
        <dialog #dialog class="dialog" aria-labelledby="ui-dialog-title">
          <div class="p-5 sm:p-6">
            <h3 id="ui-dialog-title" class="text-lg font-semibold">Hacer una oferta</h3>
            <p class="mt-2 text-sm text-ink-muted">El vendedor tiene 3 días para contestar. Si la acepta, el artículo queda reservado para ti.</p>
            <div class="mt-6 flex justify-end gap-3">
              <button type="button" class="btn btn-secondary" (click)="closeDialog()">Cancelar</button>
              <button type="button" class="btn btn-primary" (click)="closeDialog()">Enviar oferta</button>
            </div>
          </div>
        </dialog>
      </section>

      <!-- Avatar y estrellas -->
      <section id="personas" class="mt-12" aria-labelledby="h-personas">
        <h2 id="h-personas" class="text-lg font-semibold">Avatar y estrellas</h2>
        <div class="card mt-4 flex flex-wrap items-center gap-6 p-5">
          <app-avatar name="Lucía Martín" size="sm" />
          <app-avatar name="Lucía Martín" />
          <app-avatar name="Lucía Martín" size="lg" />
          <app-star-rating [value]="4.5" />
          <app-star-rating [value]="2" size="sm" />
        </div>
      </section>

      <!-- Estados -->
      <section id="estados" class="mt-12" aria-labelledby="h-estados">
        <h2 id="h-estados" class="text-lg font-semibold">Esqueleto, vacío y error</h2>
        <div class="mt-4">
          <app-skeleton variant="cards" [count]="4" label="Cargando ejemplo…" />
        </div>
        <div class="mt-5 grid gap-5 md:grid-cols-2">
          <div class="card">
            <app-empty-state title="Aún no hay anuncios" message="Cuando publiques algo, aparecerá aquí." icon="package">
              <button type="button" class="btn btn-primary"><app-icon name="plus" [size]="18" />Publicar</button>
            </app-empty-state>
          </div>
          <div class="card">
            <app-error-state />
          </div>
        </div>
      </section>
    </div>
  `,
})
export class UiReferencePageComponent {
  protected readonly alerts = inject(AlertService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly busy = signal(false);
  protected readonly visible = signal(true);
  protected readonly tab = signal(0);

  protected readonly sections = [
    { id: 'color', label: 'Color' },
    { id: 'tipo', label: 'Tipografía' },
    { id: 'botones', label: 'Botones' },
    { id: 'campos', label: 'Campos' },
    { id: 'piezas', label: 'Tarjeta y escala' },
    { id: 'pestanas', label: 'Pestañas' },
    { id: 'avisos', label: 'Avisos' },
    { id: 'personas', label: 'Avatar' },
    { id: 'estados', label: 'Estados' },
  ];

  protected readonly swatches: Swatch[] = [
    { token: 'brand-900', hex: '#0F1B3D', use: 'Cabecera', dark: true },
    { token: 'ink', hex: '#0F172A', use: 'Texto', dark: true },
    { token: 'ink-muted', hex: '#5A635F', use: 'Texto secundario', dark: true },
    { token: 'line-strong', hex: '#858F8A', use: 'Bordes de campo' },
    { token: 'line', hex: '#D5D9D6', use: 'Filetes, escala' },
    { token: 'canvas', hex: '#F5F7FA', use: 'Fondo' },
    { token: 'surface', hex: '#FFFFFF', use: 'Tarjetas' },
    { token: 'reserve', hex: '#3550D4', use: 'Solo reservar', dark: true },
    { token: 'success', hex: '#1E6B45', use: 'Disponible, hecho', dark: true },
    { token: 'warning', hex: '#8A5A0B', use: 'Pendiente, caducada', dark: true },
    { token: 'danger', hex: '#B3261E', use: 'Errores, borrar', dark: true },
    { token: 'neutral', hex: '#4A524E', use: 'Vendido, inactivo', dark: true },
    { token: 'star', hex: '#B7791F', use: 'Estrellas', dark: true },
    { token: 'brand-50', hex: '#F1F4F2', use: 'Hover, info' },
    { token: 'reserve-soft', hex: '#E9ECFB', use: 'Aviso de reserva' },
  ];

  protected readonly tones: BadgeTone[] = ['success', 'reserve', 'warning', 'danger', 'neutral', 'info'];
  protected readonly conditions = [
    { value: 5, label: 'Nuevo' },
    { value: 4, label: 'Como nuevo' },
    { value: 3, label: 'Bueno' },
    { value: 2, label: 'Aceptable' },
    { value: 1, label: 'Mejorable' },
  ];
  protected readonly tabNames = ['Compras', 'Ventas', 'Ofertas'];

  protected fakeBusy(): void {
    this.busy.set(true);
    setTimeout(() => this.busy.set(false), 1500);
  }

  protected onTabKey(event: KeyboardEvent): void {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (this.tab() + step + this.tabNames.length) % this.tabNames.length;
    this.tab.set(next);
    document.getElementById(`ui-tab-${next}`)?.focus();
  }

  protected openDialog(): void {
    this.dialog().nativeElement.showModal();
  }

  protected closeDialog(): void {
    this.dialog().nativeElement.close();
  }

  protected async confirmDanger(): Promise<void> {
    await this.alerts.confirm({ title: '¿Eliminar el anuncio?', text: 'Irá a la papelera.', confirmText: 'Eliminar', danger: true });
  }
}
