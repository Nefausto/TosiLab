const assert = require("node:assert/strict");
const { test } = require("node:test");
const { DatabaseSync } = require("node:sqlite");
const { createAgenda, cleanExpiredState } = require("./agenda.js");
const { createOriginKey } = require("./origin-context.js");
const { buildCalendarEventPayload, createCalendarTransport } = require("./agenda-calendar.js");

// Plausible URLs exercise validation; every transport is injected and never reaches Google.
const url = "https://script.google.com/macros/s/local-fixture/exec";
const secret = "calendar-fixture-token";
const key = "Bearer calendar-admin-fixture";
const day = "2026-12-09", service = "cuerpo-completo";
const moment = Date.parse("2026-12-07T11:30:00Z");
const response = data => Response.json(data);
const deferred = () => {
  let resolve;
  const promise = new Promise(result => { resolve = result; });
  return { promise, resolve };
};

const example = {
  day, time: "09:00", status: "confirmed", client_name: "Persona ficticia",
  service_name_snapshot: "Servicio histórico", service_price_mode_snapshot: "fixed", service_price_snapshot: 35000,
  service_duration_snapshot: 60, start_at_ms: Date.parse(day + "T12:00:00Z"), end_at_ms: Date.parse(day + "T13:00:00Z"),
  prep_minutes_snapshot: 15, notes: "dato que no se debe enviar", phone: "dato que no se debe enviar",
  origin_key: "dato que no se debe enviar"
};

test("Calendar payload uses historical amounts, exact Buenos Aires times and minimal personal data", () => {
  const payload = buildCalendarEventPayload(example);
  assert.equal(payload.title, "Persona ficticia · Servicio histórico");
  assert.equal(payload.startIso, "2026-12-09T09:00:00-03:00");
  assert.equal(payload.endIso, "2026-12-09T10:00:00-03:00");
  assert.match(payload.description, /Confirmado[\s\S]*60 minutos[\s\S]*35\.000/);
  assert.doesNotMatch(JSON.stringify(payload), /dato que no se debe enviar|phone|notes|origin_key/);
  assert.equal(buildCalendarEventPayload({ ...example, client_name: null }).title, "Servicio histórico");
  assert.equal(buildCalendarEventPayload({ ...example, service_name_snapshot: "  " }).title, "Turno TOSI LAB");
  for (const [mode, price, text] of [["free", null, /Gratuito/], ["quote", null, /A consultar/],
    ["from", 12000, /Desde.*12\.000/], [null, null, /No registrado/], ["fixed", null, /No registrado/]]) {
    const result = buildCalendarEventPayload({ ...example, service_price_mode_snapshot: mode, service_price_snapshot: price });
    assert.match(result.description.split("\n").at(-1), text);
  }
  const crossing = { ...example, status: "completed", day: "2026-12-31", time: "23:30",
    start_at_ms: Date.parse("2026-12-31T23:30:00-03:00"), end_at_ms: Date.parse("2027-01-01T00:30:00-03:00") };
  assert.match(buildCalendarEventPayload(crossing).description, /Completado/);
  assert.equal(buildCalendarEventPayload(crossing).endIso, "2027-01-01T00:30:00-03:00");
  assert.match(buildCalendarEventPayload({ ...crossing, service_duration_snapshot: null }).description, /60 minutos/);
  assert.equal(buildCalendarEventPayload({ ...example, day: "2026-02-31" }), null);
  assert.equal(buildCalendarEventPayload({ ...example, time: "25:00" }), null);
  assert.equal(buildCalendarEventPayload({ ...example, end_at_ms: example.start_at_ms }), null);
  assert.equal(buildCalendarEventPayload({ ...example, end_at_ms: null }), null);
  assert.equal(buildCalendarEventPayload({ ...example, service_duration_snapshot: 30 }), null);
});

