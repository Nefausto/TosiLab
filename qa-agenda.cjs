const assert = require("node:assert/strict");
const { spawn, spawnSync } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const fs = require("node:fs");
const { createServer } = require("node:net");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { setTimeout: wait } = require("node:timers/promises");
const { measureBytes } = require("./qa-storage.cjs");
const { publicPages } = require("./business-location.cjs");
const { pagePath } = require("./site-pages.cjs");

const fixtureCatalog = [
  { name: "Sesion ficticia QA", service_type: "massage", price_mode: "fixed", price: 12345, duration_minutes: 35, booking_mode: "appointment" },
  { name: "Consulta ficticia QA", service_type: "consultation", price_mode: "quote", price: null, duration_minutes: null, booking_mode: "inquiry" }
];
async function openHistoryActions(results) {
  const toggle = results.getByRole("button", { name: /^Acciones del turno/ });
  if (await toggle.getAttribute("aria-expanded") === "false") await toggle.click();
}
const expectedWhatsApp = "https://wa.me/5492216324432";

function assertWhatsApp(request, lines) {
  assert.equal(request.method, "GET");
  const url = new URL(request.url);
  assert.equal(url.origin + url.pathname, expectedWhatsApp);
  assert.equal(url.username + url.password + url.hash, "");
  assert.deepEqual([...url.searchParams], [["text", lines.join("\n")]]);
}

