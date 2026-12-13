<div align="center">

<img src="secondhand-front/src/assets/logo.svg" alt="Revishop" width="96" height="96" />

# ♻️ Revishop

### Marketplace de segunda mano: cualquier usuario compra y vende, y cada objeto encuentra una segunda vida.

Proyecto de **2º DAW** formado por una **API REST** (Express + MongoDB) y una **SPA** (Angular 18) con tienda pública, sesión con **access y refresh token** en cookies `httpOnly` y panel de administración.

![Node](https://img.shields.io/badge/Node.js-18+-339933?style=for-the-badge&logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-000000?style=for-the-badge&logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose_8-47A248?style=for-the-badge&logo=mongodb&logoColor=white)
![Zod](https://img.shields.io/badge/Zod-4-3E67B1?style=for-the-badge&logo=zod&logoColor=white)
<br/>
![Angular](https://img.shields.io/badge/Angular-18-DD0031?style=for-the-badge&logo=angular&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-3.4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![JWT](https://img.shields.io/badge/Sesión-JWT-000000?style=for-the-badge&logo=jsonwebtokens&logoColor=white)
![Swagger](https://img.shields.io/badge/Docs-Swagger-85EA2D?style=for-the-badge&logo=swagger&logoColor=black)

[Qué hace](#-qué-hace) · [Puesta en marcha](#-puesta-en-marcha) · [Arquitectura](#️-arquitectura) · [Modelo](#️-modelo-de-datos) · [API](#-api) · [Frontend](#️-frontend) · [Decisiones](#-decisiones-de-diseño) · [Hoja de ruta](#️-estado-y-hoja-de-ruta)

<table>
<tr>
<td align="center" width="25%"><a href="secondhand-front/README.md"><b>🅰️ secondhand-front</b></a><br/><sub>Angular 18 · Signals · Tailwind</sub><br/><sub>:4200</sub></td>
<td align="center" width="25%"><a href="secondhand-gateway/README.md"><b>🚪 secondhand-gateway</b></a><br/><sub>Express · http-proxy-middleware</sub><br/><sub>:4000</sub></td>
<td align="center" width="25%"><a href="secondhand-api/README.md"><b>🔌 secondhand-api</b></a><br/><sub>Express · Mongoose · Zod · JWT · Swagger</sub><br/><sub>:3000</sub></td>
<td align="center" width="25%"><a href="secondhand-ai/README.md"><b>🤖 secondhand-ai</b></a><br/><sub>Express · OpenAI SDK · Groq · sin BD</sub><br/><sub>:3001</sub></td>
</tr>
</table>

</div>

---

## ✨ Qué hace

<table>
<tr>
<td width="33%" valign="top">

### 🛍️ Tienda
- **Home** con carruseles de categorías, vendedores y ubicaciones que llevan a la tienda ya filtrada.
- **Shop** con búsqueda, varios filtros a la vez (y varios valores por filtro), orden y paginación **en el servidor**, todo guardado en la URL.
- **Ficha** (`/shop/:slug`) con galería, nivel de conservación y **variantes** (talla, capacidad…) con su precio y estado.
- **Asistente de compra con IA**: le cuentas qué buscas y busca en la tienda por ti, con tarjetas de productos reales.
- **Asistente de anuncio**: sugiere la descripción y el rango de precio de productos parecidos.
- **Preguntas públicas** en cada anuncio, con respuesta sugerida por la IA para el vendedor.
- **Perfil público** del vendedor: nota, barras de 5 a 1 ★, criterios y «Lo que dicen de…» (resumen de la IA).
- Errores del servidor **junto al campo** que los provoca.

</td>
<td width="33%" valign="top">

### 🔐 Tu cuenta
- **Iniciar y cerrar sesión** (los tokens quedan revocados).
- La sesión **se renueva sola** mientras la usas, sin volver a pedir la contraseña.
- **Cerrar sesión en todos tus dispositivos** desde Mi perfil.
- **Publicar, editar y retirar** tus anuncios, con hasta 5 fotos.
- **Mi perfil**: foto, teléfono, ubicación y bio.
- **Ventas**: registras a quién vendiste y el comprador lo confirma.
- **Valoraciones ciegas** en las dos direcciones (72 h): ninguna se ve hasta que valoráis los dos o se acaba el plazo.
- **Carrito** agrupado por vendedor: avisa de las bajadas de precio y enseña en gris lo que ya se vendió, con anuncios parecidos.
- **Comprar ya**, **hacer una oferta** o pagar el carrito: pago con tarjeta con **Stripe** (modo de prueba), con el artículo apartado mientras pagas y un **comprobante** del pedido.
- **Ofertas**: el vendedor tiene 3 días para aceptarla o rechazarla; si la acepta, el artículo queda reservado para ti 24 h a ese precio.
- **Mi actividad** con lo pendiente (y un aviso en el menú).
- Tus anuncios ocultos solo los ves tú.

</td>
<td width="33%" valign="top">

### 🛡️ Panel de admin
- **Resumen** con métricas reales del inventario.
- **Productos**, **categorías** (en árbol) y **usuarios** en pestañas Activos · Inactivos · Papelera.
- Cambios **optimistas** que vuelven atrás si la API falla.
- **Editor de variantes** con los atributos de la categoría.
- **Denuncias** de valoraciones y preguntas: ocultar o descartar.

</td>
</tr>
</table>

---

## 🚀 Puesta en marcha

> **Requisitos:** Node.js 22.15+ o 24+ (lo pide el gateway, `http-proxy-middleware` 4) y MongoDB en local **como replica set** (o una URI de Atlas, que ya lo es): pagar usa **transacciones**. Sin replica set todo funciona menos el pago, que responde `503`.
>
> **Pagos:** las claves de **modo de prueba** de Stripe (`sk_test_…`, `pk_test_…` y el `whsec_…` del webhook) van en `secondhand-api/.env`. Sin ellas la tienda funciona y la página de pago dice que los pagos no están activados.

```bash
# 1 · Configuración (una sola vez)
cp secondhand-api/.env.example secondhand-api/.env   # MONGODB_URI, JWT_SECRET y SEED_DEFAULT_PASSWORD
cp secondhand-ai/.env.example secondhand-ai/.env     # AI_PROVIDER, la key y AI_MODEL (o AI_PROVIDER=fake)
# el gateway funciona sin .env (sus valores por defecto ya son los de desarrollo)
npm run seed            # ⚠️ pide confirmación: vacía la base y carga los datos de prueba

# 2 · Todo a la vez, en una sola terminal (instala lo que falte la primera vez)
npm run dev             # API :3000 · IA :3001 · gateway :4000 · front :4200
```

Los comandos de la raíz son scripts propios (`scripts/*.mjs`) que **solo usan Node**: no hay que instalar nada en la raíz.

| Comando (en la raíz) | Qué hace |
|---|---|
| `npm run dev` | **Comprueba** Node, MongoDB, los `.env` y que los puertos estén libres (si algo impide arrancar, no arranca nada y dice cómo arreglarlo), instala las dependencias que falten y arranca **API, IA, gateway y front** con su prefijo (`[api]`, `[ia]`, `[gateway]`, `[front]`) y los errores en rojo. Cuando todos responden, muestra el resumen **«En marcha»** con las direcciones. **Ctrl+C lo para todo** |
| `npm run dev -- api ia` | Solo los que digas (`api`, `ia` o `ai`, `gateway` o `gw`, `front`) |
| `npm run seed` | El seed de la API, **después de confirmarlo** (`npm run seed -- --yes` sin preguntar). La URI se enseña sin usuario ni contraseña |
| `npm run check` | Antes de un commit: sintaxis de la API, la IA y el gateway, que la IA siga **sin acceso a la base de datos** y build de producción del front |
| `npm run install:all` | Instala las dependencias de los cuatro (`npm run dev` ya instala las que falten) |

> [!NOTE]
> Si un servicio se cae (p. ej. un error al guardar), `npm run dev` lo avisa en rojo con sus últimas líneas y **los demás siguen**: la tienda funciona aunque la IA esté caída. Al guardar el arreglo, `node --watch` lo reinicia solo.
>
> Para levantar una **segunda copia** en otros puertos sin parar la primera: `DEV_PORT_API`, `DEV_PORT_IA`, `DEV_PORT_GATEWAY` y `DEV_PORT_FRONT` (cada uno busca a los demás en su puerto y todos aceptan al front en el suyo).

| | URL |
|:-:|---|
| 🛍️ | **Tienda** · http://localhost:4200 |
| 🛡️ | **Panel** · http://localhost:4200/admin |
| 🚪 | **API Gateway** (lo único que usa el front) · http://localhost:4000/api |
| 📖 | **Swagger** · http://localhost:4000/api/docs (por el gateway) o http://localhost:3000/api/docs |

> [!TIP]
> El entorno se valida con Zod al arrancar: si falta algo obligatorio, la API no arranca y dice qué falta. Las variables de cada servicio están en su README: [API](secondhand-api/README.md#️-variables-de-entorno) · [IA](secondhand-ai/README.md#️-variables-de-entorno) · [Gateway](secondhand-gateway/README.md#️-variables-de-entorno).

### 👥 Usuarios de prueba

El seed crea **3 roles, 6 usuarios** con sus perfiles, **13 categorías** (una en borrador), **20 productos** (14 activos, 3 inactivos y 3 en la papelera) más **12 ya vendidos** (retirados), **39 variantes** y sus fotos. Para probar las valoraciones trae también **16 ventas** (una pendiente), **29 valoraciones**, **6 preguntas**, **1 denuncia** abierta, **1 carrito** (Juan), **6 ofertas** (una en cada estado) y **6 pedidos** (pagados, pendiente, caducado y reembolsado, con ids de Stripe inventados) ([detalle](secondhand-api/README.md#-seed)). Todos los usuarios usan la contraseña de **`SEED_DEFAULT_PASSWORD`** (guardada con Argon2id).

| | Usuario | Email | Rol |
|:-:|---|---|---|
| 🛡️ | Admin Revishop | `admin@revishop.test` | admin |
| 🙋 | Lucía Martín | `lucia@revishop.test` | user |
| 🙋 | Juan Pérez | `juan@revishop.test` | user |
| 🙋 | Marta Gil | `marta@revishop.test` | user |
| 🙋 | Carlos Ruiz | `carlos@revishop.test` | user |
| ⛔ | Pablo Sanz | `pablo@revishop.test` | user · **suspendido** (no puede entrar ni vender) |

**Cómo entrar:**
- 🌐 **En la web:** botón **Iniciar sesión** (`/login`). El admin llega al panel; el resto, a la tienda. **Cerrar sesión** está en el menú de tu foto.
- ⭐ **Para la demo:** entra como **Lucía**: tiene una compra por confirmar, una valoración por hacer (Carlos ya la valoró: sistema ciego), una pregunta sin responder y una **oferta por contestar** (Marta le ofrece 24 € por la sudadera). Su perfil público es `/sellers/lucia-martin`.
- 🛒 **El carrito:** entra como **Juan**: su carrito tiene una bajada de precio, algo ya vendido (en gris) y dos vendedoras; en la ficha del sofá sale «Reservado para ti · Pagar 128 €» (Carlos aceptó su oferta). Para pagar en modo de prueba: tarjeta `4242 4242 4242 4242`, cualquier fecha futura y cualquier CVC.
- 🧾 **Pedidos:** como **admin**, el Resumen enseña las ventas del mes y **Pedidos** tiene uno en cada estado (abre el reembolsado o el pagado con oferta). Como **Carlos**, tiene un pedido **por pagar** con la cuenta atrás corriendo: si no lo paga en unos minutos, caduca y la cámara vuelve a la venta.
- 📖 **En Swagger:** *Try it out* en `POST /auth/login` con el email y la contraseña. Las dos cookies se guardan y el resto de pruebas ya van con sesión (no hace falta **Authorize**); a los 15 min, `POST /auth/refresh` la renueva.

---

## 🏗️ Arquitectura

Cuatro procesos. El navegador **solo conoce el gateway**; detrás, la API de la tienda y el servicio de IA son microservicios independientes (si la IA se cae, la tienda sigue).

```mermaid
flowchart LR
    B["🅰️ secondhand-front<br/>Angular · :4200"] -- "HTTP · JSON · cookies httpOnly" --> G["🚪 secondhand-gateway<br/>:4000 · CORS"]
    G -- "/api/ai/**" --> AI["🤖 secondhand-ai<br/>:3001 · agente + tools"]
    G -- "resto de /api/**" --> API["🔌 secondhand-api<br/>:3000"]
    AI -- "GET /auth/me · /shop/* (HTTP directo)" --> API
    AI -- "API de OpenAI" --> LLM["☁️ Groq · OpenRouter · xAI"]
    API --> DB[("MongoDB")]
```

| Proceso | Puerto | Qué hace |
|---|:-:|---|
| 🅰️ **Front** | 4200 | La SPA. Todas sus peticiones van a `http://localhost:4000/api` |
| 🚪 **Gateway** | 4000 | Reparte por ruta (`/api/ai` primero), pone **CORS** en un solo sitio, protege las cabeceras de IP y responde `502`/`504` si un servicio no está |
| 🔌 **API** | 3000 | La tienda: auth, productos, categorías, usuarios, `/shop`, ventas, valoraciones, preguntas, denuncias, carrito, ofertas, pedidos y pagos (Stripe). **La única con base de datos** |
| 🤖 **IA** | 3001 | Asistente de compra (con herramientas de solo lectura) y de anuncio, resumen de valoraciones y respuesta sugerida a preguntas. **Sin base de datos**: comprueba la sesión con `/auth/me` y lee la tienda por `/shop/*` |

Dentro de la API y del front:

```mermaid
flowchart LR
    subgraph FRONT["🅰️ secondhand-front · Angular 18"]
        direction TB
        CMP[Componentes] --> ST["Stores (Signals)"]
        ST --> SV[Services]
        SV --> API["ApiService + interceptores<br/>(withCredentials, refresh, errores, carga)"]
    end
    subgraph BACK["🔌 secondhand-api · Express"]
        direction TB
        RT["routes + middlewares<br/>(auth, Zod)"] --> CT[controllers]
        CT --> SR["services<br/>(reglas, permisos, integridad)"]
        SR --> RP[repositories]
    end
    API -- "por el gateway" --> RT
    RP --> DB[("MongoDB")]
```

| Proyecto | Flujo | Claves |
|---|---|---|
| **API** | `routes → validate → controllers → services → repositories → models` | Las reglas de negocio solo viven en los **services**; solo los **repositories** tocan Mongo |
| **Front** | `componente → store → service → ApiService → interceptores` | Ningún componente usa `HttpClient`; RxJS solo en los interceptores, el resto con `async/await` |
| **IA** | `routes → requireSession → límite → validate → services → llm / tools → coreApi` | Bucle del agente sin frameworks; las tarjetas salen de datos de la API, no del modelo · [README](secondhand-ai/README.md) |
| **Gateway** | `helmet → cors → proxy IA → proxy API → 404` | Sin body parser ni lógica de negocio · [README](secondhand-gateway/README.md) |

**Reglas que sigue el código:** `constants/` no importa nada del proyecto, `utils/` solo importa `constants/` y los archivos de dominio se llaman `<entidad>.<capa>`.

---

## 🗃️ Modelo de datos

```mermaid
erDiagram
    ROLE ||--o{ USER : tiene
    USER ||--|| PROFILE : "su perfil"
    USER ||--o{ PRODUCT : vende
    USER ||--o{ REVOKED_TOKEN : "logout"
    CATEGORY ||--o{ CATEGORY : subcategorias
    CATEGORY ||--o{ PRODUCT : agrupa
    PRODUCT ||--|{ PRODUCT_VARIANT : variantes
    PRODUCT ||--o{ IMAGE : fotos
    PROFILE ||--o| IMAGE : avatar
    USER ||--o{ SALE : "vende / compra"
    PRODUCT_VARIANT ||--o{ SALE : "se vende en"
    SALE ||--o{ REVIEW : "hasta 2 (una por parte)"
    PRODUCT ||--o{ QUESTION : preguntas
    USER ||--o{ REPORT : denuncia
    REPORT }o--|| REVIEW : "o una pregunta"
    USER ||--|| CART : "su carrito"
    CART ||--o{ CART_ITEM : artículos
    USER ||--o{ OFFER : "hace / recibe"
    PRODUCT_VARIANT ||--o{ OFFER : "por"
    USER ||--o{ ORDER : compra
    ORDER ||--|{ ORDER_ITEM : artículos
    ORDER ||--|| PAYMENT : "se paga con"
    OFFER |o--o| ORDER : "al pagarla"
    ORDER_ITEM |o--o| SALE : "al cobrarse"
```

| | |
|---|---|
| 👤 **Cuenta y perfil** | `users` es la cuenta (rol, email, contraseña, estado); `profiles` es lo que la persona cuenta de sí misma (teléfono, ubicación, bio y avatar), **1 a 1** y siempre con su usuario |
| 🏷️ **Categorías** | Árbol de dos niveles, con **borrador** y **atributos de variante** que heredan las subcategorías |
| 📦 **Productos** | Su `status` (disponible · reservado · vendido) se **calcula** a partir de sus variantes |
| 🖼️ **Imágenes** | **Polimórficas** (`ownerType` + `ownerId`): avatar, icono de categoría o fotos de producto y variante |
| 🧾 **`sales`** | Quién vendió qué variante a quién. La registra el vendedor y la **confirma el comprador** (7 días; si no, caduca). Guarda una **foto** del anuncio (título, precio, imagen) para que la valoración siga teniendo sentido aunque se borre |
| ⭐ **`reviews`** | Una por parte y venta (vendedor ↔ comprador), con nota, criterios y comentario. **Ciegas**: `visibleAt` dice desde cuándo se ve; no se editan; el valorado puede responder una vez |
| 💬 **`questions`** | Preguntas públicas en un anuncio, con una sola respuesta del vendedor (`sellerId` copiado para buscar rápido las pendientes) |
| 🛡️ **`reports`** | Denuncias **polimórficas** (`targetType`: valoración o pregunta); el admin las descarta u oculta lo denunciado |
| 🛒 **`carts` · `cart_items`** | Un carrito por usuario (solo con sesión) y una fila por variante, con el precio de cuando se añadió. Se **recalcula al leerlo**: disponibilidad, precio de ahora y totales por vendedor |
| 🏷️ **`offers`** | Otro precio por **una** variante: `pending` (3 días) → `accepted` (la variante queda **retenida** para el comprador 24 h) → `used` al pagarla. Si no, `rejected` · `withdrawn` · `expired`, con el motivo (`closeReason`) |
| 🧾 **`orders` · `order_items`** | El pedido (`RV-2026-000001`): `pending_payment` (sus variantes retenidas 15 min) → `paid` (crea una **venta por artículo**) · `expired` · `cancelled` · `refunded`. Cada artículo guarda la foto del anuncio, su vendedor y su `saleId` |
| 💳 **`payments`** | Un pago por pedido con su **PaymentIntent** de Stripe (nunca datos de tarjeta) · `idempotency_keys` guarda la respuesta de cada `POST /checkout` para que repetirlo no cree otro pedido |
| 🚫 **`revoked_tokens`** | La blacklist del logout, con índice **TTL** que borra cada fila cuando el token habría caducado |
| 🗑️ **Soft delete** | Plugin de Mongoose en todas las colecciones: borrado **en cascada**, restauración **exacta** y `deletedBy` con quién lo borró |
| 🔗 **Integridad** | MongoDB no tiene claves foráneas, así que la garantizan **los services** (rol asignable, categoría que acepta productos, no borrar lo que tiene dependientes…) |

---

## 🔌 API

Base: `http://localhost:3000/api` · Documentación interactiva en **`/api/docs`**.

**Leyenda:** 🌐 público · 🔑 con sesión · 👤 su dueño o un admin · 🛡️ solo admin

| Recurso | Endpoints |
|---|---|
| 🔐 **Auth** | 🌐 `POST /auth/login` · 🔑 `GET /auth/me` · 🔑 `POST /auth/logout` |
| 👤 **Perfil** | 🔑 `GET /profile/me` · 🔑 `PATCH /profile/me` |
| 🛍️ **Tienda** | 🌐 `GET /shop/categories` · `/shop/sellers` · `/shop/locations` · `/shop/products` (filtros, búsqueda, orden y paginación) · `/shop/products/:slug` · `/shop/products/:slug/variants` |
| 📦 **Productos** | 🌐 `/slug/:slug` · 🔑 `POST` · 👤 `PATCH /:id` · `/:id/status` · `/:id/active` · `DELETE /:id` · 🛡️ `/actives` · `/inactives` · `/trash` · `/:id` · `PATCH /:id/restore` |
| 🎨 **Variantes** | 🌐 `GET /products/:id/variants` · 👤 `POST /products/:id/variants` · `PATCH` · `DELETE /variants/:id` |
| 🏷️ **Categorías** | 🌐 `GET /categories` · 🛡️ el resto del CRUD |
| 🙋 **Usuarios** | 🛡️ CRUD completo · 🛡️ `GET /roles` · 🌐 `GET /sellers` |
| 🧾 **Ventas** | 🔑 `POST /sales` · `GET /sales/mine` · `POST /sales/:id/confirm` · `/reject` · `/cancel` · `GET /me/pending` |
| ⭐ **Valoraciones** | 🔑 `POST /sales/:id/review` · `POST /reviews/:id/reply` · `/report` · 🌐 `GET /shop/sellers/:slug` · `/shop/sellers/:slug/reviews` · 🛡️ `PATCH /reviews/:id/hidden` |
| 💬 **Preguntas** | 🌐 `GET /shop/products/:slug/questions` · 🔑 `POST /products/:id/questions` · `/questions/:id/answer` · `/report` · `PATCH /questions/:id/hidden` · `DELETE /questions/:id` · `GET /questions/mine/unanswered` |
| 🛡️ **Moderación** | 🛡️ `GET /reports` · `PATCH /reports/:id` (descartar u ocultar) |
| 🛒 **Carrito** | 🔑 `GET` · `DELETE /cart` · `POST /cart/items` · `PATCH` · `DELETE /cart/items/:id` · `DELETE /cart/items?unavailable=true` |
| 🏷️ **Ofertas** | 🔑 `POST /offers` · `GET /offers/mine` · `GET /offers/:id` · 👤 `POST /offers/:id/accept` · `/reject` (el vendedor) · `/withdraw` (el comprador) |
| 🧾 **Pedidos** | 🔑 `POST /checkout` (con `Idempotency-Key`; del carrito, de unos artículos o de una oferta aceptada) · `GET /orders/mine` · 👤 `GET /orders/:id` · `POST /orders/:id/cancel` · 🛡️ `GET /orders` (filtros) · `GET /orders/stats` · `POST /orders/:id/refund` |
| 💳 **Pagos** | 🌐 `GET /payments/config` · 👤 `POST /payments/:orderId/intent` · `/confirm` · 🌐 `POST /payments/webhook` (firmado por Stripe) |
| 🤖 **IA** | 🔑 `POST /ai/chat` · `/ai/listings/draft` · `/ai/questions/:id/suggest-answer` · 🌐 `GET /ai/sellers/:slug/summary` (los atiende el [servicio de IA](secondhand-ai/README.md)) |

<details>
<summary><b>🔐 Cómo funciona la sesión</b></summary>

<br/>

Dos tokens, cada uno en su cookie `httpOnly` (JavaScript **no puede leerlas**):

| | 🎫 Access | 🔄 Refresh |
|---|---|---|
| Cookie | `revishop_session` · `Path=/api` | `revishop_refresh` · `Path=/api/auth` |
| Qué es | JWT HS256 | Valor aleatorio opaco; la API guarda **solo su hash** |
| Dura | **15 min** | **7 días** (máximo 30 por sesión) |
| Viaja | En cada petición a la API | Solo al renovar o cerrar sesión |

1. `POST /api/auth/login` pone las dos cookies y devuelve `{ user, accessExpiresAt }`.
2. Un minuto antes de que caduque el access, el front llama a `POST /api/auth/refresh`: el refresh se **rota** (sirve una sola vez) y llegan las dos cookies nuevas. Si aun así una petición da `401`, el front renueva y la repite **una vez**.
3. Si llega un refresh **ya usado**, alguien tiene una copia: la API **revoca toda la sesión** (detección de robo). Dos pestañas renovando a la vez no cuentan: hay un margen de 30 s que responde `409`.
4. `POST /api/auth/logout` revoca el access (blacklist) y la sesión del refresh y borra las dos cookies. `POST /api/auth/logout-all` cierra **todas** las sesiones del usuario.

```mermaid
sequenceDiagram
    participant F as Front
    participant G as Gateway :4000
    participant A as API :3000
    F->>G: GET /api/profile/me (access caducado)
    G->>A: reenvía
    A-->>F: 401
    F->>G: POST /api/auth/refresh (cookie del refresh)
    G->>A: reenvía
    A-->>F: 200 + las dos cookies nuevas
    F->>G: GET /api/profile/me (se repite una vez)
    A-->>F: 200
```

Las dos cookies son `SameSite=Strict` (defensa principal contra **CSRF**) y `Secure` en producción. Además, la API solo acepta escrituras (`POST`, `PATCH`, `DELETE`) cuyo `Origin` sea el front o la propia API (**403 "Origen no permitido"** si no), y el **gateway** solo admite por CORS los orígenes de `CORS_ORIGIN`, con `credentials`.

En cada petición se comprueban la firma, la caducidad, la blacklist, que el usuario siga activo y no suspendido, y que no se haya cambiado su contraseña después. **El rol se lee de la base de datos**, no del token.

- Email inexistente o contraseña mala → el **mismo** `401`, para no revelar qué emails existen.
- Cuenta inactiva, suspendida o eliminada → `403`.
- **10 fallos cada 15 min por IP y email, y 50 por IP** → `429` con `Retry-After`.
- Cambiar la contraseña, desactivar, suspender o borrar a un usuario **cierra todas sus sesiones** (access y refresh).
- **300 renovaciones cada 15 min por IP** como máximo → `429`.

</details>

<details>
<summary><b>📏 Reglas de negocio</b></summary>

<br/>

| Entidad | Reglas |
|---|---|
| 🏷️ **Categorías** | Nombre único (también frente a la papelera) · solo se cuelga de una principal · no se borra con productos o subcategorías (`409` con cuántos) · una subcategoría no se restaura si su padre sigue en la papelera · un producto solo va a una categoría **publicada y activa** |
| 🙋 **Usuarios** | Email único (si es de uno de la papelera, el `409` dice que lo restaures) · contraseña de 8 a 128 caracteres con **Argon2id**, nunca en una respuesta · el rol tiene que existir · **siempre queda un admin activo** · no se borra un usuario con productos |
| 📦 **Productos** | El vendedor es el de la sesión (el admin puede indicar otro) · uno **inactivo** solo lo ven su dueño y el admin · todo producto tiene al menos una variante |
| 🧾 **Ventas** | Solo el vendedor la registra, a un comprador activo (el mismo `422` si el email no existe o está suspendido) · **una venta viva por variante** (índice único parcial) · la variante pasa a vendida y, si la venta se rechaza, cancela o caduca, vuelve a como estaba · las caducadas se marcan al leer (sin cron) |
| ⭐ **Valoraciones** | Solo las dos partes de una venta **confirmada**, una vez cada una y en **72 h** · comentario obligatorio con 1 o 2 ★ · se publican las dos a la vez cuando valora el segundo (o al acabar el plazo) · el autor suspendido sale como «Usuario de Revishop» |
| 💬 **Preguntas** | No en tus anuncios · una sola respuesta, del vendedor · el autor la borra mientras no tenga respuesta · el vendedor puede ocultarla |
| 🛒 **Carrito** | Solo con sesión · no lo tuyo, ni lo vendido, reservado o retirado (422 con el motivo) · una fila por variante · **pieza única**: `quantity` ≤ unidades disponibles, hoy 1 · lo que deja de estar disponible se queda en gris y no suma |
| 🏷️ **Ofertas** | No en lo tuyo · entre la **mitad** del precio y el precio · una viva por comprador y variante · hacerla **no bloquea**: aceptarla sí (retiene la variante 24 h y rechaza las demás) · retirar el anuncio o la variante, o suspender una de las cuentas, las cierra con su motivo |
| 🧾 **Pedidos y pagos** | Pagar **retiene** los artículos 15 min en una **transacción** (todos o ninguno: si otro se te adelanta, `409` con cuál) · el carrito se **bloquea** mientras se crea el pedido (`409` si ya se está creando) y `If-Match` evita pagar un carrito que ha cambiado (`412`) · `Idempotency-Key` obligatoria · el pago lo **confirma la API con Stripe** (por `confirm` y por el webhook, sin cobrar ni vender dos veces) · los pedidos sin pagar caducan solos |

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
| `200` · `201` · `204` | Lectura o edición · creación · borrado |
| `401` | Sin cookie de sesión, o con un token caducado, revocado o no válido (el front renueva y repite) · refresh no válido o reutilizado · credenciales incorrectas |
| `403` | Sin permiso: no es admin o no es suyo · cuenta que no puede entrar · escritura desde un origen no permitido |
| `404` | No existe o está en la papelera |
| `409` | Choca con otro registro o con su estado · refresh renovado hace un instante por otra pestaña |
| `422` | Datos no válidos (Zod, reglas del service o Mongoose) |
| `429` | Demasiados intentos de login o de renovaciones · demasiadas ventas, preguntas o denuncias seguidas |
| `413` · `415` | Cuerpo de más de 100 KB · formato no soportado (charset o compresión) |
| `503` | MongoDB no responde (en vez de dejar la petición colgada) |

</details>

---

## 🅰️ Frontend

| | |
|---|---|
| ⚡ **Angular 18** | Standalone, **Signals**, `OnPush` en todo, Reactive Forms y lazy loading con code splitting |
| 🗄️ **Store genérico** | `EntityStore`: colecciones, detalle, escrituras y visibilidad optimista. Cada entidad hereda y solo añade lo suyo |
| 🔐 **Sesión** | Los tokens van en cookies `httpOnly` que el front **no ve ni guarda**. El `authInterceptor` pone `withCredentials` solo en las peticiones a la API |
| 🔄 **Renovación** | Temporizador que renueva un minuto antes de que caduque el access (solo con la pestaña visible) · `refreshInterceptor`: un `401` → **una** renovación compartida (*single-flight*) y un reintento · las pestañas se avisan por `BroadcastChannel` |
| 🚧 **Rutas protegidas** | `guestGuard` (`/login`), `authGuard` (`/profile`, publicar y editar) y `adminGuard` (`/admin/**` → `/forbidden` si no eres admin) |
| 👤 **Lo tuyo** | "Editar" y "Retirar" solo en tus anuncios (o en todos si eres admin); el select **Vendedor** solo lo ve el admin |
| 🚨 **Errores** | En español, junto al campo o en la pantalla con *Reintentar*. Un `401` que no se puede arreglar renovando cierra la sesión y te devuelve después a donde estabas |
| ⭐ **Valoraciones** | Las reglas las decide la API: cada venta y pregunta trae `can` y el front solo pinta los botones · estrellas que se eligen con radios (teclado y lector de pantalla) · `<dialog>` nativo para valorar · cuenta atrás con una *signal* `now` · `PendingStore` para el aviso del menú |
| 🛒 **Carrito** | `CartStore` con signals (single-flight, quitar optimista) y el carrito entero de la API en cada respuesta · botón de la ficha, contador del navbar (por un hueco `ng-content`, el navbar no depende de la feature) y `/cart` · lo no disponible en gris con el motivo y anuncios parecidos · «Pagar (n)» o «Comprar solo esto» por vendedor |
| 💳 **Compra** | En la ficha, **Comprar ya**, **Hacer oferta** (Reactive Form en un `<dialog>`) y Añadir al carrito · `CheckoutStore` y `OffersStore` con signals · `/checkout/:orderId` con el **Payment Element** de Stripe (cargado solo ahí), cuenta atrás del apartado y recarga sin perder nada (el estado sale de la API; volver de Stripe con `?payment_intent=` lo confirma solo) · comprobante `/orders/:id` con «Confirmar recepción» · Mi actividad con **Compras**, **Ventas** y **Ofertas** |
| 🎨 **UX** | Skeletons, estados vacíos y de error, View Transitions, sin scroll horizontal desde 375 px y accesibilidad (labels, `aria-*`, foco al primer error) |

---

## 🧭 Decisiones de diseño

| Decisión | Por qué |
|---|---|
| **Zod** en lugar de express-validator | Lo pide la pizarra; además, una misma regla (p. ej. la URL) la usan el validador y el modelo |
| **Todo el mundo vende** | Como Wallapop: no hay rol de vendedor; `/sellers` son los usuarios activos y no suspendidos |
| El vendedor es un **User** (no hay `hosts`) | En un marketplace de segunda mano quien vende es un usuario más |
| **Perfil separado** de la cuenta, pero sin CRUD propio | Lo personal (avatar, bio…) aparte del login, siempre con el mismo ciclo de vida que su usuario |
| **Argon2id** en lugar de bcrypt | Es la recomendación actual de OWASP; las contraseñas antiguas se migran al iniciar sesión |
| **Blacklist** para el logout | Un JWT no se puede "borrar": así el logout invalida el token de verdad |
| El token va en una **cookie `httpOnly`** (no en `localStorage`) | En `localStorage` cualquier script de la página podría copiarlo. Con `SameSite=Strict` y la comprobación de `Origin` se cubre el CSRF que traen las cookies |
| **Access corto + refresh rotatorio** | Un access robado vale 15 min; un refresh robado se detecta en cuanto se usa dos veces. El refresh se guarda **hasheado** (un volcado de la base de datos no sirve para entrar) y su cookie solo viaja a `/api/auth` |
| La **IA en un microservicio sin base de datos** | Un fallo o un engaño al modelo no puede tocar los datos: solo ve lo que da la API pública. Si el proveedor falla o se cae el servicio, la tienda sigue. Más en su [README](secondhand-ai/README.md) |
| **API Gateway** delante de todo | El navegador conoce una sola dirección y CORS vive en un solo sitio. Se separa un servicio nuevo sin tocar el front. Más en su [README](secondhand-gateway/README.md) |
| **Groq** como proveedor por defecto | Plan gratuito y API compatible con OpenAI: pasar a OpenRouter o xAI es cambiar el `.env` |
| **Integridad en los services**, no en scripts | Cada service vigila su entidad, en cada petición y no solo al migrar |
| **`isActive` y `deletedAt` independientes** | Ocultar un anuncio no es lo mismo que borrarlo |
| El **estado del producto se calcula** a partir de sus variantes | Un solo origen de verdad: disponible, reservado o vendido |
| Categorías con **borrador** además de `isActive` | Se puede preparar una categoría antes de que salga en la tienda |
| Borrar una categoría con productos da **409** | Borrar una categoría no debería hacer desaparecer anuncios de otros usuarios |
| **Siempre queda un admin activo** | Si no, nadie podría volver a entrar al panel |
| Se valoran **personas, no productos** | En segunda mano cada objeto es único: lo que sirve al siguiente comprador es saber si el vendedor es de fiar (y al vendedor, si el comprador lo es) |
| Solo valora quien **ha comprado de verdad** | La venta la registra el vendedor y la confirma el comprador: sin venta confirmada no hay valoración, y así no se puede inflar la nota |
| Valoraciones **ciegas, 72 h** | Como Airbnb, pero con un plazo corto: nadie valora «en respuesta» a la otra y no hay represalias. Sin editar después, por lo mismo |
| Comentario obligatorio con **1 o 2 ★** | Una nota baja sin explicación no ayuda a nadie y no se puede moderar |
| **Comprar ya u ofertar**, sin reservas | Como en las apps de segunda mano: o pagas el precio, o propones otro y el vendedor decide. Pedir una reserva sin pagar no compromete a nadie; una oferta aceptada sí, y caduca si no se paga |
| **No se borra lo que alguien está pagando** | Borrar o desactivar un producto, una variante o un usuario con un pedido pendiente de pago o una oferta aceptada da 409 con el motivo; lo ya pagado se conserva con su copia aunque el producto desaparezca |
| El pago lo **confirma la API**, no el navegador | El front solo dice «ya he pagado»: la API lo pregunta a Stripe (y el webhook lo confirma aunque cierres la pestaña). El precio y lo que se compra salen siempre de la base de datos |
| **Pieza única** en vez de stock | Cada anuncio es un objeto y una venta ocupa la variante entera; en vez de inventar un stock, el carrito enseña **anuncios parecidos** cuando algo ya no está |
| Ofertar **no bloquea**, aceptar sí · pagar aparta **15 min** | Así nadie «secuestra» anuncios llenando carritos u ofertando, puede haber varios interesados (el vendedor elige) y quien está pagando no se queda sin el artículo a mitad |
| La **IA resume, no puntúa** | La media y las barras salen de la base de datos; el modelo solo resume los comentarios, con caché, y si falla el perfil sale igual. La respuesta sugerida **nunca se publica sola** |
| Al cambiar las fotos, **primero se crean las nuevas** | Sin transacciones (necesitan *replica set*), es la forma de que un fallo no deje un producto sin fotos |

---

## 🗺️ Estado y hoja de ruta

| | Fase |
|:-:|---|
| ✅ | CRUD de productos, soft delete, slug, estados y relaciones |
| ✅ | Plugins de soft delete y slug en todos los modelos |
| ✅ | Errores por campo + Swagger |
| ✅ | Store genérico + panel con pestañas |
| ✅ | CRUD de variantes + editor en el panel |
| ✅ | CRUD de categorías + panel en árbol |
| ✅ | CRUD de usuarios + `GET /roles` + panel |
| ✅ | Seed con 20 productos + fotos sin pérdidas ni huérfanas |
| ✅ | Perfil separado del usuario (con avatar) + integridad referencial |
| ✅ | Base del login: Argon2, JWT, blacklist del logout e integridad en los services |
| ✅ | JWT en la API: login, `/me`, logout, `/profile/me`, roles (RBAC) y propiedad (ABAC) |
| ✅ | JWT en el front: login, sesión, guards, interceptor, menú de usuario y Mi perfil |
| ✅ | Sesión en cookie `httpOnly` (`SameSite=Strict`, comprobación de `Origin` y CORS con `credentials`) |
| ✅ | Home y Shop: módulo `/api/shop`, query dinámica, búsqueda en dos pasos, índices ESR, carruseles, filtros en la URL y peticiones cancelables |
| ✅ | Asistente IA (`secondhand-ai`): asistente de compra con herramientas y asistente de anuncios, sin acceso a la base de datos |
| ✅ | API Gateway en el puerto 4000 (CORS centralizado) y `npm run dev` para arrancarlo todo |
| ✅ | Access (15 min) + refresh token rotatorio con detección de reutilización, renovación automática en el front, sincronización entre pestañas y cierre en todos los dispositivos |
| ✅ | Ventas confirmadas por el comprador, valoraciones ciegas en las dos direcciones, perfil público del vendedor, preguntas en los anuncios y moderación de denuncias |
| ✅ | IA: resumen de las valoraciones del vendedor y respuesta sugerida a preguntas · seed con ventas, valoraciones y preguntas de ejemplo |
| ✅ | Carrito con sesión (disponibilidad y precio recalculados, totales por vendedor) · seed con carrito y ofertas de ejemplo |
| ✅ | Comprar ya, ofertas y pago con Stripe (modo de prueba): pedidos con artículos apartados, transacciones, idempotencia, webhook y comprobante |
| ✅ | Pedidos y pagos en el panel de admin: listado con filtros, detalle con sus ventas y su PaymentIntent, cifras del mes y **reembolso** idempotente |
| 🔜 | Mis anuncios, cambio de contraseña y registro |

---

<div align="center">

Hecho con ☕ para **2º DAW** · [API](secondhand-api/README.md) · [IA](secondhand-ai/README.md) · [Gateway](secondhand-gateway/README.md) · [Frontend](secondhand-front/README.md)

</div>