test("Calendar transport validates exact JSON, prevents arbitrary actions and only follows the result without a secret", async () => {
  const mock = (reply, config = {}) => createCalendarTransport({ url, secret, fetch: async () => reply, ...config });
  assert.equal(createCalendarTransport({ url }), null);
  assert.equal(createCalendarTransport({ secret }), null);
  for (const bad of ["http://script.google.com/macros/s/id/exec", "https://script.google.com.evil.test/macros/s/id/exec",
    "https://private@script.google.com/macros/s/id/exec", "https://script.google.com/macros/s/id/exec?key=a",
    "https://script.google.com/macros/s/id/dev"]) {
    assert.equal((await mock(null, { url: bad, fetch: () => assert.fail("unexpected HTTP") })("create", {})).category, "GCAL_CONFIG_INVALID");
  }
  assert.equal((await mock(null, { fetch: () => assert.fail("unexpected HTTP") })("patch", {})).category, "GCAL_ACTION_INVALID");
  for (const [action, value, expected] of [
    ["create", { ok: true, eventId: "new@google.com" }, { ok: true, eventId: "new@google.com" }],
    ["update", { ok: true, eventId: "different@google.com" }, { ok: true, eventId: "different@google.com" }],
    ["delete", { ok: true, deleted: true }, { ok: true }],
    ["create", { ok: true }, "GCAL_INVALID_RESPONSE"],
    ["create", { ok: true, eventId: secret }, "GCAL_INVALID_RESPONSE"],
    ["create", { ok: true, eventId: " bad\nvalue " }, "GCAL_INVALID_RESPONSE"],
    ["delete", { ok: true }, "GCAL_INVALID_RESPONSE"],
    ["create", { ok: "true", eventId: "valid-format" }, "GCAL_INVALID_RESPONSE"],
    ["create", { ok: false, error: "Unauthorized" }, "GCAL_UNAUTHORIZED"],
    ["create", { ok: false, error: "Calendar not found" }, "GCAL_CALENDAR_NOT_FOUND"],
    ["create", { ok: false, error: "private message: " + secret }, "GCAL_CREATE_FAILED"]
  ]) {
    const actual = await mock(response(value))(action, {});
    if (typeof expected === "string") assert.equal(actual.category, expected);
    else assert.deepEqual(actual, expected);
    assert(!JSON.stringify(actual).includes(secret));
  }
  assert.equal((await mock(new Response("<html>", { headers: { "Content-Type": "text/html" } }))("create", {})).category, "GCAL_INVALID_RESPONSE");
  assert.equal((await mock(new Response("{no", { headers: { "Content-Type": "application/json" } }))("update", {})).category, "GCAL_INVALID_RESPONSE");
  assert.equal((await mock(new Response("a".repeat(5000), { headers: { "Content-Type": "application/json" } }))("create", {})).category, "GCAL_INVALID_RESPONSE");
  assert.equal((await mock(new Response("", { status: 429 }))("update", {})).category, "GCAL_RATE_LIMITED");
  assert.equal((await mock(new Response("", { status: 500 }))("update", {})).category, "GCAL_HTTP_FAILED");
  assert.equal((await mock(null, { fetch: async () => { throw new Error(secret); } })("create", {})).category, "GCAL_CONNECTION_FAILED");
  const resultUrl = "https://script.googleusercontent.com/macros/echo?case=fake";
  const hits = [];
  const forwarded = mock(null, { fetch: async (target, options) => {
    hits.push({ target, options });
    return hits.length === 1 ? Response.redirect(resultUrl, 302) : response({ ok: true, eventId: "via-redirect" });
  }});
  assert.equal((await forwarded("create", { title: "Ficticio" })).eventId, "via-redirect");
  assert.equal(hits[0].options.headers["Content-Type"], "application/json");
  assert.equal(JSON.parse(hits[0].options.body).token, secret);
  assert.equal(hits[1].target, resultUrl);
  assert.equal(hits[1].options.method, "GET");
  assert.equal(hits[1].options.body, undefined);
  assert.equal(hits[1].options.headers, undefined);
  for (const reply of [Response.redirect("https://elsewhere.test/macros/echo", 302), Response.redirect(resultUrl, 307)]) {
    let sends = 0;
    const result = await mock(null, { fetch: async () => { sends++; return reply; } })("create", {});
    assert.equal(result.category, "GCAL_REDIRECT_REFUSED");
    assert.equal(sends, 1);
  }
});

