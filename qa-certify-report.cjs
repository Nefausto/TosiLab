const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const seconds = { INTENSIVE: 7200, SOAK: 28800, DAILY: 86400, "DAILY-PILOT": 65 };
const [reportPath, profile] = process.argv.slice(2);
assert.ok(reportPath && Object.hasOwn(seconds, profile) && process.argv.length === 4);
const file = fs.realpathSync(reportPath);
const root = path.dirname(file);
assert.equal(path.basename(file), "commercial-results.json");
assert.match(path.basename(root), /^tosilab-qa-/);
const results = JSON.parse(fs.readFileSync(file, "utf8"));
assert.equal(results.isolation, "Wrangler loopback, generated fixture data");
assert.equal(results.profile, profile);
assert.equal(results.state, "passed");
assert.equal(results.scheduled_seconds, seconds[profile]);
assert.ok(results.elapsed_ms >= seconds[profile] * 1000);
assert.equal(results.unexpected_http_errors, 0);
assert.equal(results.integrity.sqlite, "ok");
assert.equal(results.integrity.overlaps, 0);
assert.equal(results.integrity.foreign_key_violations, 0);
assert.equal(results.interrupted, true);
assert.equal(results.droppedReply, true);

function readFixture(subdir, verify) {
  const directory = path.join(root, subdir);
  for (const name of fs.readdirSync(directory, { recursive: true }).filter(item => item.endsWith(".sqlite"))) {
    const db = new DatabaseSync(path.join(directory, name), { readOnly: true });
    try {
      if (db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'appointment_history'").get()) return verify(db);
    } finally { db.close(); }
  }
  assert.fail("missing isolated agenda database");
}
const projections = db => db.prepare(`SELECT id, client_id, service_price_snapshot, service_duration_snapshot, google_calendar_event_id
  FROM appointment_history ORDER BY id`).all();
const original = readFixture("initial-state", projections);
const metrics = readFixture("state", db => {
  const count = sql => db.prepare(sql).get().n;
  assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  const history = new Map(projections(db).map(row => [row.id, row]));
  for (const row of original) assert.deepEqual(history.get(row.id), row);
  assert.equal(count("SELECT count(*) AS n FROM appointments a INNER JOIN appointment_history h ON a.id = h.id"), 0);
  assert.equal(count(`SELECT count(*) AS n FROM appointments a INNER JOIN appointments b
    ON a.id < b.id AND a.day = b.day AND a.start_at_ms < b.end_at_ms AND b.start_at_ms < a.end_at_ms`), 0);
  assert.equal(count(`SELECT count(*) AS n FROM (
    SELECT voucher_id, booking_id FROM agenda_finance_movements WHERE kind = 'voucher_redeem'
    GROUP BY voucher_id, booking_id HAVING count(*) > 1)`), 0);
  assert.equal(count("SELECT count(*) AS n FROM sqlite_master WHERE type = 'trigger' AND name = 'qa_interrupt_payment'"), 0);
  const cash = count(`SELECT COALESCE(SUM(CASE
    WHEN kind IN ('payment','partial_payment','deposit','balance_payment','other_income','voucher_sale','expense_refund') THEN amount_minor
    WHEN kind IN ('refund','voucher_refund','expense_payment') THEN -amount_minor
    ELSE 0 END),0) AS n FROM agenda_finance_movements WHERE id LIKE 'c0110000-%'`);
  assert.equal(cash, results.expected_cash_increase_minor);
  return { history_rows: history.size, original_snapshots: original.length, cash_delta_minor: cash };
});
console.log(JSON.stringify({ profile, state: "verified", rounds: results.completed_rounds, http: results.requests,
  restarts: results.restarts, metrics }, null, 2));
