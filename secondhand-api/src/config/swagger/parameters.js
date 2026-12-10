import { CATEGORY_STATUSES } from "../../constants/category.constants.js";
import { PRODUCT_CONDITIONS, SALE_STATUSES } from "../../constants/product.constants.js";
import { SHOP_PAGE } from "../../constants/shop.constants.js";
import { USER_STATUSES } from "../../constants/user.constants.js";
import { objectId } from "./helpers.js";

/** Parámetros reutilizables (ids, slugs, filtros y cabeceras), referenciados con `#/components/parameters/…`. */
export const parameters = {
  ProductId: { name: "id", in: "path", required: true, schema: objectId },
  VariantId: { name: "id", in: "path", required: true, schema: objectId },
  SaleId: { name: "id", in: "path", required: true, schema: objectId },
  CartItemId: { name: "id", in: "path", required: true, description: "El `_id` del artículo del carrito (no el de la variante)", schema: objectId },
  ReservationId: { name: "id", in: "path", required: true, schema: objectId },
  IfMatch: {
    name: "If-Match",
    in: "header",
    description: "Concurrencia optimista: la `version` del carrito que conoces. Si ya no es esa, 412 y no se cambia nada. Opcional",
    schema: { type: "string", example: "7" },
  },
  IdempotencyKey: {
    name: "Idempotency-Key",
    in: "header",
    description: "Una clave nueva por cada intento (p. ej. un UUID). Si la misma clave vuelve, se devuelve la misma respuesta sin repetir nada. Opcional",
    schema: { type: "string", minLength: 8, maxLength: 100, example: "9b2f6c0e-7d1a-4c55-9f0e-2a6e1d3b8c41" },
  },
  IdempotencyKeyRequired: {
    name: "Idempotency-Key",
    in: "header",
    required: true,
    description: "Una clave nueva por cada intento de compra (p. ej. un UUID). Si la misma clave vuelve (doble clic, reintento), se devuelve el mismo pedido",
    schema: { type: "string", minLength: 8, maxLength: 100, example: "9b2f6c0e-7d1a-4c55-9f0e-2a6e1d3b8c41" },
  },
  PaymentOrderId: { name: "orderId", in: "path", required: true, schema: objectId },
  OfferId: { name: "id", in: "path", required: true, schema: objectId },
  OrderId: { name: "id", in: "path", required: true, schema: objectId },
  ReviewId: { name: "id", in: "path", required: true, schema: objectId },
  ReportId: { name: "id", in: "path", required: true, schema: objectId },
  QuestionId: { name: "id", in: "path", required: true, schema: objectId },
  UserSlug: { name: "slug", in: "path", required: true, schema: { type: "string", example: "lucia-martin" } },
  CategoryId: { name: "id", in: "path", required: true, schema: objectId },
  CategoryStatus: { name: "status", in: "query", schema: { type: "string", enum: CATEGORY_STATUSES } },
  UserId: { name: "id", in: "path", required: true, schema: objectId },
  UserStatus: { name: "status", in: "query", schema: { type: "string", enum: USER_STATUSES } },
  UserRole: { name: "role", in: "query", description: "Slug del rol", schema: { type: "string", example: "admin" } },
  ProductSlug: { name: "slug", in: "path", required: true, schema: { type: "string", example: "iphone-13-pro" } },
  Category: { name: "category", in: "query", description: "Slug; incluye sus subcategorías", schema: { type: "string" } },
  Seller: { name: "seller", in: "query", description: "Slug del vendedor", schema: { type: "string" } },
  Condition: { name: "condition", in: "query", schema: { type: "string", enum: PRODUCT_CONDITIONS } },
  Status: { name: "status", in: "query", schema: { type: "string", enum: SALE_STATUSES } },
  MinPrice: { name: "minPrice", in: "query", schema: { type: "number", minimum: 0 } },
  MaxPrice: { name: "maxPrice", in: "query", schema: { type: "number", minimum: 0 } },
  Page: { name: "page", in: "query", description: "Página, desde 1", schema: { type: "integer", minimum: 1, default: 1 } },
  Limit: {
    name: "limit",
    in: "query",
    description: "Productos por página",
    schema: { type: "integer", minimum: 1, maximum: SHOP_PAGE.MAX_LIMIT, default: SHOP_PAGE.DEFAULT_LIMIT },
  },
};
