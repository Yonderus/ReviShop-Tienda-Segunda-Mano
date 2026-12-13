import { connectDB, disconnectDB } from "./config/db.js";
import { env } from "./config/env.js";
import { CATEGORY_STATUS } from "./constants/category.constants.js";
import { IMAGE_KIND, IMAGE_OWNER, IMAGE_STATUS } from "./constants/image.constants.js";
import { OFFER_ANSWER_DAYS, OFFER_CLOSE_REASON, OFFER_STATE } from "./constants/offer.constants.js";
import { ORDER_CLOSE_REASON, ORDER_STATE } from "./constants/order.constants.js";
import { PAYMENT_STATE } from "./constants/payment.constants.js";
import { SALE_CLOSE_REASON, SALE_CONFIRM_DAYS } from "./constants/sale.constants.js";
import { HOLD_KIND } from "./constants/product.constants.js";
import { DAY_MS, HOUR_MS } from "./constants/time.constants.js";
import { PROFILE_FIELDS, USER_STATUS } from "./constants/user.constants.js";
import { Cart } from "./models/cart.model.js";
import { CartItem } from "./models/cartItem.model.js";
import { Category } from "./models/category.model.js";
import { Counter } from "./models/counter.model.js";
import { IdempotencyKey } from "./models/idempotencyKey.model.js";
import { Image } from "./models/image.model.js";
import { Offer } from "./models/offer.model.js";
import { Order } from "./models/order.model.js";
import { OrderItem } from "./models/orderItem.model.js";
import { Payment } from "./models/payment.model.js";
import { Product } from "./models/product.model.js";
import { ProductVariant } from "./models/productVariant.model.js";
import { Profile } from "./models/profile.model.js";
import { RefreshToken } from "./models/refreshToken.model.js";
import { RevokedToken } from "./models/revokedToken.model.js";
import { Role } from "./models/role.model.js";
import { Question } from "./models/question.model.js";
import { Report } from "./models/report.model.js";
import { Review } from "./models/review.model.js";
import { Sale } from "./models/sale.model.js";
import { User } from "./models/user.model.js";
import { orderRepository } from "./repositories/order.repository.js";
import { cascadeSoftDelete, productService } from "./services/product.service.js";
import { imagePosition } from "./utils/image.utils.js";
import { hashPassword } from "./utils/password.js";
import { buildSku, variantSlugBase } from "./utils/productVariant.utils.js";
import { uniqueSlug } from "./utils/slugify.js";
import { QUESTIONS, SALES, SOLD_LISTINGS, toBuyer } from "./seed/activity.data.js";
import { CATEGORIES, PRODUCTS, ROLES, SUBCATEGORIES, USERS, photo, shot } from "./seed/catalog.data.js";

// Los datos (roles, usuarios, catálogo y actividad de ejemplo) están en `seed/`; aquí, los pasos que los insertan.

// Las sesiones (refresh_tokens) y la blacklist (revoked_tokens) también se vacían: los usuarios se crean de nuevo.
// Las ventas, valoraciones, denuncias y preguntas, igual: apuntan a usuarios y variantes que el seed vuelve a crear con
// otros ids. Después se vuelven a crear las de ejemplo (seedActivity).
// Cart, CartItem y Offer: se vacían y se sincronizan sus índices; los de ejemplo, en seedCartAndOffers.
const MODELS = [Role, User, Profile, Category, Product, ProductVariant, Image, RevokedToken, RefreshToken, Sale, Review, Report, Question, Cart, CartItem, IdempotencyKey, Order, OrderItem, Payment, Offer, Counter];

/* ---------- Pasos (en orden de dependencias) ---------- */

async function seedRoles() {
  const roles = {};
  for (const data of ROLES) roles[data.slug] = await Role.create({ ...data, isSystem: true });
  return roles;
}

async function seedUsers(roles) {
  if (!env.SEED_DEFAULT_PASSWORD) {
    throw new Error("Define SEED_DEFAULT_PASSWORD en .env (mínimo 8 caracteres) para crear los usuarios de prueba");
  }
  const passwordHash = await hashPassword(env.SEED_DEFAULT_PASSWORD);
  const users = {};
  for (const { key, role, avatar: _avatar, status = USER_STATUS.VERIFIED, ...data } of USERS) {
    // Cada usuario nace con su perfil, como en el panel: lo que es de perfil va a Profile.
    const profile = Object.fromEntries(PROFILE_FIELDS.filter((field) => data[field] !== undefined).map((field) => [field, data[field]]));
    const account = Object.fromEntries(Object.entries(data).filter(([field]) => !PROFILE_FIELDS.includes(field)));
    users[key] = await User.create({
      ...account,
      roleId: roles[role]._id,
      passwordHash,
      status,
      emailVerifiedAt: status === USER_STATUS.VERIFIED ? new Date() : null,
    });
    await Profile.create({ ...profile, userId: users[key]._id });
  }
  return users;
}