function fixture(fetchMock, { db = new DatabaseSync(":memory:"), timeoutMs, enabled = true } = {}) {
  let now = moment;
  const sent = [], logs = [], tasks = [];
  const handler = createAgenda(db, key, {
    originHmacConfigured: true, now: () => now, calendar: {
      url, secret: enabled ? secret : undefined, timeoutMs,
      log: value => logs.push(value), waitUntil: task => tasks.push(task),
      async fetch(target, options) {
        assert.equal(target, url, "only the simulated endpoint is used");
        const payload = JSON.parse(options.body);
        assert.equal(payload.token, secret);
        sent.push(payload);
        return fetchMock ? fetchMock(payload, options) : response(payload.action === "delete"
          ? { ok: true, deleted: true } : { ok: true, eventId: payload.eventId || "first@google.com" });
      }
    }
  });
  async function call(route, body, admin = true) {
    const request = { method: body ? "POST" : "GET", headers: admin ? { authorization: key } : {},
      async *[Symbol.asyncIterator]() { if (body) yield JSON.stringify(body); } };
    let result, status;
    await handler(request, { writeHead(code) { status = code; }, end(data) { result = JSON.parse(data); } },
      new URL("http://local.test/api/agenda/" + route), createOriginKey("calendar-fixture-hmac", "192.0.2.50"));
    return { status, ...result };
  }
  const booking = (time, status = "confirmed") => call("admin", {
    day, time, service, status, action: "createBooking", client_name: "Persona ficticia"
  });
  const change = (id, action, extra) => call("admin", { day, id, action, ...extra });
  const record = (id, archived = false) => db.prepare("SELECT * FROM " +
    (archived ? "appointment_history" : "appointments") + " WHERE id = ?").get(id);
  return { db, sent, logs, call, booking, change, record, setNow: value => { now = value; },
    settle: async () => { while (tasks.length) await Promise.all(tasks.splice(0)); } };
}

test("moving a confirmed booking keeps its external event ID and updates its hours once", async () => {
  const f = fixture();
  const booking = await f.booking("09:00");
  await f.settle();
  const original = f.record(booking.id);
  const target = { previous_time: "09:00", to_day: "2026-12-10", to_time: "10:00", admin_note: "Coordinación privada de prueba" };
  assert.equal((await f.change(booking.id, "rescheduleBooking", target)).status, 200);
  await f.settle();
  assert.deepEqual(f.sent.map(payload => payload.action), ["create", "update"]);
  assert.equal(f.sent[1].eventId, original.google_calendar_event_id);
  assert.equal(f.sent[1].startIso, "2026-12-10T10:00:00-03:00");
  assert.equal(f.sent[1].endIso, "2026-12-10T11:00:00-03:00");
  assert.doesNotMatch(JSON.stringify(f.sent[1]), /Coordinación privada de prueba|admin_note/);
  assert.equal(f.record(booking.id).google_calendar_event_id, original.google_calendar_event_id);
  assert.equal((await f.change(booking.id, "rescheduleBooking", target)).status, 409);
  await f.settle();
  assert.equal(f.sent.length, 2);
});

test("correcting a completed session updates its existing event and never creates a missing one", async () => {
  const f = fixture();
  const booking = await f.booking("09:00");
  await f.settle();
  f.setNow(Date.parse(day + "T14:00:00-03:00"));
  assert.equal((await f.change(booking.id, "complete")).status, 200);
  await f.settle();
  const eventId = f.record(booking.id, true).google_calendar_event_id;
  assert.equal((await f.change(booking.id, "correctSession", { previous_time: "09:00", to_day: day, to_time: "10:00" })).status, 200);
  await f.settle();
  assert.deepEqual(f.sent.map(payload => payload.action), ["create", "update", "update"]);
  assert.equal(f.sent[2].eventId, eventId);
  assert.equal(f.sent[2].startIso, day + "T10:00:00-03:00");
  const logged = await f.call("admin", { action: "logSession", day, time: "12:00", service, client_name: "Persona ficticia" });
  assert.equal(logged.status, 201);
  assert.equal((await f.change(logged.id, "correctSession", { previous_time: "12:00", to_day: day, to_time: "11:30" })).status, 200);
  await f.settle();
  assert.equal(f.sent.length, 3);
});

test("deleting a completed session from the history deletes its linked event once", async () => {
  const f = fixture();
  const booking = await f.booking("09:00");
  await f.settle();
  f.setNow(Date.parse(day + "T14:00:00-03:00"));
  assert.equal((await f.change(booking.id, "complete")).status, 200);
  await f.settle();
  const { google_calendar_event_id: eventId, updated_at } = f.record(booking.id, true);
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.equal((await f.change(booking.id, "deleteHistory", { expected_updated_at: updated_at })).status, 200);
    await f.settle();
  }
  assert.deepEqual(f.sent.map(payload => payload.action), ["create", "update", "delete"]);
  assert.equal(f.sent[2].eventId, eventId);
});

