const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { compileFunction } = require("node:vm");
const { createAgenda } = require("./agenda.js");

const dir = fs.mkdtempSync(path.join(tmpdir(), "tosilab-migrations-"));
const key = "Bearer fixture-migrations-only";
const day = "2030-01-07";
const now = Date.parse(day + "T11:50:00Z");
const options = { now: () => now, originHmacConfigured: true };
const marks = db => db.prepare("SELECT version FROM schema_migrations ORDER BY version").all().map(row => row.version);
const integrity = db => assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
console.log("QA migration artifacts:", dir);

for (const revision of ["764608f", "358f1f7"]) {
  const source = execFileSync("git", ["show", revision + ":agenda.js"], { cwd: __dirname, encoding: "utf8" });
  const legacy = { exports: {} };
  compileFunction(source, ["module", "exports", "require"])(legacy, legacy.exports, require);
  const file = path.join(dir, revision + ".sqlite");
  let original;
  let intervals;
  let db = new DatabaseSync(file);
  try {
    legacy.exports.createAgenda(db, key, options);
    original = marks(db);
    db.prepare("UPDATE booking_catalog SET price = 12345 WHERE id = 'cuerpo-completo'").run();
    const cols = new Set(db.prepare("PRAGMA table_info(appointments)").all().map(row => row.name));
    for (const [i, status] of ["confirmed", "blocked", "pending", "pending"].entries()) {
      const fields = { id: "qa-" + i, day, time: String(9 + i).padStart(2, "0") + ":00",
        status, expires: status === "pending" ? now + (i === 2 ? 60000 : -1000) : null };
      if (cols.has("start_at_ms")) {
        fields.start_at_ms = Date.parse(day + "T12:00:00Z") + i * 3600000;
        fields.end_at_ms = fields.start_at_ms + (i === 0 ? 35 : 60) * 60000;
      }
      const keys = Object.keys(fields);
      db.prepare(`INSERT INTO appointments (${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")})`).run(...Object.values(fields));
    }
    if (cols.has("start_at_ms")) intervals = db.prepare("SELECT start_at_ms, end_at_ms FROM appointments WHERE id <> 'qa-3' ORDER BY id").all();
    integrity(db);
  } finally { db.close(); }
  fs.copyFileSync(file, file + ".initial");
  db = new DatabaseSync(file);
  try {
    db.exec(`CREATE TRIGGER qa_interrupt_migration BEFORE INSERT ON schema_migrations
      WHEN NEW.version = 'attribution-v8' BEGIN SELECT RAISE(ABORT, 'qa interrupted migration'); END`);
    assert.throws(() => createAgenda(db, key, options), /qa interrupted migration/);
    assert.equal(marks(db).includes("attribution-v8"), false);
    assert.equal(db.prepare("SELECT COUNT(*) AS total FROM sqlite_master WHERE type = 'table' AND name = 'agenda_campaigns'").get().total, 0);
    integrity(db);
    db.exec("DROP TRIGGER qa_interrupt_migration");
  } finally { db.close(); }
  for (let i = 0; i < 2; i++) {
    db = new DatabaseSync(file);
    try {
      createAgenda(db, key, options);
      integrity(db);
      assert.equal(db.prepare("SELECT price FROM booking_catalog WHERE id = 'cuerpo-completo'").get().price, 12345);
      assert.deepEqual(db.prepare("SELECT status FROM appointments ORDER BY id").all().map(row => row.status), ["confirmed", "blocked", "pending"]);
      if (intervals) assert.deepEqual(db.prepare("SELECT start_at_ms, end_at_ms FROM appointments ORDER BY id").all(), intervals);
      assert.equal(db.prepare("SELECT status FROM appointment_history WHERE id = 'qa-3'").get().status, "expired");
      for (const mark of ["catalog-v2", "interval-v3", "states-v4"]) assert.equal(marks(db).filter(item => item === mark).length, 1);
      for (const mark of ["calendar-event-v5", "clients-v6", "client-links-v7", "attribution-v8", "finance-v9",
        "finance-agreements-v10", "vouchers-v11", "followups-v12", "planning-v14"]) {
        assert.equal(marks(db).filter(item => item === mark).length, 1, mark);
      }
      assert.equal(marks(db).includes("local-funnel-v13"), false);
      assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
    } finally { db.close(); }
  }
  const restored = path.join(dir, revision + ".restored.sqlite");
  fs.copyFileSync(file + ".initial", restored);
  db = new DatabaseSync(restored, { readOnly: true });
  try {
    assert.deepEqual(marks(db), original);
    assert.equal(db.prepare("SELECT COUNT(*) AS total FROM appointments").get().total, 4);
    assert.equal(db.prepare("SELECT price FROM booking_catalog WHERE id = 'cuerpo-completo'").get().price, 12345);
    integrity(db);
  } finally { db.close(); }
  console.log(revision, "interrupted migration, two starts and rollback copy: PASS");
}
