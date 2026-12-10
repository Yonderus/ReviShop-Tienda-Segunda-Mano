import { UNAVAILABLE_REASONS } from "../../constants/cart.constants.js";
import { CATEGORY_STATUSES } from "../../constants/category.constants.js";
import { IMAGE_KINDS } from "../../constants/image.constants.js";
import { ORDER_CLOSE_REASONS, ORDER_STATES } from "../../constants/order.constants.js";
import { PAYMENT_STATES } from "../../constants/payment.constants.js";
import { PRODUCT_CONDITIONS, SALE_STATUSES } from "../../constants/product.constants.js";
import { RESERVATION_CLOSE_REASONS, RESERVATION_STATES } from "../../constants/reservation.constants.js";
import { SALE_CLOSE_REASONS, SALE_ROLES, SALE_STATES } from "../../constants/sale.constants.js";
import { SHOP_PAGE } from "../../constants/shop.constants.js";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, USER_STATUSES } from "../../constants/user.constants.js";
import { nullableDate, objectId, success } from "./helpers.js";

const categoryAttributes = {
  type: "array",
  description: "Opciones que pueden tener las variantes de sus productos. Las subcategorías sin atributos heredan los del padre.",
  items: {
    type: "object",
    properties: {
      key: { type: "string", pattern: "^[a-z0-9_]+$", example: "almacenamiento" },
      label: { type: "string", example: "Almacenamiento" },
      values: { type: "array", items: { type: "string" }, example: ["64 GB", "128 GB"] },
    },
  },
};

