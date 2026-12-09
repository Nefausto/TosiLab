const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { createAgenda } = require("./agenda.js");
const { createOriginKey } = require("./origin-context.js");

const clock = Date.parse("2026-12-09T18:00:00Z");
const route = new URL("http://localhost/api/agenda/admin/statistics?period=custom&from=2026-09-01&to=2026-12-09");
const runs = 41;
const volumes = [100, 1000, 5000, 10000, 25000];
const quantiles = data => {
  const sorted = [...data].sort((a, b) => a - b);
  return [0.5, 0.95, 0.99].map(p => Number(sorted[Math.ceil(sorted.length * p) - 1].toFixed(3)));
};

async function measure(size) {
  const db = new DatabaseSync(":memory:");
  let sample;
  const statements = new Map();
  const time = (key, operation) => {
    if (!sample) return operation();
    const start = performance.now();
    try { return operation(); } finally { sample[key] += performance.now() - start; }
  };
  const adapter = {
    exec: (...args) => time("sql", () => db.exec(...args)),
    prepare(sql) {
      const statement = time("sql", () => db.prepare(sql));
      return Object.fromEntries(["all", "get", "run"].map(method => [method, (...args) => {
        if (sample && method === "all" && sql.includes("appointment_history") && !statements.has(sql)) statements.set(sql, args);
        return time("sql", () => statement[method](...args));
      }]));
    }
  };
  const auth = "Bearer fixture-statistics-profile";
  const agenda = createAgenda(adapter, auth, { now: () => clock, originHmacConfigured: true });
  try {
    const insert = db.prepare(`INSERT INTO appointment_history (id, day, time, status, record_type, service_id,
      service_name_snapshot, service_price_snapshot, service_duration_snapshot, service_price_mode_snapshot,
      start_at_ms, end_at_ms, updated_at) VALUES (?, ?, ?, 'completed', 'booking', 'fixture', 'QA', 12345, 5, 'fixed', ?, ?, ?)`);
    db.exec("BEGIN");
    for (let i = 0; i < size; i++) {
      const offset = Math.floor(i / 288);
      const start = Date.parse("2026-09-01T03:00:00Z") + offset * 86400000 + (i % 288) * 300000;
      const date = new Date(start - 10800000).toISOString();
      insert.run("qa-" + i, date.slice(0, 10), date.slice(11, 16), start, start + 300000, start + 300000);
    }
    db.exec("COMMIT");
    const request = { method: "GET", headers: { authorization: auth } };
    const origin = createOriginKey("fixture-statistics-origin", "192.0.2.240");
    const timings = { total: [], sql: [], json: [], other: [] };
    let status, result;
    for (let i = -3; i < runs; i++) {
      sample = { sql: 0, json: 0 };
      let serializing;
      const started = performance.now();
      await agenda(request, {
        writeHead(code) { status = code; serializing = performance.now(); },
        end(text) { sample.json = performance.now() - serializing; result = text; }
      }, route, origin);
      const total = performance.now() - started;
      if (i >= 0) {
        timings.total.push(total);
        timings.sql.push(sample.sql);
        timings.json.push(sample.json);
        timings.other.push(Math.max(0, total - sample.sql - sample.json));
      }
      sample = undefined;
    }
    const json = JSON.parse(result);
    assert.equal(status, size > 20000 ? 422 : 200);
    if (status === 200) assert.equal(json.counts.completed, size);
    else assert.equal(json.error, "statistics_range_too_large");
    const plans = Array.from(statements, ([sql, args]) =>
      db.prepare("EXPLAIN QUERY PLAN " + sql).all(...args).map(row => row.detail));
    return { rows: size, status, samples: runs, responseBytes: Buffer.byteLength(result),
      timingMs: Object.fromEntries(Object.entries(timings).map(([name, samples]) => [name, quantiles(samples)])),
      ...(size === 10000 ? { plans } : {}) };
  } finally { db.close(); }
}

(async () => {
  const results = [];
  for (const volume of volumes) results.push(await measure(volume));
  console.log(JSON.stringify({ percentiles: ["p50", "p95", "p99"], results }, null, 2));
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
