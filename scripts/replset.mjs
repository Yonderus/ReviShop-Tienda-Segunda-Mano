// npm run mongo:replset: deja MongoDB como replica set de un nodo (lo necesitan las transacciones del checkout).
//
// Antes hay que activar la replicación en el mongod.cfg y reiniciar el servicio (README de la API, «Transacciones:
// MongoDB como replica set»). Este script hace el resto: comprueba el estado y, si hace falta, lanza
// replSetInitiate. No toca ningún dato. Con otra URI: MONGODB_URI=mongodb://localhost:27118 npm run mongo:replset
import { createRequire } from "node:module";
import path from "node:path";
import { SERVICES, bold, dirOf, fail, green, info, mongoUri, ok, red, safeUri, warn } from "./lib.mjs";

const SET_NAME = "rs0";
const require = createRequire(path.join(dirOf(SERVICES.api), "package.json"));
const { MongoClient } = require("mongodb");

const uri = mongoUri();
if (!uri || uri.startsWith("mongodb+srv://")) {
  fail(uri ? "Con MongoDB Atlas (mongodb+srv) no hace falta: ya es un replica set." : red("No hay MONGODB_URI."));
  process.exit(uri ? 0 : 1);
}

// Conexión directa al nodo (sin buscar un set que quizá aún no existe).
const url = new URL(uri);
url.searchParams.delete("replicaSet");
url.searchParams.set("directConnection", "true");
const hostPort = `${url.hostname === "localhost" ? "127.0.0.1" : url.hostname}:${url.port || 27017}`;
const dbName = url.pathname.replace(/^\//, "") || "secondhand-db";

const client = new MongoClient(url.toString(), { serverSelectionTimeoutMS: 4000 });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const suggestedUri = () => {
  const out = new URL(uri);
  out.searchParams.delete("directConnection");
  out.searchParams.set("replicaSet", SET_NAME);
  return safeUri(out.toString());
};

try {
  await client.connect();
  const admin = client.db("admin");
  const hello = await admin.command({ hello: 1 });
  if (hello.setName) {
    ok(`MongoDB (${safeUri(uri)}) ya es el replica set «${bold(hello.setName)}».`);
    if (!uri.includes("replicaSet=")) info(`Pon en secondhand-api/.env: MONGODB_URI=${suggestedUri()}`);
    process.exit(0);
  }

  try {
    await admin.command({ replSetGetStatus: 1 });
  } catch (err) {
    if (err.codeName === "NoReplicationEnabled") {
      fail(red("La replicación no está activada en este MongoDB."));
      console.log(`
  1. Abre PowerShell como administrador y añade al final del mongod.cfg (Windows: C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.cfg):

       replication:
         replSetName: ${SET_NAME}

  2. Reinicia el servicio:  Restart-Service MongoDB
  3. Vuelve a lanzar:       npm run mongo:replset
`);
      process.exit(1);
    }
    if (err.codeName !== "NotYetInitialized") throw err;
  }

  info(`Iniciando el replica set «${SET_NAME}» con un nodo (${hostPort})…`);
  await admin.command({ replSetInitiate: { _id: SET_NAME, members: [{ _id: 0, host: hostPort }] } });
  for (let i = 0; i < 30; i++) {
    const state = await admin.command({ hello: 1 });
    if (state.isWritablePrimary) {
      ok(green(`Listo: «${SET_NAME}» es primario y ya admite transacciones (base ${dbName} intacta).`));
      warn(`Cambia en secondhand-api/.env:  MONGODB_URI=${suggestedUri()}`);
      process.exit(0);
    }
    await sleep(500);
  }
  fail(red("El replica set no llegó a primario en 15 s. Mira el log de MongoDB."));
  process.exit(1);
} catch (err) {
  fail(red(`No se pudo comprobar MongoDB (${safeUri(uri)}): ${err.message}`));
  process.exit(1);
} finally {
  await client.close().catch(() => {});
}
