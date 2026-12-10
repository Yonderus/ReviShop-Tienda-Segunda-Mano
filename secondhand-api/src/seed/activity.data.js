/*
 * Datos del seed (2/2): la actividad de ejemplo. La lógica que la inserta está en `src/seed.js` (`seedActivity`).
 */

/*
 * ---------- Actividad de ejemplo: ventas, valoraciones, preguntas y una denuncia ----------
 *
 * Para enseñar el perfil público con medias, barras y el resumen de la IA (que necesita al menos 3 comentarios), y
 * para probar en vivo lo que queda pendiente. Se inserta directamente (con fechas del pasado), como el resto del seed.
 *
 * Las ventas antiguas son de anuncios que ya se vendieron y se retiraron (SOLD_LISTINGS, en la papelera): así hay
 * historial sin marcar como vendido medio catálogo. La venta guarda su copia (snapshot), como las de verdad.
 */
export const SOLD_LISTINGS = [
  { key: "bolso", title: "Bolso de piel marrón", basePrice: 35, category: "otros", seller: "lucia", photo: "1598532163257-ae3c6b2524b6" },
  { key: "lampara", title: "Lámpara de mesa nórdica", basePrice: 25, category: "hogar", seller: "lucia", photo: "1517991104123-1d56a6e81ed9" },
  { key: "botas", title: "Botas de montaña talla 38", basePrice: 40, category: "ropa", seller: "lucia", photo: "1575987116913-e96e7d490b8a" },
  { key: "cocina", title: "Libro de cocina mediterránea", basePrice: 12, category: "libros", seller: "lucia", photo: "1542010589005-d1eacc3918f2" },
  { key: "estatica", title: "Bicicleta estática plegable", basePrice: 90, category: "deportes", seller: "lucia", photo: "1707985287164-c84627ad6eba" },
  { key: "cafe", title: "Juego de café de porcelana", basePrice: 30, category: "hogar", seller: "lucia", photo: "1592304502437-178c9adcf9ca" },
  { key: "sony", title: "Auriculares Sony WH-1000XM4", basePrice: 180, category: "electronica", seller: "juan", photo: "1618366712010-f4ae9c647dcb" },
  { key: "teclado", title: "Teclado mecánico Keychron K2", basePrice: 70, category: "ordenadores", seller: "juan", photo: "1618384887929-16ec33fab9ef" },
  { key: "monitor", title: "Monitor Dell de 24 pulgadas", basePrice: 95, category: "ordenadores", seller: "juan", photo: "1547658718-1cdaa0852790" },
  { key: "carretera", title: "Bicicleta de carretera talla M", basePrice: 320, category: "deportes", seller: "juan", photo: "1532298229144-0ec0c57515c7" },
  { key: "router", title: "Router WiFi 6 TP-Link", basePrice: 45, category: "electronica", seller: "juan", photo: "1606904825846-647eb07f5be2" },
  { key: "jbl", title: "Altavoz JBL Flip 5", basePrice: 60, category: "electronica", seller: "carlos", photo: "1608043152269-423dbba4e7e1" },
];

/** Una valoración: nota general, criterios (al vendedor también "asDescribed") y comentario opcional. */
const stars = (rating, asDescribed, communication, punctuality, comment) => ({
  rating,
  criteria: { ...(asDescribed !== null && { asDescribed }), communication, punctuality },
  ...(comment && { comment }),
});
export const toBuyer = (rating, comment) => stars(rating, null, rating, rating, comment);

/**
 * Ventas confirmadas y valoradas por los dos lados (ya públicas). `listing`: un anuncio vendido de SOLD_LISTINGS o
 * `{ slug, variant }` de uno del catálogo que ya estaba vendido. `days`: hace cuántos días se confirmó.
 * Lucía queda con 6 comentarios y Juan con 5: los dos tienen resumen de la IA. La de Pablo (suspendido) sale como
 * «Usuario de Revishop».
 */
