import mongoose from "mongoose";

/**
 * Lo que se compró o vendió, copiado en el momento. Así un pedido, una venta o un ticket siguen diciendo qué fue
 * aunque el anuncio se edite o se borre después (integridad referencial sin depender de que la variante exista).
 */
export const snapshotSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    slug: { type: String, required: true },
    // "Talla M · Azul"; null en la variante única.
    variantLabel: { type: String, default: null },
    price: { type: Number, required: true, min: 0 },
    imageUrl: { type: String, default: null },
  },
  { _id: false },
);
