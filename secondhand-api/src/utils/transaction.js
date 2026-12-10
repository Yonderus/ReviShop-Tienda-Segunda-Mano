import mongoose from "mongoose";
import { ServiceUnavailableError } from "./AppError.js";

/*
 * Transacciones de MongoDB con reintentos.
 *
 * MongoDB no tiene SERIALIZABLE ni SELECT … FOR UPDATE: dos transacciones que tocan el mismo documento chocan
 * (WriteConflict) y una de las dos aborta con la etiqueta `TransientTransactionError`. Es un error «de carrera», no
 * de datos: repetir la transacción entera suele bastar. También puede pasar que el commit se pierda por la red sin
 * saber si llegó (`UnknownTransactionCommitResult`): ahí se repite solo el commit, que es idempotente.
 *
 * Aquí se reintenta como mucho 3 veces, con espera exponencial (100, 200, 400 ms) y un poco de azar (jitter) para
 * que dos peticiones que chocaron no vuelvan a chocar a la vez. Cualquier otro error aborta y sube tal cual.
 */

export const TRANSACTION_MAX_RETRIES = 3;
const BASE_DELAY_MS = 100;

const TRANSIENT = "TransientTransactionError";
const UNKNOWN_COMMIT = "UnknownTransactionCommitResult";
/** Código de Mongo cuando no es un replica set: «Transaction numbers are only allowed on a replica set member». */
const NOT_A_REPLICA_SET = 20;

const hasLabel = (err, label) => typeof err?.hasErrorLabel === "function" && err.hasErrorLabel(label);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Espera antes del reintento `attempt` (1, 2, 3…): base · 2^(attempt−1), más hasta un 50 % de azar. */
export function backoffDelay(attempt, base = BASE_DELAY_MS) {
  const delay = base * 2 ** (attempt - 1);
  return delay + Math.floor(Math.random() * delay * 0.5);
}

/** Confirma la transacción; si no se sabe si llegó, repite solo el commit (es idempotente). */
async function commitWithRetry(session, { maxRetries, baseDelayMs }) {
  for (let retry = 0; ; retry++) {
    try {
      await session.commitTransaction();
      return;
    } catch (err) {
      if (!hasLabel(err, UNKNOWN_COMMIT) || retry >= maxRetries) throw err;
      await sleep(backoffDelay(retry + 1, baseDelayMs));
    }
  }
}

/**
 * ⭐ Ejecuta `work(session)` dentro de una transacción y la confirma. Todo lo que se haga con `{ session }` se aplica
 * entero o no se aplica. Si choca con otra transacción, la repite entera (hasta `maxRetries` veces), así que `work`
 * no debe tener efectos fuera de la base de datos (nada de llamar a Stripe ni enviar correos dentro).
 *
 * Devuelve lo que devuelva `work`. Opciones: `maxRetries` (3) y `baseDelayMs` (100), sobre todo para las pruebas.
 */
export async function runInTransaction(work, { maxRetries = TRANSACTION_MAX_RETRIES, baseDelayMs = BASE_DELAY_MS } = {}) {
  const session = await mongoose.startSession();
  try {
    for (let attempt = 0; ; attempt++) {
      session.startTransaction({ readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
      try {
        const result = await work(session);
        await commitWithRetry(session, { maxRetries, baseDelayMs });
        return result;
      } catch (err) {
        if (session.inTransaction()) await session.abortTransaction().catch(() => {});
        if (err?.code === NOT_A_REPLICA_SET) {
          throw new ServiceUnavailableError("La base de datos no admite transacciones (debe ser un replica set)");
        }
        if (!hasLabel(err, TRANSIENT) || attempt >= maxRetries) throw err;
        await sleep(backoffDelay(attempt + 1, baseDelayMs));
      }
    }
  } finally {
    await session.endSession();
  }
}