async function seedCategories() {
  const categories = {};
  for (const { status = CATEGORY_STATUS.PUBLISHED, ...data } of CATEGORIES) {
    categories[data.slug] = await Category.create({ ...data, status });
  }
  for (const { parent, ...data } of SUBCATEGORIES) {
    categories[data.slug] = await Category.create({ ...data, parentId: categories[parent]._id, status: CATEGORY_STATUS.PUBLISHED });
  }
  return categories;
}

async function seedVariants(product, spec) {
  if (!spec.variants) {
    await ProductVariant.create({
      productId: product._id,
      sku: buildSku(product.slug),
      slug: await uniqueSlug(ProductVariant, variantSlugBase(product.slug)),
      options: [],
      isDefault: true,
      status: spec.status ?? "disponible",
    });
    return;
  }
  for (const [index, variant] of spec.variants.entries()) {
    const values = variant.options.map((o) => o.value);
    await ProductVariant.create({
      productId: product._id,
      sku: buildSku(product.slug, values),
      slug: await uniqueSlug(ProductVariant, variantSlugBase(product.slug, values)),
      options: variant.options,
      price: variant.price ?? null,
      isDefault: index === 0,
      order: index,
      status: variant.status ?? "disponible",
    });
  }
}

async function seedProductImages(product, images = []) {
  for (const [index, image] of images.entries()) {
    await Image.create({
      ownerType: IMAGE_OWNER.PRODUCT,
      ownerId: product._id,
      url: image.url,
      alt: image.alt,
      ...imagePosition(index),
      width: 800,
      height: 600,
      mimeType: "image/jpeg",
      uploadedBy: product.sellerId,
      status: IMAGE_STATUS.READY,
    });
  }
}

/** El avatar es del perfil, no de la cuenta. */
async function seedAvatars(users) {
  for (const { key, avatar } of USERS) {
    const user = users[key];
    const profile = await Profile.findOne({ userId: user._id });
    await Image.create({
      ownerType: IMAGE_OWNER.PROFILE,
      ownerId: profile._id,
      kind: IMAGE_KIND.AVATAR,
      url: photo(avatar, "200/200"),
      alt: `Avatar de ${user.name}`,
      isPrimary: true,
      width: 200,
      height: 200,
      mimeType: "image/jpeg",
      uploadedBy: user._id,
      status: IMAGE_STATUS.READY,
    });
  }
}

async function seedProducts(users, categories) {
  const created = [];
  for (const spec of PRODUCTS) {
    const { variants, images, category, seller, status, deletedAt, ...data } = spec;
    const product = await Product.create({
      ...data,
      categoryId: categories[category]._id,
      sellerId: users[seller]._id,
      isActive: deletedAt ? false : (data.isActive ?? true),
      deletedAt: deletedAt ?? null,
    });
    await seedVariants(product, spec);
    await seedProductImages(product, images);
    await productService.recalculateStatus(product._id);
    // Los de la papelera arrastran a sus variantes e imágenes con la misma fecha.
    if (deletedAt) await cascadeSoftDelete(product._id, deletedAt);
    created.push(product);
  }
  return created;
}

const WITH_DELETED = { withDeleted: true };

/** Fechas del pasado: `timestamps` pone "ahora" al crear, así que se corrigen después (en la colección, a mano). */
const backdate = (Model, id, createdAt) => Model.collection.updateOne({ _id: id }, { $set: { createdAt, updatedAt: createdAt } });

/** Un anuncio que ya se vendió y se retiró: en la papelera, con su foto y su única variante vendida. */
async function seedSoldListing(spec, users, categories, soldAt) {
  const { key: _key, photo: photoId, category, seller, ...data } = spec;
  const deletedAt = new Date(soldAt.getTime() + DAY_MS);
  const product = await Product.create({
    ...data,
    description: `${data.title}. Vendido y retirado.`,
    condition: "bueno",
    location: USERS.find((u) => u.key === seller).location,
    categoryId: categories[category]._id,
    sellerId: users[seller]._id,
    isActive: false,
    deletedAt,
  });
  await seedVariants(product, { status: "vendido" });
  await seedProductImages(product, photoId ? [{ url: shot(photoId), alt: data.title }] : []);
  await productService.recalculateStatus(product._id);
  await cascadeSoftDelete(product._id, deletedAt);
  return product;
}

