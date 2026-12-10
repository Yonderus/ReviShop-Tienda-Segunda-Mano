import { CATEGORY_STATUS } from "../constants/category.constants.js";
import { PERMISSIONS, ROLE } from "../constants/role.constants.js";
import { DAY_MS } from "../constants/time.constants.js";
import { USER_STATUS } from "../constants/user.constants.js";

/*
 * Datos del seed (1/2): roles, usuarios, categorías y el catálogo de productos. La lógica que los inserta está en
 * `src/seed.js`.
 */

const daysAgo = (days) => new Date(Date.now() - days * DAY_MS);
/** Avatares de ejemplo (picsum). */
export const photo = (id, size = "800/600") => `https://picsum.photos/id/${id}/${size}`;
/** Foto de producto de Unsplash (licencia libre), recortada a 4:5 como las tarjetas. Cada anuncio tiene la suya. */
export const shot = (id) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=800&h=1000&q=75`;

export const ROLES = [
  { name: "Administrador", slug: ROLE.ADMIN, description: "Gestión completa de la plataforma", permissions: [...PERMISSIONS] },
  {
    name: "Moderador",
    slug: ROLE.MODERATOR,
    description: "Revisa, retira y restaura anuncios",
    permissions: ["products:read", "products:write", "products:delete", "products:restore"],
  },
  // Cualquier usuario compra y vende. Que solo toque sus propios anuncios se controlará con el JWT.
  {
    name: "Usuario",
    slug: ROLE.USER,
    description: "Compra y publica sus anuncios",
    permissions: ["products:read", "products:write", "products:delete"],
  },
];

export const USERS = [
  { key: "admin", name: "Admin Revishop", email: "admin@revishop.test", role: ROLE.ADMIN, location: "Valencia", avatar: 338 },
  { key: "lucia", name: "Lucía Martín", email: "lucia@revishop.test", role: ROLE.USER, location: "Valencia", avatar: 64, bio: "Vendo lo que ya no uso antes de que coja polvo." },
  { key: "juan", name: "Juan Pérez", email: "juan@revishop.test", role: ROLE.USER, location: "Madrid", avatar: 91, bio: "Electrónica y bicis revisadas." },
  { key: "marta", name: "Marta Gil", email: "marta@revishop.test", role: ROLE.USER, location: "Zaragoza", avatar: 1027 },
  { key: "carlos", name: "Carlos Ruiz", email: "carlos@revishop.test", role: ROLE.USER, location: "Bilbao", avatar: 1005 },
  // Suspendido: no puede vender ni sale en el select de vendedor.
  { key: "pablo", name: "Pablo Sanz", email: "pablo@revishop.test", role: ROLE.USER, location: "Sevilla", avatar: 1012, status: USER_STATUS.SUSPENDED },
];

export const CATEGORIES = [
  {
    name: "Electrónica",
    slug: "electronica",
    order: 1,
    attributes: [
      { key: "capacidad", label: "Capacidad", values: ["64 GB", "128 GB", "256 GB", "512 GB"] },
      { key: "color", label: "Color", values: ["Negro", "Blanco", "Plata", "Azul"] },
    ],
  },
  {
    name: "Ropa",
    slug: "ropa",
    order: 2,
    attributes: [
      { key: "talla", label: "Talla", values: ["XS", "S", "M", "L", "XL"] },
      { key: "color", label: "Color", values: ["Negro", "Blanco", "Azul", "Rojo", "Verde"] },
    ],
  },
  { name: "Hogar", slug: "hogar", order: 3 },
  { name: "Deportes", slug: "deportes", order: 4 },
  { name: "Vehículos", slug: "vehiculos", order: 5 },
  { name: "Libros", slug: "libros", order: 6 },
  { name: "Juguetes", slug: "juguetes", order: 7 },
  { name: "Otros", slug: "otros", order: 8 },
  // En borrador: se está preparando y aún no sale en la tienda ni admite productos.
  {
    name: "Instrumentos musicales",
    slug: "instrumentos-musicales",
    order: 9,
    status: CATEGORY_STATUS.DRAFT,
    attributes: [{ key: "tipo", label: "Tipo", values: ["Guitarra", "Teclado", "Batería", "Viento"] }],
  },
];

/** Las subcategorías sin `attributes` heredan los del padre. */
export const SUBCATEGORIES = [
  { name: "Móviles", slug: "moviles", parent: "electronica", order: 1 },
  {
    name: "Ordenadores",
    slug: "ordenadores",
    parent: "electronica",
    order: 2,
    attributes: [{ key: "memoria", label: "Memoria RAM", values: ["8 GB", "16 GB", "32 GB"] }],
  },
  { name: "Chaquetas", slug: "chaquetas", parent: "ropa", order: 1 },
  { name: "Pádel", slug: "padel", parent: "deportes", order: 1 },
];

export const PRODUCTS = [
  // Activos
  {
    title: "iPhone 13 Pro",
    images: [{ url: shot("1637496652486-99d500bcdd18"), alt: "iPhone 13 Pro azul sierra sobre una mesa" }],
    description: "Estado impecable, con caja original y cargador. Sin arañazos.",
    basePrice: 600,
    category: "moviles",
    seller: "juan",
    condition: "como_nuevo",
    location: "Madrid",
    variants: [
      { options: [{ key: "capacidad", value: "128 GB" }], price: 600 },
      { options: [{ key: "capacidad", value: "256 GB" }], price: 650 },
    ],
  },
  {
    title: "Chaqueta North Face Thermoball",
    images: [{ url: shot("1769689388217-c3c8fec7099d"), alt: "Chaqueta acolchada negra puesta" }],
    description: "Usada dos temporadas, sin roturas. Color negro.",
    basePrice: 85,
    category: "chaquetas",
    seller: "lucia",
    condition: "como_nuevo",
    location: "Valencia",
    variants: [
      { options: [{ key: "talla", value: "S" }, { key: "color", value: "Negro" }], price: 80, status: "vendido" },
      { options: [{ key: "talla", value: "M" }, { key: "color", value: "Negro" }], status: "reservado" },
      { options: [{ key: "talla", value: "L" }, { key: "color", value: "Negro" }] },
    ],
  },
  {
    title: "Bicicleta de montaña BTT 29 pulgadas",
    images: [{ url: shot("1780004189175-202169141544"), alt: "Bicicleta de montaña aparcada en un sendero" }],
    description: "Cuadro aluminio, 27 velocidades, frenos de disco hidráulicos.",
    basePrice: 320,
    category: "vehiculos",
    seller: "juan",
    condition: "bueno",
    location: "Madrid",
  },
  {
    title: "Mesa escritorio IKEA MALM",
    images: [{ url: shot("1760662939135-d13f04cc3a13"), alt: "Escritorio blanco con silla junto a la pared" }],
    description: "140x65cm, color roble, en perfecto estado. Desmontada.",
    basePrice: 45,
    category: "hogar",
    seller: "marta",
    condition: "bueno",
    location: "Zaragoza",
  },
  {
    title: "PlayStation 5 Digital Edition",
    images: [{ url: shot("1606144042614-b2417e99c4e3"), alt: "Consola blanca con su mando inalámbrico" }],
    description: "Con 2 mandos y 3 juegos digitales. Funciona perfectamente.",
    basePrice: 380,
    category: "electronica",
    seller: "juan",
    condition: "bueno",
    location: "Madrid",
  },
  {
    title: "Cámara analógica telemétrica años 60",
    images: [{ url: shot("1551264950-49fb963d1493"), alt: "Cámara de carrete negra y plateada" }],
    description: "Revisada y funcionando. Ideal para colección o para disparar carrete.",
    basePrice: 140,
    category: "electronica",
    seller: "lucia",
    condition: "bueno",
    location: "Valencia",
    status: "reservado",
  },
  {
    title: "MacBook Air 13 pulgadas",
    images: [
      { url: shot("1651241680016-cc9e407e7dc3"), alt: "MacBook Air plateado entreabierto" },
      { url: shot("1717865499857-ec35ce6e65fa"), alt: "MacBook Air cerrado sobre una mesa de madera" },
    ],
    description: "Batería al 82 %, teclado perfecto. Se entrega formateado.",
    basePrice: 420,
    category: "ordenadores",
    seller: "marta",
    condition: "aceptable",
    location: "Zaragoza",
    status: "vendido",
  },
  {
    title: "Raqueta de pádel Bullpadel Vertex",
    images: [{ url: shot("1657704358775-ed705c7388d2"), alt: "Raqueta de pádel y pelota en la pista" }],
    description: "Sin estrenar, con funda original.",
    basePrice: 95,
    category: "padel",
    seller: "lucia",
    condition: "nuevo",
    location: "Valencia",
  },
  {
    title: "Sudadera Adidas Originals",
    images: [{ url: shot("1636923611438-8fd1e53ed06c"), alt: "Sudadera con capucha azul marino" }],
    description: "Algodón grueso, lavada pocas veces. Sin bolitas ni manchas.",
    basePrice: 30,
    category: "ropa",
    seller: "lucia",
    condition: "como_nuevo",
    location: "Valencia",
    variants: [
      { options: [{ key: "talla", value: "S" }, { key: "color", value: "Azul" }] },
      { options: [{ key: "talla", value: "M" }, { key: "color", value: "Azul" }] },
      { options: [{ key: "talla", value: "L" }, { key: "color", value: "Verde" }], price: 25 },
    ],
  },
  {
    title: "Portátil Lenovo ThinkPad T14",
    images: [{ url: shot("1791136777723-684c840336f3"), alt: "Teclado de ThinkPad con el TrackPoint rojo" }],
    description: "Procesador i5, SSD de 512 GB. Batería que aguanta una jornada.",
    basePrice: 380,
    category: "ordenadores",
    seller: "juan",
    condition: "bueno",
    location: "Madrid",
    variants: [
      { options: [{ key: "memoria", value: "8 GB" }], price: 380 },
      { options: [{ key: "memoria", value: "16 GB" }], price: 430, status: "reservado" },
    ],
  },
  {
    title: "Samsung Galaxy S21",
    images: [{ url: shot("1772182092777-6b1bf0a362fe"), alt: "Móvil Samsung Galaxy con triple cámara" }],
    description: "Pantalla sin arañazos, siempre con funda. Libre de operador.",
    basePrice: 260,
    category: "moviles",
    seller: "carlos",
    condition: "bueno",
    location: "Bilbao",
    variants: [
      { options: [{ key: "capacidad", value: "128 GB" }, { key: "color", value: "Negro" }], price: 260 },
      { options: [{ key: "capacidad", value: "256 GB" }, { key: "color", value: "Plata" }], price: 300 },
    ],
  },
  {
    title: "Sofá de dos plazas gris",
    images: [{ url: shot("1698936061086-2bf99c7b9fc5"), alt: "Sofá gris con cojines" }],
    description: "Tela lavable, 160 cm de ancho. Hay que recogerlo en Bilbao.",
    basePrice: 150,
    category: "hogar",
    seller: "carlos",
    condition: "aceptable",
    location: "Bilbao",
  },
  {
    title: "Patines en línea Oxelo",
    images: [{ url: shot("1707126814193-3f1e29660228"), alt: "Patines en línea negros sobre el asfalto" }],
    description: "Talla 40, ruedas cambiadas hace un mes. Incluye protecciones.",
    basePrice: 40,
    category: "deportes",
    seller: "marta",
    condition: "bueno",
    location: "Zaragoza",
  },
  {
    title: "Trilogía El Señor de los Anillos",
    images: [{ url: shot("1767219077120-1aa6d2398717"), alt: "Lomo de El Señor de los Anillos con el emblema dorado" }],
    description: "Edición de bolsillo, los tres tomos. Lomos algo gastados.",
    basePrice: 22,
    category: "libros",
    seller: "carlos",
    condition: "aceptable",
    location: "Bilbao",
    status: "vendido",
  },
  // Inactivos
  {
    title: "Despertador vintage de cuerda",
    images: [{ url: shot("1673733003091-6dae0e6dafa5"), alt: "Despertador de dos campanas" }],
    description: "Funciona, pero el cristal tiene una marca. Pieza decorativa.",
    basePrice: 18,
    category: "hogar",
    seller: "marta",
    condition: "mejorable",
    location: "Zaragoza",
    isActive: false,
  },
  {
    title: "Taza de cerámica coleccionable",
    images: [{ url: shot("1782351094137-14cef7134c18"), alt: "Taza de cerámica hecha a mano sobre madera" }],
    description: "Edición ilustrada, nunca usada.",
    basePrice: 12,
    category: "hogar",
    seller: "lucia",
    condition: "nuevo",
    location: "Valencia",
    isActive: false,
  },
  {
    title: "LEGO Star Wars Halcón Milenario",
    images: [{ url: shot("1585366119957-e9730b6d0f60"), alt: "Minifiguras LEGO de Star Wars" }],
    description: "Completo, con instrucciones. Caja algo gastada.",
    basePrice: 110,
    category: "juguetes",
    seller: "juan",
    condition: "como_nuevo",
    location: "Madrid",
    status: "reservado",
    isActive: false,
  },
  // Papelera
  {
    title: "iPhone SE 64GB",
    images: [{ url: shot("1729860647892-c4f007dbc513"), alt: "iPhone sobre una mesa de madera" }],
    description: "Batería nueva. Retirado por el vendedor.",
    basePrice: 90,
    category: "moviles",
    seller: "juan",
    condition: "aceptable",
    location: "Madrid",
    deletedAt: daysAgo(2),
  },
  {
    title: "Pack de auriculares, reloj y cartera",
    images: [{ url: shot("1628911771814-5d61388efbf7"), alt: "Auriculares, reloj, móvil y accesorios sobre fondo oscuro" }],
    description: "Lote de accesorios en buen estado.",
    basePrice: 60,
    category: "otros",
    seller: "marta",
    condition: "bueno",
    location: "Zaragoza",
    status: "vendido",
    deletedAt: daysAgo(9),
  },
  {
    title: "Colección Harry Potter tapa dura",
    images: [{ url: shot("1600189261900-da2183219c28"), alt: "Libros de Harry Potter sobre una cama" }],
    description: "Los 7 libros, edición Salamandra.",
    basePrice: 70,
    category: "libros",
    seller: "lucia",
    condition: "como_nuevo",
    location: "Valencia",
    deletedAt: daysAgo(21),
  },
];
