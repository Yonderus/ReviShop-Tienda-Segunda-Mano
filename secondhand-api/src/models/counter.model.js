import mongoose from "mongoose";

/**
 * Counter: contadores con nombre (p. ej. `order-2026`). Se incrementan con una sola operación atómica
 * (`findOneAndUpdate` + `$inc` + `upsert`), así dos pedidos a la vez nunca reciben el mismo número.
 */
const counterSchema = new mongoose.Schema(
  {
    _id: { type: String },
    seq: { type: Number, default: 0, min: 0 },
  },
  { collection: "counters", versionKey: false },
);

export const Counter = mongoose.model("Counter", counterSchema);