/** La copia de lo vendido que guarda la venta (como hace sale.service al registrarla). */
async function snapshotOf(product, variant) {
  const image = await Image.findOne({ ownerType: IMAGE_OWNER.PRODUCT, ownerId: product._id, isPrimary: true }).setOptions(WITH_DELETED);
  return {
    title: product.title,
    slug: product.slug,
    variantLabel: variant.options.length ? variant.options.map((o) => o.value).join(" · ") : null,
    price: variant.price ?? product.basePrice,
    imageUrl: image?.url ?? null,
  };
}

/** Una venta confirmada hace `days` días (registrada el día antes). Devuelve la venta. */
async function seedSale({ product, variant, buyer, confirmedAt, previousVariantStatus = "disponible", reviewWindowEndsAt }) {
  const createdAt = new Date(confirmedAt.getTime() - DAY_MS);
  const sale = await Sale.create({
    productId: product._id,
    variantId: variant._id,
    sellerId: product.sellerId,
    buyerId: buyer._id,
    snapshot: await snapshotOf(product, variant),
    previousVariantStatus,
    status: "confirmed",
    expiresAt: new Date(createdAt.getTime() + 7 * DAY_MS),
    confirmedAt,
    reviewWindowEndsAt: reviewWindowEndsAt ?? new Date(confirmedAt.getTime() + 72 * HOUR_MS),
  });
  await backdate(Sale, sale._id, createdAt);
  return sale;
}

/** Una valoración de `reviewer` a `reviewee` sobre la venta, pública desde `visibleAt`. */
async function seedReview(sale, { reviewer, reviewee, revieweeRole, review, createdAt, visibleAt, reply }) {
  const created = await Review.create({
    saleId: sale._id,
    reviewerId: reviewer._id,
    revieweeId: reviewee._id,
    revieweeRole,
    ...review,
    comment: review.comment ?? null,
    reply: reply ? { text: reply, createdAt: new Date(visibleAt.getTime() + 3 * HOUR_MS) } : null,
    snapshot: { productTitle: sale.snapshot.title, productSlug: sale.snapshot.slug },
    visibleAt,
  });
  await backdate(Review, created._id, createdAt);
  return created;
}

/**
 * Ventas con sus valoraciones, preguntas, una denuncia y dos cosas pendientes para enseñar en vivo con Lucía:
 * - una compra pendiente de confirmar (Juan le registra el LEGO);
 * - una venta confirmada ayer en la que Carlos ya la ha valorado y ella no (sistema ciego: aún no se ve).
 */
