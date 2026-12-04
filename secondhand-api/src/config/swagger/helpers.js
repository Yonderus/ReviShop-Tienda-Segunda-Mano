/** Piezas que se repiten en los esquemas de Swagger. */
export const objectId = { type: "string", pattern: "^[0-9a-fA-F]{24}$", example: "6ad905f8134234eb591295e5" };
export const nullableDate = { type: "string", format: "date-time", nullable: true };

/** Una respuesta correcta: `{ success: true, data }`. */
export const success = (data) => ({
  type: "object",
  properties: { success: { type: "boolean", example: true }, data },
});

/** Una respuesta de error con su ejemplo. */
export const errorResponse = (description, example) => ({
  description,
  content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" }, example } },
});
