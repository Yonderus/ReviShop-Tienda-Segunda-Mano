import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import swaggerJSDoc from "swagger-jsdoc";
import { parameters } from "./swagger/parameters.js";
import { responses } from "./swagger/responses.js";
import { schemas } from "./swagger/schemas.js";

// Cada ruta se documenta con un comentario @openapi en su archivo de rutas; aquí va lo común (info, etiquetas,
// seguridad) y los componentes, que están en `swagger/` (esquemas, parámetros y respuestas). swagger-jsdoc usa
// globs, que en Windows necesitan barras normales.
const routesGlob = join(dirname(fileURLToPath(import.meta.url)), "..", "routes", "*.js").replaceAll("\\", "/");

export const swaggerSpec = swaggerJSDoc({
  definition: {
    openapi: "3.0.3",
    info: {
      title: "Revishop API",
      version: "1.0.0",
      description:
        "API REST del marketplace de segunda mano Revishop. Todas las respuestas correctas van en " +
        "`{ success: true, data }` y los errores en `{ success: false, message, errors? }`.\n\n" +
        "**Sesión:** inicia sesión con *Try it out* en `POST /auth/login`. La API guarda el token en la cookie " +
        "`revishop_session` (`HttpOnly`: JavaScript no puede leerla) y el navegador la envía sola, así que el resto " +
        "de pruebas ya van con sesión; para salir, `POST /auth/logout`. Cada ruta indica si es pública, con sesión, " +
        "del dueño (o un admin) o solo de admin.\n\n" +
        "**Escrituras desde otra web:** un `POST`, `PATCH` o `DELETE` cuyo `Origin` no sea el front (`CORS_ORIGIN`) " +
        "ni la propia API da **403** \"Origen no permitido\" (defensa contra CSRF).",
    },
    servers: [{ url: "/api" }],
    tags: [
      { name: "Auth", description: "Login con JWT, usuario de la sesión y logout (blacklist)" },
      { name: "Perfil", description: "Mi perfil: teléfono, ubicación, bio y avatar" },
      { name: "Productos", description: "CRUD de productos, visibilidad, papelera y estado de venta" },
      { name: "Variantes", description: "Opciones de un producto (talla, capacidad…) con su precio, stock y estado" },
      { name: "Categorías", description: "Árbol de dos niveles, atributos de variante, visibilidad y papelera" },
      { name: "Usuarios", description: "Cuentas (cualquiera compra y vende), roles, visibilidad y papelera" },
      { name: "Tienda", description: "Home y Shop públicos: catálogo paginado, ficha, categorías, vendedores y ubicaciones (solo lo que está a la venta)" },
      { name: "Ventas", description: "Registro de ventas entre usuarios: el vendedor la registra y el comprador la confirma (la prueba que exigen las valoraciones)" },
      { name: "Preguntas", description: "Preguntas públicas en los anuncios: preguntar, responder (el vendedor, una vez), ocultar, borrar y denunciar" },
      { name: "Valoraciones", description: "Valoraciones ciegas entre comprador y vendedor (72 h, sin edición), respuesta, denuncias y perfil público" },
      { name: "Carrito", description: "Mi carrito (solo con sesión): disponibilidad y precio recalculados al leerlo, totales generales y por vendedor" },
      { name: "Reservas", description: "Lo que se pide desde el carrito, una por vendedor: aceptar retiene las variantes y «Marcar como vendida» crea las ventas" },
      { name: "Ofertas", description: "Otro precio por un artículo, como en Wallapop: aceptar lo reserva para el comprador, que lo paga con el checkout" },
      { name: "Pagos", description: "Stripe en modo de prueba: el PaymentIntent del pedido, la confirmación (consultando a Stripe) y el webhook" },
      { name: "Pedidos", description: "«Comprar ya»: el pedido retiene los artículos durante el plazo de pago (t_reserva), en una transacción" },
    ],
    components: {
      securitySchemes: {
        cookieAuth: {
          type: "apiKey",
          in: "cookie",
          name: "revishop_session",
          description:
            "El **access token** (JWT corto). La pone `POST /auth/login` (y la renueva `POST /auth/refresh`) y el " +
            "navegador la envía sola: no hace falta pulsar **Authorize**. `HttpOnly`, `SameSite=Strict` y `Path=/api`.",
        },
        refreshCookie: {
          type: "apiKey",
          in: "cookie",
          name: "revishop_refresh",
          description:
            "El **refresh token** (opaco, 7 días, de un solo uso). La pone el login y la cambia cada `POST /auth/refresh`. " +
            "`HttpOnly`, `SameSite=Strict` y `Path=/api/auth`: el navegador solo la envía a /auth/refresh y /auth/logout.",
        },
      },
      schemas,
      parameters,
      responses,
    },
  },
  apis: [routesGlob],
});