async function seedActivity(users, categories) {
  const listings = {};
  for (const spec of SOLD_LISTINGS) {
    const sale = SALES.find((item) => item.listing === spec.key);
    // El del altavoz se vende ayer (lo de la demo); el resto, el día de su venta.
    const soldAt = sale ? new Date(Date.now() - sale.days * DAY_MS) : new Date(Date.now() - DAY_MS);
    listings[spec.key] = await seedSoldListing(spec, users, categories, soldAt);
  }
  const variantOf = async (product, label) => {
    const variants = await ProductVariant.find({ productId: product._id }).setOptions(WITH_DELETED);
    return label ? variants.find((v) => v.options.some((o) => o.value === label)) : variants[0];
  };

  const sales = [];
  const reviews = [];
  for (const spec of SALES) {
    const product = typeof spec.listing === "string" ? listings[spec.listing] : await Product.findOne({ slug: spec.listing.slug });
    const variant = await variantOf(product, spec.listing.variant);
    const seller = Object.values(users).find((u) => String(u._id) === String(product.sellerId));
    const buyer = users[spec.buyer];
    const confirmedAt = new Date(Date.now() - spec.days * DAY_MS);
    const sale = await seedSale({ product, variant, buyer, confirmedAt });
    // El comprador valora al día siguiente y el vendedor unas horas después: entonces se publican las dos.
    const buyerAt = new Date(confirmedAt.getTime() + DAY_MS);
    const visibleAt = new Date(buyerAt.getTime() + 6 * HOUR_MS);
    reviews.push(
      await seedReview(sale, { reviewer: buyer, reviewee: seller, revieweeRole: "seller", review: spec.toSeller, createdAt: buyerAt, visibleAt, reply: spec.reply }),
    );
    await seedReview(sale, { reviewer: seller, reviewee: buyer, revieweeRole: "buyer", review: spec.toBuyer, createdAt: visibleAt, visibleAt });
    sales.push(sale);
  }

  // Demo 1: Carlos le vendió ayer el altavoz a Lucía y ya la ha valorado; ella no (ciega hasta que valore o pasen 72 h).
  const jblConfirmed = new Date(Date.now() - DAY_MS);
  const jblWindow = new Date(jblConfirmed.getTime() + 72 * HOUR_MS);
  const jbl = await seedSale({ product: listings.jbl, variant: await variantOf(listings.jbl), buyer: users.lucia, confirmedAt: jblConfirmed, reviewWindowEndsAt: jblWindow });
  await seedReview(jbl, {
    reviewer: users.carlos,
    reviewee: users.lucia,
    revieweeRole: "buyer",
    review: toBuyer(5, "Compradora de diez: puntual y muy simpática."),
    createdAt: new Date(jblConfirmed.getTime() + 2 * HOUR_MS),
    visibleAt: jblWindow,
  });

  // Demo 2: Juan le ha registrado a Lucía el LEGO (estaba reservado) y ella aún no lo ha confirmado.
  const lego = await Product.findOne({ slug: "lego-star-wars-halcon-milenario" });
  const legoVariant = await variantOf(lego);
  const legoCreated = new Date(Date.now() - 6 * HOUR_MS);
  const pending = await Sale.create({
    productId: lego._id,
    variantId: legoVariant._id,
    sellerId: lego.sellerId,
    buyerId: users.lucia._id,
    snapshot: await snapshotOf(lego, legoVariant),
    previousVariantStatus: legoVariant.status,
    status: "pending",
    expiresAt: new Date(legoCreated.getTime() + 7 * DAY_MS),
  });
  await backdate(Sale, pending._id, legoCreated);
  await ProductVariant.updateOne({ _id: legoVariant._id }, { status: "vendido" });
  await productService.recalculateStatus(lego._id);

  // Preguntas (respondidas en `answerAfter` minutos, o sin responder).
  for (const spec of QUESTIONS) {
    const product = await Product.findOne({ slug: spec.product });
    const createdAt = new Date(Date.now() - spec.days * DAY_MS);
    const question = await Question.create({
      productId: product._id,
      sellerId: product.sellerId,
      askerId: users[spec.asker]._id,
      text: spec.text,
      answer: spec.answer ? { text: spec.answer, answeredAt: new Date(createdAt.getTime() + spec.answerAfter * 60 * 1000), answeredBy: product.sellerId } : null,
    });
    await backdate(Question, question._id, createdAt);
  }

  // Una denuncia abierta para el panel: Lucía denuncia la de 2 estrellas de Juan (el admin decidirá).
  const lowReview = reviews.find((review) => review.rating === 2);
  await Report.create({ targetType: "review", targetId: lowReview._id, reporterId: users.lucia._id, reason: "no_tiene_que_ver", note: "Ya lo arreglamos en persona." });
}

/**
 * Carrito y ofertas de ejemplo (CA5 y CP6), para enseñarlo sin preparar nada:
 * - Juan tiene un carrito con 4 artículos de 2 vendedoras: la raqueta de Lucía ha **bajado de precio** desde que la
 *   añadió (sale «Antes …»), la chaqueta talla S de Lucía **ya se vendió** (sale en gris, «Vendido») y dos cosas de
 *   Marta.
 * - Marta le ha ofrecido a Lucía un 20 % menos por la sudadera hace 8 horas: Lucía la tiene **por contestar**.
 * - Carlos aceptó hace 2 horas la oferta de Juan por el sofá: está **reservado** para Juan, que tiene
 *   OFFER_PAY_HOURS para pagarlo («Pagar ahora · quedan 22 h»).
 * Se escribe con los modelos (como las ventas de V9) para poder poner fechas del pasado.
 */