/** Los modelos de datos de Swagger: lo que llega en cada petición y lo que sale en cada respuesta. */
export const schemas = {
  ErrorResponse: {
    type: "object",
    properties: {
      success: { type: "boolean", example: false },
      message: { type: "string", example: "Los datos enviados no son válidos" },
      errors: {
        type: "array",
        description: "Solo si el error va ligado a campos. `field` es la ruta con puntos.",
        items: {
          type: "object",
          properties: {
            field: { type: "string", example: "images.0.url" },
            message: { type: "string", example: "Cada imagen debe tener una URL http(s) válida" },
          },
        },
      },
    },
  },
  Image: {
    type: "object",
    properties: {
      _id: objectId,
      ownerId: objectId,
      url: { type: "string", format: "uri" },
      alt: { type: "string" },
      kind: { type: "string", enum: IMAGE_KINDS },
      isPrimary: { type: "boolean" },
      order: { type: "integer" },
      width: { type: "integer" },
      height: { type: "integer" },
    },
  },
  Variant: {
    type: "object",
    properties: {
      _id: objectId,
      productId: objectId,
      sku: { type: "string", example: "IPHONE-13-PRO-128GB" },
      slug: { type: "string", example: "iphone-13-pro-128-gb" },
      options: {
        type: "array",
        items: { type: "object", properties: { key: { type: "string" }, value: { type: "string" } } },
      },
      optionsKey: { type: "string", example: "almacenamiento:128 gb" },
      price: { type: "number", nullable: true, description: "null = usa el basePrice del producto" },
      stock: { type: "integer" },
      isDefault: { type: "boolean" },
      order: { type: "integer" },
      status: { type: "string", enum: SALE_STATUSES },
      isActive: { type: "boolean" },
      images: { type: "array", items: { $ref: "#/components/schemas/Image" } },
    },
  },
  CategorySummary: {
    type: "object",
    properties: { _id: objectId, name: { type: "string" }, slug: { type: "string" } },
  },
  Category: {
    type: "object",
    properties: {
      _id: objectId,
      name: { type: "string", example: "Móviles" },
      slug: { type: "string", example: "moviles" },
      description: { type: "string" },
      parentId: { ...objectId, nullable: true },
      order: { type: "integer" },
      attributes: categoryAttributes,
    },
  },
  CategoryAdmin: {
    description: "Como Category, con lo que solo ve el panel.",
    allOf: [
      { $ref: "#/components/schemas/Category" },
      {
        type: "object",
        properties: {
          status: { type: "string", enum: CATEGORY_STATUSES, description: "Solo las publicadas salen en la tienda" },
          isActive: { type: "boolean" },
          deletedAt: nullableDate,
          productsCount: { type: "integer", description: "Productos no eliminados" },
          childrenCount: { type: "integer", description: "Subcategorías no eliminadas" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
    ],
  },
  CategoryInput: {
    type: "object",
    required: ["name"],
    description: "En un PATCH todos los campos son opcionales.",
    properties: {
      name: { type: "string", minLength: 2, maxLength: 60, example: "Tablets" },
      description: { type: "string", maxLength: 300 },
      parentId: { ...objectId, nullable: true, description: "Una categoría principal; null para que lo sea ella" },
      attributes: { ...categoryAttributes, maxItems: 10 },
      order: { type: "integer", minimum: 0 },
      status: { type: "string", enum: CATEGORY_STATUSES },
    },
  },
  SellerSummary: {
    type: "object",
    description: "El vendedor dentro de un producto. La ubicación que cuenta es la del producto.",
    properties: {
      _id: objectId,
      name: { type: "string", example: "Lucía Martín" },
      slug: { type: "string", example: "lucia-martin" },
    },
  },
  Seller: {
    description: "Para el select de vendedor: con la ubicación de su perfil, si la tiene.",
    allOf: [
      { $ref: "#/components/schemas/SellerSummary" },
      { type: "object", properties: { location: { type: "string", example: "Valencia" } } },
    ],
  },
  Role: {
    type: "object",
    properties: {
      _id: objectId,
      name: { type: "string", example: "Administrador" },
      slug: { type: "string", example: "admin" },
      description: { type: "string" },
    },
  },
  User: {
    type: "object",
    description: "Nunca incluye la contraseña ni su hash.",
    properties: {
      _id: objectId,
      name: { type: "string", example: "Lucía Martín" },
      slug: { type: "string", example: "lucia-martin" },
      email: { type: "string", format: "email", example: "lucia@revishop.test" },
      roleId: objectId,
      role: { type: "object", properties: { _id: objectId, name: { type: "string" }, slug: { type: "string" } } },
      phone: { type: "string" },
      location: { type: "string", example: "Valencia" },
      bio: { type: "string" },
      avatarUrl: { type: "string", format: "uri", description: "Foto del perfil. No aparece si no tiene" },
      status: { type: "string", enum: USER_STATUSES, description: "suspended = no puede vender" },
      isActive: { type: "boolean" },
      deletedAt: nullableDate,
      lastLoginAt: nullableDate,
      emailVerifiedAt: nullableDate,
      productsCount: { type: "integer", description: "Productos no eliminados" },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" },
    },
  },
  UserInput: {
    type: "object",
    required: ["name", "email", "password", "roleId"],
    description: "En un PATCH todos los campos son opcionales; password solo si se quiere cambiar.",
    properties: {
      name: { type: "string", minLength: 2, maxLength: 60, example: "Ana López" },
      email: { type: "string", format: "email", example: "ana@revishop.test" },
      password: { type: "string", format: "password", minLength: PASSWORD_MIN_LENGTH, maxLength: PASSWORD_MAX_LENGTH },
      roleId: objectId,
      phone: { type: "string", maxLength: 20, example: "+34 600 000 000" },
      location: { type: "string", maxLength: 100, example: "Valencia" },
      bio: { type: "string", maxLength: 300 },
      avatarUrl: {
        type: "string",
        format: "uri",
        nullable: true,
        example: "https://picsum.photos/id/64/200/200",
        description: "URL http(s) de la foto del perfil; null la quita. Al cambiarla, la anterior va a la papelera",
      },
      status: { type: "string", enum: USER_STATUSES },
    },
  },
  Product: {
    type: "object",
    description: "En los listados, `images` solo trae la portada.",
    properties: {
      _id: objectId,
      title: { type: "string" },
      slug: { type: "string" },
      description: { type: "string" },
      condition: { type: "string", enum: PRODUCT_CONDITIONS },
      basePrice: { type: "number" },
      location: { type: "string" },
      status: { type: "string", enum: SALE_STATUSES, description: "Calculado a partir de las variantes" },
      variantsCount: { type: "integer" },
      viewsCount: { type: "integer" },
      isActive: { type: "boolean" },
      deletedAt: nullableDate,
      categoryId: objectId,
      sellerId: objectId,
      category: { $ref: "#/components/schemas/CategorySummary" },
      seller: { $ref: "#/components/schemas/SellerSummary" },
      images: { type: "array", items: { $ref: "#/components/schemas/Image" } },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" },
    },
  },
  ProductDetail: {
    description: "Como Product, con todas las imágenes y las variantes no eliminadas.",
    allOf: [
      { $ref: "#/components/schemas/Product" },
      {
        type: "object",
        properties: { variants: { type: "array", items: { $ref: "#/components/schemas/Variant" } } },
      },
    ],
  },
  ProductInput: {
    type: "object",
    required: ["title", "description", "basePrice", "condition", "categoryId"],
    properties: {
      title: { type: "string", minLength: 3, maxLength: 80, example: "Silla de madera" },
      description: { type: "string", minLength: 10, maxLength: 2000, example: "Silla maciza, sin marcas." },
      basePrice: { type: "number", minimum: 0, example: 25 },
      condition: { type: "string", enum: PRODUCT_CONDITIONS },
      location: { type: "string", maxLength: 100, example: "Valencia" },
      categoryId: objectId,
      sellerId: {
        ...objectId,
        description: "Solo para un admin (publicar o pasar el producto a otro vendedor). Para el resto se ignora: el vendedor es el de la sesión",
      },
      images: {
        type: "array",
        maxItems: 5,
        description: "La primera es la portada. En un PATCH sustituye el conjunto completo.",
        items: {
          type: "object",
          required: ["url"],
          properties: { url: { type: "string", format: "uri" }, alt: { type: "string", maxLength: 120 } },
        },
      },
    },
  },
  VariantInput: {
    type: "object",
    required: ["options"],
    properties: {
      options: {
        type: "array",
        minItems: 1,
        items: {
          type: "object",
          required: ["key", "value"],
          properties: { key: { type: "string", example: "capacidad" }, value: { type: "string", example: "512 GB" } },
        },
      },
      price: { type: "number", minimum: 0, nullable: true, description: "null o sin enviar = precio base del producto" },
      stock: { type: "integer", minimum: 0, example: 1 },
    },
  },
  VariantUpdate: {
    type: "object",
    properties: { price: { type: "number", minimum: 0, nullable: true }, stock: { type: "integer", minimum: 0 } },
  },
  VariantResponse: success({ $ref: "#/components/schemas/Variant" }),
  VariantListResponse: success({ type: "array", items: { $ref: "#/components/schemas/Variant" } }),
  StatusInput: {
    type: "object",
    required: ["status"],
    properties: { status: { type: "string", enum: SALE_STATUSES } },
  },
  ActiveInput: { type: "object", required: ["isActive"], properties: { isActive: { type: "boolean" } } },
  RestoreInput: {
    type: "object",
    properties: { isActive: { type: "boolean", description: "true para restaurarlo ya visible" } },
  },
  ProductResponse: success({ $ref: "#/components/schemas/ProductDetail" }),
  ProductListResponse: success({ type: "array", items: { $ref: "#/components/schemas/Product" } }),
  CategoryListResponse: success({ type: "array", items: { $ref: "#/components/schemas/Category" } }),
  CategoryResponse: success({ $ref: "#/components/schemas/CategoryAdmin" }),
  CategoryAdminListResponse: success({ type: "array", items: { $ref: "#/components/schemas/CategoryAdmin" } }),
  SellerListResponse: success({ type: "array", items: { $ref: "#/components/schemas/Seller" } }),
  UserResponse: success({ $ref: "#/components/schemas/User" }),
  UserListResponse: success({ type: "array", items: { $ref: "#/components/schemas/User" } }),
  RoleListResponse: success({ type: "array", items: { $ref: "#/components/schemas/Role" } }),
  LoginInput: {
    type: "object",
    required: ["email", "password"],
    properties: {
      email: { type: "string", format: "email", example: "admin@revishop.test" },
      password: { type: "string", format: "password", maxLength: PASSWORD_MAX_LENGTH },
    },
  },
  Profile: {
    type: "object",
    description: "Solo aparecen los campos que tenga.",
    properties: {
      phone: { type: "string", example: "+34 600 000 000" },
      location: { type: "string", example: "Valencia" },
      bio: { type: "string" },
      avatarUrl: { type: "string", format: "uri" },
    },
  },
  ProfileInput: {
    type: "object",
    description: "Todo opcional; solo cambia lo que llegue. Cualquier otro campo (userId, role…) se ignora.",
    properties: {
      phone: { type: "string", maxLength: 20 },
      location: { type: "string", maxLength: 100 },
      bio: { type: "string", maxLength: 300 },
      avatarUrl: { type: "string", format: "uri", nullable: true, description: "null quita el avatar" },
    },
  },
  Me: {
    type: "object",
    description: "El usuario de la sesión. Nunca la contraseña.",
    properties: {
      _id: objectId,
      name: { type: "string", example: "Admin Revishop" },
      slug: { type: "string", example: "admin-revishop" },
      email: { type: "string", format: "email" },
      status: { type: "string", enum: USER_STATUSES },
      role: { type: "object", properties: { name: { type: "string" }, slug: { type: "string", example: "admin" } } },
      avatarUrl: { type: "string", format: "uri" },
      profile: { type: "object", properties: { phone: { type: "string" }, location: { type: "string" }, bio: { type: "string" } } },
    },
  },
  LoginResponse: success({
    type: "object",
    description:
      "El usuario y cuándo caduca el access. Los tokens van en las cookies `revishop_session` y `revishop_refresh` " +
      "(cabeceras Set-Cookie), nunca aquí.",
    properties: {
      user: { $ref: "#/components/schemas/Me" },
      accessExpiresAt: {
        type: "string",
        format: "date-time",
        description: "Cuándo caduca el access token: el front renueva un poco antes (POST /auth/refresh).",
      },
    },
  }),
  MeResponse: success({ $ref: "#/components/schemas/Me" }),
  Pagination: {
    type: "object",
    properties: {
      total: { type: "integer", example: 14 },
      page: { type: "integer", example: 1 },
      limit: { type: "integer", example: SHOP_PAGE.DEFAULT_LIMIT },
      totalPages: { type: "integer", example: 2 },
      hasNext: { type: "boolean", example: true },
      hasPrev: { type: "boolean", example: false },
    },
  },
  ShopProductPageResponse: success({
    type: "object",
    properties: {
      items: { type: "array", items: { $ref: "#/components/schemas/Product" } },
      pagination: { $ref: "#/components/schemas/Pagination" },
      search: {
        type: "object",
        description: "Solo si se ha buscado",
        properties: {
          term: { type: "string", example: "iph" },
          mode: { type: "string", enum: ["text", "partial"], description: "text: palabras completas · partial: trozos del título" },
        },
      },
    },
  }),
  ShopCategory: {
    type: "object",
    properties: {
      _id: objectId,
      name: { type: "string", example: "Electrónica" },
      slug: { type: "string", example: "electronica" },
      description: { type: "string" },
      parentId: { ...objectId, nullable: true },
      order: { type: "integer" },
      productsCount: { type: "integer", description: "A la venta; una principal incluye los de sus subcategorías", example: 5 },
    },
  },
  ShopSeller: {
    type: "object",
    properties: {
      _id: objectId,
      name: { type: "string", example: "Lucía Martín" },
      slug: { type: "string", example: "lucia-martin" },
      location: { type: "string", example: "Valencia" },
      avatarUrl: { type: "string", format: "uri", description: "No aparece si no tiene" },
      productsCount: { type: "integer", example: 4 },
    },
  },
  ShopLocation: {
    type: "object",
    properties: {
      name: { type: "string", example: "Valencia" },
      slug: { type: "string", example: "valencia" },
      productsCount: { type: "integer", example: 6 },
    },
  },
  ShopCategoryListResponse: success({ type: "array", items: { $ref: "#/components/schemas/ShopCategory" } }),
  ShopSellerListResponse: success({ type: "array", items: { $ref: "#/components/schemas/ShopSeller" } }),
  ShopLocationListResponse: success({ type: "array", items: { $ref: "#/components/schemas/ShopLocation" } }),
  ProfileResponse: success({ $ref: "#/components/schemas/Profile" }),
  CartItemInput: {
    type: "object",
    required: ["variantId"],
    properties: {
      variantId: objectId,
      quantity: { type: "integer", minimum: 1, maximum: 99, default: 1, description: "Hoy como mucho 1: cada anuncio es una pieza única" },
    },
  },
  CartQuantityInput: {
    type: "object",
    required: ["quantity"],
    properties: { quantity: { type: "integer", minimum: 1, maximum: 99, example: 1 } },
  },
  CartItem: {
    type: "object",
    description: "Un artículo del carrito, recalculado contra el catálogo de ahora.",
    properties: {
      _id: objectId,
      variantId: objectId,
      productId: objectId,
      quantity: { type: "integer", example: 1 },
      unitPrice: { type: "number", description: "El precio cuando se añadió", example: 120 },
      currentPrice: { type: "number", description: "El precio de ahora (el que cuenta)", example: 100 },
      priceChanged: {
        type: "object",
        nullable: true,
        description: "Si el precio ha cambiado desde que se añadió (solo en los disponibles)",
        properties: { from: { type: "number", example: 120 }, to: { type: "number", example: 100 } },
      },
      available: { type: "boolean" },
      reason: { type: "string", nullable: true, enum: [...UNAVAILABLE_REASONS, null] },
      reasonText: { type: "string", nullable: true, example: "Vendido" },
      maxQuantity: { type: "integer", description: "Unidades que se pueden pedir (0 si no está disponible)", example: 1 },
      countedQuantity: { type: "integer", description: "Las que cuentan en los totales", example: 1 },
      quantityLimited: { type: "boolean", description: "Pide más de las que quedan: solo cuentan `maxQuantity`" },
      subtotal: { type: "number", example: 100 },
      addedAt: { type: "string", format: "date-time" },
      product: {
        type: "object",
        properties: {
          title: { type: "string", example: "Raqueta de pádel Bullpadel Vertex" },
          slug: { type: "string", nullable: true, description: "null si el anuncio ya no está en la tienda" },
          condition: { type: "string", nullable: true },
          category: { type: "object", nullable: true, properties: { name: { type: "string" }, slug: { type: "string" } } },
        },
      },
      variant: {
        type: "object",
        properties: { label: { type: "string", nullable: true, example: "Talla M" }, status: { type: "string", nullable: true } },
      },
      imageUrl: { type: "string", nullable: true },
      seller: { $ref: "#/components/schemas/CartSeller" },
    },
  },
  CartSeller: {
    type: "object",
    description: "El vendedor. Si ya no puede vender: «Usuario de Revishop», sin slug ni avatar. Nunca el email.",
    properties: {
      _id: objectId,
      name: { type: "string", example: "Lucía Martín" },
      slug: { type: "string", nullable: true },
      avatarUrl: { type: "string", nullable: true },
    },
  },
  Cart: {
    type: "object",
    properties: {
      _id: objectId,
      version: { type: "integer", example: 7, description: "Sube con cada cambio. Mándala en `If-Match` para no pisar cambios de otra pestaña" },
      updatedAt: { type: "string", format: "date-time" },
      items: { type: "array", items: { $ref: "#/components/schemas/CartItem" } },
      totals: {
        type: "object",
        description: "Solo suman los disponibles, con el precio de ahora",
        properties: {
          total: { type: "number", example: 245.5 },
          totalItems: { type: "integer", example: 3 },
          availableCount: { type: "integer", example: 3 },
          unavailableCount: { type: "integer", example: 1 },
          bySeller: {
            type: "array",
            items: {
              type: "object",
              properties: {
                seller: { $ref: "#/components/schemas/CartSeller" },
                itemIds: { type: "array", items: objectId },
                subtotal: { type: "number", example: 145.5 },
                totalItems: { type: "integer", example: 2 },
                availableCount: { type: "integer", example: 2 },
                unavailableCount: { type: "integer", example: 1 },
              },
            },
          },
        },
      },
      removed: { type: "integer", description: "Solo al quitar los no disponibles: cuántos se han quitado" },
    },
  },
  CartResponse: success({ $ref: "#/components/schemas/Cart" }),
  CheckoutInput: {
    type: "object",
    properties: {
      sellerId: { ...objectId, description: "Solo lo de este vendedor. Sin él, una reserva por cada vendedor del carrito" },
      message: { type: "string", maxLength: 300, example: "¿Te va bien el sábado por la mañana en Valencia?" },
    },
  },
  ReservationParty: {
    type: "object",
    description: "Comprador o vendedor. Si su cuenta ya no está activa: «Usuario de Revishop», sin slug ni avatar. Nunca el email.",
    properties: { _id: objectId, name: { type: "string" }, slug: { type: "string", nullable: true }, avatarUrl: { type: "string", nullable: true } },
  },
  Reservation: {
    type: "object",
    description: "Una reserva vista por una de sus partes, con lo que puede hacer (`can`).",
    properties: {
      _id: objectId,
      status: { type: "string", enum: RESERVATION_STATES },
      role: { type: "string", enum: ["buyer", "seller"] },
      buyer: { $ref: "#/components/schemas/ReservationParty" },
      seller: { $ref: "#/components/schemas/ReservationParty" },
      items: {
        type: "array",
        items: {
          type: "object",
          description: "La foto del anuncio de cuando se pidió",
          properties: {
            variantId: objectId,
            productId: objectId,
            quantity: { type: "integer", example: 1 },
            unitPrice: { type: "number", example: 85 },
            title: { type: "string" },
            slug: { type: "string" },
            variantLabel: { type: "string", nullable: true },
            imageUrl: { type: "string", nullable: true },
          },
        },
      },
      total: { type: "number", example: 85 },
      totalItems: { type: "integer", example: 1 },
      message: { type: "string", nullable: true },
      createdAt: { type: "string", format: "date-time" },
      expiresAt: { type: "string", format: "date-time", description: "pending: hasta cuándo puede contestar el vendedor · accepted: hasta cuándo dura" },
      respondedAt: nullableDate,
      completedAt: nullableDate,
      closedAt: nullableDate,
      closeReason: { type: "string", nullable: true, enum: [...RESERVATION_CLOSE_REASONS, null] },
      closeReasonText: { type: "string", nullable: true, example: "Se ha reservado para otra persona" },
      saleIds: { type: "array", items: objectId, description: "Las ventas creadas al marcarla como vendida" },
      can: {
        type: "object",
        properties: { accept: { type: "boolean" }, reject: { type: "boolean" }, complete: { type: "boolean" }, cancel: { type: "boolean" } },
      },
    },
  },
  ReservationResponse: success({ $ref: "#/components/schemas/Reservation" }),
  ReservationPageResponse: success({
    type: "object",
    properties: {
      items: { type: "array", items: { $ref: "#/components/schemas/Reservation" } },
      pagination: { $ref: "#/components/schemas/Pagination" },
    },
  }),
  CheckoutResponse: success({
    type: "object",
    properties: {
      reservations: { type: "array", items: { $ref: "#/components/schemas/Reservation" } },
      cart: { $ref: "#/components/schemas/Cart" },
    },
  }),
  OrderCheckoutInput: {
    type: "object",
    description: "Sin cuerpo: todo lo disponible del carrito. `items` y `offerId` no van juntos",
    properties: {
      items: { type: "array", items: objectId, maxItems: 50, description: "IDs de variantes de tu carrito" },
      offerId: { ...objectId, description: "Pagar una oferta aceptada (al precio de la oferta)" },
    },
  },
  Order: {
    type: "object",
    description: "Un pedido visto por su comprador o un admin (entero) o por un vendedor (solo sus artículos)",
    properties: {
      _id: objectId,
      number: { type: "string", example: "RV-2026-000123" },
      status: { type: "string", enum: ORDER_STATES },
      role: { type: "string", enum: ["buyer", "seller", "admin"] },
      buyer: { $ref: "#/components/schemas/ReservationParty" },
      items: {
        type: "array",
        items: {
          type: "object",
          description: "La foto del anuncio de cuando se compró",
          properties: {
            _id: objectId,
            variantId: objectId,
            productId: objectId,
            unitPrice: { type: "number", example: 85 },
            quantity: { type: "integer", example: 1 },
            title: { type: "string" },
            slug: { type: "string" },
            variantLabel: { type: "string", nullable: true },
            price: { type: "number", example: 85 },
            imageUrl: { type: "string", nullable: true },
            seller: { $ref: "#/components/schemas/ReservationParty" },
            saleId: { ...objectId, nullable: true },
          },
        },
      },
      subtotal: { type: "number", example: 85 },
      total: { type: "number", example: 85 },
      currency: { type: "string", example: "eur" },
      totalItems: { type: "integer", example: 1 },
      offerId: { ...objectId, nullable: true },
      createdAt: { type: "string", format: "date-time" },
      expiresAt: { type: "string", format: "date-time", description: "Hasta cuándo se puede pagar (t_reserva)" },
      secondsLeft: { type: "integer", description: "Para la cuenta atrás; 0 si ya no está pendiente", example: 873 },
      paidAt: nullableDate,
      closedAt: nullableDate,
      closeReason: { type: "string", nullable: true, enum: [...ORDER_CLOSE_REASONS, null] },
      closeReasonText: { type: "string", nullable: true, example: "Se acabó el tiempo para pagar" },
      payment: {
        type: "object",
        nullable: true,
        description: "Solo para el comprador y un admin",
        properties: { status: { type: "string", enum: PAYMENT_STATES }, paidAt: nullableDate, lastError: { type: "string", nullable: true } },
      },
      can: { type: "object", properties: { pay: { type: "boolean" }, cancel: { type: "boolean" } } },
    },
  },
  OrderResponse: success({ $ref: "#/components/schemas/Order" }),
  OrderPageResponse: success({
    type: "object",
    properties: {
      items: { type: "array", items: { $ref: "#/components/schemas/Order" } },
      pagination: { $ref: "#/components/schemas/Pagination" },
    },
  }),
  OrderCheckoutResponse: success({
    type: "object",
    properties: { order: { $ref: "#/components/schemas/Order" }, cart: { $ref: "#/components/schemas/Cart" } },
  }),
  PaymentConfigResponse: success({
    type: "object",
    properties: {
      enabled: { type: "boolean", description: "false si el servidor no tiene claves de Stripe" },
      publishableKey: { type: "string", nullable: true, example: "pk_test_…" },
      currency: { type: "string", example: "eur" },
    },
  }),
  PaymentIntentResponse: success({
    type: "object",
    properties: {
      orderId: objectId,
      status: { type: "string", example: "requires_payment_method", description: "El estado del PaymentIntent en Stripe" },
      clientSecret: { type: "string", nullable: true, description: "Para Stripe.js. null si ya está cobrado" },
      amount: { type: "number", example: 85 },
      currency: { type: "string", example: "eur" },
      expiresAt: { type: "string", format: "date-time" },
      secondsLeft: { type: "integer", example: 812 },
    },
  }),
  PaymentConfirmResponse: success({
    type: "object",
    properties: {
      result: { type: "string", enum: ["paid", "processing", "requires_action", "failed", "refunded"] },
      order: { $ref: "#/components/schemas/Order" },
    },
  }),
  SaleInput: {
    type: "object",
    required: ["variantId", "buyerEmail"],
    properties: {
      variantId: objectId,
      buyerEmail: { type: "string", format: "email", example: "lucia@revishop.test", description: "El de la cuenta del comprador" },
    },
  },
  SaleParty: {
    type: "object",
    description: "Una de las partes. Si su cuenta ya no está en pie (suspendida, desactivada o borrada): «Usuario de Revishop» y slug null. Nunca el email.",
    properties: { _id: objectId, name: { type: "string", example: "Lucía Martín" }, slug: { type: "string", nullable: true, example: "lucia-martin" } },
  },
  Sale: {
    type: "object",
    description: "Una venta vista por una de sus partes. Nunca lleva emails.",
    properties: {
      _id: objectId,
      status: { type: "string", enum: SALE_STATES },
      role: { type: "string", enum: SALE_ROLES, description: "El papel de quien la mira" },
      productId: objectId,
      variantId: objectId,
      product: {
        type: "object",
        description: "Copia de lo vendido al registrar la venta (se mantiene aunque el anuncio cambie o se borre)",
        properties: {
          title: { type: "string", example: "Bicicleta de montaña 29\"" },
          slug: { type: "string", example: "bicicleta-de-montana-29" },
          variantLabel: { type: "string", nullable: true, example: "Talla M" },
          price: { type: "number", example: 250 },
          imageUrl: { type: "string", format: "uri", nullable: true },
        },
      },
      seller: { $ref: "#/components/schemas/SaleParty" },
      buyer: { $ref: "#/components/schemas/SaleParty" },
      createdAt: { type: "string", format: "date-time" },
      expiresAt: { type: "string", format: "date-time", description: "Hasta cuándo puede confirmarla el comprador" },
      confirmedAt: nullableDate,
      reviewWindowEndsAt: { ...nullableDate, description: "Hasta cuándo se pueden valorar (confirmación + 72 h)" },
      closedAt: nullableDate,
      closeReason: { type: "string", enum: SALE_CLOSE_REASONS, nullable: true },
      reviews: {
        type: "object",
        description: "Sistema ciego: la del otro solo aparece cuando ya es pública",
        properties: {
          mine: { allOf: [{ $ref: "#/components/schemas/OwnReview" }], nullable: true },
          theirs: { allOf: [{ $ref: "#/components/schemas/PublicReview" }], nullable: true },
          theirsSubmitted: { type: "boolean", description: "El otro ya ha valorado (sin decir la nota)" },
        },
      },
      can: {
        type: "object",
        description: "Lo que puede hacer ahora quien la mira",
        properties: {
          confirm: { type: "boolean" },
          reject: { type: "boolean" },
          cancel: { type: "boolean" },
          review: { type: "boolean" },
        },
      },
    },
  },
  SaleResponse: success({ $ref: "#/components/schemas/Sale" }),
  SalePageResponse: success({
    type: "object",
    properties: {
      items: { type: "array", items: { $ref: "#/components/schemas/Sale" } },
      pagination: { $ref: "#/components/schemas/Pagination" },
    },
  }),
  ReviewInput: {
    type: "object",
    required: ["rating", "criteria"],
    description: "Al vendedor: asDescribed, communication y punctuality. Al comprador: communication y punctuality. Con rating ≤ 2, comment obligatorio (≥ 20).",
    properties: {
      rating: { type: "integer", minimum: 1, maximum: 5, example: 5 },
      criteria: {
        type: "object",
        properties: {
          asDescribed: { type: "integer", minimum: 1, maximum: 5, description: "Estado tal como se anunciaba (solo al vendedor)" },
          communication: { type: "integer", minimum: 1, maximum: 5, description: "Trato y comunicación" },
          punctuality: { type: "integer", minimum: 1, maximum: 5, description: "Puntualidad" },
        },
        example: { asDescribed: 5, communication: 5, punctuality: 4 },
      },
      comment: { type: "string", maxLength: 1000, example: "Todo perfecto, tal como se anunciaba." },
    },
  },
  OwnReview: {
    type: "object",
    description: "La valoración vista por quien la escribió (también antes de publicarse)",
    properties: {
      _id: objectId,
      rating: { type: "integer" },
      criteria: { type: "object" },
      comment: { type: "string", nullable: true },
      reply: { type: "object", nullable: true },
      visibleAt: { type: "string", format: "date-time", description: "Cuándo es (o será) pública" },
      isPublished: { type: "boolean" },
      createdAt: { type: "string", format: "date-time" },
    },
  },
  OwnReviewResponse: success({ $ref: "#/components/schemas/OwnReview" }),
  PublicReview: {
    type: "object",
    properties: {
      _id: objectId,
      revieweeRole: { type: "string", enum: ["seller", "buyer"] },
      rating: { type: "integer", example: 4 },
      criteria: { type: "object", example: { asDescribed: 5, communication: 4, punctuality: 4 } },
      comment: { type: "string", nullable: true },
      reply: {
        type: "object",
        nullable: true,
        properties: { text: { type: "string" }, createdAt: { type: "string", format: "date-time" } },
      },
      product: { type: "object", properties: { title: { type: "string" }, slug: { type: "string" } } },
      reviewer: {
        type: "object",
        description: "«Usuario de Revishop» y slug null si su cuenta ya no está activa",
        properties: { name: { type: "string" }, slug: { type: "string", nullable: true } },
      },
      publishedAt: { type: "string", format: "date-time" },
    },
  },
  PublicReviewResponse: success({ $ref: "#/components/schemas/PublicReview" }),
  PublicReviewPageResponse: success({
    type: "object",
    properties: {
      items: { type: "array", items: { $ref: "#/components/schemas/PublicReview" } },
      pagination: { $ref: "#/components/schemas/Pagination" },
    },
  }),
  RatingSummary: {
    type: "object",
    properties: {
      average: { type: "number", nullable: true, example: 4.6 },
      count: { type: "integer", example: 12 },
      distribution: { type: "object", example: { 5: 8, 4: 3, 3: 1, 2: 0, 1: 0 } },
      criteria: { type: "object", example: { asDescribed: 4.8, communication: 4.5, punctuality: 4.4 } },
    },
  },
  PublicProfileResponse: success({
    type: "object",
    properties: {
      _id: objectId,
      name: { type: "string", example: "Lucía Martín" },
      slug: { type: "string", example: "lucia-martin" },
      avatarUrl: { type: "string", format: "uri" },
      location: { type: "string" },
      bio: { type: "string" },
      memberSince: { type: "string", format: "date-time" },
      salesCount: { type: "integer", description: "Ventas confirmadas como vendedor", example: 7 },
      responseMinutes: { type: "integer", nullable: true, description: "Mediana de lo que tarda en responder preguntas (null si aún no ha respondido)", example: 45 },
      ratings: {
        type: "object",
        properties: {
          asSeller: { $ref: "#/components/schemas/RatingSummary" },
          asBuyer: { $ref: "#/components/schemas/RatingSummary" },
        },
      },
    },
  }),
  ReportInput: {
    type: "object",
    required: ["reason"],
    properties: {
      reason: { type: "string", enum: ["insultos", "datos_personales", "no_tiene_que_ver", "spam", "otro"] },
      note: { type: "string", maxLength: 300 },
    },
  },
  Question: {
    type: "object",
    properties: {
      _id: objectId,
      text: { type: "string", example: "¿Tiene factura?" },
      asker: { type: "object", properties: { name: { type: "string" }, slug: { type: "string", nullable: true } } },
      createdAt: { type: "string", format: "date-time" },
      answer: {
        type: "object",
        nullable: true,
        properties: { text: { type: "string", example: "Sí, la incluyo." }, answeredAt: { type: "string", format: "date-time" } },
      },
      hidden: { type: "boolean", description: "Solo la ven así el vendedor y los admin" },
      can: {
        type: "object",
        description: "Lo que puede hacer quien la mira",
        properties: { answer: { type: "boolean" }, hide: { type: "boolean" }, delete: { type: "boolean" }, report: { type: "boolean" } },
      },
    },
  },
  QuestionResponse: success({ $ref: "#/components/schemas/Question" }),
  QuestionListResponse: success({ type: "array", items: { $ref: "#/components/schemas/Question" } }),
  ReportPageResponse: success({
    type: "object",
    properties: {
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            _id: objectId,
            targetType: { type: "string", enum: ["review", "question"] },
            reason: { type: "string" },
            reasonLabel: { type: "string", example: "No tiene que ver con la venta" },
            note: { type: "string", nullable: true },
            status: { type: "string", enum: ["open", "dismissed", "actioned"] },
            reporter: { type: "object", properties: { name: { type: "string" }, slug: { type: "string" } } },
            createdAt: { type: "string", format: "date-time" },
            resolvedBy: { type: "object", nullable: true },
            resolvedAt: nullableDate,
            reportsOnTarget: { type: "integer", example: 2 },
            target: { type: "object", nullable: true, description: "La valoración completa, con author, reviewee y hiddenAt" },
          },
        },
      },
      pagination: { $ref: "#/components/schemas/Pagination" },
      counts: { type: "object", properties: { open: { type: "integer" }, resolved: { type: "integer" } } },
    },
  }),
  PendingResponse: success({
    type: "object",
    properties: {
      salesToConfirm: { type: "integer", description: "Compras que el vendedor ha registrado y faltan por confirmar", example: 1 },
      reviewsToWrite: { type: "integer", description: "Ventas confirmadas que aún puedo valorar", example: 0 },
      othersReviewedMe: { type: "integer", description: "Ventas en las que la otra parte ya me ha valorado y yo no", example: 0 },
      questionsToAnswer: { type: "integer", description: "Preguntas sin responder en mis anuncios", example: 2 },
      reservationsToAnswer: { type: "integer", description: "Reservas que me han pedido y tengo que contestar", example: 1 },
      reservationsToComplete: { type: "integer", description: "Reservas que he aceptado y me falta marcar como vendidas", example: 1 },
    },
  }),
};
