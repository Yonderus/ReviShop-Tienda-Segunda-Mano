import { Routes } from '@angular/router';
import { authGuard } from '../../core/auth/auth.guard';
import { APP_NAME } from '../../core/config/app.constants';

/** El carrito: solo con sesión (sin login, al login y de vuelta aquí). La página se carga bajo demanda. */
const CART_ROUTES: Routes = [
  {
    path: 'cart',
    canMatch: [authGuard],
    title: `Tu carrito · ${APP_NAME}`,
    loadComponent: () => import('./pages/cart-page/cart-page.component').then((m) => m.CartPageComponent),
  },
];

export default CART_ROUTES;