export const SALES = [
  { listing: "bolso", buyer: "juan", days: 60, toSeller: stars(5, 5, 5, 5, "Todo perfecto: el bolso estaba como en las fotos y Lucía fue muy amable."), toBuyer: toBuyer(5, "Puntual y simpático.") },
  { listing: "lampara", buyer: "marta", days: 45, toSeller: stars(5, 5, 5, 4, "Muy buen trato y respondió rápido a todas mis dudas."), toBuyer: toBuyer(5) },
  { listing: "botas", buyer: "carlos", days: 38, toSeller: stars(4, 4, 5, 4, "Las botas estaban bien, algo más gastadas de lo que parecía, pero a buen precio."), toBuyer: toBuyer(4) },
  { listing: "cocina", buyer: "pablo", days: 30, toSeller: stars(5, 5, 5, 5, "Libro impecable y entrega rápida."), toBuyer: toBuyer(5) },
  {
    listing: "estatica",
    buyer: "juan",
    days: 20,
    toSeller: stars(2, 2, 3, 3, "La bicicleta hacía un ruido que no se mencionaba en el anuncio. Eso sí, Lucía se ofreció a revisarla."),
    toBuyer: toBuyer(4),
    reply: "Gracias por avisar, Juan. No lo había notado; quedamos en revisarla juntos.",
  },
  { listing: { slug: "chaqueta-north-face-thermoball", variant: "S" }, buyer: "marta", days: 10, toSeller: stars(5, 5, 4, 5, "La chaqueta llegó como nueva. Repetiría sin dudarlo."), toBuyer: toBuyer(5) },
  { listing: "cafe", buyer: "carlos", days: 6, toSeller: stars(4, 4, 4, 4), toBuyer: toBuyer(5) },
  { listing: "sony", buyer: "lucia", days: 50, toSeller: stars(5, 5, 5, 5, "Auriculares perfectos y con su caja. Juan es muy serio."), toBuyer: toBuyer(5, "Pago y recogida sin problemas.") },
  { listing: "teclado", buyer: "marta", days: 40, toSeller: stars(4, 4, 4, 3, "Buen teclado, aunque tardó un par de días en contestar."), toBuyer: toBuyer(4) },
  {
    listing: "monitor",
    buyer: "carlos",
    days: 25,
    toSeller: stars(3, 3, 4, 3, "El monitor tiene un píxel muerto que no se veía en las fotos. Por lo demás, bien."),
    toBuyer: toBuyer(5),
    reply: "Tienes razón, se me pasó. Por eso te rebajé el precio al final.",
  },
  { listing: "carretera", buyer: "lucia", days: 15, toSeller: stars(5, 5, 5, 5, "Bici revisada como decía el anuncio. Trato excelente."), toBuyer: toBuyer(5) },
  { listing: "router", buyer: "marta", days: 8, toSeller: stars(5, 5, 5, 4, "Router como nuevo; quedamos en la estación sin problemas."), toBuyer: toBuyer(4) },
  { listing: { slug: "macbook-air-13-pulgadas" }, buyer: "carlos", days: 35, toSeller: stars(5, 5, 5, 5, "El MacBook funciona perfecto y la batería aguanta muy bien."), toBuyer: toBuyer(5) },
  { listing: { slug: "trilogia-el-senor-de-los-anillos" }, buyer: "lucia", days: 28, toSeller: stars(4, 4, 4, 5, "Libros en buen estado, con algún subrayado."), toBuyer: toBuyer(5) },
];

/**
 * Preguntas en anuncios del catálogo. `answerAfter`: minutos que tardó el vendedor en responder (el "suele responder
 * en…"); sin él, queda sin responder (sale en Mi actividad del vendedor).
 */
export const QUESTIONS = [
  { product: "raqueta-de-padel-bullpadel-vertex", asker: "marta", days: 5, text: "¿La funda es la original?", answer: "Sí, es la funda original de Bullpadel.", answerAfter: 40 },
  { product: "raqueta-de-padel-bullpadel-vertex", asker: "carlos", days: 1, text: "¿Aceptarías 80 €?" },
  { product: "iphone-13-pro", asker: "lucia", days: 9, text: "¿Qué porcentaje de batería tiene?", answer: "Al 89 %. Si quieres te paso una captura.", answerAfter: 120 },
  { product: "iphone-13-pro", asker: "carlos", days: 7, text: "¿Tiene algún golpe en los bordes?", answer: "Ninguno, siempre ha ido con funda.", answerAfter: 300 },
  { product: "iphone-13-pro", asker: "marta", days: 2, text: "¿Lo envías a Zaragoza?" },
  { product: "mesa-escritorio-ikea-malm", asker: "juan", days: 4, text: "¿Qué medidas tiene exactamente?", answer: "140 x 65 cm, la de dos cajones.", answerAfter: 60 },
];