async function seedCartAndOffers(users) {
  const find = async (slug, label) => {
    const product = await Product.findOne({ slug });
    const variants = await ProductVariant.find({ productId: product._id }).sort({ order: 1 });
    const variant = label ? variants.find((v) => v.options.some((o) => o.value === label)) : variants.find((v) => v.status === "disponible");
    return { product, variant };
  };
  const hoursAgo = (hours) => new Date(Date.now() - hours * HOUR_MS);

  // ── El carrito de Juan
  const raqueta = await find("raqueta-de-padel-bullpadel-vertex");
  const chaquetaS = await find("chaqueta-north-face-thermoball", "S");
  const patines = await find("patines-en-linea-oxelo");
  const mesa = await find("mesa-escritorio-ikea-malm");
  const cart = await Cart.create({ userId: users.juan._id });
  const cartLines = [
    // La añadió cuando costaba 15 € más: el carrito avisará de que ha bajado.
    { ...raqueta, unitPrice: (raqueta.variant.price ?? raqueta.product.basePrice) + 15, hours: 72 },
    // Se vendió después de añadirla: saldrá en gris, «Vendido», con anuncios parecidos.
    { ...chaquetaS, hours: 96 },
    { ...patines, hours: 30 },
    { ...mesa, hours: 5 },
  ];
  for (const { product, variant, unitPrice, hours } of cartLines) {
    await CartItem.create({
      cartId: cart._id,
      variantId: variant._id,
      productId: product._id,
      sellerId: product.sellerId,
      quantity: 1,
      unitPrice: unitPrice ?? variant.price ?? product.basePrice,
      addedAt: hoursAgo(hours),
    });
  }

  const priceOf = ({ product, variant }) => variant.price ?? product.basePrice;
  const offerFor = (listing, buyer, ratio, message) => ({
    variantId: listing.variant._id,
    productId: listing.product._id,
    sellerId: listing.product.sellerId,
    buyerId: buyer._id,
    listPrice: priceOf(listing),
    amount: Math.round(priceOf(listing) * ratio),
    message,
  });

  // ── Pendiente: Marta → Lucía (la sudadera), hace 8 horas; Lucía tiene OFFER_ANSWER_DAYS para contestar.
  const sudadera = await find("sudadera-adidas-originals");
  const pendingAt = hoursAgo(8);
  const pending = await Offer.create({
    ...offerFor(sudadera, users.marta, 0.8, "¡Hola! ¿Me la dejarías en este precio? Paso por Valencia el viernes."),
    expiresAt: new Date(pendingAt.getTime() + OFFER_ANSWER_DAYS * DAY_MS),
  });
  await backdate(Offer, pending._id, pendingAt);

  // ── Aceptada: Juan → Carlos (el sofá). La hizo ayer y Carlos la aceptó hace 2 horas: el sofá queda retenido para
  // Juan (holdKind offer) hasta que la pague o pase el plazo.
  const sofa = await find("sofa-de-dos-plazas-gris");
  const acceptedAt = hoursAgo(2);
  const payUntil = new Date(acceptedAt.getTime() + env.OFFER_PAY_HOURS * HOUR_MS);
  const accepted = await Offer.create({
    ...offerFor(sofa, users.juan, 0.85, "¿Lo puedo recoger el sábado por la tarde? Llevo furgoneta."),
    status: "accepted",
    respondedAt: acceptedAt,
    expiresAt: payUntil,
  });
  await backdate(Offer, accepted._id, hoursAgo(24));
  await ProductVariant.updateOne(
    { _id: sofa.variant._id },
    { status: "reservado", holdKind: HOLD_KIND.OFFER, holdRef: accepted._id, holdUntil: payUntil },
  );
  await productService.recalculateStatus(sofa.product._id);
}

/**
 * ⭐ Pedidos y ofertas de ejemplo (CP8), con fechas coherentes y **sin datos reales de Stripe** (`pi_seed_…`,
 * `re_seed_…`: Stripe no los conoce, así que ninguno se puede volver a cobrar ni devolver):
 * - **pagados**: tres de las ventas de seedActivity llegan desde su pedido (el router de Marta, el juego de café de
 *   Carlos, pagado con una **oferta** usada, y el altavoz de ayer de Lucía), con su venta y sus valoraciones;
 * - **reembolsado**: Marta pagó la PlayStation de Juan y Revishop se lo devolvió (la venta, cancelada);
 * - **caducado**: Lucía no llegó a pagar el Galaxy S21 de Carlos;
 * - **pendiente con poco tiempo**: Carlos está pagando ahora la cámara de Lucía (le quedan ~5 min; está apartada);
 * - y ofertas **rechazada**, **retirada** y **caducada** (las pendiente y aceptada están en seedCartAndOffers).
 * Los números (RV-AAAA-NNNNNN) salen del contador, por orden de fecha, como los de verdad.
 */