test("Calendar matrix: pending and blocks skipped, confirmation once, rename persists replacement, terminal history retains IDs", async () => {
  let event = 0;
  const f = fixture(p => response(p.action === "delete" ? { ok: true, deleted: true }
    : { ok: true, eventId: "event-" + ++event + "@google.com" }));
  const pending = await f.call("hold", { day, time: "09:00", service, client_name: "Cliente público ficticio" }, false);
  assert.equal(pending.status, 201);
  const forgotten = await f.call("hold", { day, time: "10:00", service, client_name: "Otro cliente ficticio" }, false);
  const manualPending = await f.booking("11:00", "pending");
  assert.equal(manualPending.status, 201);
  assert.equal((await f.change(manualPending.id, "cancel")).status, 200);
  const block = await f.call("admin", { action: "block", day, time: "13:00", end_time: "14:00" });
  assert.equal((await f.change(block.id, "unblock")).status, 200);
  await f.settle();
  assert.equal(f.sent.length, 0);
  const confirmations = await Promise.all([f.change(pending.id, "confirm"), f.change(pending.id, "confirm")]);
  assert.deepEqual(confirmations.map(r => r.status).sort(), [200, 409]);
  await f.settle();
  assert.equal(f.sent.length, 1);
  assert.equal(f.sent[0].title, "Cliente público ficticio · Masaje de cuerpo completo (60 min)");
  assert.equal(f.record(pending.id).google_calendar_event_id, "event-1@google.com");
  for (const route of ["admin?day=" + day, "admin/history", "admin/statistics?period=all"]) {
    assert.doesNotMatch(JSON.stringify(await f.call(route)), /event-1@google\.com|google_calendar_event_id/);
  }
  assert.equal((await f.change(pending.id, "renameBooking", { client_name: "Otro nombre ficticio" })).status, 200);
  await f.settle();
  assert.equal(f.sent[1].eventId, "event-1@google.com");
  assert.equal(f.record(pending.id).google_calendar_event_id, "event-2@google.com");
  await f.change(pending.id, "renameBooking", { client_name: "Otro nombre ficticio" });
  await f.settle();
  assert.equal(f.sent.length, 2);
  await f.change(pending.id, "complete");
  await f.settle();
  assert.match(f.sent[2].description, /Completado/);
  assert.equal(f.record(pending.id, true).google_calendar_event_id, "event-3@google.com");

  const cancelled = await f.booking("12:00");
  await f.settle();
  await f.change(cancelled.id, "cancel");
  await f.settle();
  assert.equal(f.sent.at(-1).action, "delete");
  assert.equal(f.record(cancelled.id, true).google_calendar_event_id, "event-4@google.com");
  const absent = await f.booking("14:00");
  await f.settle();
  await f.change(absent.id, "no_show");
  await f.settle();
  assert.equal(f.sent.at(-1).action, "delete");
  assert.equal(f.record(absent.id, true).google_calendar_event_id, "event-5@google.com");

  f.setNow(moment + 61 * 60000);
  await f.call("availability?service=" + service + "&day=" + day, null, false);
  assert.equal(f.record(forgotten.id, true).status, "expired");
  const total = f.sent.length;
  cleanExpiredState(f.db, moment + 366 * 86400000);
  await f.settle();
  assert.equal(f.sent.length, total);
  for (const [route, auth] of [["admin?day=" + day, true], ["admin/history", true],
    ["admin/statistics?period=all", true], ["availability?service=" + service + "&day=" + day, false], ["catalog", false]]) {
    const result = await f.call(route, null, auth);
    assert.equal(result.status, 200);
    assert.doesNotMatch(JSON.stringify(result), /event-\d|google_calendar_event_id|calendar-fixture-token/);
  }
});

test("slow CREATE does not delay local writes; a late success after cancellation is deleted and stored in history", async t => {
  const started = deferred(), release = deferred();
  const f = fixture(async p => {
    if (p.action === "delete") return response({ ok: true, deleted: true });
    started.resolve();
    return release.promise;
  });
  const localStart = performance.now();
  const booked = await f.booking("09:00");
  assert.equal(booked.status, 201);
  await started.promise;
  const cancel = await f.change(booked.id, "cancel");
  const elapsed = performance.now() - localStart;
  assert.equal(cancel.status, 200);
  assert.equal(f.record(booked.id, true).status, "cancelled");
  assert.equal(f.sent.length, 1);
  release.resolve(response({ ok: true, eventId: "late@google.com" }));
  await f.settle();
  assert.deepEqual(f.sent.map(p => p.action), ["create", "delete"]);
  assert.equal(f.sent[1].eventId, "late@google.com");
  assert.equal(f.record(booked.id, true).google_calendar_event_id, "late@google.com");
  t.diagnostic(`Node SQLite confirmed and cancelled before releasing the mock: ${elapsed.toFixed(1)} ms`);
});

