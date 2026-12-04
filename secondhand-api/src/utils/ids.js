/**
 * ¿Son el mismo id? Compara como texto, así vale para un ObjectId, un string o un documento poblado (usa su `_id`):
 * `sameId(sale.sellerId, actor.id)` funciona tanto si `sellerId` está poblado como si no.
 */
export const sameId = (a, b) => String(a?._id ?? a) === String(b?._id ?? b);
