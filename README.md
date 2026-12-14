<div align="center">

<img src="secondhand-front/src/assets/logo.svg" alt="Revishop" width="88" height="88" />

# Revishop

**Marketplace de segunda mano donde cualquiera compra y vende, y cada objeto encuentra una segunda vida.**

Tienda pública, compra con pago real en modo de prueba (Stripe), ofertas al estilo Wallapop, valoraciones ciegas,
asistente de compra con IA y panel de administración, sobre una arquitectura de microservicios con API Gateway.

![Node.js](https://img.shields.io/badge/Node.js-22.15+-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-000000?style=flat-square&logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-replica_set-47A248?style=flat-square&logo=mongodb&logoColor=white)
![Mongoose](https://img.shields.io/badge/Mongoose-8-880000?style=flat-square&logo=mongoose&logoColor=white)
![Zod](https://img.shields.io/badge/Zod-4-3E67B1?style=flat-square&logo=zod&logoColor=white)
![Angular](https://img.shields.io/badge/Angular-18-DD0031?style=flat-square&logo=angular&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Stripe](https://img.shields.io/badge/Stripe-modo_de_prueba-635BFF?style=flat-square&logo=stripe&logoColor=white)
![OpenAPI](https://img.shields.io/badge/OpenAPI-Swagger-85EA2D?style=flat-square&logo=swagger&logoColor=black)

[Capturas](#-capturas) · [Funcionalidades](#-funcionalidades) · [Arquitectura](#️-arquitectura) · [La compra](#-cómo-funciona-una-compra) · [Puesta en marcha](#-puesta-en-marcha) · [Demo](#-usuarios-de-prueba-y-guion-de-demo) · [API](#-api) · [Decisiones](#-decisiones-de-diseño) · [Hoja de ruta](#️-hoja-de-ruta)

</div>

---

## 📸 Capturas

<table>
<tr>
<td width="50%"><img src=".github/assets/home.png" alt="Home con carruseles de categorías y anuncios" /><br/><sub><b>Home</b> · categorías, vendedores y ubicaciones que llevan a la tienda ya filtrada</sub></td>
<td width="50%"><img src=".github/assets/shop.png" alt="Tienda con filtros, búsqueda y paginación" /><br/><sub><b>Tienda</b> · búsqueda, filtros combinables, orden y paginación en el servidor</sub></td>
</tr>
<tr>
<td><img src=".github/assets/product.png" alt="Ficha de un anuncio con Comprar ya, Hacer oferta y Añadir al carrito" /><br/><sub><b>Ficha</b> · variantes, Comprar ya, Hacer oferta y preguntas públicas</sub></td>
<td><img src=".github/assets/activity.png" alt="Mi actividad con un pago pendiente y su cuenta atrás" /><br/><sub><b>Mi actividad</b> · compras, ventas y ofertas, con el pago pendiente y su cuenta atrás</sub></td>
</tr>
<tr>
<td><img src=".github/assets/admin-dashboard.png" alt="Resumen del panel de administración" /><br/><sub><b>Panel · Resumen</b> · ventas del mes, pendientes, caducados e inventario</sub></td>
<td><img src=".github/assets/admin-orders.png" alt="Listado de pedidos del panel de administración" /><br/><sub><b>Panel · Pedidos</b> · filtros por estado, detalle con su pago y reembolsos</sub></td>
</tr>
</table>

---

## ✨ Funcionalidades

<table>
<tr>
<td width="33%" valign="top">

#### 🛍️ Tienda
- **Home** y **Shop** con búsqueda, filtros múltiples, orden y paginación en el servidor, todo reflejado en la URL.
- **Ficha** con galería, estado de conservación y **variantes** (talla, capacidad…) con su precio.
- **Perfil público del vendedor**: nota media, reparto de estrellas y resumen de opiniones generado por IA.
- **Preguntas públicas** en cada anuncio.
- **Asistente de compra con IA** que busca en el catálogo real y responde con tarjetas de productos.

</td>
<td width="33%" valign="top">

#### 💳 Compra y venta
- **Comprar ya**, **pagar el carrito** u **ofertar** otro precio.
- **Pago con tarjeta con Stripe** (modo de prueba): el artículo queda apartado 15 min mientras pagas.
- **Ofertas**: el vendedor tiene 3 días para responder; si acepta, el artículo se reserva 24 h a ese precio.
- **Carrito** agrupado por vendedor, con bajadas de precio y artículos ya vendidos.
- **Ventas confirmadas** por el comprador y **valoraciones ciegas** en las dos direcciones.
- **Asistente de anuncio** con IA: descripción y rango de precio sugeridos.

</td>
<td width="33%" valign="top">

#### 🛡️ Administración
- **Resumen** con métricas de ventas e inventario.
- **Productos**, **categorías** (en árbol) y **usuarios** con pestañas Activos · Inactivos · Papelera.
- **Pedidos y pagos**: filtros, detalle con su PaymentIntent y **reembolso** idempotente.
- **Moderación** de denuncias de valoraciones y preguntas.
- Cambios **optimistas** que se deshacen solos si la API los rechaza.

</td>
</tr>
</table>

**Lo que hay debajo:**

| | |
|---|---|
| 🔒 **Sesión segura** | Access token de 15 min y refresh token rotatorio, ambos en cookies `httpOnly` `SameSite=Strict`. Reutilizar un refresh robado revoca la sesión entera |
| ⚛️ **Compra sin carreras** | Transacciones de MongoDB con reintentos (backoff exponencial), retenciones atómicas e `Idempotency-Key`: diez compras simultáneas del mismo artículo dan **un pedido y nueve 409** |
| 🔁 **Pago confirmado por el servidor** | La API pregunta el estado a Stripe por `confirm` y por el **webhook firmado**, sin cobrar ni vender dos veces. Si el pago llega tarde y el artículo ya se vendió, se **reembolsa solo** |
| ⏳ **Caducidad automática** | Pedidos sin pagar, ofertas sin respuesta e intents abiertos caducan solos y liberan el artículo |
| 🔗 **Integridad referencial** | Sin claves foráneas en MongoDB, la garantizan los *services*: no se borra nada con un pago en curso, y lo pagado conserva una copia del anuncio |
| 🧠 **IA aislada** | El servicio de IA no tiene acceso a la base de datos: solo lee la API pública. Si cae, la tienda sigue funcionando |
| 📖 **API documentada** | Todos los endpoints en Swagger, con un formato de error común y validación con Zod antes del controlador |
| ♿ **Accesible y responsive** | Contraste AA, uso completo con teclado y lector de pantalla, desde 375 px sin scroll horizontal |

---

## 🏗️ Arquitectura

Cuatro aplicaciones independientes. El navegador **solo conoce el gateway**; detrás, la API de la tienda y el servicio
de IA son microservicios separados.

```mermaid
flowchart LR
    B["🅰️ secondhand-front<br/>Angular 18 · :4200"] -- "HTTP · JSON · cookies httpOnly" --> G["🚪 secondhand-gateway<br/>:4000 · CORS · helmet"]
    G -- "/api/ai/**" --> AI["🤖 secondhand-ai<br/>:3001 · agente + tools"]
    G -- "resto de /api/**" --> API["🔌 secondhand-api<br/>:3000"]
    AI -- "/auth/me · /shop/*" --> API
    AI -- "API compatible con OpenAI" --> LLM["☁️ Groq · OpenRouter · xAI"]
    API --> DB[("MongoDB<br/>replica set")]
    API -- "PaymentIntents" --> S["💳 Stripe"]
    S -. "webhook firmado" .-> API
```

| Aplicación | Puerto | Responsabilidad | Documentación |
|---|:-:|---|---|
| 🅰️ **secondhand-front** | 4200 | SPA con la tienda, el área del cliente y el panel de administración | [README](secondhand-front/README.md) |
| 🚪 **secondhand-gateway** | 4000 | Punto de entrada único: reparto por prefijo, CORS centralizado, `502`/`504` si un servicio no responde | [README](secondhand-gateway/README.md) |
| 🔌 **secondhand-api** | 3000 | Toda la lógica de negocio y **la única con base de datos**: catálogo, cuentas, carrito, ofertas, pedidos, pagos, ventas y valoraciones | [README](secondhand-api/README.md) |
| 🤖 **secondhand-ai** | 3001 | Asistentes de compra y de anuncio, resumen de valoraciones y respuesta sugerida a preguntas, **sin base de datos** | [README](secondhand-ai/README.md) |

**Capas de cada proyecto:**

| Proyecto | Flujo de una petición | Regla |
|---|---|---|
| **API** | `routes → validate (Zod) → controllers → services → repositories → models` | Las reglas de negocio solo viven en los *services*; solo los *repositories* tocan Mongo |
| **Front** | `componente → store (Signals) → service → ApiService → interceptores` | Ningún componente usa `HttpClient`; RxJS solo en los interceptores |
| **IA** | `routes → requireSession → rate limit → validate → services → llm / tools → API` | Las tarjetas de producto salen de datos de la API, nunca del modelo |
| **Gateway** | `helmet → cors → proxy IA → proxy API → 404` | Sin *body parser* ni lógica de negocio |

<details>
<summary><b>📁 Estructura del repositorio</b></summary>

```text
.
├── secondhand-api/        API REST (Express + Mongoose)
│   └── src/
│       ├── routes/        endpoints + documentación OpenAPI
│       ├── validators/    esquemas Zod
│       ├── controllers/   petición → respuesta
│       ├── services/      reglas de negocio, permisos e integridad
│       ├── repositories/  acceso a MongoDB
│       ├── models/        esquemas y plugins (soft delete, slug)
│       └── seed.js        datos de demostración
├── secondhand-front/      SPA Angular 18 (standalone, Signals, Tailwind)
│   └── src/app/
│       ├── core/          sesión, interceptores, store genérico
│       ├── shared/        componentes reutilizables
│       └── features/      shop, cart, checkout, offers, sales, reviews, admin…
├── secondhand-ai/         servicio de IA (agente con herramientas, sin BD)
├── secondhand-gateway/    API Gateway
└── scripts/               dev, seed, check y replica set (solo Node)
```

</details>

---

## 💳 Cómo funciona una compra

```mermaid
sequenceDiagram
    autonumber
    actor C as Comprador
    participant F as Front
    participant A as API
    participant DB as MongoDB
    participant S as Stripe

    C->>F: Comprar ya / Pagar carrito / Pagar oferta
    F->>A: POST /checkout (Idempotency-Key)
    A->>DB: transacción: pedido + retención de 15 min
    A-->>F: 201 pedido pending_payment
    F->>A: POST /payments/:orderId/intent
    A->>S: crea o reutiliza el PaymentIntent
    A-->>F: client_secret
    C->>S: paga en el Payment Element
    F->>A: POST /payments/:orderId/confirm
    A->>S: consulta el estado real
    A->>DB: transacción: pagado + venta por artículo
    S--)A: webhook firmado (por si el navegador se cerró)
    A-->>F: pedido pagado y comprobante
```

| Garantía | Cómo se consigue |
|---|---|
| Nadie compra dos veces el mismo artículo | Retención atómica dentro de una **transacción**; quien llega tarde recibe `409` con el artículo que falló |
| Un doble clic no crea dos pedidos | `Idempotency-Key` obligatoria en el checkout; un único PaymentIntent por pedido |
| Un pago no se cuenta dos veces | Confirmación idempotente: `confirm` y el webhook pueden llegar a la vez y solo se registra una venta |
| El precio no se manipula | El importe sale siempre de la base de datos, nunca del navegador ni de Stripe |
| Los errores transitorios no rompen la compra | Hasta 3 reintentos de la transacción con backoff exponencial |
| Un pago tardío no vende lo ya vendido | Si la retención caducó y el artículo tiene otro dueño, el pago se **reembolsa** automáticamente |

---

## 🚀 Puesta en marcha

### Requisitos

- **Node.js** 22.15+ o 24+.
- **MongoDB** como **replica set** (local de un nodo o Atlas): las transacciones del pago lo necesitan. Sin él, todo funciona salvo el checkout, que responde `503`.
- Opcional: claves de **modo de prueba** de [Stripe](https://dashboard.stripe.com/test/apikeys) y una key de un proveedor de IA compatible con OpenAI (Groq tiene plan gratuito; también hay `AI_PROVIDER=fake`).

### Instalación

```bash
# 1 · Variables de entorno
cp secondhand-api/.env.example secondhand-api/.env   # MONGODB_URI, JWT_SECRET, SEED_DEFAULT_PASSWORD y Stripe
cp secondhand-ai/.env.example  secondhand-ai/.env    # AI_PROVIDER, la key y AI_MODEL
# el gateway funciona sin .env: sus valores por defecto son los de desarrollo

# 2 · MongoDB como replica set (una sola vez; antes, activa la replicación en mongod.cfg)
npm run mongo:replset

# 3 · Datos de demostración (pide confirmación: vacía la base)
npm run seed

# 4 · Todo a la vez, en una terminal
npm run dev             # API :3000 · IA :3001 · gateway :4000 · front :4200
```

> [!NOTE]
> Cómo activar la replicación en Windows, y cómo obtener las claves de Stripe y el secreto del webhook con
> `stripe listen`, está explicado paso a paso en el README de la API:
> [replica set](secondhand-api/README.md#-transacciones-mongodb-como-replica-set) ·
> [claves de Stripe](secondhand-api/README.md#-claves-de-prueba-de-stripe). Sin claves de Stripe la tienda funciona
> igual y la página de pago indica que los pagos no están activados.

| Comando (en la raíz) | Qué hace |
|---|---|
| `npm run dev` | Comprueba Node, MongoDB, los `.env` y los puertos; instala lo que falte y arranca los cuatro servicios con su prefijo de log. Si uno cae, avisa y el resto sigue. **Ctrl+C** lo para todo |
| `npm run dev -- api front` | Solo los servicios indicados (`api`, `ia`, `gateway`, `front`) |
| `npm run seed` | Carga los datos de demostración tras confirmarlo (`-- --yes` para no preguntar) |
| `npm run mongo:replset` | Inicializa el replica set `rs0` si hace falta; no toca ningún dato |
| `npm run check` | Antes de un commit: sintaxis de API, IA y gateway, aislamiento de la IA respecto a la base de datos y build de producción del front |
| `npm run install:all` | Instala las dependencias de los cuatro proyectos |

| | Dirección |
|:-:|---|
| 🛍️ Tienda | http://localhost:4200 |
| 🛡️ Panel de administración | http://localhost:4200/admin |
| 🚪 API (a través del gateway) | http://localhost:4000/api |
| 📖 Swagger | http://localhost:4000/api/docs |

> [!TIP]
> Cada servicio valida su entorno con Zod al arrancar y dice exactamente qué variable falta. Referencia completa:
> [API](secondhand-api/README.md#️-variables-de-entorno) · [IA](secondhand-ai/README.md#-puesta-en-marcha) ·
> [Gateway](secondhand-gateway/README.md#-puesta-en-marcha) · [Front](secondhand-front/README.md#️-variables-de-entorno).

---

## 👥 Usuarios de prueba y guion de demo

El seed carga un escenario completo y coherente: 6 usuarios, 13 categorías, 20 anuncios activos, inactivos y en la
papelera (más 12 vendidos), 39 variantes con fotos, 17 ventas, 29 valoraciones, preguntas, una denuncia, un carrito,
**6 ofertas** (una en cada estado) y **6 pedidos** (pagados, pendiente, caducado y reembolsado, con identificadores de
Stripe simulados `pi_seed_…`). [Detalle del seed](secondhand-api/README.md#-seed).

Todos usan la contraseña definida en **`SEED_DEFAULT_PASSWORD`** (guardada con Argon2id).

| | Usuario | Email | Rol |
|:-:|---|---|---|
| 🛡️ | Admin Revishop | `admin@revishop.test` | admin |
| 🙋 | Lucía Martín | `lucia@revishop.test` | user |
| 🙋 | Juan Pérez | `juan@revishop.test` | user |
| 🙋 | Marta Gil | `marta@revishop.test` | user |
| 🙋 | Carlos Ruiz | `carlos@revishop.test` | user |
| ⛔ | Pablo Sanz | `pablo@revishop.test` | user · suspendido |

| Para ver… | Entra como | Qué encontrarás |
|---|---|---|
| ⭐ Ventas, valoraciones y ofertas | **Lucía** | Una compra por confirmar, una valoración pendiente (la otra parte ya valoró: sistema ciego), una pregunta sin responder y una oferta de 24 € por contestar |
| 🛒 Carrito y oferta aceptada | **Juan** | Una bajada de precio, un artículo ya vendido en gris y, en la ficha del sofá, «Reservado para ti · Pagar 128 €» |
| ⏳ Pago pendiente | **Carlos** | Un pedido por pagar con la cuenta atrás en marcha: si no se paga, caduca y la cámara vuelve a la venta |
| 🧾 Pedidos y reembolsos | **Admin** | El Resumen con las ventas del mes y **Pedidos** con uno en cada estado |

> [!TIP]
> Para pagar en modo de prueba usa la tarjeta `4242 4242 4242 4242`, cualquier fecha futura y cualquier CVC.
> En Swagger, *Try it out* en `POST /auth/login` guarda las cookies y el resto de llamadas ya van con sesión.

---

## 🗃️ Modelo de datos

```mermaid
erDiagram
    ROLE ||--o{ USER : tiene
    USER ||--|| PROFILE : "su perfil"
    USER ||--o{ PRODUCT : vende
    CATEGORY ||--o{ CATEGORY : subcategorias
    CATEGORY ||--o{ PRODUCT : agrupa
    PRODUCT ||--|{ PRODUCT_VARIANT : variantes
    PRODUCT ||--o{ IMAGE : fotos
    PRODUCT ||--o{ QUESTION : preguntas
    USER ||--|| CART : "su carrito"
    CART ||--o{ CART_ITEM : articulos
    USER ||--o{ OFFER : "hace / recibe"
    PRODUCT_VARIANT ||--o{ OFFER : "sobre"
    USER ||--o{ ORDER : compra
    ORDER ||--|{ ORDER_ITEM : articulos
    ORDER ||--|| PAYMENT : "se paga con"
    OFFER |o--o| ORDER : "al pagarla"
    ORDER_ITEM |o--o| SALE : "al cobrarse"
    PRODUCT_VARIANT ||--o{ SALE : "se vende en"
    SALE ||--o{ REVIEW : "una por parte"
    USER ||--o{ REPORT : denuncia
```

<details>
<summary><b>Colecciones y su papel</b></summary>

<br/>

| | |
|---|---|
| 👤 **`users` · `profiles`** | La cuenta (rol, email, contraseña, estado) y lo que la persona cuenta de sí misma (avatar, teléfono, ubicación, bio), **1 a 1** |
| 🏷️ **`categories`** | Árbol de dos niveles, con **borrador** y **atributos de variante** que heredan las subcategorías |
| 📦 **`products` · `product_variants`** | El anuncio y sus variantes. El `status` del producto (disponible · reservado · vendido) **se calcula** a partir de ellas |
| 🖼️ **`images`** | **Polimórficas** (`ownerType` + `ownerId`): avatar, icono de categoría o fotos de producto y variante |
| 🛒 **`carts` · `cart_items`** | Un carrito por usuario; se **recalcula al leerlo** (disponibilidad, precio actual y totales por vendedor) |
| 🏷️ **`offers`** | `pending` (3 días) → `accepted` (variante retenida 24 h) → `used` al pagarla; o `rejected` · `withdrawn` · `expired`, con su motivo |
| 🧾 **`orders` · `order_items`** | `pending_payment` (variantes retenidas 15 min) → `paid` · `expired` · `cancelled` · `refunded`. Cada línea guarda una **copia del anuncio** |
| 💳 **`payments`** | Un pago por pedido con su PaymentIntent (nunca datos de tarjeta); `idempotency_keys` guarda la respuesta de cada checkout |
| 🧾 **`sales`** | La venta, confirmada por el comprador, con una copia del anuncio para que la valoración tenga sentido aunque se borre |
| ⭐ **`reviews`** | Una por parte y venta, **ciegas** hasta que valoran los dos o pasan 72 h |
| 💬 **`questions` · `reports`** | Preguntas públicas con una respuesta del vendedor; denuncias polimórficas que modera el admin |
| 🚫 **`revoked_tokens` · sesiones** | Blacklist del logout con índice **TTL** y sesiones de refresh guardadas solo como hash |

Todas las colecciones usan un plugin de **soft delete** con borrado en cascada, restauración exacta y registro de quién
borró. Modelo completo en el [README de la API](secondhand-api/README.md#️-modelo-de-datos).

</details>

---

## 🔌 API

Base `http://localhost:4000/api` (gateway) · documentación interactiva en **`/api/docs`** · referencia completa en el
[README de la API](secondhand-api/README.md#️-endpoints).

**Acceso:** 🌐 público · 🔑 con sesión · 👤 su dueño o un admin · 🛡️ solo admin

| Recurso | Endpoints principales |
|---|---|
| 🔐 **Auth** | 🌐 `POST /auth/login` · `POST /auth/refresh` · 🔑 `GET /auth/me` · `POST /auth/logout` · `POST /auth/logout-all` |
| 👤 **Perfil** | 🔑 `GET` · `PATCH /profile/me` |
| 🛍️ **Tienda** | 🌐 `GET /shop/products` (filtros, búsqueda, orden y paginación) · `/shop/products/:slug` · `/shop/categories` · `/shop/sellers` · `/shop/locations` |
| 📦 **Productos y variantes** | 🔑 `POST /products` · 👤 `PATCH` · `DELETE /products/:id` · `PATCH /products/:id/active` · `/status` · 👤 `POST /products/:id/variants` · `PATCH` · `DELETE /variants/:id` · 🛡️ listados, papelera y restauración |
| 🏷️ **Categorías · Usuarios** | 🌐 `GET /categories` · `GET /sellers` · 🛡️ CRUD completo, papelera y `GET /roles` |
| 🛒 **Carrito** | 🔑 `GET` · `DELETE /cart` · `POST /cart/items` · `PATCH` · `DELETE /cart/items/:id` |
| 🏷️ **Ofertas** | 🔑 `POST /offers` · `GET /offers/mine` · 👤 `POST /offers/:id/accept` · `/reject` · `/withdraw` |
| 🧾 **Pedidos** | 🔑 `POST /checkout` (`Idempotency-Key`) · `GET /orders/mine` · 👤 `GET /orders/:id` · `POST /orders/:id/cancel` · 🛡️ `GET /orders` · `GET /orders/stats` · `POST /orders/:id/refund` |
| 💳 **Pagos** | 🌐 `GET /payments/config` · 👤 `POST /payments/:orderId/intent` · `/confirm` · 🌐 `POST /payments/webhook` (firmado por Stripe) |
| ⭐ **Ventas y valoraciones** | 🔑 `POST /sales` · `GET /sales/mine` · `POST /sales/:id/confirm` · `POST /sales/:id/review` · `POST /reviews/:id/reply` · 🌐 `GET /shop/sellers/:slug/reviews` |
| 💬 **Preguntas y moderación** | 🌐 `GET /shop/products/:slug/questions` · 🔑 `POST /products/:id/questions` · `POST /questions/:id/answer` · 🛡️ `GET /reports` · `PATCH /reports/:id` |
| 🤖 **IA** | 🔑 `POST /ai/chat` · `/ai/listings/draft` · `/ai/questions/:id/suggest-answer` · 🌐 `GET /ai/sellers/:slug/summary` |

<details>
<summary><b>🔐 Sesión y seguridad</b></summary>

<br/>

| | 🎫 Access | 🔄 Refresh |
|---|---|---|
| Cookie | `revishop_session` · `Path=/api` | `revishop_refresh` · `Path=/api/auth` |
| Formato | JWT HS256 | Valor aleatorio opaco; la API guarda **solo su hash** |
| Duración | **15 min** | **7 días** (máximo 30 por sesión) |

- El front renueva un minuto antes de que caduque el access; si una petición da `401`, renueva **una vez** (*single-flight*) y la repite. Las pestañas se sincronizan con `BroadcastChannel`.
- Un refresh **reutilizado** revoca toda la sesión (detección de robo).
- Cookies `SameSite=Strict` y `Secure` en producción, comprobación de `Origin` en las escrituras y CORS con `credentials` solo para el front.
- Cada petición comprueba firma, caducidad, blacklist, estado del usuario y cambio de contraseña. **El rol se lee de la base de datos**, no del token.
- Contraseñas con **Argon2id**; el mismo `401` para email inexistente o contraseña incorrecta.
- *Rate limit* en login, renovación, ventas, preguntas, denuncias y endpoints de IA (`429` con `Retry-After`).

</details>

<details>
<summary><b>📏 Reglas de negocio</b></summary>

<br/>

| Entidad | Reglas |
|---|---|
| 🏷️ **Categorías** | Nombre único (también frente a la papelera) · dos niveles · no se borra con productos o subcategorías (`409`) · un producto solo va a una categoría publicada y activa |
| 🙋 **Usuarios** | Email único · siempre queda un admin activo · no se borra con productos · suspender cierra sus ofertas y sesiones |
| 📦 **Productos** | Siempre con al menos una variante · uno inactivo solo lo ven su dueño y el admin |
| 🏷️ **Ofertas** | No en lo tuyo · entre la mitad del precio y el precio · una viva por comprador y variante · ofertar no bloquea, aceptar sí |
| 🧾 **Pedidos** | Retención de 15 min en una transacción (todo o nada) · el carrito se bloquea mientras se crea el pedido · `If-Match` evita pagar un carrito que ha cambiado (`412`) |
| 🔗 **Integridad** | No se borra ni desactiva un producto, variante o usuario con un pedido pendiente o una oferta aceptada (`409` con el motivo) · lo pagado se conserva con su copia |
| ⭐ **Valoraciones** | Solo las dos partes de una venta confirmada, una vez y en 72 h · comentario obligatorio con 1 o 2 ★ |

</details>

<details>
<summary><b>🚨 Formato de respuesta y códigos</b></summary>

<br/>

```jsonc
// ✅ éxito
{ "success": true, "data": { … } }

// ❌ error — `errors` aparece si va ligado a campos
{ "success": false, "message": "Los datos enviados no son válidos",
  "errors": [{ "field": "images.0.url", "message": "Cada imagen debe tener una URL http(s) válida" }] }
```

| Código | Cuándo |
|:-:|---|
| `401` | Sin sesión o con un token caducado, revocado o no válido |
| `403` | Sin permiso, cuenta que no puede entrar o escritura desde un origen no permitido |
| `404` | No existe o está en la papelera |
| `409` | Conflicto con otro registro o con su estado (artículo ya apartado, checkout en curso…) |
| `412` | El carrito cambió desde que se mostró (`If-Match`) |
| `422` | Datos no válidos (Zod, reglas de negocio o Mongoose) |
| `429` | Demasiadas peticiones seguidas |
| `503` | MongoDB no responde o no es un replica set (pagos) |

</details>

---

## 🧭 Decisiones de diseño

| Decisión | Por qué |
|---|---|
| **Comprar ya u ofertar**, sin reservas | Como en las apps de segunda mano: pagas el precio o propones otro y el vendedor decide. Ofertar no bloquea; aceptar sí, y caduca si no se paga |
| **Pieza única** en lugar de stock | Cada anuncio es un objeto. Cuando algo ya no está, el carrito propone anuncios parecidos |
| El pago lo **confirma la API**, no el navegador | El front solo avisa; la API consulta a Stripe y el webhook confirma aunque se cierre la pestaña |
| Pagar aparta **15 minutos** | Quien paga no se queda sin el artículo a mitad, y nadie bloquea anuncios llenando carritos |
| **No se borra lo que alguien está pagando** | Evita pedidos huérfanos; lo pagado conserva una copia del anuncio aunque se borre |
| Tokens en **cookies `httpOnly`**, no en `localStorage` | Un script inyectado no puede leerlos; `SameSite=Strict` y la comprobación de `Origin` cubren el CSRF |
| **Access corto + refresh rotatorio** | Un access robado vale 15 min; un refresh robado se detecta al usarse dos veces |
| **IA en un microservicio sin base de datos** | Un fallo o una manipulación del modelo no puede tocar los datos; si cae, la tienda sigue |
| **API Gateway** delante de todo | Una sola dirección para el navegador, CORS en un único sitio y servicios separables sin tocar el front |
| **Integridad en los services** | MongoDB no tiene claves foráneas: cada service vigila su entidad en cada petición |
| Se valoran **personas, no productos** | En segunda mano cada objeto es único; lo útil es saber si la otra parte es de fiar |
| Valoraciones **ciegas durante 72 h** | Nadie valora «en respuesta» a la otra parte y no hay represalias |
| **Argon2id** en lugar de bcrypt | Recomendación actual de OWASP; las contraseñas antiguas se migran al iniciar sesión |
| **Zod** para validar | Una misma regla la comparten el validador y el modelo |

---

## ✅ Calidad

- `npm run check` antes de cada commit: sintaxis de los tres servicios Node, comprobación de que la IA no importa nada de la base de datos y build de producción del front.
- Cada bloque se ha verificado con baterías de pruebas de integración contra una base de datos aparte: concurrencia (compras simultáneas, doble clic), idempotencia, caducidad, pagos tardíos, webhooks duplicados, reintento de transacciones con un fallo forzado en MongoDB e integridad referencial.
- Toda la API está documentada en OpenAPI y se puede probar desde Swagger con sesión real.

---

## 🗺️ Hoja de ruta

| | Bloque |
|:-:|---|
| ✅ | CRUD de productos, variantes, categorías y usuarios con soft delete, slug y papelera |
| ✅ | Panel de administración con store genérico y cambios optimistas |
| ✅ | Autenticación JWT con roles, sesión en cookies `httpOnly` y refresh token rotatorio |
| ✅ | Home y Shop con búsqueda, filtros e índices |
| ✅ | Servicio de IA y API Gateway |
| ✅ | Ventas, valoraciones ciegas, preguntas y moderación |
| ✅ | Carrito con disponibilidad y precio recalculados |
| ✅ | Comprar ya, ofertas y pago con Stripe: transacciones, idempotencia, webhook y caducidad |
| ✅ | Pedidos, pagos y reembolsos en el panel · integridad referencial y seed completo |
| 🔜 | Registro de usuarios |
| 🔜 | Mis anuncios y cambio de contraseña |
| 🔜 | Despliegue con Docker (imágenes de cada servicio y `docker compose`) |

---

<div align="center">

Proyecto de **2º DAW** · Desarrollo Web en Entorno Servidor

[API](secondhand-api/README.md) · [Frontend](secondhand-front/README.md) · [IA](secondhand-ai/README.md) · [Gateway](secondhand-gateway/README.md)

</div>
