import { Routes } from '@angular/router';
import { authGuard } from '../../core/auth/auth.guard';
import { APP_NAME } from '../../core/config/app.constants';

/** Pagar un pedido y su comprobante. Solo con sesión; los datos los decide la API (404 si no es tuyo). */
const CHECKOUT_ROUTES: Routes = [
  {
    path: 'checkout/:orderId',
    canMatch: [authGuard],
    title: `Pagar · ${APP_NAME}`,
    loadComponent: () => import('./pages/checkout-page/checkout-page.component').then((m) => m.CheckoutPageComponent),
  },
  {
    path: 'orders/:id',
    canMatch: [authGuard],
    title: `Pedido · ${APP_NAME}`,
    loadComponent: () => import('./pages/order-page/order-page.component').then((m) => m.OrderPageComponent),
  },
];

export default CHECKOUT_ROUTES;