test("a late CREATE is followed by the latest edited name and completed status, using replacement IDs in order", async () => {
  const gate = deferred(), firstUpdate = deferred(), updateStarted = deferred();
  let updates = 0;
  const f = fixture(p => {
    if (p.action === "create") return gate.promise;
    if (++updates === 1) { updateStarted.resolve(); return firstUpdate.promise; }
    return response({ ok: true, eventId: "latest@google.com" });
  });
  const booked = await f.booking("09:00");
  await f.change(booked.id, "renameBooking", { client_name: "Cambio ficticio" });
  gate.resolve(response({ ok: true, eventId: "created@google.com" }));
  await updateStarted.promise;
  assert.match(f.sent[1].title, /Cambio ficticio/);
  await f.change(booked.id, "renameBooking", { client_name: "Último nombre ficticio" });
  await f.change(booked.id, "complete");
  firstUpdate.resolve(response({ ok: true, eventId: "replacement@google.com" }));
  await f.settle();
  assert.deepEqual(f.sent.map(p => p.action), ["create", "update", "update"]);
  assert.equal(f.sent[2].eventId, "replacement@google.com");
  assert.match(f.sent[2].title, /Último nombre ficticio/);
  assert.match(f.sent[2].description, /Completado/);
  assert.equal(f.record(booked.id, true).google_calendar_event_id, "latest@google.com");
});

test("Calendar failures never roll back bookings, and ambiguous CREATE or UPDATE is not retried", async () => {
  const h = fixture(null, { enabled: false });
  assert.equal((await h.booking("09:00")).status, 201);
  await h.settle();
  assert.deepEqual(h.sent, []);
  assert.deepEqual(h.logs, []);
  for (const [reply, category] of [[() => response({ ok: false, error: "Unauthorized" }), "GCAL_UNAUTHORIZED"],
    [() => { throw new Error("private " + secret); }, "GCAL_CONNECTION_FAILED"]]) {
    const f = fixture(reply);
    const done = await f.booking("09:00");
    assert.equal(done.status, 201);
    await f.settle();
    assert.equal(f.record(done.id).status, "confirmed");
    assert.equal(f.logs[0].category, category);
    await f.change(done.id, "complete");
    await f.settle();
    assert.equal(f.sent.length, 1);
    assert.equal(f.record(done.id, true).google_calendar_event_id, null);
    assert.doesNotMatch(JSON.stringify(f.logs), /Persona ficticia|script\.google\.com|calendar-fixture-token|private/);
  }
  const timeout = (_p, { signal }) => new Promise((_, reject) => {
    signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
  });
  const create = fixture(timeout, { timeoutMs: 4 });
  const booked = await create.booking("09:00");
  await create.settle();
  assert.equal(create.logs[0].category, "GCAL_CREATE_TIMEOUT");
  await create.change(booked.id, "renameBooking", { client_name: "Renombrado" });
  await create.settle();
  assert.equal(create.sent.length, 1);
  const f = fixture((p, init) => p.action === "create" ? response({ ok: true, eventId: "first" })
    : p.action === "update" ? timeout(p, init) : response({ ok: false, error: "private " + secret }), { timeoutMs: 4 });
  const row = await f.booking("09:00");
  await f.settle();
  await f.change(row.id, "renameBooking", { client_name: "Nombre uno" });
  await f.change(row.id, "renameBooking", { client_name: "Nombre dos" });
  await f.settle();
  assert.deepEqual(f.sent.map(p => p.action), ["create", "update"]);
  assert(f.logs.some(l => l.category === "GCAL_UPDATE_TIMEOUT" && l.reconciliation));
  assert.equal((await f.change(row.id, "cancel")).status, 200);
  await f.settle();
  assert.equal(f.record(row.id, true).status, "cancelled");
  assert.equal(f.record(row.id, true).google_calendar_event_id, "first");
  assert.deepEqual(f.sent.map(p => p.action), ["create", "update", "delete"]);
  assert(f.logs.some(l => l.category === "GCAL_DELETE_FAILED" && l.reconciliation));
});

