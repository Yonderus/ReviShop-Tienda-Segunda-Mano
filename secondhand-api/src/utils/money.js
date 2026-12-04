/** Redondea a céntimos (para sumar precios sin arrastrar decimales de coma flotante: 0.1 + 0.2 → 0.3). */
export const money = (amount) => Math.round(amount * 100) / 100;
