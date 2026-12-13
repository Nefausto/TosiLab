const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { test } = require("node:test");
const { verifyBackup } = require("./verificar-respaldo.cjs");
const { createAgenda } = require("./agenda.js");

function temporary(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tosi-verify-backup-"));
  t.after(() => {
    for (const entry of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, entry));
    fs.rmdirSync(dir);
  });
  return dir;
}

function fixture(t, extra = "") {
  const file = path.join(temporary(t), "synthetic.sqlite");
  const db = new DatabaseSync(file);
  try {
    db.exec(`CREATE TABLE booking_catalog (id TEXT PRIMARY KEY);
      CREATE TABLE appointments (id TEXT PRIMARY KEY, name TEXT);
      CREATE TABLE appointment_history (id TEXT PRIMARY KEY);
      INSERT INTO appointments VALUES ('fixture-booking', 'Nombre ficticio no publicable');
      ${extra}`);
  } finally { db.close(); }
  return file;
}

test("verifies a standalone copy and reports a checksum and counts without row contents", async t => {
  const file = fixture(t);
  const initial = fs.readFileSync(file);
  const report = await verifyBackup(file);
  assert.equal(report.counts.appointments, 1);
  assert.equal(report.integrity, "ok");
  assert.match(report.sha256, /^[a-f0-9]{64}$/);
  assert.doesNotMatch(JSON.stringify(report), /Nombre ficticio|fixture-booking/);
  assert.deepEqual(await verifyBackup(file, report.sha256), report);
  assert.deepEqual(fs.readFileSync(file), initial);
  await assert.rejects(verifyBackup(file, "0".repeat(64)), /no coincide/);
});

test("refuses a partial snapshot with an adjacent WAL", async t => {
  const file = fixture(t);
  fs.writeFileSync(file + "-wal", "");
  await assert.rejects(verifyBackup(file), /autónoma/);
});

test("does not open a WAL-mode database or create sidecars", async t => {
  const file = fixture(t);
  const db = new DatabaseSync(file);
  try { db.exec("PRAGMA journal_mode = WAL"); }
  finally { db.close(); }
  await assert.rejects(verifyBackup(file), /journal DELETE/);
  assert.equal(fs.existsSync(file + "-wal"), false);
});

test("rejects violations and duplicate state across the two appointment tables", async t => {
  const duplicate = fixture(t, "INSERT INTO appointment_history VALUES ('fixture-booking')");
  await assert.rejects(verifyBackup(duplicate), /duplicados/);
  const orphan = fixture(t, `PRAGMA foreign_keys = OFF;
    CREATE TABLE fixture_ref (right_id TEXT REFERENCES booking_catalog(id));
    INSERT INTO fixture_ref VALUES ('missing');`);
  await assert.rejects(verifyBackup(orphan), /foráneas/);
});

test("verifies an autonomous SQLite export of the real candidate schema", async t => {
  const file = path.join(temporary(t), "export.sqlite");
  const database = new DatabaseSync(":memory:");
  try {
    createAgenda(database, "Bearer fixture-only");
    database.prepare("VACUUM INTO ?").run(file);
  } finally { database.close(); }
  const report = await verifyBackup(file);
  assert(report.counts.booking_catalog > 0);
  assert.equal(report.counts.appointments, 0);
  assert.equal(report.counts.agenda_finance_movements, 0);
});