test("calendar-event-v5 preserves existing rows and does not duplicate columns or backfill events", async () => {
  const old = fixture(null, { enabled: false });
  const active = await old.booking("09:00");
  const terminal = await old.booking("10:00");
  await old.change(terminal.id, "complete");
  const { db } = old;
  db.exec("DELETE FROM schema_migrations WHERE version = 'calendar-event-v5';");
  for (const table of ["appointments", "appointment_history"]) db.exec(`ALTER TABLE ${table} DROP COLUMN google_calendar_event_id`);
  const migrated = fixture(null, { db });
  const again = fixture(null, { db });
  await again.settle();
  for (const table of ["appointments", "appointment_history"]) {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all();
    assert.equal(columns.filter(c => c.name === "google_calendar_event_id").length, 1);
  }
  assert.equal(db.prepare("SELECT count(*) AS count FROM schema_migrations WHERE version = 'calendar-event-v5'").get().count, 1);
  assert.equal(migrated.record(active.id).service_price_snapshot, 45000);
  assert.equal(migrated.record(terminal.id, true).service_duration_snapshot, 60);
  assert.equal(migrated.record(active.id).google_calendar_event_id, null);
  assert.equal(migrated.record(terminal.id, true).google_calendar_event_id, null);
  assert.deepEqual(again.sent, []);
});

test("restarting after an ambiguous CREATE does not replay it for an already-confirmed booking", async () => {
  const f = fixture((_payload, { signal }) => new Promise((_, reject) => {
    signal.addEventListener("abort", () => reject(new Error("simulated lost response")), { once: true });
  }), { timeoutMs: 4 });
  const row = await f.booking("09:00");
  await f.settle();
  assert.equal(f.logs[0].category, "GCAL_CREATE_TIMEOUT");
  const restarted = fixture(null, { db: f.db });
  assert.equal((await restarted.change(row.id, "confirm")).status, 409);
  assert.equal((await restarted.change(row.id, "renameBooking", { client_name: "Nuevo nombre ficticio" })).status, 200);
  await restarted.settle();
  assert.equal(restarted.record(row.id).google_calendar_event_id, null);
  assert.deepEqual(restarted.sent, []);
});

test("undoing a confirmed booking deletes only its linked Calendar event, while pending undo sends nothing", async () => {
  let seq = 0;
  const f = fixture(payload => {
    if (payload.action === "create") return response({ ok: true, eventId: `undo-event-${++seq}@google.com` });
    if (payload.action === "delete") return response({ ok: true, deleted: true });
    return response({ ok: true, eventId: payload.eventId });
  });
  const keep = await f.booking("09:00");
  const mistake = await f.booking("10:00");
  await f.settle();
  const pending = await f.call("hold", { day, time: "11:00", service, client_name: "Pendiente Ficticio" }, false);
  assert.equal(pending.status, 201);
  assert.equal(f.sent.length, 2);

  assert.equal((await f.change(pending.id, "undo")).status, 200);
  await f.settle();
  assert.equal(f.sent.length, 2);
  assert.equal(f.record(pending.id, true).status, "undone");

  assert.equal((await f.change(mistake.id, "undo")).status, 200);
  await f.settle();
  assert.equal(f.sent.length, 3);
  assert.deepEqual(f.sent.at(-1), { token: "calendar-fixture-token", action: "delete", eventId: "undo-event-2@google.com" });
  assert.equal(f.record(mistake.id, true).status, "undone");
  assert.equal(f.record(mistake.id, true).google_calendar_event_id, "undo-event-2@google.com");
  assert.equal(f.record(keep.id).google_calendar_event_id, "undo-event-1@google.com");
});

test("undoing during an in-flight CREATE sends a compensatory DELETE once the event ID arrives", async () => {
  const started = deferred(), release = deferred();
  const f = fixture(async payload => {
    if (payload.action === "delete") return response({ ok: true, deleted: true });
    started.resolve();
    return release.promise;
  });
  const mistake = await f.booking("09:00");
  await started.promise;
  assert.equal((await f.change(mistake.id, "undo")).status, 200);
  release.resolve(response({ ok: true, eventId: "late-undo-event@google.com" }));
  await f.settle();
  assert.deepEqual(f.sent.map(item => item.action), ["create", "delete"]);
  assert.equal(f.sent[1].eventId, "late-undo-event@google.com");
  assert.equal(f.record(mistake.id, true).status, "undone");
  assert.equal(f.record(mistake.id, true).google_calendar_event_id, "late-undo-event@google.com");
});
