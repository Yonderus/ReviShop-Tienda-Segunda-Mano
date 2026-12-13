<div align="center">

<img src="src/assets/logo.svg" alt="Revishop" width="84" height="84" />

# Revishop · Frontend

**Cada objeto merece una segunda vida.**
SPA del marketplace de segunda mano Revishop: Home y tienda públicas, publicación de anuncios, Mi perfil y un panel de administración completo.

![Angular](https://img.shields.io/badge/Angular-18-DD0031?style=for-the-badge&logo=angular&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Signals](https://img.shields.io/badge/Estado-Signals-1E3A8A?style=for-the-badge)
![JWT](https://img.shields.io/badge/Sesión-JWT-000000?style=for-the-badge&logo=jsonwebtokens&logoColor=white)

[Puesta en marcha](#-puesta-en-marcha) · [Sesión y permisos](#-sesión-y-permisos) · [Pantallas](#️-pantallas) · [API](#-api-consumida) · [Estructura](#-estructura) · [Diseño](#-sistema-de-diseño) · [Decisiones](#-decisiones-técnicas)

</div>

---

## ✨ Qué hace

<table>
<tr>
<td width="50%" valign="top">

### 🛍️ Tienda
- **Home** con carruseles de categorías, vendedores y ubicaciones que abren la tienda filtrada.
- **Shop** con búsqueda (debounce), filtros, orden y paginación **en el servidor**, guardados en la URL.
- Ficha por **slug** con galería, variantes y la *escala de segunda vida*.
- Publicar, editar y retirar **tus** anuncios.
- **Mi perfil**: foto, teléfono, ubicación y bio.
- **Ventas y valoraciones**: registrar a quién vendiste, confirmar tus compras y valoraros (ciego, 72 h) desde **Mi actividad**.
- **Perfil público** del vendedor con su nota, barras de 5 a 1 ★, criterios y el resumen de la IA.
- **Preguntas** públicas en cada anuncio, con respuesta sugerida por la IA para el vendedor.
- **Carrito** (con sesión) agrupado por vendedor: avisa si algo bajó de precio y enseña **en gris** lo que ya no está disponible, con anuncios parecidos.
- **Comprar ya**, **hacer una oferta** o pagar el carrito, con **Stripe** (modo de prueba): página de pago con cuenta atrás y comprobante del pedido.
- **Ofertas**: el vendedor las acepta o rechaza en **Mi actividad**; aceptada, el artículo queda reservado para el comprador 24 h.

</td>
<td width="50%" valign="top">

### 🛡️ Panel de administración
- Resumen con datos reales del inventario.
- CRUD de **productos** (con variantes), **categorías** (en árbol) y **usuarios** (con avatar).
- Pestañas Activos · Inactivos · Papelera, con cambios **optimistas**.
- **Denuncias** de valoraciones y preguntas: ocultar o descartar (y volver a mostrar).
- Solo para el rol `admin`.

</td>
</tr>
</table>

Todas las pantallas cubren los estados de **carga** (skeleton con la forma real), **vacío**, **sin resultados**, **error con Reintentar** y **no encontrado**.

---

## 🚀 Puesta en marcha

> **Requisitos:** Node.js **18.19+, 20.11+ o 22** (con Node 24 funciona, pero el CLI avisa) · npm 10+ · MongoDB en local para la API.

```bash
# 1 · API (en otra terminal)
cd ../secondhand-api
npm install
npm run seed     # 6 usuarios, categorías y 20 productos (borra los datos de prueba)
npm run dev      # http://localhost:3000/api

# 2 · Front
cd ../secondhand-front
npm install
npm start        # http://localhost:4200
```

> [!IMPORTANT]
> La API necesita un `.env` con `JWT_SECRET` (y `SEED_DEFAULT_PASSWORD` para el seed). Mira [`secondhand-api/README.md`](../secondhand-api/README.md).

### 👥 Usuarios de prueba

Todos usan la contraseña de **`SEED_DEFAULT_PASSWORD`** del `.env` de la API.

| | Email | Rol | Qué puede hacer |
|:-:|---|---|---|
| 🛡️ | `admin@revishop.test` | admin | Todo, panel incluido |
| 🙋 | `lucia@revishop.test` | user | Comprar, publicar y gestionar lo suyo |
| 🙋 | `juan@revishop.test` · `marta@revishop.test` · `carlos@revishop.test` | user | Igual que Lucía |
| ⛔ | `pablo@revishop.test` | user, **suspendido** | No puede iniciar sesión (403) |

**Iniciar sesión:** botón de la barra superior → `/login`. El admin llega a `/admin` y el resto a la tienda. **Cerrar sesión** está en el menú de tu foto.

### 📦 Build

```bash
npm run build                               # producción → dist/secondhand-front
npx ng build --configuration development    # desarrollo
```

---

## 🔐 Sesión y permisos

```mermaid
sequenceDiagram
    autonumber
    participant U as Usuario
    participant F as Front (AuthStore)
    participant B as Navegador
    participant A as API
    U->>F: email + contraseña
    F->>A: POST /auth/login
    A-->>B: Set-Cookie revishop_session (access, 15 min) y revishop_refresh (7 días)
    A-->>F: { user, accessExpiresAt } (los tokens nunca llegan a JavaScript)
    Note over F,A: Cada petición a la API sale con withCredentials<br/>y el navegador añade las cookies
    F->>F: programa la renovación ~1 min antes de accessExpiresAt
    F->>A: POST /auth/refresh (pestaña visible)
    A-->>B: las dos cookies, nuevas
    A-->>F: { user, accessExpiresAt } → reprograma y avisa a las otras pestañas
    U->>F: recarga la página
    F->>A: POST /auth/refresh (APP_INITIALIZER) · si no hay refresh, GET /auth/me
    A-->>F: usuario actual · o 401 = no hay sesión
    U->>F: Cerrar sesión
    F->>A: POST /auth/logout
    A-->>B: access a la blacklist, sesión del refresh revocada y cookies borradas
    F->>F: borra la sesión local, vacía las colecciones y avisa a las otras pestañas
```

| Pieza | Dónde | Qué hace |
|---|---|---|
| **`AuthStore`** | `core/auth/auth.store.ts` | Signals `user`, `restoring`, `isAuthenticated`, `role`, `isAdmin`, `hasRole()` e `isOwnerOrAdmin()` (la misma regla que la API). `restore()`, `login()`, `refresh()`, `logout()`, `logoutAll()` y `onSessionEnd()`. Programa la **renovación proactiva**. **No guarda ningún token** |
| **`AuthService`** | `core/auth/auth.service.ts` | Solo HTTP: `login`, `refresh`, `me`, `logout` y `logoutAll` |
| **`AuthChannel`** | `core/auth/auth-channel.ts` | `BroadcastChannel('revishop-auth')`: avisa a las otras pestañas de `login`, `logout` y `refreshed` |
| **`authInterceptor`** | `core/auth/auth.interceptor.ts` | Pone `withCredentials` (para que viajen las cookies) **solo** en las peticiones a la API propia (`isOwnApiUrl`), y las marca con `SENT_WITH_SESSION` si salen con la sesión abierta |
| **`refreshInterceptor`** | `core/auth/refresh.interceptor.ts` | `401` de una petición `SENT_WITH_SESSION` (que no sea de `/auth/`) → renueva la sesión y **reintenta una vez** (`REFRESH_RETRIED`). Si no se puede, deja pasar el 401 original |
| **`errorInterceptor`** | `core/interceptors/` | El `401` que llega hasta él (no se pudo renovar) → cierra la sesión, avisa **una vez** («Tu sesión ha caducado») y lleva a `/login?returnUrl=…`. `403`, `429`, `502` y `504` → mensaje del servidor |
| **Guards** (`canMatch`) | `core/auth/*.guard.ts` | Deciden qué rutas se pueden abrir (tabla de abajo) |

### 🔄 Renovación automática del access

El access dura **15 minutos**; el usuario no debe notarlo. Hay tres caminos, del más normal al de rescate:

| Cuándo | Qué hace el front |
|---|---|
| ⏰ **Antes de que caduque** | Con el `accessExpiresAt` del login o del refresh, `AuthStore` programa un `setTimeout` para renovar **un minuto antes** (o a ¾ de su vida si dura menos de 4 min). Solo con la pestaña **visible**: si está oculta, renueva al volver (`visibilitychange`) |
| 🧯 **Si aun así llega un 401** | El `refreshInterceptor` renueva y repite la petición. Si caen cinco 401 a la vez, se hace **una sola** renovación y las cinco esperan su resultado (**single-flight**) |
| 🔁 **Al recargar la página** | `restore()` intenta primero `POST /auth/refresh` (así arranca con un access recién hecho) y, si no hay refresh, `GET /auth/me` |

**Orden de los interceptores** (`app.config.ts`): `[authInterceptor, loadingInterceptor, errorInterceptor, refreshInterceptor]`. El de refresh va **el último**, el más cerca de la red: las respuestas recorren la lista al revés, así que ve el 401 antes que el `errorInterceptor` y lo arregla sin que salte el aviso. El timeout (`REQUEST_TIMEOUT_MS`) se aplica a cada intento por separado.

**Varias pestañas:** las cookies son del navegador, así que todas las pestañas comparten sesión. Por `BroadcastChannel`:

- **`refreshed`**: otra pestaña ha renovado → esta solo reprograma su temporizador (no renueva otra vez).
- **`logout`**: otra pestaña ha cerrado sesión → esta la cierra también.
- **`login`**: otra pestaña ha iniciado sesión → esta la recupera.

Si dos pestañas renuevan a la vez, la segunda recibe un **409** de la API; el front lo trata como «ya está renovada» y repite la petición con las cookies nuevas.

**Cerrar sesión en todos los dispositivos:** en **Mi perfil → Seguridad** (`POST /auth/logout-all`). Al **desactivar** o **suspender** a un usuario, el panel pide confirmación y avisa de que se cierran sus sesiones.

| Guard | Rutas | Si no se cumple |
|---|---|---|
| `guestGuard` | `/login` | Con sesión → `/admin` (admin) o `/` |
| `authGuard` | `/profile` · `/products/new` · `/products/:slug/edit` | → `/login?returnUrl=…` y vuelve después |
| `adminGuard` | `/admin/**` | Sin sesión → login · sin permiso → `/forbidden` |

> [!NOTE]
> Los guards y los botones ocultos son **comodidad**, no seguridad: la API comprueba cada permiso otra vez.

### 🍪 Por qué cookies y no `localStorage`

Los dos tokens viven en cookies que pone la API (`HttpOnly`, `SameSite=Strict`): `revishop_session` (el access, `Path=/api`) y `revishop_refresh` (`Path=/api/auth`, así que solo viaja al renovar o cerrar sesión). El front **nunca los ve**: `document.cookie` no los muestra y no hay nada en `localStorage` ni en `sessionStorage`. Así, un script malicioso en la página no puede copiar un token y usarlo desde otro sitio.

| | Consecuencia en el front |
|---|---|
| No se pueden leer las cookies | `restore()` no sabe si hay sesión: **siempre** pregunta (refresh y, si no, `/auth/me`). Sin sesión, ese `401` es silencioso (el navegador lo anota en la consola, pero la app no avisa) |
| No se sabe cuándo caduca el access | Por eso la API devuelve `accessExpiresAt` (no es secreto): el temporizador se programa con él |
| Front y gateway en orígenes distintos en desarrollo (`:4200` → `:4000`) | Las peticiones necesitan `withCredentials`; el gateway solo acepta el origen de su `CORS_ORIGIN` |
| JavaScript no puede borrar las cookies | Las borra la API: en el logout (siempre) y en cualquier `401` por un token que ya no vale |
| Versión anterior | Al arrancar se borra el `revishop.token` que guardaba `localStorage` |

> [!TIP]
> Si sirves el front desde otro origen (p. ej. `ng serve --port 4300`), añádelo a `CORS_ORIGIN` en el `.env` del **gateway** (CORS) y en el de la **API** (comprobación de `Origin`); si no, se bloquearán las peticiones.

**Lo tuyo y lo de los demás:** "Editar" y "Retirar" solo aparecen en tus anuncios (o en todos si eres admin), el select **Vendedor** solo lo ve el admin (el resto publica a su nombre) y un anuncio **inactivo** solo lo ven su vendedor y el admin.

---

## 🗺️ Pantallas

**Leyenda:** 🌐 público · 🔑 con sesión · 👤 su dueño o un admin · 🛡️ solo admin · 🚪 solo sin sesión

### 🛍️ Tienda

| Ruta | | Pantalla |
|---|:-:|---|
| `/` | 🌐 | **Home**: carruseles de categorías, vendedores y ubicaciones (cada tarjeta abre el shop filtrado) y lo último publicado |
| `/shop` | 🌐 | **Shop**: búsqueda, filtros con varios valores, rango de precio, orden y paginación; todo en la URL (`?category=moviles,ordenadores&sort=price-asc&page=2`) |
| `/shop/:slug` | 🌐 | **Ficha de la tienda**: producto y sus variantes activas; el vendedor con su nota y «suele responder en…» (enlace a su perfil); **preguntas y respuestas**; **«Comprar ya»**, **«Hacer oferta»** y «Añadir al carrito» (o «Oferta enviada», «Reservado para ti · Pagar»); *Editar* y *Registrar venta* a su dueño |
| `/products/:slug` | 🌐 | Ficha clásica (galería y variantes, con *Editar / Eliminar* en lo tuyo); a ella llevan Publicar y Editar. En lo tuyo, la sección **Ventas** (`#ventas`): registrar a quién vendiste cada variante |
| `/sellers/:slug` | 🌐 | **Perfil público**: nota grande, barras de 5 a 1 ★ (filtran), criterios, «Lo que dicen de…» (IA), pestañas vendedor/comprador y sus anuncios; todo en la URL (`?role=buyer&rating=2`) |
| `/cart` | 🔑 | **Carrito**: un bloque por vendedor con su subtotal; precio que ha cambiado («Antes 95 €»), lo no disponible **en gris** con el motivo y «Ver N anuncios parecidos»; **«Pagar (n)»** todo lo disponible o **«Comprar solo esto»** por vendedor |
| `/checkout/:orderId` | 🔑 | **Pagar**: resumen, cuenta atrás del apartado y **Payment Element** de Stripe; pagando, procesando, pagado, fallido (reintentar), cancelado o caducado. Recargar recupera el pedido y volver de Stripe (`?payment_intent=`) lo confirma solo |
| `/orders/:id` | 🔑 | **Comprobante**: número, fecha, artículos con su vendedor, importe y estado del pago; **«Confirmar recepción»** por artículo e imprimir |
| `/activity` | 🔑 | **Mi actividad**: **Compras** (`pedidos` con «Pagar ahora · mm:ss» o el comprobante, y `confirmar` para confirmar y **valorar** con cuenta atrás), **Ventas** y **Ofertas** (`?tab=ofertas&vista=enviadas\|recibidas`: aceptar, rechazar, retirar o «Pagar ahora»), el aviso «Tienes un pago pendiente (12:34)» y las preguntas sin responder de tus anuncios |
| `/login` | 🚪 | Iniciar sesión, con los errores de la API (credenciales, cuenta bloqueada, demasiados intentos) |
| `/profile` | 🔑 | **Mi perfil**: foto con vista previa, teléfono, ubicación y bio (`PATCH` solo con lo cambiado) |
| `/products/new` | 🔑 | Publicar un anuncio |
| `/products/:slug/edit` | 👤 | Editar (`PATCH` solo con los campos cambiados) |
| `/forbidden` | 🔑 | Acceso denegado |
| `**` | 🌐 | 404 real; un slug inexistente muestra "Producto no encontrado" |

### 🛡️ Panel (`/admin`)

| Ruta | Pantalla |
|---|---|
| `/admin` | Resumen: inventario con barra proporcional, estado de venta, reparto por categoría y últimos productos |
| `/admin/products` · `/inactive` · `/trash` | Productos: interruptor de visibilidad y estado de venta **optimistas**, editor de variantes, papelera restaurable |
| `/admin/categories` · `/inactive` · `/trash` | Categorías en árbol, con borrador y atributos heredados |
| `/admin/users` · `/inactive` · `/trash` | Usuarios con foto, rol, estado y **Avatar (URL)** en el formulario |
| `/admin/orders` · `/:id` | **Pedidos**: filtros por estado, número, comprador, vendedor y fechas (en la URL); el detalle con cada artículo y su venta, el pago con su PaymentIntent (enlace al dashboard de Stripe de prueba) y **Reembolsar** con confirmación. El Resumen muestra las ventas del mes |
| `/admin/reports` · `/resolved` | **Denuncias** de valoraciones y preguntas, con lo denunciado completo: ocultar, descartar o volver a mostrar. El Resumen avisa de las abiertas |
| `…/new` · `…/:slug/edit` | Crear y editar cada entidad |

Mensajes y Envíos aparecen en el menú como **Próximamente** (`PLATFORM_MODULES` en `features/admin/admin-nav.config.ts`): sin rutas ni datos todavía.

---

## 🔌 API consumida

Base: `environment.apiUrl` · respuestas `{ success: true, data }` o `{ success: false, message, errors? }`.

| Recurso | Endpoints | Uso |
|---|---|---|
| 🔐 **Auth** | `POST /auth/login` · `POST /auth/refresh` · `GET /auth/me` · `POST /auth/logout` · `POST /auth/logout-all` | Sesión y renovación |
| 🤖 **IA** | `POST /ai/chat` · `POST /ai/listings/draft` · `GET /ai/sellers/:slug/summary` · `POST /ai/questions/:id/suggest-answer` | Asistentes de compra y de anuncio, resumen de valoraciones y respuesta sugerida; el gateway lo manda al servicio de IA |
| 🧾 **Ventas** | `POST /sales` · `GET /sales/mine` · `POST /sales/:id/confirm` · `/reject` · `/cancel` · `GET /me/pending` | Registrar ventas, Mi actividad y el aviso del menú (`SalesService`, `PendingStore`) |
| ⭐ **Valoraciones** | `POST /sales/:id/review` · `POST /reviews/:id/reply` · `/report` · `GET /shop/sellers/:slug` · `/reviews` | Valorar, responder, denunciar y el perfil público (`ReviewsService`) |
| 💬 **Preguntas** | `GET /shop/products/:slug/questions` · `POST /products/:id/questions` · `/questions/:id/answer` · `/hidden` · `/report` · `DELETE /questions/:id` · `GET /questions/mine/unanswered` | La sección de la ficha y Mi actividad (`QuestionsService`) |
| 🛡️ **Moderación** | `GET /reports` · `PATCH /reports/:id` · `PATCH /reviews/:id/hidden` | Panel de denuncias (`ModerationService`) |
| 🛒 **Carrito** | `GET` · `DELETE /cart` · `POST /cart/items` · `PATCH` · `DELETE /cart/items/:id` · `DELETE /cart/items?unavailable=true` | El carrito, el botón de la ficha y el contador del navbar (`CartService`, `CartStore`) |
| 🏷️ **Ofertas** | `POST /offers` · `GET /offers/mine` · `POST /offers/:id/accept` · `/reject` · `/withdraw` | El diálogo de la ficha y Mi actividad → Ofertas (`OffersService`, `OffersStore`) |
| 🧾 **Pedidos y pagos** | `POST /checkout` · `GET /orders/mine` · `GET /orders/:id` · `POST /orders/:id/cancel` · `GET /payments/config` · `POST /payments/:orderId/intent` · `/confirm` | Comprar ya, pagar el carrito, la página de pago y el comprobante (`OrdersService`, `PaymentsService`, `CheckoutStore`) |
| 🛡️ **Pedidos (admin)** | `GET /orders` · `GET /orders/stats` · `GET /orders/:id` · `POST /orders/:id/refund` | Listado, detalle, reembolso y cifras del Resumen (`AdminOrdersService`) |
| 👤 **Perfil** | `GET` · `PATCH /profile/me` | Mi perfil |
| 🛍️ **Tienda** | `GET /shop/categories` · `/shop/sellers` · `/shop/locations` · `/shop/products` · `/shop/products/:slug` · `/:slug/variants` | Home, shop y ficha (`ShopService`) |
| 📦 **Productos** | `GET /products/slug/:slug` | Ficha de gestión |
| | `GET /products/actives` · `/inactives` · `/trash` | Pestañas del panel |
| | `POST /products` · `PATCH /:id` · `/:id/status` · `/:id/active` · `/:id/restore` · `DELETE /:id` | Escrituras |
| 🎨 **Variantes** | `/products/:id/variants` · `/variants/:id` (+ `/status`, `/active`) | Editor de variantes |
| 🏷️ **Categorías** | `/categories` (CRUD completo) | Filtros, formulario y panel |
| 🙋 **Usuarios** | `/users` (CRUD completo) · `GET /roles` · `GET /sellers` | Panel y select de vendedor |

---

## 🧱 Estructura

```
src/app/
├── core/                    Infraestructura transversal (no conoce productos)
│   ├── activity/            PendingStore: el aviso del menú (lo usa el menú compartido, por eso está en core)
│   ├── auth/                AuthStore, AuthService, AuthChannel, authInterceptor, refreshInterceptor y guards
│   ├── config/              HttpContextTokens y constantes
│   ├── interceptors/        errorInterceptor (401/403/429, timeout, alertas) y loadingInterceptor
│   ├── models/              ApiResponse<T>, ApiError
│   ├── services/            ApiService (Observable → Promise), EntityApiService, LoadingService, AlertService
│   └── store/               EntityStore y RemoteCollection (base de todos los stores)
├── shared/
│   ├── components/          navbar, user-menu, loader, skeleton, empty-state, error-state, page-not-found,
│   │                        search-box, filter-panel, pagination, carousel…
│   ├── ui/                  icon, avatar, badge, level-meter, stat-card, toggle-switch
│   └── utils/               validadores, mensajes de error, diff para PATCH, pipes
├── layouts/                 main-layout (tienda) y admin-layout (sidebar + drawer móvil)
├── features/
│   ├── auth/                login y acceso denegado
│   ├── profile/             Mi perfil
│   ├── catalog/             categorías y vendedores compartidos (CatalogStore)
│   ├── shop/                Home, shop y ficha: ShopService, ShopStore, shop-query (URL ⇄ filtros), cards
│   ├── products/            modelo, servicios, ProductsStore, componentes y páginas
│   ├── users/               modelo, servicios y UsersStore
│   ├── assistant/           widget del chat, tarjeta de producto, AssistantService y AssistantStore
│   ├── sales/               Mi actividad (con SaleCard, la tarjeta de cada compra o venta), panel «Ventas» del anuncio, SalesService
│   ├── reviews/             perfil público, estrellas (ver y elegir), diálogo de valorar, tarjeta, medias, resumen IA
│   ├── questions/           preguntas de la ficha (con respuesta sugerida por la IA), QuestionsService
│   ├── cart/                CartService, CartStore, /cart, botón de la ficha, contador del navbar
│   ├── offers/              OffersService, OffersStore, diálogo «Hacer oferta» y el panel de Mi actividad → Ofertas
│   ├── checkout/            OrdersService, PaymentsService (Stripe.js bajo demanda), CheckoutStore, acciones de compra de la ficha, /checkout/:orderId, /orders/:id y el panel de pedidos
│   └── admin/               panel: dashboard, products, categories, users, reports (denuncias)
├── app.routes.ts            /admin (adminGuard) + tienda + 404
└── app.config.ts            router, interceptores, APP_INITIALIZER (restaura la sesión), locale es-ES
```

<details>
<summary><b>➕ Añadir una feature nueva</b></summary>

<br/>

Cada módulo (mensajes, envíos, favoritos…) va en `features/<nombre>/` con sus `models/`, `services/` (sobre `ApiService` o `EntityApiService`), `store/` (sobre `EntityStore`), `components/`, `pages/` y un `<nombre>.routes.ts`. Los interceptores, las alertas, el loader, la sesión y los estados de error ya funcionan para cualquier petición.

- **Rutas en la tienda:** añádelas sueltas en `app.routes.ts` (`...MIS_RUTAS`), **no** como `{ path: '', loadChildren }` delante del catálogo: un grupo `''` lazy se queda con la URL vacía aunque ninguno de sus hijos coincida y la portada sale en blanco. Las páginas siguen siendo lazy con `loadComponent`.
- **Si guarda datos del usuario:** el `EntityStore` ya se vacía al cerrar sesión; un store propio puede usar `authStore.onSessionEnd()`.
- **En el panel:** crea su ruta en `features/admin/admin.routes.ts` y mueve su entrada de `PLATFORM_MODULES` a `ADMIN_NAV`.

</details>

---

## 🎨 Diseño

Dirección **«Informe de estado»**: Revishop se lee como la ficha técnica de un objeto de segunda mano. Fondo claro y
neutro, un azul marino muy oscuro para el marco (cabecera, panel), texto casi negro y **las fotos mandan**. Un **azul
eléctrico** marca lo que se pulsa y lo elegido; el resto del color se reserva para lo que significa algo: el estado
de venta, la condición y los avisos.

| Tienda (escritorio) | Ficha (móvil) | Mi actividad |
|---|---|---|
| ![Tienda](capturas/tienda-1280.jpg) | ![Ficha de producto](capturas/ficha-375.jpg) | ![Mi actividad](capturas/actividad-1280.jpg) |

| Portada | Publicar (móvil) | Panel · productos |
|---|---|---|
| ![Portada](capturas/portada-1280.jpg) | ![Publicar producto](capturas/publicar-375.jpg) | ![Panel de productos](capturas/admin-productos-1280.jpg) |

### Tokens

Los colores viven en `src/styles.scss` (`:root`) como canales RGB y Tailwind los expone con nombre
(`tailwind.config.js`). `colors` **sustituye** la paleta de Tailwind: `red-600` o `slate-100` no existen, así que no
se puede colar un color fuera del sistema.

| Token | Valor | Uso |
|---|---|---|
| `brand-900` | `#0F1B3D` | Marco: cabecera, portada, barra lateral del panel |
| `brand-50…800` | azules marino | Hover y textos del marco |
| `accent` | `#2563EB` | **Acento**: botón principal, «Publicar», pestaña y página activas, opciones elegidas, casillas (5,2:1 con blanco) |
| `focus` | `#3B82F6` | Contorno de foco: ≥ 3:1 sobre el fondo claro y sobre la cabecera oscura |
| `ink` / `ink-muted` | `#0F172A` / `#475569` | Texto principal y secundario (16,6:1 y 7,1:1 sobre `canvas`) |
| `canvas` / `surface` | `#F5F7FA` / `#FFFFFF` | Fondo de página / tarjetas y campos |
| `line` / `line-strong` | `#D6DCE6` / `#808B9E` | Filetes / bordes de controles (3,4:1, WCAG 1.4.11) |
| `success` · `warning` · `danger` · `neutral` | + `-soft` y `-line` | Disponible · avisos · errores · vendido |
| `reserve` | `#6D28D9` | **Solo** lo reservado para alguien (oferta aceptada), en violeta para no confundirse con el acento |
| `star` | `#B7791F` | Estrellas de las valoraciones |

Todos los pares texto/fondo de los estados cumplen **AA** (≥ 5,28:1).

| Escala | Valores |
|---|---|
| **Tipografía** | Schibsted Grotesk (400–700) para todo; Azeret Mono (400–500) solo para datos medidos: condición, plazos, slugs, `Revishop · año` |
| **Radios** | 4 px fotos y sellos · 6 px controles · 8 px tarjetas · 10 px diálogos |
| **Sombras** | Ninguna en tarjetas (se separan con borde); `shadow-lift` solo para lo que flota: diálogos, menús, asistente |
| **Movimiento** | `fast` 150 ms · `base` 200 ms · `slow` 400 ms, curva `out-expo`; View Transitions de la tarjeta a la ficha |

### Componentes

Clases en `@layer components` (`src/styles.scss`) y piezas en `src/app/shared/ui`:

| Pieza | Qué es |
|---|---|
| `.btn` + `-primary` `-secondary` `-ghost` `-danger` `-inverse` `-reserve` · `-sm` `-lg` | Botones; con `aria-busy="true"` enseñan el giro sin tocar la plantilla |
| `.icon-btn` | Botón solo de icono (siempre con `aria-label`) |
| `.field-label` `.field-control` `.field-hint` `.field-error` | Campos de formulario (Reactive Forms) |
| `.card` `.tabs`/`.tab` `.alert-*` `.dialog` | Tarjeta plana, pestañas subrayadas, avisos y diálogos |
| `.tile-grid` `.photo-zoom` | Rejilla de piezas y foto con zoom al pasar |
| `.tap` | Enlace de texto suelto con área táctil de 44 px de alto, sin mover el diseño |
| `<app-badge>` `<app-level-meter>` `<app-star-rating>` `<app-toggle-switch>` | Sello de estado, medidor de condición (5 tramos), estrellas, interruptor |
| `<app-skeleton>` `<app-empty-state>` `<app-error-state>` | Carga, vacío y error en todas las listas |

### Decisiones

- **La condición es el dato estrella.** Un medidor de 5 tramos (Nuevo … Mejorable) en tarjeta, ficha y formulario.
- **Fotos con proporción fija 4:5** y `object-fit: cover`, con el hueco reservado antes de que lleguen: la página no
  salta (CLS ≈ 0 en todas las pantallas). Sin foto, un marcador con el nombre del producto, no un icono roto.
- **Sin decoración que no informe:** nada de etiquetas en mayúsculas, bordes laterales de color ni iconos en cajas.
  Lo elegido se marca con borde azul; los enlaces, con subrayado.
- **Accesible por defecto:** foco visible (contorno `focus`) en todo lo enfocable; los diálogos y formularios en
  línea meten el foco dentro y lo devuelven al cerrar (también con Escape); controles de **44 px** en móvil;
  `prefers-reduced-motion` corta transiciones, animaciones y desplazamientos suaves. Lighthouse: accesibilidad 100.
- **Fuentes con `display=swap`** y una cara de respaldo (Arial ajustada con `size-adjust` y métricas) para que el
  cambio de fuente no mueva el texto. Se piden solo los pesos que se usan.
- **Responsive desde 375 px** sin scroll horizontal; en móvil el panel usa un cajón accesible y las tablas pasan a
  tarjetas.

---

## 🧠 Decisiones técnicas

<details>
<summary><b>🗄️ Datos y estado</b></summary>

<br/>

- **Capa asíncrona sin RxJS:** `ApiService` convierte el `Observable` de `HttpClient` en `Promise` (el único `firstValueFrom` de la app). Services y stores usan `async/await`; RxJS solo queda en los interceptores.
- **Store genérico (`EntityStore`):** colecciones (activos, inactivos, papelera), caché de detalle y escrituras optimistas. Cada entidad hereda y solo añade lo suyo; `afterWrite` refresca lo que depende de ella. Los signals son privados y se exponen con `asReadonly()` y `computed()`.
- **Tienda aparte del CRUD:** Home, shop y ficha usan `/api/shop` (`ShopService` + `ShopStore`) y el panel sus propias colecciones, así un usuario nunca pide endpoints de admin.
- **La URL manda en el shop:** `filtersFromParams` / `paramsFromFilters` (`features/shop/models/shop-query.ts`) traducen query params ⇄ filtros; cambiar un filtro navega, y la página carga cuando cambian los params. Recargar, compartir el enlace o volver atrás deja la tienda igual.
- **Peticiones cancelables:** `ShopStore.load()` aborta la anterior con un `AbortController` (`ApiService` acepta `signal`); el `AbortError` no se muestra ni llega al `ErrorHandler`. La búsqueda espera 300 ms sin teclear y al menos 2 caracteres.
- **`CatalogStore`:** categorías y vendedores se cargan una vez y los comparten el formulario, los filtros y las etiquetas. Ninguna categoría está escrita en el código.
- **Slug en las URLs, `_id` en las escrituras:** las rutas son legibles, pero `PATCH` y `DELETE` usan el `_id`. Tras editar se navega al slug de la respuesta, porque cambia con el título.

</details>

<details>
<summary><b>🚨 Errores y carga</b></summary>

<br/>

- **`errorInterceptor`:** timeout (`requestTimeoutMs`), valida la forma `{ success, data }` y lo normaliza todo a `ApiError` con mensajes en español.
  - Las cargas (GET) muestran el error **en la pantalla** con *Reintentar*, nunca en un modal.
  - Las escrituras muestran un modal (SweetAlert2), salvo 400/409/422 al guardar, que el formulario pinta **junto a cada campo**.
  - `401` con sesión → primero el `refreshInterceptor` intenta renovar y repetir; si no puede, cierra la sesión y va al login. Las peticiones de la propia sesión (`login`, `refresh`, `me`, `logout`) lo evitan con `SKIP_AUTH_REDIRECT`.
  - `413`, `415` y `503` tienen su propio mensaje (cuerpo demasiado grande, formato no soportado, base de datos caída).
- **Errores fuera de la API** (`core/errors/`):
  - `GlobalErrorHandler`: un error de JavaScript sin capturar se registra y se avisa con la opción de recargar (como mucho un aviso cada 10 s). Los `ApiError` no se repiten: ya los mostró el interceptor.
  - `handleNavigationError` (`withNavigationErrorHandler`): si una página no se puede descargar (sin conexión o versión nueva publicada), recarga **una vez** directamente en la página a la que ibas; si vuelve a fallar, avisa y deja elegir entre recargar o seguir en la tienda.
  - `main.ts`: si la app no llega a arrancar, en vez de una página en blanco muestra un mensaje con un botón Recargar.
- **Loader global** con retardo de 180 ms para que no parpadee; las pantallas con skeleton lo omiten (`SKIP_GLOBAL_LOADER`).
- **Spinner bloqueante** (ngx-spinner) solo para lo que el usuario espera activamente (guardar, borrar, restaurar), marcado con `BLOCKING_REQUEST`.

</details>

<details>
<summary><b>📦 Productos</b></summary>

<br/>

- **Variantes:** todo producto tiene al menos una. En la ficha, si hay varias, un `radiogroup` cambia precio y disponibilidad; la vendida sale tachada. La tarjeta muestra el mínimo con "desde".
- **Estado de venta:** se cambia desde el panel (`PATCH /products/:id/status`); con varias variantes el selector sale deshabilitado (la API da 422).
- **Imágenes:** hasta 5 por producto, con texto alternativo obligatorio; la primera es la portada y se reordenan con botones accesibles por teclado.
- **Precio:** la API acepta `≥ 0`, el front exige `> 0` (`PRICE_MIN_EXCLUSIVE`).
- **`products/new` va antes que `products/:slug`:** un producto titulado "New" tendría slug `new` y su ficha no sería accesible (caso límite conocido).

</details>

<details>
<summary><b>🤖 Asistente IA</b></summary>

<br/>

Todo va a `environment.apiUrl` como el resto (`/ai/...`): el **gateway** decide que es para el servicio de IA. El front no conoce ningún puerto más ni ninguna key.

- **Asistente de compra** (`features/assistant/`): botón flotante en la tienda (`main-layout`) que abre un panel (a pantalla completa en móvil). Sin sesión invita a iniciarla.
  - El **historial vive en el `AssistantStore`** (no se guarda en el navegador); se mandan los **últimos 10 mensajes**, de 1000 caracteres como mucho. Se vacía al cerrar sesión (`onSessionEnd`).
  - La respuesta del modelo se pinta como **texto** (interpolación, nunca `innerHTML`). Las **tarjetas** salen de `products`, que son datos de la API, y «Ver todos en la tienda» abre `/shop` con los filtros de `shopQuery`.
  - Un mensaje nuevo, «Nueva conversación» o cerrar sesión **abortan** la petición en curso (`AbortController`).
- **Asistente de anuncio** (formulario de publicar y editar): «Sugerir descripción» pide `/ai/listings/draft` con el título, la categoría y el estado. Rellena el textarea **sin guardar**; si ya había texto, no lo pisa: enseña la sugerencia y deja elegir entre sustituirlo o descartarla. También muestra «Productos parecidos se venden entre X € y Y €» si hay rango.
- **Peticiones de IA:** timeout propio (`aiRequestTimeoutMs`, 35 s; el resto usa `requestTimeoutMs`, 10 s), sin loader global y sin modal: el error se pinta **junto a donde se pidió**.

</details>

<details>
<summary><b>⭐ Ventas, valoraciones y preguntas</b></summary>

<br/>

- **Las reglas, en la API:** cada venta y cada pregunta traen `can` (confirmar, cancelar, valorar, responder, ocultar…). El front pinta los botones con eso y no repite las reglas.
- **Sistema ciego:** Mi actividad enseña tu valoración siempre y la del otro solo cuando ya es pública; mientras, «X ya te ha valorado: valora tú para ver las dos». Después de valorar se **recarga** la lista: si el otro ya había valorado, ahora salen las dos (lo decide la API).
- **Estrellas accesibles:** las que se eligen son radios de verdad (teclado y lector de pantalla sin código extra); las que se muestran son dos capas recortadas al porcentaje (medias estrellas) con `aria-label` «4,5 de 5 estrellas».
- **`<dialog>` nativo** para valorar: encierra el foco, Escape lo cierra y el fondo no se toca.
- **La cuenta atrás** («Quedan 41 h») lee una *signal* `now` que se actualiza cada minuto.
- **Las ayudas de IA nunca publican solas:** el resumen de valoraciones avisa de que es de la IA y, si falla, no aparece; la respuesta sugerida rellena el campo sin pisar lo que ya habías escrito.
- **El aviso del menú** (`core/activity/pending.store.ts`) suma compras por confirmar, valoraciones por hacer, preguntas sin responder, ofertas por contestar o pagar y pedidos sin pagar; se pide al entrar y se refresca después de cada acción.

</details>

<details>
<summary><b>🛒 Carrito, compra y ofertas</b></summary>

<br/>

- **UX y UI separados:** `CartService` y `CartStore` (signals) hacen la lógica; el botón de la ficha (*details*), el contador del navbar (*layout*) y `/cart` (*pageCart*) solo pintan.
- **El front no calcula nada:** cada respuesta es el carrito entero recalculado por la API (disponibilidad, precio de ahora, totales por vendedor).
- **Pieza única:** cada anuncio es un objeto; donde un carrito normal pondría un selector de cantidad sale «Pieza única» (el selector aparece solo si la API dice que hay más de 1).
- **Lo no disponible, en gris y con texto:** foto en escala de grises, título tachado y un badge con el motivo (el color nunca va solo). Para eso, «Ver N anuncios parecidos» cuenta alternativas con `/shop/products`: en segunda mano no hay stock, hay anuncios parecidos.
- **Quitar es optimista** (desaparece al momento y vuelve si falla) y el carrito se pide una sola vez aunque lo pidan el navbar y la página a la vez.
- **El navbar no depende del carrito:** tiene un hueco `ng-content` y es el layout quien pone ahí el botón.
- **Ofertas:** los botones salen de `can` (la API decide), cada acción pide confirmación y explica su consecuencia, y la vista por defecto de Ofertas se fija al entrar (si no, al contestar la última saltaría de Recibidas a Enviadas). El diálogo es un Reactive Form con mínimo (la mitad) y máximo (el precio) y atajos −5/−10/−20 %.
- **Pagar:** `CheckoutStore` crea el pedido con una `Idempotency-Key` por intento (reintentar tras un corte no duplica) y navega a `/checkout/:orderId`. Stripe.js se carga **solo en esa página** (`import()` + `loadStripe`); `confirmPayment` con `redirect: 'if_required'` y después la API confirma con Stripe. El estado sale siempre de la API: recargar no pierde nada.
- **Flujo de la compra** (la API decide cada paso; el front solo lo enseña):

  ```mermaid
  sequenceDiagram
      participant U as Comprador
      participant F as Front
      participant API
      participant S as Stripe
      U->>F: Comprar ya · Pagar (carrito) · Pagar la oferta
      F->>API: POST /checkout (Idempotency-Key)
      API-->>F: pedido pending_payment (artículos apartados)
      F->>F: /checkout/:orderId (cuenta atrás)
      F->>API: POST /payments/:id/intent
      API-->>F: clientSecret
      F->>S: confirmPayment (Payment Element)
      F->>API: POST /payments/:id/confirm
      API->>S: ¿cobrado?
      API-->>F: paid → comprobante /orders/:id
  ```

  Si algo cambia por el camino (otro se lo lleva, caduca, el banco lo rechaza), la API responde con el estado real y la página lo enseña: reintentar, volver al carrito o ver el comprobante.
- **Borrar o desactivar con algo pendiente:** si un anuncio, una variante o un usuario tiene un pedido por pagar o una oferta aceptada, la API responde 409 con el motivo; el interruptor optimista vuelve a su sitio y el aviso lo explica.
- **Los errores de compra van junto al botón** («lo acaba de comprar otra persona…»), sin modal, y el carrito se recarga para enseñar cómo queda.

</details>

<details>
<summary><b>⚡ Rendimiento y UX</b></summary>

<br/>

- Todo **standalone** y **`OnPush`**; rutas lazy con precarga, galería en `@defer`, SweetAlert2 bajo demanda y `NgOptimizedImage` con hueco reservado.
- **View Transitions:** se omite la inicial y se capturan los rechazos (con la pestaña oculta el navegador aborta la transición y, sin ese `catch`, la vista se quedaba en blanco).
- **Sin parpadeo de sesión:** mientras se restaura, el menú de usuario muestra un círculo gris en lugar de "Iniciar sesión".
- **Accesibilidad:** labels, `aria-*`, foco al primer error, `aria-live` en los avisos, menús con Escape y clic fuera.

</details>

---

## ⚙️ Variables de entorno

Angular no lee `.env`: la configuración vive en `src/environments/`.

| Fichero | Cuándo se usa | `apiUrl` |
| --- | --- | --- |
| `environment.ts` | `npm run build` (producción) | `/api` (mismo dominio, detrás de un proxy) |
| `environment.development.ts` | `npm start` y `ng build --configuration development` | `http://localhost:4000/api` (el gateway) |

Ambos exponen `production` (logs técnicos solo en desarrollo), `apiUrl` (cámbialo si el gateway va en otro host o puerto), `requestTimeoutMs` (10 000 ms; pasado ese tiempo se muestra "El servidor está tardando demasiado…") y `aiRequestTimeoutMs` (35 000 ms, para el asistente).

---

<div align="center">

Hecho con ☕ y Angular para **2º DAW** · [README general](../README.md) · [API](../secondhand-api/README.md) · [IA](../secondhand-ai/README.md) · [Gateway](../secondhand-gateway/README.md)

</div>