async function seedOrders(users) {
  const hold = env.CHECKOUT_HOLD_MINUTES * 60 * 1000;
  const ago = (ms) => new Date(Date.now() - ms);
  const listing = async (where, label) => {
    const product = await Product.findOne(where).setOptions(WITH_DELETED);
    const variants = await ProductVariant.find({ productId: product._id }).setOptions(WITH_DELETED).sort({ order: 1 });
    const variant = label ? variants.find((v) => v.options.some((o) => o.value === label)) : (variants.find((v) => v.status === "disponible") ?? variants[0]);
    return { product, variant };
  };
  const saleOf = (product) => Sale.findOne({ productId: product._id });
  const intentOf = (order) => `pi_seed_${String(order._id).slice(-12)}`;

  // El pedido, sus artículos y su pago, con fechas del pasado. `sale`: la venta que le corresponde (si se pagó).
  async function seedOrder({ buyer, item, price, createdAt, status, paidAt = null, closedAt = null, closeReason = null, offer = null, sale = null, payment }) {
    const unitPrice = price ?? item.variant.price ?? item.product.basePrice;
    const order = await Order.create({
      buyerId: buyer._id,
      offerId: offer?._id ?? null,
      number: await orderRepository.nextNumber(createdAt),
      subtotal: unitPrice,
      total: unitPrice,
      totalItems: 1,
      status,
      expiresAt: new Date(createdAt.getTime() + hold),
      paidAt,
      closedAt,
      closeReason,
    });
    await OrderItem.create({
      orderId: order._id,
      variantId: item.variant._id,
      productId: item.product._id,
      sellerId: item.product.sellerId,
      buyerId: buyer._id,
      saleId: sale?._id ?? null,
      unitPrice,
      snapshot: { ...(await snapshotOf(item.product, item.variant)), price: unitPrice },
      orderStatus: status,
    });
    await Payment.create({
      orderId: order._id,
      buyerId: buyer._id,
      idempotencyKey: `order-${order._id}`,
      amount: unitPrice,
      paidAt,
      ...payment(order),
    });
    if (sale) await Sale.updateOne({ _id: sale._id }, { orderId: order._id, "snapshot.price": unitPrice });
    await backdate(Order, order._id, createdAt);
    await OrderItem.collection.updateMany({ orderId: order._id }, { $set: { createdAt, updatedAt: createdAt } });
    await Payment.collection.updateOne({ orderId: order._id }, { $set: { createdAt, updatedAt: closedAt ?? paidAt ?? createdAt } });
    return order;
  }

  // Un pedido pagado para una venta de seedActivity: se pagó unos minutos después de crearse, cuando se registró la venta.
  const paidFor = async ({ buyer, item, offer, price }) => {
    const sale = await saleOf(item.product);
    const paidAt = sale.createdAt;
    return seedOrder({
      buyer, item, price, offer, sale, paidAt,
      createdAt: new Date(paidAt.getTime() - 4 * 60 * 1000),
      status: ORDER_STATE.PAID,
      payment: (order) => ({ status: PAYMENT_STATE.PAID, stripePaymentIntentId: intentOf(order) }),
    });
  };

  const plans = [];

  // ── Reembolsado: Marta pagó la PlayStation de Juan hace 11 días; al día siguiente Revishop le devolvió el dinero.
  const ps5 = await listing({ slug: "playstation-5-digital-edition" });
  plans.push({ at: ago(11 * DAY_MS), run: async (createdAt) => {
    const paidAt = new Date(createdAt.getTime() + 3 * 60 * 1000);
    const refundedAt = new Date(paidAt.getTime() + DAY_MS);
    const order = await seedOrder({
      buyer: users.marta, item: ps5, createdAt, paidAt, status: ORDER_STATE.REFUNDED, closedAt: refundedAt, closeReason: ORDER_CLOSE_REASON.ADMIN_REFUND,
      payment: (o) => ({ status: PAYMENT_STATE.REFUNDED, stripePaymentIntentId: intentOf(o), stripeRefundId: `re_seed_${String(o._id).slice(-12)}`, refundedAt }),
    });
    const sale = await Sale.create({
      productId: ps5.product._id, variantId: ps5.variant._id, sellerId: ps5.product.sellerId, buyerId: users.marta._id, orderId: order._id,
      snapshot: await snapshotOf(ps5.product, ps5.variant), previousVariantStatus: "disponible", status: "cancelled",
      expiresAt: new Date(paidAt.getTime() + SALE_CONFIRM_DAYS * DAY_MS), closedAt: refundedAt, closeReason: SALE_CLOSE_REASON.ORDER_REFUNDED,
    });
    await backdate(Sale, sale._id, paidAt);
    await OrderItem.updateOne({ orderId: order._id }, { saleId: sale._id });
  } });

  // ── Pagados, con la venta y las valoraciones de seedActivity.
  const router = await listing({ title: "Router WiFi 6 TP-Link" });
  plans.push({ at: (await saleOf(router.product)).createdAt, run: () => paidFor({ buyer: users.marta, item: router }) });

  // El juego de café: Carlos ofreció 26 € (de 30); Lucía la aceptó y él la pagó: la oferta queda «used».
  const cafe = await listing({ title: "Juego de café de porcelana" });
  const cafeSale = await saleOf(cafe.product);
  plans.push({ at: cafeSale.createdAt, run: async () => {
    const acceptedAt = new Date(cafeSale.createdAt.getTime() - 5 * HOUR_MS);
    const offer = await Offer.create({
      variantId: cafe.variant._id, productId: cafe.product._id, sellerId: cafe.product.sellerId, buyerId: users.carlos._id,
      listPrice: 30, amount: 26, message: "¿Te vale 26 € si lo recojo esta semana?",
      status: OFFER_STATE.USED, respondedAt: acceptedAt, expiresAt: new Date(acceptedAt.getTime() + env.OFFER_PAY_HOURS * HOUR_MS),
    });
    await backdate(Offer, offer._id, new Date(acceptedAt.getTime() - 20 * HOUR_MS));
    const order = await paidFor({ buyer: users.carlos, item: cafe, offer, price: 26 });
    await Offer.updateOne({ _id: offer._id }, { orderId: order._id });
  } });

  const jbl = await listing({ title: "Altavoz JBL Flip 5" });
  plans.push({ at: (await saleOf(jbl.product)).createdAt, run: () => paidFor({ buyer: users.lucia, item: jbl }) });

  // ── Caducado: Lucía empezó a pagar el Galaxy S21 de Carlos hace 3 días y no terminó (el intent se canceló).
  const galaxy = await listing({ slug: "samsung-galaxy-s21" });
  plans.push({ at: ago(3 * DAY_MS), run: (createdAt) => {
    const closedAt = new Date(createdAt.getTime() + hold);
    return seedOrder({
      buyer: users.lucia, item: galaxy, createdAt, status: ORDER_STATE.EXPIRED, closedAt, closeReason: ORDER_CLOSE_REASON.EXPIRED,
      payment: (o) => ({ status: PAYMENT_STATE.CANCELLED, stripePaymentIntentId: intentOf(o), stripeIntentClosedAt: closedAt }),
    });
  } });

  // ── Pendiente con poco tiempo: Carlos está pagando la cámara de Lucía; quedan unos 5 minutos y está apartada para él.
  // Sin intent todavía: se crea al abrir la página de pago (con Stripe de verdad, en modo de prueba).
  const camara = await listing({ slug: "camara-analogica-telemetrica-anos-60" });
  plans.push({ at: ago(hold - 5 * 60 * 1000), run: async (createdAt) => {
    const order = await seedOrder({ buyer: users.carlos, item: camara, createdAt, status: ORDER_STATE.PENDING_PAYMENT, payment: () => ({ status: PAYMENT_STATE.PENDING }) });
    await ProductVariant.updateOne(
      { _id: camara.variant._id },
      { status: "reservado", holdKind: HOLD_KIND.CHECKOUT, holdRef: order._id, holdUntil: new Date(createdAt.getTime() + hold) },
    );
    await productService.recalculateStatus(camara.product._id);
  } });

  for (const plan of plans.sort((a, b) => a.at - b.at)) await plan.run(plan.at);

  // ── Ofertas cerradas, una de cada (con su motivo).
  const closedOffer = async ({ item, buyer, amount, message, status, closeReason, createdAt, closedAt }) => {
    const offer = await Offer.create({
      variantId: item.variant._id, productId: item.product._id, sellerId: item.product.sellerId, buyerId: buyer._id,
      listPrice: item.variant.price ?? item.product.basePrice, amount, message,
      status, closeReason, closedAt, respondedAt: status === OFFER_STATE.REJECTED ? closedAt : null,
      expiresAt: new Date(createdAt.getTime() + OFFER_ANSWER_DAYS * DAY_MS),
    });
    await backdate(Offer, offer._id, createdAt);
  };
  const btt = await listing({ slug: "bicicleta-de-montana-btt-29-pulgadas" });
  await closedOffer({ item: btt, buyer: users.carlos, amount: 200, message: "Te doy 200 y la recojo hoy.", status: OFFER_STATE.REJECTED, closeReason: OFFER_CLOSE_REASON.SELLER_REJECTED, createdAt: ago(4 * DAY_MS), closedAt: ago(4 * DAY_MS - 3 * HOUR_MS) });
  const lenovo = await listing({ slug: "portatil-lenovo-thinkpad-t14" });
  await closedOffer({ item: lenovo, buyer: users.lucia, amount: Math.round((lenovo.variant.price ?? lenovo.product.basePrice) * 0.8), message: "¿Lo dejarías en este precio?", status: OFFER_STATE.WITHDRAWN, closeReason: OFFER_CLOSE_REASON.BUYER_WITHDRAWN, createdAt: ago(2 * DAY_MS), closedAt: ago(2 * DAY_MS - HOUR_MS) });
  const iphone = await listing({ slug: "iphone-13-pro" });
  const expiredAt = ago(9 * DAY_MS);
  await closedOffer({ item: iphone, buyer: users.marta, amount: Math.round((iphone.variant.price ?? iphone.product.basePrice) * 0.75), message: null, status: OFFER_STATE.EXPIRED, closeReason: OFFER_CLOSE_REASON.EXPIRED, createdAt: expiredAt, closedAt: new Date(expiredAt.getTime() + OFFER_ANSWER_DAYS * DAY_MS) });
}

