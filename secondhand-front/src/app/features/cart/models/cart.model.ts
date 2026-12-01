import { Params } from '@angular/router';
import { ProductCondition, ProductStatus } from '../../products/models/product.model';
import { paramsFromFilters } from '../../shop/models/shop-query';
import { EMPTY_SHOP_FILTERS, ShopFilters } from '../../shop/models/shop.model';

/*
 * El carrito tal como lo devuelve la API (`GET /api/cart`). Las reglas (si se puede comprar, el precio de ahora,
 * cuántas unidades, los totales) las decide la API al leerlo: el front solo lo pinta.
 */

/** Por qué un artículo ya no se puede comprar (el texto viene en `reasonText`). */
export type UnavailableReason = 'deleted' | 'inactive' | 'own' | 'seller_unavailable' | 'sold' | 'reserved' | 'no_stock';

/** El vendedor. Si ya no puede vender: «Usuario de Revishop», sin slug ni avatar. */
export interface CartSeller {
  _id: string;
  name: string;
  slug: string | null;
  avatarUrl: string | null;
}

export interface CartItem {
  _id: string;
  variantId: string;
  productId: string;
  quantity: number;
  /** El precio cuando se añadió. */
  unitPrice: number;
  /** El de ahora: el que cuenta. */
  currentPrice: number;
  /** Solo en los disponibles, si el precio ha cambiado desde que se añadió. */
  priceChanged: { from: number; to: number } | null;
  available: boolean;
  reason: UnavailableReason | null;
  reasonText: string | null;
  /** Unidades que se pueden pedir (0 si no está disponible; hoy, como mucho 1). */
  maxQuantity: number;
  /** Las que cuentan en los totales. */
  countedQuantity: number;
  /** Pide más de las que quedan. */
  quantityLimited: boolean;
  subtotal: number;
  addedAt: string;
  product: {
    title: string;
    /** null si el anuncio ya no está en la tienda (borrado o retirado). */
    slug: string | null;
    condition: ProductCondition | null;
    category: { name: string; slug: string } | null;
  };
  variant: { label: string | null; status: ProductStatus | null };
  imageUrl: string | null;
  seller: CartSeller;
}

export interface CartSellerTotals {
  seller: CartSeller;
  itemIds: string[];
  subtotal: number;
  totalItems: number;
  availableCount: number;
  unavailableCount: number;
}

export interface CartTotals {
  /** Solo lo disponible, con el precio de ahora. */
  total: number;
  /** Unidades disponibles. */
  totalItems: number;
  availableCount: number;
  unavailableCount: number;
  bySeller: CartSellerTotals[];
}

export interface Cart {
  _id: string;
  /** Sube con cada cambio. Se manda en `If-Match` para no pisar lo que se haya cambiado en otra pestaña. */
  version: number;
  updatedAt: string;
  items: CartItem[];
  totals: CartTotals;
  /** Solo al quitar los no disponibles: cuántos se han quitado. */
  removed?: number;
}

/** Un bloque del carrito: un vendedor con sus artículos ya resueltos. */
export interface SellerGroup extends Omit<CartSellerTotals, 'itemIds'> {
  items: CartItem[];
}

export const EMPTY_TOTALS: CartTotals = { total: 0, totalItems: 0, availableCount: 0, unavailableCount: 0, bySeller: [] };

/** Une los totales por vendedor con sus artículos (los que se están quitando ya no están en `items`). */
export function groupsOf(items: readonly CartItem[], totals: CartTotals): SellerGroup[] {
  const byId = new Map(items.map((item) => [item._id, item]));
  return totals.bySeller
    .map(({ itemIds, ...group }) => ({ ...group, items: itemIds.map((id) => byId.get(id)).filter((item): item is CartItem => !!item) }))
    .filter((group) => group.items.length > 0);
}

/**
 * La búsqueda de «anuncios parecidos» a un artículo que ya no está disponible: misma categoría, su título como
 * búsqueda (la tienda busca por palabras y, si no encuentra, por trozos) y solo lo disponible. Con `withSearch: false`,
 * toda la categoría. null si no hay categoría.
 */
export function similarFilters(item: CartItem, withSearch = true): ShopFilters | null {
  const category = item.product.category?.slug;
  if (!category) return null;
  const search = withSearch ? item.product.title.trim().slice(0, 80) : '';
  return { ...EMPTY_SHOP_FILTERS, category: [category], status: ['disponible'], search: search.length >= 2 ? search : '' };
}

/** Los query params del shop para esa búsqueda (`/shop?category=…&search=…&status=disponible`). */
export const similarParams = (filters: ShopFilters): Params => paramsFromFilters(filters);
