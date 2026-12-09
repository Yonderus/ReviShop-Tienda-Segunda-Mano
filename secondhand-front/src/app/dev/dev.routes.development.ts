import { Routes } from '@angular/router';
import { APP_NAME } from '../core/config/app.constants';

/** Solo en `ng serve`: la referencia del sistema de diseño en `/dev/ui`. Ver `dev.routes.ts`. */
export const DEV_ROUTES: Routes = [
  {
    path: 'dev/ui',
    title: `Sistema de diseño · ${APP_NAME}`,
    loadComponent: () => import('./ui-reference/ui-reference-page.component').then((m) => m.UiReferencePageComponent),
  },
];