/* ---------- Ejecución ---------- */

async function seedDatabase() {
  try {
    await connectDB();
    for (const Model of MODELS) await Model.deleteMany({});
    await Promise.all(MODELS.map((Model) => Model.syncIndexes()));
    console.log("Colecciones limpiadas e índices sincronizados.");

    const roles = await seedRoles();
    const users = await seedUsers(roles);
    const categories = await seedCategories();
    const products = await seedProducts(users, categories);
    await seedAvatars(users);
    await seedActivity(users, categories);
    await seedCartAndOffers(users);
    await seedOrders(users);

    const count = (filter) => products.filter(filter).length;
    // Totales con la papelera incluida (el plugin de soft delete la oculta por defecto).
    const total = (Model) => Model.countDocuments().setOptions({ withDeleted: true });
    console.log("\nResumen:");
    console.log(`  roles            ${await total(Role)}`);
    console.log(`  users            ${await total(User)}`);
    console.log(`  profiles         ${await total(Profile)}`);
    console.log(`  categories       ${await total(Category)}`);
    console.log(
      `  products         ${products.length} (activos ${count((p) => !p.deletedAt && p.isActive)}, ` +
        `inactivos ${count((p) => !p.deletedAt && !p.isActive)}, papelera ${count((p) => p.deletedAt)})`
    );
    console.log(`  + vendidos       ${SOLD_LISTINGS.length} anuncios ya vendidos y retirados (papelera), con su venta`);
    console.log(`  productvariants  ${await total(ProductVariant)}`);
    console.log(`  images           ${await total(Image)}`);
    console.log(`  sales            ${await total(Sale)} (confirmadas ${await Sale.countDocuments({ status: "confirmed" })}, pendientes ${await Sale.countDocuments({ status: "pending" })})`);
    console.log(`  reviews          ${await total(Review)}`);
    console.log(`  questions        ${await total(Question)} (sin responder ${await Question.countDocuments({ answer: null })})`);
    console.log(`  reports          ${await total(Report)}`);
    console.log(`  carts            ${await total(Cart)} (cart_items ${await total(CartItem)})`);
    console.log(
      `  offers           ${await total(Offer)} (pendientes ${await Offer.countDocuments({ status: "pending" })}, aceptadas ${await Offer.countDocuments({ status: "accepted" })}, cerradas ${await Offer.countDocuments({ status: { $nin: ["pending", "accepted"] } })})`,
    );
    const byStatus = async (Model) => (await Model.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }])).map((s) => `${s._id} ${s.n}`).join(", ");
    console.log(`  orders           ${await total(Order)} (${await byStatus(Order)}) · payments ${await total(Payment)} (${await byStatus(Payment)})`);

    await disconnectDB();
    process.exit(0);
  } catch (error) {
    console.error("Error al ejecutar el seed:", error.message ?? error);
    process.exit(1);
  }
}

seedDatabase();
