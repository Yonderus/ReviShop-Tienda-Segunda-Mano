import { productRepository } from "../repositories/product.repository.js";
import { productVariantRepository } from "../repositories/productVariant.repository.js";

/*
 * El estado de venta de un producto, calculado a partir de sus variantes. Vive aparte (y solo importa repositories)
 * para que lo pueda usar cualquier service sin cerrar círculos de imports: lo usan productos, variantes, ventas y
 * reservas. `productService.recalculateStatus` delega aquí.
 */

/** disponible si queda alguna disponible (o no tiene variantes); si no, reservado si hay alguna reservada; si no, vendido. */
export async function recalculateProductStatus(productId) {
  const variants = await productVariantRepository.findLiveByProduct(productId);
  const statuses = variants.map((v) => v.status);
  let status = "vendido";
  if (statuses.includes("disponible") || statuses.length === 0) status = "disponible";
  else if (statuses.includes("reservado")) status = "reservado";
  // También en la papelera: el seed crea productos ya eliminados y después les calcula el estado.
  await productRepository.updateIncludingDeleted(productId, { status, variantsCount: variants.length });
  return status;
}

/** El de varios productos (sin repetir), p. ej. los de las variantes de una reserva. */
export async function recalculateProductsStatus(productIds) {
  for (const id of new Set(productIds.map(String))) await recalculateProductStatus(id);
}
