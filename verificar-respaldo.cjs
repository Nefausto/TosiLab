const { createHash } = require("node:crypto");
const { closeSync, createReadStream, existsSync, openSync, readSync, realpathSync, statSync } = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const coreTables = ["appointments", "appointment_history", "booking_catalog"];
const optionalTables = ["agenda_clients", "agenda_finance_movements", "agenda_vouchers"];
const sidecars = ["-wal", "-shm", "-journal"];

function standalone(file) {
  if (!statSync(file).isFile() || sidecars.some(suffix => existsSync(file + suffix))) {
    throw new Error("El respaldo debe ser una exportación SQLite autónoma, sin archivos WAL, SHM ni journal.");
  }
  const handle = openSync(file, "r");
  const header = Buffer.alloc(20);
  try { readSync(handle, header, 0, header.length, 0); }
  finally { closeSync(handle); }
  if (header.subarray(0, 16).toString("ascii") !== "SQLite format 3\0") throw new Error("El archivo no tiene una cabecera SQLite válida.");
  // Node 22.13 cannot open immutable SQLite URIs. Never let a read create WAL sidecars.
  if (header[18] !== 1 || header[19] !== 1) throw new Error("La exportación requiere una copia autónoma en modo journal DELETE para verificarla sin escribir.");
}

async function digest(file) {
  const sha256 = createHash("sha256");
  for await (const chunk of createReadStream(file)) sha256.update(chunk);
  return sha256.digest("hex");
}

async function verifyBackup(input, expected) {
  const file = realpathSync(input);
  const relative = path.relative(realpathSync(__dirname), file);
  if (!relative || (!path.isAbsolute(relative) && !relative.startsWith(".." + path.sep))) {
    throw new Error("La exportación debe estar fuera del repositorio.");
  }
  if (expected && !/^[a-f0-9]{64}$/i.test(expected)) throw new Error("El SHA-256 esperado no es válido.");
  standalone(file);
  const sha256 = await digest(file);
  if (expected && expected.toLowerCase() !== sha256) throw new Error("El SHA-256 no coincide.");
  let database, counts;
  try {
    database = new DatabaseSync(file, { readOnly: true });
    database.exec("PRAGMA trusted_schema = OFF; PRAGMA query_only = ON");
    const check = database.prepare("PRAGMA integrity_check(1)").get();
    if (check?.integrity_check !== "ok") throw new Error("Falló la comprobación de integridad SQLite.");
    if (database.prepare("SELECT 1 FROM pragma_foreign_key_check LIMIT 1").get()) {
      throw new Error("La exportación contiene violaciones de claves foráneas.");
    }
    const hasTable = database.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = ?");
    if (coreTables.some(table => !hasTable.get(table))) throw new Error("Faltan tablas de Agenda en la exportación.");
    if (database.prepare(`SELECT 1 FROM appointments AS active
      INNER JOIN appointment_history AS history ON history.id = active.id LIMIT 1`).get()) {
      throw new Error("Hay turnos duplicados entre la agenda activa y el historial.");
    }
    counts = Object.fromEntries([...coreTables, ...optionalTables].filter(table => hasTable.get(table)).map(table =>
      [table, database.prepare("SELECT count(*) AS total FROM " + table).get().total]));
  } catch (error) {
    if (error.code) throw new Error("No se pudo verificar SQLite. No se imprime el detalle de la base.");
    throw error;
  } finally {
    database?.close();
  }
  standalone(file);
  if (await digest(file) !== sha256) throw new Error("La exportación cambió durante la comprobación.");
  return { sha256, integrity: "ok", foreignKeys: "ok", duplicateActiveHistory: 0, counts };
}

if (require.main === module) {
  const [, , file, expected, ...rest] = process.argv;
  if (!file || rest.length) {
    console.error("Uso: node verificar-respaldo.cjs <exportación-fuera-del-repositorio> [sha256]");
    process.exitCode = 1;
  } else {
    verifyBackup(file, expected).then(report => console.log(JSON.stringify(report, null, 2))).catch(error => {
      console.error(error.code ? "No se pudo leer la exportación local." : error.message);
      process.exitCode = 1;
    });
  }
}

module.exports = { verifyBackup };
