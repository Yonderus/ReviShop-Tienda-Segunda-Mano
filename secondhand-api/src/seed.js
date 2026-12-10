import { connectDB, disconnectDB } from "./config/db.js";
import { env } from "./config/env.js";
import { CATEGORY_STATUS } from "./constants/category.constants.js";
import { IMAGE_KIND, IMAGE_OWNER, IMAGE_STATUS } from "./constants/image.constants.js";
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
import { Reservation } from "./models/reservation.model.js";
import { RevokedToken } from "./models/revokedToken.model.js";
import { Role } from "./models/role.model.js";
import { Question } from "./models/question.model.js";
import { Report } from "./models/report.model.js";
import { Review } from "./models/review.model.js";
import { Sale } from "./models/sale.model.js";
import { User } from "./models/user.model.js";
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
// Cart, CartItem y Reservation: se vacían y se sincronizan sus índices; los de ejemplo, en seedCartsAndReservations.
const MODELS = [Role, User, Profile, Category, Product, ProductVariant, Image, RevokedToken, RefreshToken, Sale, Review, Report, Question, Cart, CartItem, Reservation, IdempotencyKey, Order, OrderItem, Payment, Offer, Counter];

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
 * Carrito y reservas de ejemplo (CA5), para enseñarlo sin preparar nada:
 * - Juan tiene un carrito con 4 artículos de 2 vendedoras: la raqueta de Lucía ha **bajado de precio** desde que la
 *   añadió (sale «Antes …»), la chaqueta talla S de Lucía **ya se vendió** (sale en gris, «Vendido») y dos cosas de
 *   Marta.
 * - Marta le ha pedido a Lucía la reserva de la sudadera hace 8 horas: Lucía la tiene **por contestar**.
 * - Carlos aceptó ayer la reserva que le pidió Juan del sofá: está **reservado** para Juan (su ficha le dice
 *   «Reservado para ti») y Carlos tiene que marcarlo como vendido.
 * Se escribe con los modelos (como las ventas de V9) para poder poner fechas del pasado.
 */
async function seedCartsAndReservations(users) {
  const find = async (slug, label) => {
    const product = await Product.findOne({ slug });
    const variants = await ProductVariant.find({ productId: product._id }).sort({ order: 1 });
    const variant = label ? variants.find((v) => v.options.some((o) => o.value === label)) : variants.find((v) => v.status === "disponible");
    return { product, variant };
  };
  const reservationItem = async ({ product, variant }) => {
    const { title, slug, variantLabel, price, imageUrl } = await snapshotOf(product, variant);
    return { variantId: variant._id, productId: product._id, quantity: 1, unitPrice: price, snapshot: { title, slug, variantLabel, imageUrl } };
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

  // ── Pendiente: Marta → Lucía (la sudadera), hace 8 horas; Lucía tiene 48 h para contestar.
  const sudadera = await find("sudadera-adidas-originals");
  const pendingAt = hoursAgo(8);
  const pendingItem = await reservationItem(sudadera);
  const pending = await Reservation.create({
    buyerId: users.marta._id,
    sellerId: sudadera.product.sellerId,
    items: [pendingItem],
    total: pendingItem.unitPrice,
    totalItems: 1,
    message: "¡Hola! ¿Me la guardas hasta el viernes? Paso por Valencia ese día.",
    expiresAt: new Date(pendingAt.getTime() + 48 * HOUR_MS),
  });
  await backdate(Reservation, pending._id, pendingAt);

  // ── Aceptada: Juan → Carlos (el sofá). La pidió hace 2 días y Carlos la aceptó ayer: dura 7 días desde entonces.
  const sofa = await find("sofa-de-dos-plazas-gris");
  const requestedAt = hoursAgo(48);
  const acceptedAt = hoursAgo(24);
  const sofaItem = await reservationItem(sofa);
  const accepted = await Reservation.create({
    buyerId: users.juan._id,
    sellerId: sofa.product.sellerId,
    items: [sofaItem],
    total: sofaItem.unitPrice,
    totalItems: 1,
    message: "¿Lo puedo recoger el sábado por la tarde? Llevo furgoneta.",
    status: "accepted",
    respondedAt: acceptedAt,
    expiresAt: new Date(acceptedAt.getTime() + 7 * DAY_MS),
  });
  await backdate(Reservation, accepted._id, requestedAt);
  await ProductVariant.updateOne({ _id: sofa.variant._id }, { status: "reservado" });
  await productService.recalculateStatus(sofa.product._id);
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
    await seedCartsAndReservations(users);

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
      `  reservations     ${await total(Reservation)} (pendientes ${await Reservation.countDocuments({ status: "pending" })}, aceptadas ${await Reservation.countDocuments({ status: "accepted" })})`,
    );

    await disconnectDB();
    process.exit(0);
  } catch (error) {
    console.error("Error al ejecutar el seed:", error.message ?? error);
    process.exit(1);
  }
}

seedDatabase();
