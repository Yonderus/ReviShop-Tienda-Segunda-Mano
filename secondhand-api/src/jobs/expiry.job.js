import { runExpirySweep } from "../services/expiry.service.js";

/*
 * El temporizador de la caducidad periódica. Sin solapes: si una pasada aún no ha terminado cuando toca la
 * siguiente, esa se salta. El temporizador no mantiene vivo el proceso (`unref`) y `stop()` espera a la pasada en
 * curso para cerrar la base de datos después.
 */
let running = null;

/** Una pasada, salvo que ya haya una en marcha (entonces `{ skipped: true }`). Nunca lanza: los errores se registran. */
export async function runExpiryOnce(now = new Date()) {
  if (running) return { skipped: true };
  running = runExpirySweep(now)
    .then((done) => {
      const changes = Object.entries(done).filter(([, count]) => count > 0);
      if (changes.length) console.log(`[caducidad] ${changes.map(([what, count]) => `${what}: ${count}`).join(" · ")}`);
      return done;
    })
    .catch((error) => {
      console.error(`[caducidad] la pasada ha fallado (se reintentará): ${error.message}`);
      return { failed: true };
    })
    .finally(() => {
      running = null;
    });
  return running;
}

/** Arranca la caducidad cada `seconds` (0 = apagada). Devuelve `stop()`. */
export function startExpiryJob(seconds) {
  if (!seconds) {
    console.log("Caducidad periódica apagada (EXPIRY_JOB_SECONDS=0): solo la perezosa");
    return async () => {};
  }
  const timer = setInterval(() => runExpiryOnce(), seconds * 1000);
  timer.unref();
  // Una primera pasada al arrancar: lo que venció mientras la API estaba parada.
  runExpiryOnce();
  console.log(`Caducidad periódica cada ${seconds} s`);
  return async () => {
    clearInterval(timer);
    if (running) await running;
  };
}