function withCalendar(state, readOnly, task) {
  for (const file of fs.readdirSync(state, { recursive: true }).filter(file => file.endsWith(".sqlite"))) {
    const db = new DatabaseSync(path.join(state, file), { readOnly });
    try {
      if (db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'appointment_history'").get()) return task(db);
    } finally { db.close(); }
  }
  throw new Error("isolated Durable Object SQLite not found");
}

function calendarState(state) {
  return withCalendar(state, true, db => {
    assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
    db.exec("BEGIN");
    try {
      return Object.fromEntries(["appointments", "appointment_history", "booking_catalog", "agenda_settings", "agenda_weekly_hours", "agenda_exceptions", "agenda_clients", "agenda_client_merges", "agenda_campaigns", "agenda_attributions", "agenda_finance_accounts", "agenda_finance_movements", "agenda_finance_agreements", "agenda_finance_agreement_versions", "agenda_finance_agreement_applications", "agenda_vouchers", "agenda_voucher_events", "agenda_followups", "agenda_followup_templates", "agenda_goals", "agenda_planning_baseline"]
        .map(table => [table, db.prepare(`SELECT * FROM ${table} ORDER BY ${{
          agenda_attributions: "subject_type, subject_id, dimension, revision", agenda_finance_agreement_versions: "agreement_id, revision"
        }[table] || "rowid"}`).all()]));
    } finally { db.exec("ROLLBACK"); }
  });
}

function shiftDay(day, offset) {
  return new Date(Date.parse(day + "T00:00:00Z") + offset * 86400000).toISOString().slice(0, 10);
}

function tool(name, version) {
  for (const bin of (process.env.PATH || "").split(path.delimiter)) {
    if (path.basename(bin) !== ".bin") continue;
    const dir = path.resolve(bin, "..", name);
    const manifest = path.join(dir, "package.json");
    if (fs.existsSync(manifest) && require(manifest).version === version) return dir;
  }
  throw new Error(`Run via npm exec with ${name}@${version} on PATH (see AGENDA.md).`);
}

async function freePort() {
  const socket = createServer();
  await new Promise((resolve, reject) => {
    socket.once("error", reject);
    socket.listen(0, "127.0.0.1", resolve);
  });
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  return port;
}

function run() {
  const cli = path.join(tool("wrangler", "4.171.0"), "bin", "wrangler.js");
  const engine = process.env.TOSILAB_QA_BROWSER || "chromium";
  assert.ok(["chromium", "firefox", "webkit"].includes(engine), "unsupported QA browser");
  const playwright = require(tool("playwright", "1.58.2"));
  return verify(cli, playwright[engine]);
}

async function verify(cli, browserType) {
  const resultRoot = path.resolve(process.env.TOSILAB_QA_RESULTS || tmpdir());
  fs.mkdirSync(resultRoot, { recursive: true });
  const relativeRoot = path.relative(fs.realpathSync(__dirname), fs.realpathSync(resultRoot));
  assert.ok(relativeRoot && (path.isAbsolute(relativeRoot) || relativeRoot === ".." || relativeRoot.startsWith(".." + path.sep)),
    "QA results must stay outside the repository");
  const dir = fs.mkdtempSync(path.join(resultRoot, "tosilab-qa-"));
  const state = path.join(dir, "state");
  const snapshot = path.join(dir, "initial-state");
  const restored = path.join(dir, "restored-state");
  const log = path.join(dir, "wrangler.log");
  const key = randomBytes(24).toString("hex");
  const hmac = randomBytes(32).toString("hex");
  console.log("QA artifacts:", dir);
  for (const file of ["cloudflare-worker.mjs", "agenda.js", "agenda-statistics.js", "agenda-calendar.js", "agenda-clients.js", "agenda-attribution.js", "agenda-finance.js", "agenda-finance-agreements.js", "agenda-finance-corrections.js", "agenda-finance-report.js", "agenda-vouchers.js", "agenda-voucher-report.js", "agenda-followups.js", "agenda-funnel.js", "agenda-planning.js", "origin-context.js", "wrangler.jsonc", "reorganizar.cjs"]) {
    fs.copyFileSync(path.join(__dirname, file), path.join(dir, file));
  }
  const config = JSON.parse(fs.readFileSync(path.join(dir, "wrangler.jsonc"), "utf8"));
  assert.equal(config.durable_objects.bindings[0].remote, undefined);
  for (const file of ["agenda.html", "agenda-admin.js", "agenda-statistics-ui.js", "agenda-statistics-export.mjs", "agenda-planning-ui.js", "agenda-clients-ui.js", "agenda-followups-ui.js", "agenda-attribution-ui.js", "agenda-finance-ui.js", "agenda-finance-report-ui.js", "agenda-vouchers-ui.js", "agenda-panel.css", "styles.css", "script.js", "agenda-funnel-web.js", "mascot.css", "mascot.js", "assets"]) {
    fs.cpSync(path.join(__dirname, file), path.join(dir, file), { recursive: true });
  }
  for (const file of ["robots.txt", "sitemap.xml", "_headers"]) fs.copyFileSync(path.join(__dirname, file), path.join(dir, file));
  for (const file of ["business-location.cjs", "site-pages.cjs", "biblioteca-ejercicios.html", "biblioteca-ejercicios.css", "biblioteca-ejercicios.js", "ejercicios-catalogo.js", "agenda-voucher-art.mjs", "agenda-modalities.js", "agenda-packs.js"]) {
    fs.copyFileSync(path.join(__dirname, file), path.join(dir, file));
  }
  for (const file of publicPages) fs.copyFileSync(pagePath(file), path.join(dir, file));
  const build = spawnSync(process.execPath, ["reorganizar.cjs"], { cwd: dir, stdio: "inherit" });
  assert.equal(build.status, 0, "asset packaging");
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const ip = "192.0.2.10";
  const localFunnel = process.env.TOSILAB_QA_FUNNEL === "1";
  const env = { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" };
  for (const name of Object.keys(env)) {
    if (/^(CLOUDFLARE_|CF_API_|TOSILAB_|GCAL_WEBHOOK_)/i.test(name)) delete env[name];
  }
  let server;
  const commercialTraceLimit = 8 * 1024 ** 2;
  let commercialLogBytes = 0;
  let commercialLogTruncated = false;
  const running = () => server && server.exitCode === null && server.signalCode === null;
  async function start(storage) {
    assert.ok(!running(), "previous local Worker stopped");
    server = spawn(process.execPath, [cli, "dev", "--local", "--ip", "127.0.0.1", "--port", String(port),
      "--persist-to", storage, "--var", "TOSILAB_AGENDA_KEY:" + key, "--var", "TOSILAB_RATE_LIMIT_HMAC_KEY:" + hmac,
      ...(localFunnel ? ["--var", "TOSILAB_FUNNEL_LOCAL:1"] : [])],
    { cwd: dir, env, detached: process.platform !== "win32", stdio: ["ignore", "pipe", "pipe"] });
    for (const stream of [server.stdout, server.stderr]) {
      stream.setEncoding("utf8");
      stream.on("data", chunk => {
        const text = chunk.replaceAll(key, "[fixture]").replaceAll(hmac, "[fixture]");
        if (process.env.TOSILAB_QA_MODE === "commercial") {
          const count = Buffer.byteLength(text);
          if (commercialLogTruncated || commercialLogBytes + count > commercialTraceLimit) {
            commercialLogTruncated = true;
            return;
          }
          commercialLogBytes += count;
        }
        fs.appendFileSync(log, text);
      });
    }
    for (let i = 0; i < 90 && running(); i++) {
      if (await fetch(base + "/agenda", { signal: AbortSignal.timeout(750) }).then(res => res.ok).catch(() => false)) return;
      await wait(250);
    }
    throw new Error("local Wrangler startup; see wrangler.log in QA artifacts");
  }
  async function stop() {
    if (!running() || !server.pid) return;
    if (process.platform === "win32") spawnSync("taskkill.exe", ["/PID", String(server.pid), "/T", "/F"], { stdio: "ignore" });
    else process.kill(-server.pid, "SIGTERM");
    for (let i = 0; i < 40 && running(); i++) await wait(100);
    assert.ok(!running(), "Wrangler must be stopped before inspecting SQLite");
  }
  async function api(route, { admin, payload, status = 200, origin = ip } = {}) {
    const response = await fetch(base + "/api/agenda/" + route, {
      method: payload ? "POST" : "GET",
      headers: { "CF-Connecting-IP": origin, ...(admin ? { Authorization: "Bearer " + key } : {}),
        ...(payload ? { "Content-Type": "application/json" } : {}) },
      body: payload && JSON.stringify(payload),
      signal: AbortSignal.timeout(6000)
    });
    assert.equal(response.status, status, route);
    assert.equal(response.headers.get("cache-control"), "no-store", route);
    return response.json();
  }
  let browser, traceContext, id, day, service, baseline, baselineWeek, baselineHistory, initialCatalog, past, qaClient, uiClientId, qaCampaign, uiCampaignId, financeFixture, agreementExpense, voucherFixture;
  const uiFinanceIds = new Set();
  let uiAgreementId, uiVoucherId, uiGoalId;
  try {
    await start(state);
    const funnelStatus = localFunnel ? 200 : 404;
    const funnelSample = { page: "links", session: "44444444-4444-4444-8444-444444444444", events: ["visit"] };
    await api("funnel", { status: funnelStatus, payload: funnelSample });
    await api("funnel", { status: funnelStatus, payload: funnelSample });
    await api("admin/funnel", { status: localFunnel ? 401 : 404 });
    const funnelReport = await api("admin/funnel?period=all", { admin: true, status: funnelStatus });
    if (localFunnel) assert.equal(funnelReport.sessions, 1);
    await api("admin/planning", { status: 401 });
    const model = { sessions_week: 5, rent_minor: 1000000, fixed_minor: 100000, ads_minor: 100000,
      mix: [{ weight: 1, minutes: 60, price_minor: 4000000, variable_minor: 500000, commission_bps: 1000 }] };
    await api("admin/planning", { admin: true, payload: { action: "save_baseline", inputs: model, revision: 0 } });
    const planningModel = await api("admin/planning", { admin: true, payload: {
      action: "simulate", inputs: { ...model, ads_minor: 200000 }
    } });
    assert.equal(planningModel.difference.result_minor, -100000);
    const date = new Date(new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date()) + "T00:00:00Z");
    date.setUTCDate(date.getUTCDate() + 7 - ((date.getUTCDay() + 6) % 7));
    day = date.toISOString().slice(0, 10);
    const planningGoal = await api("admin/planning", { admin: true, status: 201, payload: {
      action: "save_goal", kind: "completed", cadence: "month", day, target: 10, revision: 0
    } });
    assert.equal(planningGoal.goal.target, 10);
    const week = "admin?week=" + day;
    assert.equal("days" in await api(week, { status: 401 }), false);
    assert.equal("clients" in await api("admin/clients", { status: 401 }), false);
    qaClient = await api("admin/clients", { admin: true, status: 201, payload: {
      action: "create", first_name: "Demo", last_name: "QA", email: "qa@example.invalid", communication_consent: false
    } });
    const matches = await api("admin/clients", { admin: true, payload: { action: "search", q: "demo" } });
    assert.equal(matches.clients[0].id, qaClient.client.id);
    assert.equal(qaClient.client.communication_consent_at, null);
    const followupPath = "admin/followups";
    await api(followupPath, { status: 401 });
    const followup = (await api(followupPath, { admin: true, status: 201, payload: {
      action: "create", client_id: qaClient.client.id, kind: "manual", due_on: day
    } })).task;
    const taskUpdate = { action: "resolve", id: followup.id, revision: 1, status: "completed" };
    assert.equal((await api(followupPath, { admin: true, payload: taskUpdate })).task.status, "completed");
    await api(followupPath, { admin: true, status: 409, payload: taskUpdate });
    await api(followupPath, { admin: true, payload: {
      action: "save_template", kind: "thanks", body: "Gracias, {{nombre}}.", revision: 0
    } });
    await api(followupPath, { admin: true, status: 403, payload: {
      action: "draft", client_id: qaClient.client.id, kind: "thanks"
    } });
    const attributionPath = "admin/attribution";
    assert.equal("campaigns" in await api(attributionPath, { status: 401 }), false);
    qaCampaign = (await api(attributionPath, { admin: true, status: 201, payload: {
      action: "campaign_create", name: "Campaña ficticia QA", channel: "instagram",
      utm_source: "instagram", utm_medium: "social", utm_campaign: "tosi-qa"
    } })).campaign;
    const declared = await api(attributionPath, { admin: true, payload: {
      action: "record", type: "client", id: qaClient.client.id, dimension: "discovery",
      revision: 0, channel: "referral", evidence: "declared"
    } });
    assert.equal(declared.current.discovery.channel, "referral");
    const original = await api("admin/catalog", { admin: true });
    for (const entry of original.services.filter(item => item.active && !item.archived)) {
      await api("admin/catalog", { admin: true, payload: { action: "setActive", id: entry.id, active: false } });
    }
    const fixtureIds = [];
    for (const [sort_order, fixture] of fixtureCatalog.entries()) {
      const fields = { ...fixture, sort_order, category: "QA", description_short: "", description_long: "",
        image_ref: null, archived: false };
      const draft = await api("admin/catalog", { admin: true, payload: {
        action: "create", ...fields, active: false, show_in_booking: false, show_on_services: false
      } });
      const item = draft.services.find(entry => entry.name === fixture.name);
      assert.ok(item?.id, "test catalog draft created");
      fixtureIds.push(item.id);
      await api("admin/catalog", { admin: true, payload: {
        action: "update", id: item.id, ...fields, active: true, show_in_booking: true, show_on_services: true
      } });
    }
    [service] = fixtureIds;
    const source = await api("admin/clients", { admin: true, status: 201, payload: {
      action: "create", first_name: "Otra", last_name: "QA", communication_consent: true
    } });
    const availability = "availability?day=" + day + "&service=" + service;
    const counts = async () => (await api(week, { admin: true })).days[0].summary;
    initialCatalog = (await api("catalog")).services;
    assert.deepEqual(initialCatalog.map(item => item.id), fixtureIds);
    const hold = async (date, time, host) => (await api("hold", { origin: `192.0.2.${host}`, status: 201,
      payload: { day: date, time, service, client_name: "Cliente QA" } })).id;
    const change = (date, id, action) => api("admin", { admin: true, payload: { day: date, id, action } });
    const live = shiftDay(day, 1);
    await hold(live, "09:00", 21);
    await change(live, await hold(live, "10:00", 22), "confirm");
    await api("admin", { admin: true, status: 201, payload: { action: "block", day: live, start_time: "11:00", end_time: "12:00" } });
    const archived = shiftDay(day, 2);
    let linkedId, completedId;
    for (const [index, action] of ["complete", "cancel", "no_show"].entries()) {
      const previous = await hold(archived, `${10 + index}:00`, 30 + index);
      if (action === "cancel") {
        linkedId = previous;
        await api("admin", { admin: true, payload: {
          action: "confirm", day: archived, id: previous, client_id: source.client.id
        } });
      } else await change(archived, previous, "confirm");
      await change(archived, previous, action);
      if (action === "complete") completedId = previous;
    }
    const merged = await api("admin/clients", { admin: true, payload: {
      action: "merge", id: source.client.id, revision: source.client.revision,
      target_id: qaClient.client.id, target_revision: qaClient.client.revision
    } });
    assert.equal(merged.merge.history_count, 1);
    const individual = await api("admin/clients?id=" + qaClient.client.id + "&profile=1", { admin: true });
    assert.equal(individual.history[0].id, linkedId);
    assert.equal(individual.counts.cancelled, 1);
    assert.equal(individual.client.communication_consent_at, null);
    assert.equal("movements" in await api("admin/finance", { status: 401 }), false);
    const financeDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
    const expense = { action: "record", id: "00000000-0000-4000-8000-0000000000f1", kind: "expense",
      day: financeDay, amount_minor: 12345, category: "advertising", expense_class: "variable", campaign_id: qaCampaign.id };
    const payout = { action: "record", id: "00000000-0000-4000-8000-0000000000f2", kind: "expense_payment",
      day: financeDay, amount_minor: 12345, parent_id: expense.id, method: "transfer" };
    await api("admin/finance", { admin: true, payload: expense, status: 201 });
    await api("admin/finance", { admin: true, payload: payout, status: 201 });
    await api("admin/finance", { admin: true, payload: payout, status: 200 });
    const terms = { action: "agreement_create", id: "00000000-0000-4000-8000-0000000000a1",
      name: "Alquiler ficticio QA", kind: "monthly_rental", amount_minor: 24567 };
    await api("admin/finance", { admin: true, payload: terms, status: 201 });
    const applyRent = { action: "agreement_apply", id: "00000000-0000-4000-8000-0000000000a2",
      agreement_id: terms.id, revision: 1, day: financeDay };
    agreementExpense = await api("admin/finance", { admin: true, payload: applyRent, status: 201 });
    assert.equal(agreementExpense.application.revision, 1);
    await api("admin/finance", { admin: true, payload: applyRent, status: 200 });
    await api("admin/finance", { admin: true, payload: { ...applyRent, id: "00000000-0000-4000-8000-0000000000a3" }, status: 409 });
    await api("admin/finance", { admin: true, payload: { ...terms, action: "agreement_update", revision: 1, amount_minor: 99999 } });
    const vouchersPath = "admin/vouchers";
    assert.equal("vouchers" in await api(vouchersPath, { status: 401 }), false);
    const voucherId = "00000000-0000-4000-8000-0000000000b1";
    const issue = await api(vouchersPath, { admin: true, status: 201, payload: {
      action: "issue", id: voucherId, day: financeDay, kind: "amount", face_minor: 9000,
      buyer_name: "Comprador ficticio", beneficiary_name: "Beneficiario ficticio"
    } });
    assert.match(issue.voucher.code, /^TL-/);
    await api(vouchersPath, { admin: true, status: 201, payload: {
      action: "payment", id: "00000000-0000-4000-8000-0000000000b2", day: financeDay, voucher_id: voucherId,
      amount_minor: 9000, method: "cash"
    } });
    const useVoucher = { action: "redeem", id: "00000000-0000-4000-8000-0000000000b3", day: financeDay,
      voucher_id: voucherId, booking_id: completedId, amount_minor: 9000 };
    voucherFixture = await api(vouchersPath, { admin: true, status: 201, payload: useVoucher });
    assert.equal(voucherFixture.voucher.commercial_status, "used");
    await api(vouchersPath, { admin: true, status: 200, payload: useVoucher });
    financeFixture = await api("admin/finance?from=" + financeDay + "&to=" + financeDay, { admin: true });
    assert.equal(financeFixture.movements.length, 5);
    assert.equal(financeFixture.totals.cash_minor, -3345);
    assert.equal(financeFixture.totals.registered_expenses_minor, 36912);
    await stop();
    past = shiftDay(archived, -14);
    withCalendar(state, false, db => {
      // The API rejects past-day holds. Age only the terminal rows created above in the isolated database.
      const offset = 14 * 86400000;
      const changed = db.prepare(`UPDATE appointment_history SET day = ?, created_at = created_at - ?, updated_at = updated_at - ?,
        start_at_ms = start_at_ms - ?, end_at_ms = end_at_ms - ? WHERE day = ? AND service_id = ?`)
        .run(past, offset, offset, offset, offset, archived, service);
      assert.equal(changed.changes, 3);
      const fixture = db.prepare("UPDATE appointment_history SET client_id = ? WHERE day = ? AND service_id = ? AND status = 'completed' RETURNING id")
        .get(qaClient.client.id, past, service);
      assert.ok(fixture.id);
      assert.equal(db.prepare("PRAGMA wal_checkpoint(TRUNCATE)").get().busy, 0);
    });
    baseline = calendarState(state);
    assert.deepEqual(baseline.appointments.map(row => row.status).sort(), ["blocked", "confirmed", "pending"]);
    assert.deepEqual(baseline.appointment_history.map(row => row.status).sort(), ["cancelled", "completed", "no_show"]);
    fs.cpSync(state, snapshot, { recursive: true, errorOnExist: true, force: false });
    await start(state);
    baselineWeek = (await api(week, { admin: true })).days.map(item => item.summary);
    baselineHistory = (await api(`admin/history?from=${past}&to=${past}`, { admin: true })).rows;
    assert.equal(baselineHistory.length, 3);
    const statistics = await api(`admin/statistics?period=custom&from=${past}&to=${past}`, { admin: true });
    assert.equal(statistics.reservations, 3);
    assert.equal(statistics.counts.completed, 1);
    assert.equal(statistics.counts.cancelled, 1);
    assert.equal(statistics.counts.no_show, 1);
    assert.equal(statistics.attendance.value, 50);
    assert.equal(statistics.clients.attended, 1);
    assert.equal(statistics.clients.linkCoverage.value, 100);
    assert.equal(statistics.clients.recurring, 0);
    const paths = ["admin", "admin/catalog", "admin/settings", "admin/history", "admin/statistics",
      "admin/clients?id=" + qaClient.client.id, "admin/attribution", "admin/finance", "admin/vouchers",
      "admin/followups", "admin/planning", "admin/funnel"];
    for (const [index, route] of paths.entries()) {
      const denied = await api(route, { status: route === "admin/funnel" && !localFunnel ? 404 : 401,
        origin: "192.0.2." + (200 + index) });
      assert.deepEqual(Object.keys(denied), ["error"]);
    }
    for (const [index, route] of ["admin/clients", "admin/finance", "admin/vouchers", "admin/followups", "admin/planning"].entries()) {
      const routeOptions = { origin: "192.0.2." + (220 + index), payload: { action: "unused" } };
      assert.deepEqual(await api(route, { ...routeOptions, status: 401 }), { error: "unauthorized" });
      assert.deepEqual(Object.keys(await api(route, { ...routeOptions, status: 400, admin: true })), ["error"]);
    }
    for (const route of ["catalog", `availability?day=${day}&service=${service}`]) {
      assert.doesNotMatch(JSON.stringify(await api(route)), /qa@example\.invalid|communication_consent|voucher_id|origin_key|request_hash|cash_minor/);
    }
    assert.deepEqual(calendarState(state), baseline, "statistics must not mutate retained reservations or catalog");
    assert.ok((await api(availability)).available.includes("09:00"));
    if (process.env.TOSILAB_QA_MODE === "commercial") {
      await require("./qa-commercial.cjs").runCommercial({
        base, key, today: financeDay, day, service, dir,
        bytes: () => measureBytes(state, { sqliteOnly: true }),
        stateBytes: () => measureBytes(state),
        trace: () => ({ bytes: commercialLogBytes, cap: commercialTraceLimit, truncated: commercialLogTruncated }),
        async editOffline(task) {
          await stop();
          withCalendar(state, false, task);
          await start(state);
        },
        async auditOffline(task) {
          await stop();
          return withCalendar(state, true, task);
        },
        restart: async () => { await stop(); await start(state); }
      });
      return;
    }
    if (process.env.TOSILAB_QA_MODE === "recovery") {
      await require("./qa-recovery.cjs").auditRecovery({
        api, read: () => calendarState(state), day, service, inquiry: fixtureIds[1],
        async expireFixture(id) {
          await stop();
          withCalendar(state, false, db => {
            assert.equal(db.prepare("UPDATE appointments SET expires = ? WHERE id = ? AND status = 'pending'")
              .run(Date.now() - 1000, id).changes, 1);
          });
          await start(state);
        }
      });
      return;
    }
    if (process.env.TOSILAB_QA_MODE === "operations") {
      await require("./qa-operations.cjs").runOperations({
        base, key, day: shiftDay(day, 3), service, dir,
        read() {
          return { ...calendarState(state),
            bytes: measureBytes(state, { sqliteOnly: true }),
            securityCounters: withCalendar(state, true, db => db.prepare("SELECT COUNT(*) AS n FROM security_attempts").get().n) };
        },
        restart: async () => { await stop(); await start(state); }
      });
      return;
    }
    if (process.env.TOSILAB_QA_MODE === "expiry") {
      const opened = Date.now();
      const { id: heldId } = await api("hold", {
        status: 201, origin: "192.0.2.123", payload: { day, time: "09:00", service, client_name: "Cliente QA" }
      });
      const first = calendarState(state).appointments.find(row => row.id === heldId);
      assert.equal(first.expires - first.created_at, 60 * 60000, "the application must use its actual 60-minute TTL");
      assert.ok(!(await api(availability)).available.includes("09:00"));
      console.log("Real expiry fixture due at", new Date(first.expires).toISOString());
      while (true) {
        if (fs.existsSync(path.join(dir, "STOP"))) { console.log("Real expiry stopped by operator."); return; }
        const current = calendarState(state);
        const archivedHold = current.appointment_history.find(row => row.id === heldId);
        if (archivedHold) {
          assert.ok(Date.now() >= first.expires);
          assert.equal(archivedHold.status, "expired");
          assert.equal(archivedHold.updated_at, first.expires);
          assert.ok(!current.appointments.some(row => row.id === heldId));
          assert.ok((await api(availability)).available.includes("09:00"));
          fs.writeFileSync(path.join(dir, "real-expiry.json"), JSON.stringify({
            status: "passed", configuredMinutes: 30, elapsedSeconds: Math.round((Date.now() - opened) / 1000),
            mechanism: "workerd alarm without HTTP during the wait"
          }, null, 2) + "\n");
          console.log("PASS: unshortened 30-minute expiry and real alarm.");
          return;
        }
        assert.ok(Date.now() < first.expires + 20000, "expired hold was not archived by the runtime alarm");
        assert.ok(current.appointments.some(row => row.id === heldId), "hold disappeared without history");
        await wait(Math.max(100, Math.min(5000, first.expires - Date.now() + 100)));
      }
    }
    browser = await browserType.launch({ channel: process.env.TOSILAB_QA_CHANNEL || undefined });
    console.log("QA browser:", browserType.name(), browser.version());
    const desktop = process.env.TOSILAB_QA_DESKTOP === "1";
    const context = await browser.newContext({ viewport: desktop ? { width: 1440, height: 900 } : { width: 390, height: 844 },
      hasTouch: !desktop, timezoneId: process.env.TOSILAB_QA_TIMEZONE || "America/Argentina/Buenos_Aires",
      extraHTTPHeaders: { "CF-Connecting-IP": ip }, reducedMotion: "reduce", serviceWorkers: "block" });
    if (process.env.TOSILAB_QA_MODE === "voucher-lan") {
      await context.addInitScript(() => { Object.defineProperty(crypto, "randomUUID", { value: undefined }); });
    }
    if (process.env.TOSILAB_QA_TRACE === "1") {
      const eventLog = path.join(dir, "browser-events.ndjson");
      const record = (type, detail) => fs.appendFileSync(eventLog, JSON.stringify({ at: Date.now(), type, ...detail }) + "\n");
      await context.tracing.start({ screenshots: true, snapshots: true, sources: false });
      traceContext = context;
      context.on("page", page => {
        page.on("console", message => {
          if (message.text().startsWith("QA-FORM ")) record("form", JSON.parse(message.text().slice(8)));
        });
        page.on("pageerror", error => record("pageerror", { message: error.message }));
        page.on("response", response => {
          const url = new URL(response.url());
          if (url.origin === base && url.pathname.startsWith("/api/")) record("response", { path: url.pathname, status: response.status() });
        });
      });
      await context.addInitScript(() => {
        for (const type of ["click", "submit", "change", "invalid"]) {
          document.addEventListener(type, event => {
            const target = event.target;
            const form = target.closest?.("[data-booking-form]");
            if (!form) return;
            const button = form.querySelector('button[type="submit"]');
            console.debug("QA-FORM " + JSON.stringify({ type, page: location.pathname, target: target.tagName,
              field: target.name, associated: button.form === form, disabled: button.disabled,
              service: Boolean(form.elements.service.value), day: Boolean(form.elements.date.value),
              time: Boolean(form.elements.time.value), defaultPrevented: event.defaultPrevented }));
          }, true);
        }
      });
    }
    const handoffs = [], observations = [];
    await context.route("**/*", route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin === base) {
        if (url.pathname === "/api/agenda/funnel" && request.method() === "POST") observations.push(request.postDataJSON());
        if (process.env.TOSILAB_QA_NO_MASCOT === "1" && /^(\/mascot\.(?:js|css)$|\/assets\/mascot\/)/.test(url.pathname)) {
          return route.fulfill({ status: 404 });
        }
        return route.continue();
      }
      if (request.isNavigationRequest()) {
        handoffs.push({ url: request.url(), method: request.method() });
        return route.fulfill({ status: 204 });
      }
      return route.abort();
    });
    async function handoff(index) {
      for (let i = 0; i < 60 && !handoffs[index]; i++) await wait(100);
      assert.ok(handoffs[index], "expected outgoing navigation intercepted locally");
      return handoffs[index];
    }
    const admin = await context.newPage();
    const errors = [];
    const startupPaths = [];
    admin.on("request", request => startupPaths.push(new URL(request.url()).pathname));
    admin.on("pageerror", error => errors.push(error.message));
    await admin.goto(base + "/agenda#horarios");
    assert.equal(await admin.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches), true);
    await admin.locator("#agenda-key").fill(key);
    await admin.getByRole("button", { name: "Ingresar", exact: true }).click();
    await admin.locator("[data-week-overview]").waitFor();
    for (const route of ["admin/intake", "admin/packs"]) {
      await api(route, { admin: true, status: 404 });
      await api(route, { admin: true, payload: { action: "qa_probe" }, status: 404 });
    }
    await api("pack-hold", { payload: { action: "qa_probe" }, status: 404 });
    assert.ok(!startupPaths.some(path => /^\/api\/agenda\/admin\/(?:clients|attribution|finance|vouchers|followups|planning|statistics|funnel)$/.test(path) ||
      /agenda-(?:clients|attribution|finance|vouchers|followups|planning|statistics)-.*\.(?:m?js)$/.test(path)),
      "Agenda must not preload commercial datasets or modules");
    assert.ok(!startupPaths.some(path => path.startsWith("/ejercicios-")), "Agenda must lazy-load the library");
    if (process.env.TOSILAB_QA_MODE === "voucher-lan") {
      const events = [];
      await admin.route("**/api/agenda/admin/vouchers", async route => {
        const req = route.request();
        if (req.method() !== "POST" || req.postDataJSON().action !== "issue") return route.continue();
        const response = await route.fetch();
        events.push({ id: req.postDataJSON().id, status: response.status(), body: await response.json() });
        return events.length === 1 ? route.abort("failed") : route.fulfill({ response });
      });
      const open = admin.getByRole("button", { name: "Emitir voucher", exact: true });
      await admin.getByRole("link", { name: "Vouchers", exact: true }).click();
      await open.tap();
      const dialog = admin.locator("#voucher-editor");
      const issue = dialog.getByRole("button", { name: "Emitir voucher", exact: true });
      await dialog.getByLabel("Comprador", { exact: true }).fill("Comprador ficticio QA LAN");
      await dialog.getByLabel("Beneficiario", { exact: true }).fill("Beneficiaria ficticia QA LAN");
      const amount = dialog.getByLabel("Importe del voucher (ARS)");
      await issue.tap();
      assert.equal(await amount.evaluate(el => el === document.activeElement), true);
      assert.equal(events.length, 0);
      await amount.fill("40000,00");
      await issue.tap();
      for (let i = 0; i < 30 && !errors.length && !events.length; i++) await wait(100);
      assert.deepEqual(errors, [], "submission must not throw without randomUUID");
      assert.equal(events[0]?.status, 201);
      await dialog.getByText(/No hay conexi[oó]n|No se pudo conectar|sin conexi[oó]n|respuesta/i).waitFor({ timeout: 5000 });
      await issue.press("Enter");
      await dialog.getByRole("heading", { name: events[0].body.voucher.code, exact: true }).waitFor();
      assert.equal(events.length, 2);
      assert.equal(events[1].id, events[0].id);
      assert.equal(events[1].body.voucher.code, events[0].body.voucher.code);
      const voucher = events[0].body.voucher;
      assert.equal(voucher.expires_on, null);
      await dialog.getByRole("button", { name: "Corregir fechas" }).click();
      await dialog.getByLabel("Vencimiento (opcional)").fill("2029-12-31");
      await dialog.getByRole("button", { name: "Guardar fechas" }).click();
      await dialog.getByRole("heading", { name: voucher.code, exact: true }).waitFor();
      assert.equal((await api("admin/vouchers?id=" + voucher.id, { admin: true })).voucher.expires_on, "2029-12-31");
      const snapshot = calendarState(state);
      assert.equal(snapshot.agenda_vouchers.filter(row => row.beneficiary_name === "Beneficiaria ficticia QA LAN").length, 1);
      assert.equal(snapshot.agenda_voucher_events.filter(row => row.voucher_id === voucher.id && row.kind === "issue").length, 1);
      assert.deepEqual(errors, []);
      console.log("PASS: touch issuance without randomUUID, validation, lost response, exactly-once replay and expiry.");
      return;
    }
    if (process.env.TOSILAB_QA_MODE === "mobile-header") {
      const logout = admin.getByRole("button", { name: "Cerrar sesión", exact: true });
      await logout.focus();
      for (const width of [320, 375, 390, 414, 430, 760, 761, 1440, 390]) {
        await admin.setViewportSize({ width, height: 850 });
        const mobile = width <= 760;
        const header = admin.locator(mobile ? ".panel-brand-row" : ".panel-topline");
        await header.getByRole("button", { name: "Cerrar sesión", exact: true }).waitFor();
        assert.equal(await logout.evaluate(button => button === document.activeElement), true, "maintain focus at " + width + " px");
        const layout = await admin.evaluate(() => {
          const get = selector => document.querySelector(selector);
          const rect = selector => get(selector).getBoundingClientRect();
          const button = rect("[data-sign-out]");
          return {
            width: document.documentElement.scrollWidth,
            crumb: rect("[data-panel-topline]").height,
            brand: rect(".brand"),
            clock: rect("[data-panel-clock]"),
            clockText: get("[data-panel-clock]").textContent,
            button,
            color: getComputedStyle(get("[data-sign-out]")).backgroundColor,
            visibleLabel: getComputedStyle(get("[data-sign-out] > span")).display !== "none",
            columns: [...document.querySelectorAll(".panel-nav-group")].map(group => getComputedStyle(group).gridTemplateColumns.split(" ").length),
            minimumTarget: Math.min(...[...document.querySelectorAll(".panel-nav a")].map(link => link.getBoundingClientRect().height))
          };
        });
        assert.equal(layout.width, width);
        assert.match(layout.clockText, /^\d{2}:\d{2}$/);
        assert(layout.button.width >= 44 && layout.button.height >= 44);
        assert.equal(layout.visibleLabel, !mobile);
        assert.equal(layout.crumb === 0, mobile);
        if (mobile) {
          assert.equal(layout.color, "rgba(0, 0, 0, 0)");
          assert.deepEqual(layout.columns, [2, 2, 2]);
          assert(layout.minimumTarget >= 44);
          assert(layout.brand.right <= layout.clock.left && layout.clock.right <= layout.button.left);
          assert(layout.button.right <= width);
        }
      }
      for (const name of ["Nuevo turno", "Bloquear horario"]) await admin.getByRole("button", { name, exact: true }).waitFor();
      await admin.locator("[data-week-metrics]").waitFor();
      await logout.press("Enter");
      await admin.locator("#agenda-key").waitFor();
      assert.equal(await admin.locator(".panel-brand-row").isVisible(), false);
      assert.deepEqual(errors, []);
      console.log("PASS: mobile panel geometry, desktop restoration, keyboard focus and sign-out.");
      return;
    }
    const libraryPage = await context.newPage();
    libraryPage.on("pageerror", error => errors.push(error.message));
    await libraryPage.goto(base + "/agenda#ejercicios");
    await libraryPage.locator("#agenda-key").waitFor();
    assert.equal(await libraryPage.locator("#ejercicios iframe").getAttribute("src"), null);
    await libraryPage.locator("#agenda-key").fill(key);
    await libraryPage.getByRole("button", { name: "Ingresar", exact: true }).click();
    await libraryPage.getByRole("heading", { name: "Biblioteca de ejercicios", exact: true }).waitFor();
    assert.deepEqual(await libraryPage.locator(".panel-nav-label").allTextContents(), ["Gestión", "Comercial", "Análisis"]);
    assert.ok(await libraryPage.locator(".panel-nav-label").first().isVisible());
    const patientLink = libraryPage.getByRole("link", { name: /Pacientes y Rutinas.*En desarrollo/ });
    assert.equal(await libraryPage.getByRole("link", { name: "Biblioteca de ejercicios", exact: true }).getAttribute("aria-current"), "page");
    await libraryPage.locator("[data-exercise-notice]").waitFor();
    const library = libraryPage.frameLocator("#ejercicios iframe");
    await library.locator("#library-count").filter({ hasText: "400 de 400" }).waitFor();
    assert.equal(await library.locator("#person-picker, #routine-form, #library-editor").count(), 0);
    assert.equal((await fetch(base + "/ejercicios-demo.html")).status, 404);
    assert.equal((await fetch(base + "/ejercicios-demo.js")).status, 404);
    assert.equal(await library.locator('[data-filter="hip"], [data-filter="knee"]').count(), 0);
    await library.locator("#exercise-limb").selectOption("lower");
    await library.locator("#exercise-region").selectOption({ label: "Cadera" });
    assert.match(await library.locator("#library-count").innerText(), /^\d+ de 400/);
    assert.ok(parseInt(await library.locator("#library-count").innerText(), 10) > 0, "the hip region returns exercises");
    await library.locator("#exercise-region").selectOption({ label: "Rodilla" });
    assert.match(await library.locator("#library-count").innerText(), /40 de 400/);
    assert.equal(await library.locator("#new-exercise, [data-edit-exercise], [data-delete-exercise], [data-add-to-routine]").count(), 0);
    await library.locator("#exercise-query").fill("qz-no-resultados");
    assert.match(await library.locator("#library-count").innerText(), /0 de 400/);
    await library.locator("#exercise-query").clear();
    await library.locator("#library-next").click();
    assert.match(await library.locator("#library-page").innerText(), /gina 2 de 2/);
    assert.equal(await libraryPage.evaluate(() => localStorage.getItem("tosilab.exercise-library.v1")), null);
    assert.ok(await libraryPage.locator(".panel-nav").evaluate(nav => nav.scrollWidth <= nav.clientWidth));
    await patientLink.click();
    await libraryPage.locator("#pacientes").waitFor();
    for (const [hash, name] of [["#anamnesis", /Ficha de anamnesis/], ["#planillas", /Planillas de ejercicios/]]) {
      await libraryPage.getByRole("link", { name }).click();
      const section = libraryPage.locator(hash);
      await section.waitFor();
      assert.equal(await section.locator("input, form, iframe, a").count(), 0);
    }
    await libraryPage.screenshot({ path: path.join(dir, "panel-operativo.png") });
    await libraryPage.close();
    const modalityPage = await context.newPage();
    modalityPage.on("pageerror", error => errors.push(error.message));
    await modalityPage.goto(base + "/agenda");
    await modalityPage.locator("#agenda-key").fill(key);
    await modalityPage.getByRole("button", { name: "Ingresar", exact: true }).click();
    await modalityPage.getByRole("button", { name: "Lugares y tarifas", exact: true }).click();
    const modalityDialog = modalityPage.getByRole("dialog", { name: "Lugares y tarifas" });
    const baseForm = modalityDialog.locator("[data-modality-form]");
    await baseForm.locator('[name="id"]').selectOption("gabinete");
    assert.equal(await baseForm.locator('[name="default_price"]').inputValue(), "");
    await baseForm.locator('[name="default_price"]').fill("40000");
    await baseForm.getByRole("button", { name: "Guardar modalidad" }).click();
    await modalityDialog.getByText("Modalidad guardada.", { exact: true }).waitFor();
    await modalityDialog.getByRole("button", { name: "Por servicio" }).click();
    const rules = modalityDialog.locator("[data-modality-rules]");
    await rules.locator('[name="service_id"]').selectOption(service);
    await rules.locator('[name="modality_id"]').selectOption("gabinete");
    await rules.locator('[name="active"]').check();
    await rules.locator('[name="price"]').fill("35000");
    await rules.locator('[name="duration_minutes"]').fill("45");
    await rules.locator('[name="space_cost"]').fill("3000");
    await rules.locator('[name="extra_minutes"]').fill("15");
    await rules.getByText("Disponibilidad por día", { exact: true }).click();
    await rules.locator('[name="custom_hours"]').check();
    const monday = rules.locator(".modality-hours-row").filter({ hasText: "Lunes" });
    await monday.locator("[data-open]").check();
    await monday.locator("[data-from]").fill("09:00");
    await monday.locator("[data-to]").fill("15:00");
    await rules.getByRole("button", { name: "Guardar configuración" }).click();
    await modalityDialog.getByText("Configuración guardada.", { exact: true }).waitFor();
    const modes = await api("admin/modalities?service=" + encodeURIComponent(service), { admin: true });
    assert.equal(modes.assignments.find(item => item.modality_id === "gabinete").price, 35000);
    assert.deepEqual(modes.assignments[0].weekly_hours, [{ weekday: 1, open_minute: 540, close_minute: 900 }]);
    assert.ok(await modalityDialog.evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth));
    await modalityPage.screenshot({ path: path.join(dir, "modalidades.png") });
    await modalityDialog.getByRole("button", { name: "Cerrar", exact: true }).last().click();
    await modalityPage.getByRole("link", { name: "Agenda", exact: true }).click();
    await modalityPage.getByRole("button", { name: "Nuevo turno", exact: true }).click();
    const bookingWithMode = modalityPage.locator("#manual-booking");
    await bookingWithMode.locator("[name=service]").selectOption(service);
    await bookingWithMode.locator("[name=modality_id]").selectOption("gabinete");
    assert.equal(await bookingWithMode.locator("[name=agreed_price]").inputValue(), "35000");
    await bookingWithMode.getByText(/sugeridos · 45 min/).waitFor();
    await bookingWithMode.locator("[name=agreed_price]").fill("0");
    assert.equal(await bookingWithMode.locator("[name=agreed_price]").inputValue(), "0");
    await modalityPage.screenshot({ path: path.join(dir, "modalidad-en-turno.png") });
    if (process.env.TOSILAB_QA_MODE === "modality-lifecycle") {
      const nextMonday = shiftDay(day, 7);
      await api("admin/modalities", { admin: true, payload: { action: "save_rule", service_id: service, modality_id: "casa",
        active: true, price: null, duration_minutes: 45, direct_cost: null, space_cost: null, commission_bps: null,
        extra_minutes: 0, weekly_hours: null, revision: 0 } });
      await bookingWithMode.locator("[name=client_name]").fill("Modalidad ficticia QA");
      await bookingWithMode.locator("[name=day]").fill(nextMonday);
      await bookingWithMode.locator("[name=time]").fill("10:00");
      await bookingWithMode.getByRole("button", { name: "Guardar turno" }).click();
      await bookingWithMode.waitFor({ state: "hidden" });
      const row = modalityPage.locator(".slot").filter({ hasText: "Modalidad ficticia QA" });
      await row.getByRole("button", { name: "Reprogramar" }).click();
      const editor = modalityPage.locator("#reschedule-booking");
      await editor.locator("[name=to_modality]").selectOption("casa");
      await editor.locator("[name=to_time]").fill("11:00");
      await editor.getByRole("button", { name: "Guardar cambios" }).click();
      await editor.waitFor({ state: "hidden" });
      await row.getByText("En mi casa").waitFor();
      const relocated = (await api("admin?day=" + nextMonday, { admin: true })).rows.find(item => item.client_name === "Modalidad ficticia QA");
      assert.equal(relocated.modality.agreed_price, 0);
      assert.equal(relocated.time, "11:00");
      const beforeRace = calendarState(state);
      const attempt = (route, payload, origin, admin = false) => fetch(base + "/api/agenda/" + route, {
        method: "POST", signal: AbortSignal.timeout(6000),
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": origin,
          ...(admin ? { Authorization: "Bearer " + key } : {}) },
        body: JSON.stringify(payload)
      });
      const targetTime = "12:30";
      const [move, hold] = await Promise.all([
        attempt("admin", { action: "rescheduleBooking", id: relocated.id, day: nextMonday,
          previous_time: relocated.time, to_day: nextMonday, to_time: targetTime }, ip, true),
        attempt("hold", { day: nextMonday, time: targetTime, service, client_name: "Retencion ficticia en carrera" }, "192.0.2.200")
      ]);
      assert.deepEqual([move.status, hold.status], move.ok ? [200, 409] : [409, 201]);
      const afterRace = calendarState(state);
      const occupying = afterRace.appointments.filter(item => item.day === nextMonday && item.time === targetTime);
      assert.equal(occupying.length, 1, "exactly one winner can occupy the contested time");
      assert.equal(afterRace.appointments.find(item => item.id === relocated.id).time, move.ok ? targetTime : relocated.time);
      assert.deepEqual(afterRace.agenda_finance_movements, beforeRace.agenda_finance_movements);
      await modalityPage.getByRole("button", { name: "Nuevo turno", exact: true }).click();
      await bookingWithMode.locator("[name=client_name]").fill("Sesión anterior ficticia QA");
      await bookingWithMode.locator("[name=service]").selectOption(service);
      await bookingWithMode.locator("[name=modality_id]").selectOption("casa");
      await bookingWithMode.locator("[name=day]").fill(shiftDay(day, -21));
      await bookingWithMode.locator("[name=time]").fill("10:00");
      await bookingWithMode.locator("[name=status]").selectOption("completed");
      await bookingWithMode.getByRole("button", { name: "Registrar sesión" }).click();
      await bookingWithMode.waitFor({ state: "hidden" });
      const archived = modalityPage.getByRole("row").filter({ hasText: "Sesión anterior ficticia QA" });
      await archived.getByText("En mi casa").waitFor();
      await archived.getByText("Completado").waitFor();
      assert.deepEqual(calendarState(state).agenda_finance_movements, beforeRace.agenda_finance_movements);
      await modalityPage.screenshot({ path: path.join(dir, "sesion-realizada.png") });
      console.log("PASS: modality rescheduling, contested slot with a public hold, and retrospective session without payment.");
      return;
    }
    await modalityPage.close();
    async function openTurnera(route) {
      const page = await context.newPage();
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(base + route);
      if (route === "/" || route === "/enlaces") await page.locator("[data-booking-disclosure] summary").click();
      const form = page.locator("[data-booking-form]");
      await form.locator(`select[name=service] option[value="${service}"]`).waitFor({ state: "attached" });
      assert.ok(await form.locator("[data-booking-categories]").textContent());
      assert.deepEqual(await form.locator("select[name=service] option").evaluateAll(options =>
        options.map(option => option.value).filter(Boolean)), fixtureIds);
      await form.locator("[name=service]").selectOption(service);
      assert.equal(await form.locator('[data-booking-plan], [name="plan"], [name="booking_category"]').count(), 0);
      await form.locator("[name=date]").fill(day);
      return { page, form };
    }
    if (process.env.TOSILAB_QA_MODE === "booking-name") {
      for (const [index, route] of ["/masajes#turnos", "/enlaces"].entries()) {
        const { page, form } = await openTurnera(route);
        const time = ["09:00", "10:00"][index];
        const name = ["Rocio QA", "Ana QA"][index];
        const submit = form.locator('button[type="submit"]');
        const field = form.locator("[name=name]");
        await form.locator("[name=time]").selectOption(time);
        await submit.click();
        assert.equal(await field.evaluate(input => input.validity.valueMissing && input === document.activeElement), true);
        await field.fill(name);
        const held = page.waitForResponse(response => response.url() === base + "/api/agenda/hold");
        await submit.click();
        const response = await held;
        assert.equal(response.status(), 201);
        assert.equal(response.request().postDataJSON().client_name, name);
        const { id } = await response.json();
        assert.equal(calendarState(state).appointments.find(row => row.id === id).client_name, name);
        await api("admin", { admin: true, payload: { action: "confirm", day, id } });
        assert.equal(calendarState(state).appointments.find(row => row.id === id).client_name, name);
        await handoff(index);
        await page.close();
      }
      assert.deepEqual(errors, []);
      console.log("PASS: both public forms require, send and persist the name; WhatsApp intercepted.");
      return;
    }
    if (localFunnel) {
      const sample = await context.newPage();
      const visited = () => sample.waitForResponse(response =>
        response.url() === base + "/api/agenda/funnel" && response.request().method() === "POST" && response.ok());
      await Promise.all([visited(), sample.goto(base + "/enlaces")]);
      const beforeRefresh = (await api("admin/funnel?period=all", { admin: true })).sessions;
      await Promise.all([visited(), sample.reload()]);
      assert.equal((await api("admin/funnel?period=all", { admin: true })).sessions, beforeRefresh);
      await Promise.all([visited(), sample.goto(base + "/masajes#servicios")]);
      await sample.locator("[data-service-cards] .service-card").first().scrollIntoViewIfNeeded();
      await sample.close();
      assert.equal((await api("admin/funnel?period=all", { admin: true })).sessions, beforeRefresh);
    }
    const customer = await openTurnera("/masajes?utm_source=instagram&utm_medium=social&utm_campaign=tosi-qa&other=omit#turnos");
    const contender = await openTurnera("/enlaces");
    await customer.form.locator("[name=time]").selectOption("09:00");
    await contender.form.locator("[name=time]").selectOption("09:00");
    await contender.form.locator("[name=date]").dispatchEvent("change");
    assert.equal(await contender.form.locator("[name=time]").inputValue(), "09:00",
      "a repeated change for the same date must preserve its selected time");
    await contender.form.locator("[name=date]").evaluate((input, otherDay) => {
      input.value = otherDay;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }, shiftDay(day, 1));
    assert.equal(await contender.form.locator("[name=time]").inputValue(), "", "a genuinely different date clears the old time");
    await contender.form.locator("[name=date]").evaluate((input, restoredDay) => {
      input.value = restoredDay;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }, day);
    await contender.form.locator("[name=time]").selectOption("09:00");
    await customer.form.locator("[name=name]").fill("Persona ficticia QA");
    await contender.form.locator("[name=name]").fill("Otra persona ficticia QA");
    await customer.form.locator("[name=notes]").selectOption("arrival");
    if (localFunnel) {
      await customer.page.waitForFunction(() => JSON.parse(sessionStorage.getItem("tosilab-local-funnel-v1"))?.id);
      await contender.page.waitForFunction(() => JSON.parse(sessionStorage.getItem("tosilab-local-funnel-v1"))?.id);
    } else {
      assert.equal(await customer.page.evaluate(() => sessionStorage.getItem("tosilab-local-funnel-v1")), null);
    }
    const holdUrl = base + "/api/agenda/hold";
    let lostResponse;
    let submittedAttempt;
    await customer.page.route(holdUrl, async route => {
      const submitted = route.request().postDataJSON();
      assert.equal(submitted.client_name, "Persona ficticia QA");
      const attempt = submitted.attempt_id;
      if (localFunnel) assert.match(submitted.funnel_session, /^[0-9a-f-]{36}$/);
      else assert.equal(submitted.funnel_session, undefined);
      if (submittedAttempt) {
        assert.equal(attempt, submittedAttempt);
        return route.continue();
      }
      submittedAttempt = attempt;
      assert.match(attempt, /^[a-f0-9]{32}$/);
      lostResponse = await route.fetch({ maxRetries: 0 });
      await route.abort();
    });
    for (const { form } of [customer, contender]) {
      assert.equal(await form.locator("[data-booking-note]").innerText(),
        "El horario se guarda por 60 minutos mientras coordinás por WhatsApp.", "hold duration announced before submitting");
    }
    let allowSecond, reportSecond;
    const firstCommitted = new Promise(resolve => { allowSecond = resolve; });
    const secondIntercepted = new Promise(resolve => { reportSecond = resolve; });
    await contender.page.route(holdUrl, async route => {
      // Delay delivery without mocking the response, so the order is reproducible.
      reportSecond();
      await firstCommitted;
      await route.continue();
    });
    let conflictResponse;
    try {
      assert.equal(await contender.form.evaluate(form => form.checkValidity()), true, "contender form validity");
      const submit = contender.form.locator('button[type="submit"]');
      assert.ok(await submit.evaluate(button => button.form === button.closest("form")), "submit button is associated with its form");
      await submit.click();
      const waited = new AbortController();
      try {
        await Promise.race([secondIntercepted, wait(7000, null, { signal: waited.signal }).then(async () => {
          const note = await contender.form.locator("[data-booking-note]").innerText();
          throw new Error(`The second browser request did not reach the local route: ${note}; page errors: ${errors.join("; ")}`);
        })]);
      } finally { waited.abort(); }
      conflictResponse = contender.page.waitForResponse(holdUrl);
      const holdResponse = customer.page.waitForResponse(holdUrl);
      await customer.form.locator('button[type="submit"]').click();
      assert.equal((await holdResponse).status(), 200);
      assert.equal(lostResponse.status(), 201);
    } finally { allowSecond(); }
    assert.equal((await conflictResponse).status(), 409);
    await contender.form.getByText("Ese horario ya no est\u00e1 libre. Eleg\u00ed otro.", { exact: true }).waitFor();
    assert.equal(await contender.form.locator('select[name=time] option[value="09:00"]').count(), 0);
    await contender.page.close();
    await customer.form.getByText(/Horario guardado por 60 minutos/).waitFor();
    const bookingMessage = await handoff(0);
    await customer.page.close();
    const pending = (await api(week, { admin: true })).days[0];
    assert.equal(pending.summary.pending, 1);
    assert.equal(pending.rows.length, 1);
    assert.equal(pending.rows[0].status, "pending");
    assert.equal(pending.rows[0].service_id, service);
    assert.equal(handoffs.length, 1);
    assert.equal((await api(`admin/history?from=${day}&to=${day}&status=cancelled`, { admin: true })).rows.length, 0);
    id = pending.rows[0].id;
    assert.equal((await lostResponse.json()).id, id);
    assertWhatsApp(bookingMessage, [
      "Hola, soy Persona ficticia QA.",
      "Quisiera consultar disponibilidad para: " + fixtureCatalog[0].name + ".",
      "D\u00eda preferido: " + day.split("-").reverse().join("/"),
      "Horario preferido: 09:00",
      "Observaciones: Quiero consultar c\u00f3mo llegar",
      "C\u00f3digo de turno: " + id
    ]);
    assert.ok(!(await api(availability)).available.includes("09:00"));
    await admin.getByRole("button", { name: "Semana siguiente" }).click();
    const bookingDay = admin.locator(".day").filter({ has: admin.locator(`[data-day-heading="${day}"]`) });
    await admin.locator(`[data-select-day="${day}"]`).click();
    await admin.locator(`[data-calendar-day="${day}"] .calendar-event[data-state="pending"]`).first().waitFor();
    await bookingDay.getByRole("button", { name: "Confirmar", exact: true }).waitFor();
    assert.equal(await admin.locator('.metric-key[data-summary="pending"] + dd').innerText(), "2");
    const bookingRow = bookingDay.locator(`[data-appointment="${id}"]`);
    const newTime = (await api(availability)).available[0];
    assert.ok(newTime && newTime !== "09:00");
    const reschedule = admin.locator("#reschedule-booking");
    async function moveBooking(time) {
      await bookingRow.getByRole("button", { name: "Reprogramar", exact: true }).click();
      await reschedule.locator('[name="to_time"]').fill(time);
      const save = reschedule.getByRole("button", { name: "Guardar cambios" });
      const box = await reschedule.boundingBox();
      assert.ok(box && box.width <= admin.viewportSize().width, "reschedule dialog fits the viewport");
      const note = reschedule.locator('[name="admin_note"]');
      await note.fill("Observación administrativa ficticia.");
      if (time === newTime) await admin.screenshot({ path: path.join(dir, "reprogramacion.png") });
      await save.click();
      await reschedule.waitFor({ state: "hidden" });
      await bookingRow.getByText(new RegExp("^" + time)).first().waitFor();
      const moved = (await api(week, { admin: true })).days[0].rows.find(row => row.id === id);
      assert.equal(moved.time, time);
      assert.equal(moved.expires, pending.rows[0].expires);
    }
    await moveBooking(newTime);
    await moveBooking("09:00");
    await bookingRow.getByRole("button", { name: "Reprogramar", exact: true }).click();
    await reschedule.getByRole("button", { name: "Guardar cambios" }).waitFor();
    await reschedule.locator("[data-reschedule-history] summary").click();
    assert.equal(await reschedule.locator('[name="admin_note"]').inputValue(), "Observación administrativa ficticia.");
    assert.equal(await reschedule.locator("[data-reschedule-history-list] li").count(), 2);
    const picker = admin.locator("#client-picker");
    await reschedule.getByRole("button", { name: "Elegir ficha", exact: true }).click();
    await picker.getByRole("button", { name: /Demo QA/ }).click();
    await picker.waitFor({ state: "hidden" });
    assert.equal(await reschedule.locator('[name="client_name"]').inputValue(), "Demo QA");
    await reschedule.getByRole("button", { name: "Cancelar", exact: true }).click();
    await reschedule.waitFor({ state: "hidden" });
    await admin.getByRole("button", { name: "Nuevo turno", exact: true }).click();
    const manual = admin.locator("#manual-booking");
    await manual.locator("[name=service] option").filter({ hasText: fixtureCatalog[0].name }).waitFor({ state: "attached" });
    await manual.getByRole("button", { name: "Elegir ficha existente" }).click();
    await picker.getByRole("button", { name: /Demo QA/ }).click();
    await manual.getByText("Demo QA", { exact: true }).waitFor();
    assert.equal(await manual.locator("[name=client_name]").inputValue(), "Demo QA");
    await manual.getByRole("button", { name: "Quitar ficha" }).click();
    await manual.getByText("Demo QA", { exact: true }).waitFor({ state: "hidden" });
    await manual.getByRole("button", { name: "Cancelar", exact: true }).click();
    await bookingDay.getByRole("button", { name: "Confirmar con ficha", exact: true }).click();
    await picker.getByRole("button", { name: /Demo QA/ }).click();
    const complete = bookingDay.getByRole("button", { name: "Marcar completado", exact: true });
    await complete.waitFor();
    assert.equal((await counts()).confirmed, 1);
    assert.ok(!(await api(availability)).available.includes("09:00"));
    await complete.click();
    await admin.waitForFunction(() => document.querySelector('.metric-key[data-summary="completed"] + dd')?.textContent === "1");
    assert.deepEqual(await counts(), { confirmed: 0, pending: 0, completed: 1, blocked: 0 });
    assert.ok((await api(availability)).available.includes("09:00"));
    await admin.getByRole("link", { name: "Historial de turnos", exact: true }).click();
    const results = admin.locator("[data-history-results]");
    await results.getByText("Ausente", { exact: true }).waitFor();
    assert.deepEqual((await results.locator(".history-state").evaluateAll(items => items.map(item => item.dataset.state))).sort(),
      ["blocked", "cancelled", "completed", "completed", "confirmed", "no_show", "pending"]);
    const historyForm = admin.locator("[data-history-filters]");
    await historyForm.locator("[name=from]").fill(day);
    await historyForm.locator("[name=to]").fill(day);
    await historyForm.getByRole("button", { name: "Filtrar" }).click();
    await admin.waitForFunction(() => document.querySelectorAll("[data-history-results] tbody tr").length === 1);
    await results.getByText("Completado", { exact: true }).waitFor();
    const history = await api(`admin/history?from=${day}&to=${day}&status=completed`, { admin: true });
    assert.equal(history.rows.length, 1);
    assert.equal(history.rows[0].id, id);
    assert.equal(history.rows[0].client_id, qaClient.client.id);
    const bookingSource = await api("admin/attribution?type=booking&id=" + id, { admin: true });
    assert.equal(bookingSource.current.booking_channel.channel, "website");
    assert.equal(bookingSource.current.campaign.campaign_id, qaCampaign.id);
    assert.equal(bookingSource.current.campaign.evidence, "technical_utm");
    assert.equal(bookingSource.current.campaign.campaign_name, "Campaña ficticia QA");
    assert.equal(bookingSource.history.length, 2);
    await openHistoryActions(results);
    await results.getByRole("button", { name: "Atribución del turno", exact: true }).click();
    const sourceEditor = admin.locator("#attribution-editor");
    await sourceEditor.locator("[name=dimension]").selectOption("campaign");
    await sourceEditor.getByText(/Campaña ficticia QA · Coincidencia UTM/).waitFor();
    await sourceEditor.locator("[name=dimension]").selectOption("booking_channel");
    await sourceEditor.locator("[name=channel]").selectOption("whatsapp");
    await sourceEditor.getByRole("button", { name: "Guardar revisión" }).click();
    await sourceEditor.getByText(/WhatsApp · Registro administrativo/).waitFor();
    await sourceEditor.getByRole("button", { name: "Cerrar", exact: true }).click();
    const revised = await api("admin/attribution?type=booking&id=" + id, { admin: true });
    assert.equal(revised.current.booking_channel.channel, "whatsapp");
    assert.equal(revised.history.length, 3);
    const financeEditor = admin.locator("#finance-editor");
    await results.getByRole("button", { name: "Finanzas del turno", exact: true }).click();
    await financeEditor.getByRole("heading", { name: "Finanzas del turno", exact: true }).waitFor();
    await financeEditor.getByRole("button", { name: "Registrar seña", exact: true }).click();
    await financeEditor.getByLabel("Importe (ARS)").fill("12,34");
    await financeEditor.getByLabel("Medio de pago").selectOption("cash");
    const financeRequests = [];
    const paymentRoute = async route => {
      if (route.request().method() !== "POST") return route.continue();
      const body = route.request().postDataJSON();
      financeRequests.push(body);
      if (financeRequests.length !== 1) return route.continue();
      const saved = await route.fetch();
      assert.equal(saved.status(), 201);
      await route.abort("failed");
    };
    await admin.route("**/api/agenda/admin/finance", paymentRoute);
    await financeEditor.getByRole("button", { name: "Guardar movimiento" }).click();
    await financeEditor.getByText(/No hay conexión/).waitFor();
    await financeEditor.getByRole("button", { name: "Guardar movimiento" }).click();
    await financeEditor.getByRole("heading", { name: "Finanzas del turno", exact: true }).waitFor();
    assert.equal(financeRequests.length, 2);
    assert.deepEqual(financeRequests[0], financeRequests[1]);
    uiFinanceIds.add(financeRequests[0].id);
    const account = await api("admin/finance?booking=" + id, { admin: true });
    assert.equal(account.account.paid_minor, 1234);
    assert.equal(account.movements.length, 1);
    await admin.unroute("**/api/agenda/admin/finance", paymentRoute);
    await financeEditor.getByRole("button", { name: "Reembolsar" }).click();
    await financeEditor.getByLabel("Importe (ARS)").fill("2,34");
    await financeEditor.getByLabel("Medio de pago").selectOption("cash");
    await financeEditor.getByRole("button", { name: "Guardar movimiento" }).click();
    await financeEditor.getByRole("heading", { name: "Finanzas del turno", exact: true }).waitFor();
    const corrected = await api("admin/finance?booking=" + id, { admin: true });
    assert.equal(corrected.account.refunded_minor, 234);
    uiFinanceIds.add(corrected.movements.find(row => row.kind === "refund").id);
    await admin.keyboard.press("Escape");
    await financeEditor.waitFor({ state: "hidden" });
    const pricing = initialCatalog.find(item => item.id === service);
    assert.equal(history.rows[0].service_price_snapshot, pricing.price);
    assert.deepEqual((await api("catalog")).services, initialCatalog);
    await admin.getByRole("link", { name: "Clientes", exact: true }).click();
    await admin.getByRole("heading", { name: "Clientes", exact: true }).waitFor();
    await admin.getByRole("button", { name: "Nueva ficha", exact: true }).press("Enter");
    const editor = admin.locator("#client-editor");
    assert.equal(await admin.evaluate(() => document.activeElement.name), "first_name");
    await admin.keyboard.press("Escape");
    assert.equal(await admin.getByRole("button", { name: "Nueva ficha", exact: true }).evaluate(el => el === document.activeElement), true);
    await admin.getByRole("button", { name: "Nueva ficha", exact: true }).click();
    await editor.locator("[name=first_name]").fill("Persona UI");
    await editor.locator("[name=last_name]").fill("Ficticia");
    await editor.locator("[name=email]").fill("ui@example.invalid");
    await editor.getByRole("button", { name: "Guardar ficha" }).click();
    const profile = admin.locator("[data-client-profile]");
    await profile.getByRole("heading", { name: "Persona UI Ficticia", exact: true }).waitFor();
    const sample = await api("admin/clients", { admin: true, payload: { action: "search", q: "Persona UI" } });
    assert.equal(sample.clients.length, 1);
    uiClientId = sample.clients[0].id;
    const followups = profile.locator("details").filter({ hasText: "Seguimiento y mensajes" });
    const followupEditor = admin.locator("#followup-dialog");
    await followups.locator("summary").press("Enter");
    await followups.getByText("No hay tareas con ese estado.").waitFor();
    assert.equal(await followups.getByRole("button", { name: "Preparar mensaje" }).count(), 0);
    await followups.getByRole("button", { name: "Nueva tarea" }).click();
    await followupEditor.locator("[name=due_on]").fill(day);
    await followupEditor.getByRole("button", { name: "Guardar tarea" }).click();
    await followups.getByText("Seguimiento manual", { exact: true }).waitFor();
    await followups.getByRole("button", { name: "Postergar" }).click();
    await followupEditor.getByRole("button", { name: "Guardar tarea" }).click();
    await followups.getByText(/^Postergada ·/).waitFor();
    await followups.getByRole("button", { name: "Completar" }).click();
    await followups.getByText(/^Completada ·/).waitFor();
    await followups.getByRole("button", { name: "Editar plantillas" }).click();
    await followupEditor.locator("[name=body]").fill("Turno de prueba para {{nombre}}.");
    await followupEditor.getByRole("button", { name: "Guardar plantilla" }).click();
    await followupEditor.waitFor({ state: "hidden" });
    await admin.getByText("Plantilla guardada.", { exact: true }).waitFor();
    await profile.getByRole("button", { name: "Editar ficha" }).click();
    await editor.locator("[name=phone]").fill("221 555-0198");
    await editor.getByRole("button", { name: "Guardar ficha" }).click();
    await profile.getByText("221 555-0198", { exact: false }).waitFor();
    await profile.getByRole("button", { name: "Editar ficha" }).click();
    await editor.locator("[name=communication_consent]").check();
    await editor.getByRole("button", { name: "Guardar ficha" }).click();
    await profile.getByText(/Con consentimiento de comunicación/).waitFor();
    await followups.locator("summary").click();
    await followups.getByRole("button", { name: "Preparar mensaje" }).click();
    await followupEditor.locator("[data-followup-message] [name=kind]").selectOption("confirmation");
    await followupEditor.getByRole("button", { name: "Preparar borrador" }).click();
    await followupEditor.getByText(/Borrador listo para revisar/).waitFor();
    const draft = followupEditor.getByRole("textbox", { name: "Borrador para revisar" });
    assert.equal(await draft.inputValue(), "Turno de prueba para Persona UI.");
    const previousViewport = admin.viewportSize();
    await admin.setViewportSize({ width: 320, height: 680 });
    assert.equal(await followupEditor.evaluate(el => el.scrollWidth <= el.clientWidth), true);
    await admin.screenshot({ path: path.join(dir, "seguimiento-borrador-320.png") });
    await admin.setViewportSize(previousViewport);
    await admin.keyboard.press("Escape");
    await admin.waitForFunction(() => document.querySelector("[data-followup-preview] textarea").value === "");
    await profile.getByRole("button", { name: "Origen del cliente" }).click();
    await sourceEditor.locator("[name=channel]").selectOption("instagram");
    await sourceEditor.getByRole("button", { name: "Guardar revisión" }).click();
    await sourceEditor.getByText(/Instagram · Declarada por el cliente/).waitFor();
    await sourceEditor.getByRole("button", { name: "Cerrar", exact: true }).click();
    const mobileViewport = admin.viewportSize();
    for (const width of [320, 390, 768, 1024, 1440]) {
      await admin.setViewportSize({ width, height: 850 });
      assert.equal(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "Clientes overflow at " + width);
      if (width === 390 || width === 1440) await admin.screenshot({ path: path.join(dir, "clientes-" + width + ".png") });
    }
    await admin.setViewportSize(mobileViewport);
    await admin.getByRole("link", { name: "Historial de turnos", exact: true }).click();
    await openHistoryActions(results);
    await results.getByRole("button", { name: "Cambiar ficha", exact: true }).click();
    await picker.locator("[name=q]").fill("555-0198");
    await picker.getByRole("button", { name: "Buscar", exact: true }).click();
    await picker.locator('button[type="submit"][data-pending]').waitFor({ state: "detached" });
    await picker.getByRole("button", { name: /Persona UI Ficticia/ }).click();
    await picker.waitFor({ state: "hidden" });
    await openHistoryActions(results);
    await results.getByRole("button", { name: "Cambiar ficha", exact: true }).waitFor();
    const related = await api("admin/clients?id=" + uiClientId + "&profile=1", { admin: true });
    assert.equal(related.history[0].id, id);
    assert.equal(related.counts.completed, 1);
    assert.equal(related.finance.accounted, 1);
    assert.equal(related.finance.paid_minor, 1234);
    assert.equal(related.finance.refunded_minor, 234);
    assert.equal(related.finance.pending_minor, pricing.price * 100 - 1000);
    await admin.getByRole("link", { name: "Clientes", exact: true }).click();
    await admin.locator("[data-client-list]").getByRole("button", { name: /Persona UI Ficticia/ }).click();
    const profileFinance = profile.locator(".client-finance-summary");
    await profileFinance.getByText(/Importe acordado en 1 de 1/).waitFor();
    await admin.setViewportSize({ width: 320, height: 848 });
    assert.equal(await admin.evaluate(() => document.documentElement.scrollWidth), 320);
    await profile.getByRole("button", { name: /Ver pagos:/ }).click();
    await financeEditor.getByRole("heading", { name: "Finanzas del turno", exact: true }).waitFor();
    const profileRefresh = admin.waitForResponse(response => {
      const url = new URL(response.url());
      return url.pathname.endsWith("/admin/clients") && url.searchParams.get("id") === uiClientId &&
        url.searchParams.get("profile") === "1" && response.ok();
    });
    await admin.keyboard.press("Escape");
    await profileRefresh;
    await profileFinance.getByText(/Importe acordado en 1 de 1/).waitFor();
    await admin.setViewportSize(mobileViewport);
    await profile.getByRole("button", { name: "Fusionar ficha" }).click();
    await picker.getByRole("button", { name: /Demo QA/ }).click();
    const confirmMerge = admin.getByRole("dialog", { name: "Confirmar fusión" });
    await confirmMerge.getByRole("button", { name: "Volver" }).click();
    assert.equal((await api("admin/clients?id=" + uiClientId + "&profile=1", { admin: true })).counts.completed, 1);
    await picker.getByRole("button", { name: /Demo QA/ }).click();
    await confirmMerge.getByRole("button", { name: "Fusionar fichas" }).click();
    await profile.getByRole("heading", { name: "Demo QA", exact: true }).waitFor();
    assert.deepEqual((await api("admin/clients?id=" + qaClient.client.id + "&profile=1", { admin: true })).history.map(row => row.id).sort(),
      [id, ...baseline.appointment_history.filter(row => row.client_id === qaClient.client.id).map(row => row.id)].sort());
    const frequency = profile.locator("details").filter({ hasText: "Frecuencia de visitas" });
    await frequency.locator("summary").press("Enter");
    await frequency.getByText(/Historial conservado · Sesiones completadas: 1/).waitFor();
    await frequency.getByLabel("Desde").fill(past);
    await frequency.getByLabel("Hasta").fill(past);
    await frequency.getByRole("button", { name: "Aplicar período" }).click();
    await frequency.getByText(/^\d{2}\/\d{2}\/\d{4} al .*Sesiones completadas: 1/).waitFor();
    await frequency.getByRole("button", { name: "Todo el historial" }).click();
    await frequency.getByText(/Historial conservado · Sesiones completadas: 1/).waitFor();
    await admin.getByRole("link", { name: "Captación", exact: true }).click();
    await admin.getByRole("button", { name: "Nueva campaña" }).click();
    const campaignEditor = admin.locator("#campaign-editor");
    await campaignEditor.locator("[name=name]").fill("Campaña creada en navegador");
    assert.equal(await campaignEditor.locator("[name=name]").evaluate(el => el === document.activeElement), true);
    await campaignEditor.locator("[name=channel]").selectOption("facebook");
    await campaignEditor.locator("[name=diffusion]").selectOption("organic");
    await campaignEditor.locator("[data-campaign-advanced] summary").click();
    assert.equal(await campaignEditor.locator("[name=utm_source]").inputValue(), "facebook");
    assert.equal(await campaignEditor.locator("[name=utm_campaign]").inputValue(), "campana-creada-en-navegador");
    await campaignEditor.locator("[name=utm_source]").fill("facebook");
    await campaignEditor.locator("[name=utm_medium]").fill("social");
    await campaignEditor.locator("[name=utm_campaign]").fill("tosi-qa-ui");
    await campaignEditor.getByRole("button", { name: "Guardar campaña" }).click();
    const campaignRow = admin.locator("[data-campaign-list] li").filter({ hasText: "Campaña creada en navegador" });
    await campaignRow.waitFor();
    await campaignEditor.getByRole("button", { name: "Generar QR" }).click();
    await campaignEditor.locator("canvas").waitFor({ state: "visible" });
    await campaignEditor.press("Escape");
    await campaignRow.getByRole("button", { name: "Editar campaña" }).click();
    assert.equal(await campaignEditor.locator("[name=utm_campaign]").evaluate(el => el.readOnly), true);
    await campaignEditor.locator("[name=name]").fill("Campaña revisada en navegador");
    await campaignEditor.getByRole("button", { name: "Guardar campaña" }).click();
    const renamedCampaign = admin.locator("[data-campaign-list] li").filter({ hasText: "Campaña revisada en navegador" });
    await renamedCampaign.waitFor();
    await campaignEditor.press("Escape");
    await renamedCampaign.getByRole("button", { name: "Archivar campaña" }).click();
    await admin.getByRole("dialog", { name: "Archivar campaña" }).getByRole("button", { name: "Archivar campaña" }).click();
    await renamedCampaign.getByText(/Archivada/).waitFor();
    uiCampaignId = (await api("admin/attribution", { admin: true })).campaigns.find(row => row.utm_campaign === "tosi-qa-ui").id;
    const captureSize = admin.viewportSize();
    for (const width of [320, 390, 768, 1024, 1440]) {
      await admin.setViewportSize({ width, height: 850 });
      assert.equal(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "Captación overflow at " + width);
      if (width === 390 || width === 1440) await admin.screenshot({ path: path.join(dir, "captacion-" + width + ".png") });
    }
    await admin.setViewportSize(captureSize);
    await admin.getByRole("link", { name: "Finanzas", exact: true }).click();
    const finance = admin.locator("#finanzas");
    await finance.getByText("Resultado de caja", { exact: true }).first().waitFor();
    const report = finance.locator("[data-finance-report]");
    await report.getByRole("heading", { name: "Resultado económico y caja" }).waitFor();
    assert.ok(await report.locator("svg rect").count() > 0);
    await finance.getByRole("button", { name: "Nuevo acuerdo" }).click();
    await financeEditor.getByLabel("Nombre").fill("Acuerdo creado desde Finanzas");
    await financeEditor.getByLabel("Tipo de acuerdo").selectOption("custom_fixed");
    await financeEditor.getByLabel("Importe fijo (ARS)").fill("20,05");
    await financeEditor.getByRole("button", { name: "Guardar acuerdo" }).click();
    const agreementRow = finance.locator("[data-finance-agreements] li").filter({ hasText: "Acuerdo creado desde Finanzas" });
    await agreementRow.getByRole("button", { name: "Aplicar acuerdo" }).click();
    await financeEditor.getByRole("button", { name: "Registrar obligación" }).click();
    await financeEditor.waitFor({ state: "hidden" });
    const uiAgreement = (await api("admin/finance?agreements=1", { admin: true })).agreements.find(row => row.name === "Acuerdo creado desde Finanzas");
    uiAgreementId = uiAgreement.id;
    const financeAfter = await api("admin/finance", { admin: true });
    const uiExpense = financeAfter.movements.find(row => row.amount_minor === 2005 && row.kind === "expense");
    assert.equal((await api("admin/finance?expense=" + uiExpense.id, { admin: true })).agreement.agreement_id, uiAgreementId);
    assert.equal(financeAfter.totals.cash_minor, financeFixture.totals.cash_minor + 1000);
    assert.equal(financeAfter.report.totals.cash_minor, financeAfter.totals.cash_minor);
    assert.equal(financeAfter.report.campaigns.find(row => row.name === "Campaña ficticia QA").net_income_minor, 1000);
    uiFinanceIds.add(uiExpense.id);
    const financeSize = admin.viewportSize();
    for (const width of [320, 390, 768, 1024, 1440]) {
      await admin.setViewportSize({ width, height: 850 });
      assert.equal(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "Finanzas overflow at " + width);
      if (width === 390 || width === 1440) await admin.screenshot({ path: path.join(dir, "finanzas-" + width + ".png") });
    }
    await admin.setViewportSize(financeSize);
    await admin.getByRole("link", { name: "Vouchers", exact: true }).click();
    const voucherReport = admin.locator("[data-voucher-report]");
    await voucherReport.getByRole("heading", { name: "Vouchers y señas" }).waitFor();
    await voucherReport.getByText("Vouchers vendidos", { exact: true }).waitFor();
    await admin.getByRole("button", { name: "Emitir voucher", exact: true }).click();
    const voucherDialog = admin.locator("#voucher-editor");
    await voucherDialog.getByLabel("Comprador", { exact: true }).fill("Comprador solo de prueba");
    await voucherDialog.getByLabel("Beneficiario", { exact: true }).fill("Beneficiaria de prueba");
    await voucherDialog.getByLabel("Importe del voucher (ARS)").fill("80,00");
    await voucherDialog.getByLabel("Vencimiento (opcional)").fill("2029-12-31");
    await voucherDialog.getByRole("button", { name: "Emitir voucher", exact: true }).click();
    const codeTitle = voucherDialog.locator("#voucher-editor-title");
    await voucherDialog.getByRole("heading", { name: /^TL-/ }).waitFor();
    const code = await codeTitle.innerText();
    const fetchedVoucher = await api("admin/vouchers", { admin: true, payload: { action: "lookup", code } });
    uiVoucherId = fetchedVoucher.voucher.id;
    await voucherDialog.getByRole("button", { name: "Registrar cobro" }).click();
    await voucherDialog.getByLabel("Medio de pago").selectOption("cash");
    await voucherDialog.getByRole("button", { name: "Guardar cobro" }).click();
    await voucherDialog.getByRole("button", { name: "Vista imprimible" }).click();
    const sheet = voucherDialog.locator(".voucher-print-sheet");
    await sheet.locator("svg").waitFor();
    // The SVG renders wrapped lines as separate text nodes; font metrics vary by browser.
    const visibleText = (await sheet.locator("svg text:visible").allTextContents()).join(" ").replace(/\s+/g, " ");
    assert.match(visibleText, /\bBeneficiaria de prueba\b/);
    assert.doesNotMatch(visibleText, /\bComprador solo de prueba\b/);
    assert.equal(await sheet.getByText("Código: " + code, { exact: true }).count(), 1);
    await admin.emulateMedia({ media: "print" });
    await admin.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
    assert.equal(await admin.locator("aside").isVisible(), false);
    assert.equal(await sheet.isVisible(), true);
    if (browserType.name() === "chromium") {
      const pdf = await admin.pdf({ path: path.join(dir, "voucher-ficticio.pdf"), format: "A4" });
      assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
      assert.ok(pdf.length > 1000);
    }
    await admin.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    await admin.emulateMedia({ media: "screen" });
    for (const width of [320, 390, 768, 1024, 1440]) {
      await admin.setViewportSize({ width, height: 850 });
      assert.equal(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "Vouchers overflow at " + width);
      if (width === 390 || width === 1440) await admin.screenshot({ path: path.join(dir, "voucher-" + width + ".png") });
    }
    await admin.setViewportSize(financeSize);
    await admin.keyboard.press("Escape");
    await voucherDialog.waitFor({ state: "hidden" });
    await admin.getByRole("link", { name: "Historial de turnos", exact: true }).click();
    await openHistoryActions(results);
    await results.getByRole("button", { name: "Canjear voucher", exact: true }).click();
    await voucherDialog.getByLabel("Código del voucher").fill(code);
    await voucherDialog.getByRole("button", { name: "Buscar voucher" }).click();
    await voucherDialog.getByRole("button", { name: "Confirmar canje" }).click();
    await voucherDialog.getByRole("heading", { name: code, exact: true }).waitFor();
    const redeemed = await api("admin/vouchers?id=" + uiVoucherId, { admin: true });
    assert.equal(redeemed.voucher.commercial_status, "used");
    assert.equal((await api("admin/finance?booking=" + id, { admin: true })).account.voucher_minor, 8000);
    const redeemedFinance = await api("admin/finance", { admin: true });
    assert.equal(redeemedFinance.totals.cash_minor, financeAfter.totals.cash_minor + 8000);
    const totalsVoucher = (await api("admin/vouchers?report=1", { admin: true })).report;
    assert.deepEqual(totalsVoucher.vouchers, { sold: 2, used: 2, expired: 0, available: 0,
      available_minor: 0, pending_payment: 0, due_minor: 0, collected_minor: 17000, refunded_minor: 0, net_income_minor: 17000 });
    assert.equal(totalsVoucher.deposits.net_received_minor, 1000);
    assert.deepEqual(redeemedFinance.report.vouchers, totalsVoucher);
    for (const row of redeemedFinance.movements.filter(row => row.voucher_id === uiVoucherId)) uiFinanceIds.add(row.id);
    await admin.keyboard.press("Escape");
    await voucherDialog.waitFor({ state: "hidden" });
    await admin.getByRole("link", { name: "Estadísticas", exact: true }).click();
    await admin.getByRole("heading", { name: "Calidad de los datos" }).waitFor();
    await admin.locator("#estadisticas").getByRole("heading", { name: "Clientes", exact: true }).waitFor();
    await admin.locator("#estadisticas").getByRole("heading", { name: "Captación", exact: true }).waitFor();
    await admin.locator("#estadisticas").getByRole("heading", { name: "Fidelización", exact: true }).waitFor();
    await admin.locator("#estadisticas").getByRole("heading", { name: "Vouchers y señas", exact: true }).waitFor();
    await admin.locator("#estadisticas").getByText("Clientes únicos atendidos", { exact: false }).first().waitFor();
    await admin.locator("#estadisticas").getByLabel("Cómo se calcula: Primera vuelta observada", { exact: true }).waitFor();
    await admin.locator("#estadisticas").getByRole("region", { name: /^Sin nueva visita registrada al/ }).waitFor();
    if (localFunnel) {
      await admin.getByRole("heading", { name: "Embudo de reservas (local)" }).waitFor();
      const report = await api("admin/funnel?period=all", { admin: true });
      assert.deepEqual(report.steps.map(step => step.reached).slice(-3), [1, 1, 1]);
      assert.equal(report.campaigns.find(row => row.campaign === qaCampaign.name).completed, 1);
      assert.ok(report.totals.whatsapp_click >= 1);
      assert.ok(report.totals.service_select >= 2);
      assert.ok(report.entry.some(row => row.entry === "links"));
      assert.ok(report.entry.some(row => row.entry === "massage"));
      assert.ok(observations.length > 5 && observations.length <= 40, "browser batches the local telemetry");
      for (const item of observations) {
        assert.ok(Object.keys(item).every(key => ["page", "session", "events", "campaign"].includes(key)));
        assert.doesNotMatch(JSON.stringify(item), /ficticia|Dato de prueba|other=omit|attempt_id/);
      }
    } else {
      assert.equal(await admin.getByRole("heading", { name: "Embudo de reservas (local)" }).count(), 0);
      assert.equal(observations.length, 0);
    }
    assert.equal(await admin.locator("#estadisticas .statistics-kpi .week-metric").count(), 4);
    const [exported] = await Promise.all([admin.waitForEvent("download"), admin.getByRole("button", { name: "Exportar CSV" }).press("Enter")]);
    assert.match(exported.suggestedFilename(), /^tosilab-estadisticas-\d{4}-\d{2}-\d{2}-\d{4}-\d{2}-\d{2}\.csv$/);
    const exportData = fs.readFileSync(await exported.path(), "utf8");
    assert.match(exportData, /Tareas completadas/);
    assert.match(exportData, /Cobros netos registrados/);
    assert.doesNotMatch(exportData, /Persona UI|example\.invalid|Campaña ficticia|555-0198|Bearer/);
    const planning = admin.locator("[data-planning]");
    await planning.locator(":scope > summary").press("Enter");
    const newGoal = planning.getByRole("button", { name: "Nueva meta" });
    await newGoal.press("Enter");
    const goalEditor = admin.locator("#planning-goal");
    await goalEditor.getByRole("heading", { name: "Nueva meta" }).waitFor();
    await admin.keyboard.press("Escape");
    assert.equal(await newGoal.evaluate(el => el === document.activeElement), true);
    await newGoal.click();
    await goalEditor.getByLabel("Indicador").selectOption("vouchers");
    await goalEditor.getByLabel("Objetivo", { exact: true }).fill("6");
    await goalEditor.getByRole("button", { name: "Guardar meta" }).click();
    const goalRow = planning.getByRole("listitem").filter({ has: admin.getByRole("heading", { name: "Vouchers vendidos" }) });
    await goalRow.waitFor();
    const initialGoal = (await api("admin/planning?period=all", { admin: true })).goals.find(row => row.kind === "vouchers");
    assert.equal(initialGoal.target, 6);
    uiGoalId = initialGoal.id;
    await goalRow.getByRole("button", { name: "Editar meta" }).click();
    await goalEditor.getByLabel("Objetivo", { exact: true }).fill("8");
    await goalEditor.getByRole("button", { name: "Guardar meta" }).click();
    await goalEditor.waitFor({ state: "hidden" });
    await goalRow.getByRole("button", { name: "Ver evolución" }).click();
    await goalRow.getByRole("region", { name: "Evolución acumulada" }).waitFor();
    await planning.getByText("Simulador comercial", { exact: true }).press("Enter");
    const scenario = planning.locator(".planning-scenario-form");
    await scenario.getByRole("button", { name: "Agregar tipo de sesión" }).click();
    await scenario.getByRole("button", { name: "Quitar tipo de sesión 2" }).click();
    await scenario.getByLabel("Publicidad mensual (ARS)").fill("2000");
    await scenario.getByRole("button", { name: "Calcular escenario" }).click();
    await planning.getByRole("region", { name: "Escenario hipotético" }).waitFor();
    const defaultView = admin.viewportSize();
    for (const width of [320, 390, 768, 1024, 1440]) {
      await admin.setViewportSize({ width, height: 850 });
      assert.equal(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "Objetivos overflow at " + width);
      if (width === 390 || width === 1440) {
        await scenario.scrollIntoViewIfNeeded();
        await admin.screenshot({ path: path.join(dir, "planificacion-" + width + ".png") });
      }
    }
    await admin.setViewportSize(defaultView);
    await scenario.getByRole("button", { name: "Guardar como referencia" }).click();
    const planningConfirm = admin.getByRole("dialog", { name: "Reemplazar escenario de referencia" });
    await planningConfirm.getByRole("button", { name: "Guardar referencia" }).click();
    await admin.getByText("Referencia guardada.", { exact: true }).waitFor();
    const updatedPlan = await api("admin/planning?period=all", { admin: true });
    assert.equal(updatedPlan.baseline.inputs.ads_minor, 200000);
    assert.equal(updatedPlan.baseline.revision, 2);
    assert.equal(updatedPlan.goals.find(row => row.id === uiGoalId).target, 8);
    const statsFilters = admin.locator("[data-statistics-filters]");
    await statsFilters.getByLabel("Período").selectOption("last_month");
    await statsFilters.getByRole("button", { name: "Aplicar" }).click();
    await planning.getByText("Todavía no hay metas en el período.", { exact: true }).waitFor();

    for (const route of ["/masajes#turnos", "/enlaces", "/"]) {
      const { page, form } = await openTurnera(route);
      await form.locator('select[name=time] option[value="09:00"]').waitFor({ state: "attached" });
      await page.close();
    }
    const inquiry = await openTurnera("/enlaces");
    if (localFunnel) await inquiry.page.route("**/api/agenda/funnel", route => route.abort());
    const beforeInquiry = await api(week, { admin: true });
    await inquiry.form.locator("[name=service]").selectOption(fixtureIds[1]);
    assert.ok(await inquiry.form.locator("[name=time]").isDisabled());
    await inquiry.form.locator("[name=name]").fill("Persona consulta QA");
    await inquiry.form.locator('button[type="submit"]').click();
    assertWhatsApp(await handoff(1), [
      "Hola, soy Persona consulta QA.",
      "Quisiera coordinar un turno. \u00bfMe pueden orientar sobre qu\u00e9 masaje elegir?"
    ]);
    await inquiry.page.close();
    assert.equal(handoffs.length, 2);
    const afterInquiry = await api(week, { admin: true });
    assert.deepEqual(afterInquiry.days.map(item => [item.summary, item.rows]), beforeInquiry.days.map(item => [item.summary, item.rows]));
    assert.deepEqual((await api("catalog")).services, initialCatalog);
    await admin.getByRole("button", { name: "Cerrar sesión" }).click();
    assert.equal(await admin.getByRole("button", { name: "Exportar CSV" }).count(), 0);
    assert.equal(await profile.innerText(), "");
    assert.equal(await admin.locator("[data-client-list]").innerText(), "");
    assert.equal(await admin.locator("[data-finance-movements]").innerText(), "");
    assert.equal(await admin.locator("[data-voucher-list]").innerText(), "");
    assert.equal(await admin.locator("[data-voucher-report]").innerText(), "");
    assert.equal(await admin.locator("[data-planning] .planning-goals").innerText(), "");
    assert.deepEqual(errors, []);
  } finally {
    try {
      if (traceContext) await traceContext.tracing.stop({ path: path.join(dir, "browser-trace.zip") });
    } finally {
      try { await browser?.close(); } finally { await stop(); }
    }
  }
  const after = calendarState(state);
  const mergedClient = after.agenda_clients.find(row => row.id === uiClientId);
  assert.equal(mergedClient.merged_into, qaClient.client.id);
  const merge = after.agenda_client_merges.find(row => row.source_id === uiClientId);
  assert.deepEqual([merge.target_id, merge.active_count, merge.history_count], [qaClient.client.id, 0, 1]);
  assert.ok(after.agenda_campaigns.find(row => row.id === uiCampaignId).archived_at > 0);
  assert.ok(after.agenda_attributions.some(row => row.subject_id === uiClientId && row.channel === "instagram" && row.evidence === "declared"));
  assert.equal(after.agenda_goals.find(row => row.id === uiGoalId).revision, 2);
  assert.equal(after.agenda_planning_baseline[0].revision, 2);
  assert.equal(after.agenda_finance_accounts.find(row => row.booking_id === id).historical_minor, fixtureCatalog[0].price * 100);
  assert.equal(after.agenda_followups.find(row => row.client_id === uiClientId).status, "completed");
  assert.equal(after.agenda_followup_templates.find(row => row.kind === "confirmation").body, "Turno de prueba para {{nombre}}.");
  assert.deepEqual({ ...after, appointment_history: after.appointment_history.filter(row => row.id !== id),
    agenda_clients: after.agenda_clients.filter(row => row.id !== uiClientId).map(row => {
      if (row.id !== qaClient.client.id) return row;
      const original = baseline.agenda_clients.find(item => item.id === row.id);
      assert.equal(row.revision, original.revision + 1);
      return Object.assign(Object.create(null), row, { revision: original.revision, updated_at: original.updated_at });
    }),
    agenda_client_merges: after.agenda_client_merges.filter(row => row.source_id !== uiClientId),
    agenda_campaigns: after.agenda_campaigns.filter(row => row.id !== uiCampaignId),
    agenda_attributions: after.agenda_attributions.filter(row => row.subject_id !== id && row.subject_id !== uiClientId),
    agenda_finance_accounts: after.agenda_finance_accounts.filter(row => row.booking_id !== id),
    agenda_finance_movements: after.agenda_finance_movements.filter(row => !uiFinanceIds.has(row.id)),
    agenda_finance_agreements: after.agenda_finance_agreements.filter(row => row.id !== uiAgreementId),
    agenda_finance_agreement_versions: after.agenda_finance_agreement_versions.filter(row => row.agreement_id !== uiAgreementId),
    agenda_finance_agreement_applications: after.agenda_finance_agreement_applications.filter(row => row.agreement_id !== uiAgreementId),
    agenda_vouchers: after.agenda_vouchers.filter(row => row.id !== uiVoucherId),
    agenda_voucher_events: after.agenda_voucher_events.filter(row => row.voucher_id !== uiVoucherId),
    agenda_followups: after.agenda_followups.filter(row => row.client_id !== uiClientId),
    agenda_followup_templates: after.agenda_followup_templates.filter(row => row.kind !== "confirmation"),
    agenda_goals: after.agenda_goals.filter(row => row.id !== uiGoalId),
    agenda_planning_baseline: baseline.agenda_planning_baseline
  }, baseline);
  const matching = after.appointment_history.filter(row => row.id === id);
  assert.equal(matching.length, 1);
  const completed = matching[0];
  assert.deepEqual([completed.day, completed.status, completed.service_id, completed.service_price_snapshot, completed.service_duration_snapshot],
    [day, "completed", service, fixtureCatalog[0].price, fixtureCatalog[0].duration_minutes]);
  assert.deepEqual(after.booking_catalog.filter(row => row.active && !row.archived).sort((a, b) => a.sort_order - b.sort_order)
    .map(row => Object.fromEntries(Object.keys(fixtureCatalog[0]).map(key => [key, row[key]]))), fixtureCatalog);
  fs.cpSync(snapshot, restored, { recursive: true, errorOnExist: true, force: false });
  assert.deepEqual(calendarState(restored), baseline);
  try {
    await start(restored);
    assert.deepEqual((await api("admin?week=" + day, { admin: true })).days.map(item => item.summary), baselineWeek);
    assert.deepEqual((await api(`admin/history?from=${past}&to=${past}`, { admin: true })).rows, baselineHistory);
    assert.deepEqual((await api("catalog")).services, initialCatalog);
    const restoredProfile = await api("admin/clients?id=" + qaClient.client.id + "&profile=1", { admin: true });
    assert.equal(restoredProfile.counts.cancelled, 1);
    assert.equal((await api("admin/attribution", { admin: true })).campaigns[0].id, qaCampaign.id);
    assert.deepEqual(await api(`admin/finance?from=${financeFixture.from}&to=${financeFixture.to}`, { admin: true }), financeFixture);
    const restoredExpense = await api("admin/finance?expense=" + agreementExpense.movement.id, { admin: true });
    assert.deepEqual(restoredExpense.agreement, agreementExpense.application);
    assert.equal(restoredExpense.remaining_minor, 24567);
    assert.deepEqual(await api("admin/vouchers?id=" + voucherFixture.voucher.id, { admin: true }), voucherFixture);
    const restoredPlan = await api("admin/planning?period=all", { admin: true });
    assert.equal(restoredPlan.goals[0].target, 10);
    assert.equal(restoredPlan.baseline.revision, 1);
    if (localFunnel) assert.equal((await api("admin/funnel?period=all", { admin: true })).sessions, 1);
  } finally { await stop(); }
  assert.deepEqual(calendarState(restored), baseline);
  console.log("PASS: browser, intercepted WhatsApp destination and text, calendar writes, SQLite integrity and isolated restore.");

  if (process.env.TOSILAB_QA_ALARM === "1") {
    const alarmState = path.join(dir, "alarm-state");
    fs.cpSync(snapshot, alarmState, { recursive: true, force: false, errorOnExist: true });
    const pendingId = baseline.appointments.find(row => row.status === "pending").id;
    const expires = Date.now() + 35000;
    withCalendar(alarmState, false, db => {
      assert.equal(db.prepare("UPDATE appointments SET expires = ? WHERE id = ?").run(expires, pendingId).changes, 1);
    });
    try {
      await start(alarmState);
      await api("admin?week=" + day, { admin: true });
      assert.ok(Date.now() < expires, "alarm was scheduled before the shortened fixture expiry");
      assert.ok(calendarState(alarmState).appointments.some(row => row.id === pendingId));
      while (!calendarState(alarmState).appointment_history.some(row => row.id === pendingId)) {
        assert.ok(Date.now() < expires + 12000, "the real runtime alarm did not archive the hold");
        await wait(1000);
      }
      const expired = calendarState(alarmState);
      assert.ok(!expired.appointments.some(row => row.id === pendingId));
      assert.equal(expired.appointment_history.find(row => row.id === pendingId).status, "expired");
      console.log("PASS: real Durable Object alarm archived a locally shortened fixture, without an HTTP cleanup request.");
    } finally { await stop(); }
  }

  if (process.env.TOSILAB_QA_LOAD_SECONDS !== undefined) {
    const seconds = Number(process.env.TOSILAB_QA_LOAD_SECONDS);
    const concurrency = Number(process.env.TOSILAB_QA_CONCURRENCY ?? "50");
    assert.ok(Number.isInteger(seconds) && seconds >= 0 && seconds <= 86400);
    assert.ok(Number.isInteger(concurrency) && concurrency >= 2 && concurrency <= 50);
    const loadState = path.join(dir, "load-state");
    fs.cpSync(snapshot, loadState, { recursive: true, force: false, errorOnExist: true });
    try {
      await start(loadState);
      await require("./qa-resistance.cjs").runResistance({
        base, key, day: shiftDay(day, 3), service, dir, seconds, concurrency,
        inspect() {
          const current = calendarState(loadState);
          const { appointments, appointment_history, booking_catalog } = current;
          const all = [...appointments, ...appointment_history];
          assert.equal(new Set(all.map(row => row.id)).size, all.length, "no duplicate IDs across state and history");
          for (const [rows, statuses] of [[appointments, ["pending", "confirmed", "blocked"]],
            [appointment_history, ["completed", "cancelled", "no_show", "expired"]]]) {
            for (const row of rows) {
              assert.ok(statuses.includes(row.status));
              assert.ok(row.start_at_ms < row.end_at_ms, "valid interval");
              assert.ok(row.record_type === "block" || booking_catalog.some(item => item.id === row.service_id), "valid catalog reference");
              if (row.status === "pending") assert.ok(row.expires > Date.now(), "no expired hold remains active");
            }
          }
          const active = [...appointments].sort((a, b) => a.start_at_ms - b.start_at_ms);
          for (let i = 1; i < active.length; i++) {
            assert.ok(active[i - 1].end_at_ms + active[i - 1].prep_minutes_snapshot * 60000 <= active[i].start_at_ms, "no overlapping active intervals");
          }
          assert.deepEqual(booking_catalog, baseline.booking_catalog);
          assert.deepEqual(appointment_history.filter(row => baseline.appointment_history.some(item => item.id === row.id)), baseline.appointment_history);
          current.bytes = measureBytes(loadState, { sqliteOnly: true });
          return current;
        }
      });
    } finally { await stop(); }
  }
}

Promise.resolve().then(run).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
