const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { tmpdir } = require("node:os");
const { createRequire } = require("node:module");
const { DatabaseSync } = require("node:sqlite");
const { setTimeout: pause } = require("node:timers/promises");

function toolchain() {
  for (const bin of (process.env.PATH || "").split(path.delimiter)) {
    if (path.basename(bin) !== ".bin") continue;
    const manifest = path.resolve(bin, "../wrangler/package.json");
    if (fs.existsSync(manifest) && require(manifest).version === "4.171.0") return createRequire(manifest);
  }
  throw new Error("Use npm exec --package=wrangler@4.171.0 -- node qa-calendar.cjs");
}

function beforeDeadline(task) {
  let timeout;
  return Promise.race([task, new Promise((_, reject) => {
    timeout = setTimeout(() => reject(new Error("Local operation blocked waiting for Calendar")), 2000);
  })]).finally(() => clearTimeout(timeout));
}

async function run() {
  const requireTool = toolchain();
  const { buildSync } = requireTool("esbuild");
  const { Miniflare, Response, convertV4MiniflareOptions } = requireTool("miniflare");
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, "wrangler.jsonc"), "utf8"));
  const file = buildSync({
    absWorkingDir: __dirname, entryPoints: ["cloudflare-worker.mjs"], bundle: true, write: false,
    format: "esm", platform: "node", external: ["cloudflare:workers"],
    banner: { js: 'import * as crypto from "node:crypto"; const require = name => { if (name === "node:crypto") return crypto; throw new Error("Unexpected module"); };' }
  }).outputFiles[0].text;

  const url = "https://script.google.com/macros/s/local-runtime-test/exec";
  const secret = "fixture-runtime-calendar", key = "fixture-runtime-admin";
  const state = fs.mkdtempSync(path.join(tmpdir(), "tosilab-gcal-runtime-"));
  const requests = [];
  let release, started, deleted;
  const gate = new Promise(resolve => { release = resolve; });
  const createStarted = new Promise(resolve => { started = resolve; });
  const deleteFinished = new Promise(resolve => { deleted = resolve; });
  const worker = new Miniflare(convertV4MiniflareOptions({
    cf: { country: "AR" }, resourcePersistencePath: state, logRequests: false,
    workers: [{
      modules: true, script: file, stripCfConnectingIp: false,
      compatibilityDate: config.compatibility_date, compatibilityFlags: config.compatibility_flags,
      bindings: { GCAL_WEBHOOK_URL: url, GCAL_WEBHOOK_SECRET: secret,
        TOSILAB_AGENDA_KEY: key, TOSILAB_RATE_LIMIT_HMAC_KEY: "fixture-runtime-hmac" },
      durableObjects: { CALENDAR: { className: "BookingCalendar", useSQLite: true } },
      async outboundService(request) {
        if (request.url !== url || request.method !== "POST") return new Response("Unexpected fixture request", { status: 500 });
        const payload = await request.json();
        assert.equal(payload.token, secret);
        requests.push(payload.action);
        if (payload.action === "create") {
          started();
          await gate;
          return Response.json({ ok: true, eventId: "late-fixture@google.com" });
        }
        if (payload.action === "delete") {
          assert.equal(payload.eventId, "late-fixture@google.com");
          deleted();
          return Response.json({ ok: true, deleted: true });
        }
        return new Response("Unexpected action", { status: 500 });
      }
    }]
  }));
  async function call(route, body) {
    const result = await worker.dispatchFetch("http://localhost/api/agenda/" + route, {
      method: body ? "POST" : "GET",
      headers: { "CF-Connecting-IP": "192.0.2.7", Authorization: "Bearer " + key, "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    return { status: result.status, ...await result.json() };
  }
  let id;
  try {
    const service = "cuerpo-completo";
    const date = new Date(Date.now() + 24 * 3600000);
    while (date.getUTCDay() === 0) date.setUTCDate(date.getUTCDate() + 1);
    const day = date.toISOString().slice(0, 10);
    const availability = await call(`availability?day=${day}&service=${service}`);
    assert.equal(availability.status, 200);
    const [time] = availability.available;
    const pending = await call("hold", { day, time, service, client_name: "Cliente QA" });
    assert.equal(pending.status, 201);
    id = pending.id;
    assert.equal(requests.length, 0);
    let elapsed = performance.now();
    const confirmed = await beforeDeadline(call("admin", { action: "confirm", day, id }));
    assert.equal(confirmed.status, 200);
    const confirmMs = performance.now() - elapsed;
    await beforeDeadline(createStarted);
    elapsed = performance.now();
    const cancelled = await beforeDeadline(call("admin", { action: "cancel", day, id }));
    assert.equal(cancelled.status, 200);
    const cancelMs = performance.now() - elapsed;
    assert.deepEqual(requests, ["create"]);
    release();
    await beforeDeadline(deleteFinished);
    await pause(20);
    assert.deepEqual(requests, ["create", "delete"]);
    console.log(`Local workerd response before external release: confirm ${confirmMs.toFixed(1)} ms; cancel ${cancelMs.toFixed(1)} ms.`);
  } finally {
    release();
    await worker.dispose();
  }
  const files = fs.readdirSync(state, { recursive: true }).filter(name => name.endsWith(".sqlite"));
  let archive;
  for (const name of files) {
    const db = new DatabaseSync(path.join(state, name), { readOnly: true });
    try {
      if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'appointment_history'").get()) continue;
      archive = db.prepare("SELECT status, google_calendar_event_id FROM appointment_history WHERE id = ?").get(id);
      assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
    } finally { db.close(); }
  }
  assert.equal(archive?.status, "cancelled");
  assert.equal(archive.google_calendar_event_id, "late-fixture@google.com");
  for (const missing of [
    { durableObjects: { CALENDAR: { className: "BookingCalendar", useSQLite: true } } },
    { bindings: { TOSILAB_AGENDA_KEY: key } }
  ]) {
    const disabled = new Miniflare(convertV4MiniflareOptions({
      workers: [{ modules: true, script: file, compatibilityDate: config.compatibility_date,
        compatibilityFlags: config.compatibility_flags, ...missing }]
    }));
    try {
      for (const route of ["catalog", "availability", "hold", "admin", "admin/history", "admin/clients", "admin/finance",
        "admin/vouchers", "admin/statistics", "admin/followups", "admin/planning"]) {
        const unavailable = await disabled.dispatchFetch("http://localhost/api/agenda/" + route,
          { method: route === "hold" ? "POST" : "GET" });
        assert.equal(unavailable.status, 503);
        assert.equal(unavailable.headers.get("cache-control"), "no-store");
        assert.deepEqual(await unavailable.json(), { error: "agenda_disabled" });
      }
      assert.equal((await disabled.dispatchFetch("http://localhost/api/agenda/funnel")).status, 404);
    } finally { await disabled.dispose(); }
  }
  console.log("PASS: workerd waitUntil, delayed CREATE, compensating DELETE, SQLite integrity and no-store when disabled (mock only).");
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
