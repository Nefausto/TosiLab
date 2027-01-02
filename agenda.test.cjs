const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { readFileSync } = require("node:fs");
const mascotFrames = require("./assets/mascot/frames.json");
const { createAgenda, cleanExpiredState, nextCleanupAt, rateLimitsFromEnv } = require("./agenda.js");
const { pagePath } = require("./site-pages.cjs");
const { createOriginKey, withTrustedOrigin, trustedOriginHeader } = require("./origin-context.js");

const key = "Bearer agenda-test";
const hmacSecret = "test-only-hmac-secret";

test("Mini Tosi ships all timed sprite sheets and only receives the hold phase", () => {
  assert.deepEqual(Object.keys(mascotFrames.frames).sort(),
    ["blink", "celebrate", "curious", "greeting", "idle", "massage", "peek", "point", "push", "review", "social", "thinking", "walk"]);
  const maxKb = { review: 56, social: 90 };
  assert.deepEqual(mascotFrames.frames.review, Array(30).fill(100));
  for (const [name, frames] of Object.entries(mascotFrames.frames)) {
    assert.ok(frames.length > 1 && frames.every(delay => delay > 0));
    const asset = readFileSync(`assets/mascot/${name}.webp`);
    assert.equal(asset.toString("ascii", 8, 12), "WEBP");
    assert.ok(asset.length < (maxKb[name] || 35) * 1024);
  }
  const publicScript = readFileSync("script.js", "utf8");
  assert.match(publicScript, /new CustomEvent\("tosilab:hold", \{\s+detail: phase,/);
  assert.match(publicScript, /held = true;\s+\/\/[^\n]+\s+if \(!signalHold\("success"\)\)/);
  assert.match(publicScript, /if \(!held\) signalHold\("error"\)/);
  assert.doesNotMatch(readFileSync("agenda.html", "utf8"), /src="\/mascot\.js"/);
});
const date = new Date(Date.now() + 10 * 86400000);
while (date.getUTCDay() === 0) date.setUTCDate(date.getUTCDate() + 1);
const day = date.toISOString().slice(0, 10);

function client(db = new DatabaseSync(":memory:"), options = {}) {
  const handler = createAgenda(db, key, {
    originHmacConfigured: true,
    ...options
  });
  return async (path, body, auth, source = "203.0.113.10") => {
    if (path === "hold" && body) body = { client_name: "Persona ficticia", ...body };
    if (path.startsWith("availability?") && !path.includes("service=")) path += "&service=cuerpo-completo";
    const url = new URL("/api/agenda/" + path, "http://localhost");
    let status;
    let result;
    let responseHeaders = {};
    await handler({
      method: body ? "POST" : "GET",
      headers: auth ? { authorization: auth === true ? key : auth } : {},
      async *[Symbol.asyncIterator]() { yield JSON.stringify(body); }
    }, {
      writeHead(code, headers) { status = code; responseHeaders = headers; },
      end(value) { result = JSON.parse(value); }
    }, url, createOriginKey(options.originHmacSecret || hmacSecret, source));
    return { status, headers: responseHeaders, ...result };
  };
}

function controlledDay(now) {
  const date = new Date(now + 86400000);
  while (date.getUTCDay() === 0) date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

test("reprogramming with another modality preserves price and rolls back if travel conflicts", async () => {
  const db = new DatabaseSync(":memory:");
  const call = client(db, { now: () => Date.parse("2026-12-07T12:00:00Z") });
  const day = "2026-12-09", service = "cuerpo-completo";
  const rule = { action: "save_rule", service_id: service, active: true, price: null,
    duration_minutes: 60, direct_cost: 0, space_cost: null, commission_bps: null, extra_minutes: 5,
    revision: 0, weekly_hours: null };
  for (const modality_id of ["casa", "domicilio"]) {
    assert.equal((await call("admin/modalities", { ...rule, modality_id }, true)).status, 200);
  }
  const mode = (await call("admin/modalities", null, true)).modalities.find(item => item.id === "domicilio");
  assert.equal((await call("admin/modalities", { ...mode, action: "save_modality", active: true, travel_minutes: 15 }, true)).status, 200);
  const base = { action: "createBooking", day, service, status: "confirmed", client_name: "Persona ficticia" };
  assert.equal((await call("admin", { ...base, time: "09:00" }, true)).status, 201);
  const saved = await call("admin", { ...base, time: "10:00", modality_id: "casa", agreed_price: 28000 }, true);
  assert.equal(saved.status, 201);
  const target = { action: "rescheduleBooking", id: saved.id, day, previous_time: "10:00",
    to_day: day, to_time: "10:00", to_modality: "domicilio" };
  assert.equal((await call("admin", target, true)).error, "unavailable");
  const stored = db.prepare("SELECT * FROM agenda_booking_modalities WHERE booking_id = ?");
  assert.equal(stored.get(saved.id).modality_id, "casa");
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM appointment_schedule_history").get().n, 0);
  const changed = await call("admin", { ...target, to_time: "10:30" }, true);
  assert.equal(changed.status, 200);
  assert.equal(changed.id, saved.id);
  const current = stored.get(saved.id);
  assert.equal(current.modality_id, "domicilio");
  assert.equal(current.agreed_price, 28000);
  assert.equal(current.suggested_price, 45000);
  const details = await call(`admin?day=${day}&booking_edits=${saved.id}`, null, true);
  assert.equal(details.changes[0].changes.modality.from.agreed_price, 28000);
  assert.equal(details.changes[0].changes.modality.from.suggested_price, 30000);
  assert.equal((await call("admin/history?modality=domicilio", null, true)).rows[0].service_price_snapshot, 28000);
});

test("retrospective sessions enter history only once and do not create a payment or Calendar event", async () => {
  const db = new DatabaseSync(":memory:");
  let externalCalls = 0;
  const call = client(db, { now: () => Date.parse("2026-12-10T14:00:00Z"), calendar: {
    url: "https://script.google.com/macros/s/fixture-retro/exec", secret: "test-retro-calendar",
    fetch: async () => { externalCalls++; return Response.json({ ok: true, eventId: "fixture-retro" }); }
  } });
  const service = "cuerpo-completo", day = "2026-12-09";
  assert.equal((await call("admin/modalities", { action: "save_rule", service_id: service, modality_id: "casa",
    active: true, price: null, duration_minutes: 45, direct_cost: null, space_cost: null, commission_bps: null,
    extra_minutes: 0, weekly_hours: null, revision: 0 }, true)).status, 200);
  const draft = { action: "logSession", day, time: "09:30", service, modality_id: "casa", agreed_price: 0, client_name: "Persona ficticia" };
  assert.equal((await call("admin", draft)).status, 401);
  assert.equal((await call("admin", { ...draft, day: "2026-12-10", time: "11:00" }, true)).status, 400);
  const saved = await call("admin", draft, true);
  assert.equal(saved.status, 201);
  assert.equal((await call("admin", draft, true)).status, 409);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM appointments").get().n, 0);
  const { rows, summary } = await call("admin/history?status=completed&modality=casa", null, true);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].modality.agreed_price, 0);
  assert.equal(rows[0].modality.suggested_price, 30000);
  assert.equal(rows[0].duration_minutes, 45);
  assert.equal(summary.completed.total, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM agenda_finance_movements").get().n, 0);
  assert.equal(externalCalls, 0);
});

test("booked modalities reserve travel on both sides and keep agreed prices through changes and completion", async () => {
  const db = new DatabaseSync(":memory:");
  const call = client(db, { now: () => Date.parse("2026-12-07T12:00:00Z") });
  const day = "2026-12-09", service = "cuerpo-completo", configuration = "admin/modalities";
  const { client: customer } = await call("admin/clients", {
    action: "create", first_name: "Persona", last_name: "Ficticia", communication_consent: false
  }, true);
  const { modalities } = await call(configuration, null, true);
  const initial = modalities.find(row => row.id === "domicilio");
  const move = { ...initial, active: true, travel_minutes: 20, action: "save_modality" };
  assert.equal((await call(configuration, move, true)).status, 200);
  const rule = { action: "save_rule", service_id: service, modality_id: "domicilio", active: true,
    price: 37000, duration_minutes: 45, direct_cost: 1000, space_cost: 2000, commission_bps: 1000,
    extra_minutes: 15, weekly_hours: [{ weekday: 3, open_minute: 540, close_minute: 780 }], revision: 0 };
  assert.equal((await call(configuration, rule, true)).status, 200);
  assert.equal((await call(configuration, { ...rule, modality_id: "gabinete", price: null }, true)).status, 200);
  const base = { action: "createBooking", day, service, client_id: customer.id, status: "confirmed",
    client_name: "Persona Ficticia" };
  const original = await call("admin", { ...base, time: "09:00" }, true);
  assert.equal(original.status, 201);
  const plan = { ...base, modality_id: "domicilio", agreed_price: 31500 };
  assert.equal((await call("admin", { ...plan, time: "10:30", modality_id: "gabinete" }, true)).error, "modality_price");
  assert.equal((await call("admin", { ...plan, time: "10:15" }, true)).status, 409, "travel would overlap the prior booking");
  assert.equal((await call("admin", { ...plan, time: "12:00" }, true)).status, 409, "departure extends beyond configured hours");
  assert.equal((await call("hold", { day, service, time: "10:00", modality_id: "domicilio" })).status, 400);
  assert.equal((await call("admin", { ...plan, time: "10:30", modality_revision: 1, rule_revision: 1 }, true)).error, "modality_conflict");
  const booked = await call("admin", { ...plan, time: "10:30" }, true);
  assert.equal(booked.status, 201);
  assert.equal(booked.duration_minutes, 45);
  const publicSlots = (await call("availability?day=" + day)).available;
  assert.ok(!publicSlots.includes("11:45"));
  assert.ok(publicSlots.includes("12:00"));
  const snapshot = db.prepare("SELECT * FROM agenda_booking_modalities WHERE booking_id = ?").get(booked.id);
  assert.equal(snapshot.suggested_price, 37000);
  assert.equal(snapshot.agreed_price, 31500);
  assert.equal(snapshot.name_snapshot, initial.name);
  assert.equal(snapshot.travel_minutes, 20);
  const newPrice = await call(configuration, { ...rule, price: 59000, revision: 1 }, true);
  assert.equal(newPrice.status, 200);
  const free = await call("admin", { ...plan, time: "09:30", agreed_price: 0, day: "2026-12-16" }, true);
  assert.equal(free.status, 201);
  assert.equal(db.prepare("SELECT service_price_snapshot FROM appointments WHERE id = ?").get(free.id).service_price_snapshot, 0);
  assert.equal((await call(configuration, { ...move, name: "Visita", active: false, revision: 2 }, true)).status, 200);
  assert.equal((await call("admin", { ...plan, time: "09:30", day: "2026-12-23" }, true)).error, "modality_not_found");
  assert.equal((await call("admin", { action: "complete", day, id: booked.id }, true)).status, 200);
  const history = await call("admin/history?modality=domicilio&client=persona&status=completed", null, true);
  assert.equal(history.rows.length, 1);
  assert.equal(history.rows[0].service_price_snapshot, 31500);
  assert.equal(history.rows[0].modality.suggested_price, 37000);
  assert.equal(history.rows[0].modality.name_snapshot, initial.name);
  assert.equal((await call("admin/history?modality=unspecified", null, true)).rows[0].id, original.id);
  const profile = await call("admin/clients?id=" + customer.id + "&profile=1", null, true);
  assert.equal(profile.history.find(row => row.id === booked.id).modality.agreed_price, 31500);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM agenda_finance_movements").get().n, 0);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("modalities admin preserves prices and assignments per service, rejects stale writes, and does not expose them publicly", async () => {
  const db = new DatabaseSync(":memory:");
  const call = client(db);
  const route = "admin/modalities";
  assert.equal((await call(route)).status, 401);
  const { modalities } = await call(route, null, true);
  assert.deepEqual(modalities.map(({ id, default_price }) => [id, default_price]), [
    ["casa", 30000], ["gabinete", null], ["domicilio", 45000]
  ]);
  const draft = { action: "save_modality", id: "gabinete", name: "Gabinete", default_price: 40000, active: true, revision: 1 };
  assert.equal((await call(route, draft)).status, 401);
  const updated = await call(route, draft, true);
  assert.equal(updated.modality.default_price, 40000);
  assert.equal((await call(route, draft, true)).status, 409);
  assert.equal((await call(route, { action: "save_modality", default_price: 0, active: true, revision: 0, name: "gabinete" }, true)).status, 409);
  const created = await call(route, { action: "save_modality", default_price: 0, active: true, revision: 0, name: "Espacio ficticio" }, true);
  assert.equal(created.status, 201);
  const rule = { action: "save_rule", service_id: "cuerpo-completo", modality_id: "gabinete", active: true, price: 35000,
    duration_minutes: 45, direct_cost: 3000, space_cost: 2000, commission_bps: 1250, extra_minutes: 15, revision: 0,
    weekly_hours: [{ weekday: 3, open_minute: 540, close_minute: 780 }] };
  assert.equal((await call(route, { ...rule, weekly_hours: [...rule.weekly_hours, ...rule.weekly_hours] }, true)).status, 400);
  assert.equal((await call(route, { ...rule, commission_bps: 10001 }, true)).status, 400);
  assert.equal((await call(route, { ...rule, address: "este dato no debe guardarse" }, true)).status, 400);
  assert.equal((await call(route, { ...rule, service_id: "no-existe" }, true)).status, 404);
  const result = await call(route, rule, true);
  assert.equal(result.status, 200);
  assert.equal(result.headers["Cache-Control"], "no-store");
  assert.equal(result.assignments[0].price, 35000);
  assert.equal(result.assignments[0].default_price, 40000);
  assert.deepEqual(result.assignments[0].weekly_hours, rule.weekly_hours);
  assert.equal((await call(route, rule, true)).status, 409);
  const refreshed = client(db);
  const independent = await refreshed(route + "?service=localizado", null, true);
  assert.deepEqual(independent.assignments, []);
  const saved = await refreshed(route + "?service=cuerpo-completo", null, true);
  assert.equal(saved.assignments[0].extra_minutes, 15);
  assert.equal((await refreshed(route, { ...draft, revision: 2, active: false }, true)).status, 200);
  assert.equal((await refreshed(route + "?service=cuerpo-completo", null, true)).assignments[0].modality_active, 0);
  assert.doesNotMatch(JSON.stringify(await refreshed("catalog")), /modality|direct_cost|space_cost|Espacio ficticio/);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM agenda_finance_movements").get().n, 0);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("rescheduling preserves a pending booking and releases its old time only after a successful move", async () => {
  const db = new DatabaseSync(":memory:");
  const call = client(db);
  const booking = await call("hold", { day, time: "09:00", service: "cuerpo-completo" });
  const stored = db.prepare("SELECT * FROM appointments WHERE id = ?");
  const before = stored.get(booking.id);
  const draft = { action: "rescheduleBooking", id: booking.id, day, previous_time: "09:00", to_day: day };
  assert.equal((await call("admin", { ...draft, to_time: "10:00" })).status, 401);
  assert.equal((await call("admin", { action: "block", day, time: "11:00" }, true)).status, 201);
  assert.equal((await call("admin", { ...draft, to_time: "11:00" }, true)).status, 409);
  assert.deepEqual(stored.get(booking.id), before);
  assert.equal(db.prepare("SELECT count(*) AS total FROM appointment_schedule_history").get().total, 0);
  assert.equal((await call("admin", { ...draft, to_time: "10:00" }, true)).status, 200);
  const after = stored.get(booking.id);
  for (const field of ["id", "created_at", "expires", "status", "client_name", "service_id", "service_price_snapshot", "service_duration_snapshot", "prep_minutes_snapshot"]) {
    assert.equal(after[field], before[field], field);
  }
  assert.equal(after.time, "10:00");
  assert.equal(after.start_at_ms - before.start_at_ms, 3600000);
  assert.equal(after.end_at_ms - before.end_at_ms, 3600000);
  const history = db.prepare("SELECT * FROM appointment_schedule_history WHERE appointment_id = ?").get(booking.id);
  assert.equal(history.previous_time, "09:00");
  assert.equal(history.next_time, "10:00");
  const availability = await call("availability?day=" + day);
  assert.ok(availability.available.includes("09:00"));
  assert.ok(!availability.available.includes("10:00"));
  assert.equal((await call("admin", { action: "confirm", day, id: booking.id }, true)).status, 200);
  assert.equal((await call("admin", { action: "complete", day, id: booking.id }, true)).status, 200);
  assert.equal((await call("admin/history", null, true)).rows.find(row => row.id === booking.id).time, "10:00");
  assert.equal((await call("admin", { ...draft, previous_time: "10:00", to_time: "13:00" }, true)).status, 409);
  assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
});

test("two moves to the same slot allow one winner and a failed audit rolls back the move", async () => {
  const db = new DatabaseSync(":memory:");
  const call = client(db);
  async function book(time) {
    const result = await call("admin", { action: "createBooking", day, time, service: "cuerpo-completo",
      status: "confirmed", client_name: "Persona ficticia" }, true);
    assert.equal(result.status, 201);
    return result.id;
  }
  const first = await book("09:00");
  const second = await book("10:00");
  const change = { action: "rescheduleBooking", day, to_day: day, to_time: "12:00" };
  const select = db.prepare("SELECT time FROM appointments WHERE id = ?");
  db.exec(`CREATE TRIGGER fail_schedule_audit BEFORE INSERT ON appointment_schedule_history
    BEGIN SELECT RAISE(ABORT, 'fixture audit failure'); END`);
  await assert.rejects(call("admin", { ...change, id: first, previous_time: "09:00" }, true), /fixture audit failure/);
  assert.equal(select.get(first).time, "09:00");
  db.exec("DROP TRIGGER fail_schedule_audit");
  const outcomes = await Promise.all([
    call("admin", { ...change, id: first, previous_time: "09:00" }, true),
    call("admin", { ...change, id: second, previous_time: "10:00" }, true)
  ]);
  assert.deepEqual(outcomes.map(result => result.status).sort(), [200, 409]);
  const winner = outcomes.find(result => result.ok).id;
  assert.equal(select.get(winner).time, "12:00");
  assert.equal(select.get(winner === first ? second : first).time, winner === first ? "10:00" : "09:00");
  assert.equal(db.prepare("SELECT count(*) AS total FROM appointment_schedule_history").get().total, 1);
});

test("private rescheduling updates catalog snapshots and client links without leaking notes or overwriting a newer edit", async () => {
  const db = new DatabaseSync(":memory:");
  const day = "2026-12-09";
  const call = client(db, { now: () => Date.parse("2026-12-07T12:00:00Z") });
  const booking = await call("admin", { action: "createBooking", day, time: "09:00", service: "cuerpo-completo",
    status: "confirmed", client_name: "Turno ficticio" }, true);
  assert.equal(booking.status, 201);
  const stored = db.prepare("SELECT * FROM appointments WHERE id = ?");
  const old = stored.get(booking.id);
  const localized = (await call("admin/catalog", null, true)).services.find(row => row.id === "localizado");
  assert.equal((await call("admin/catalog", { ...localized, action: "update", duration_minutes: 90, price: 55000,
    price_mode: "fixed", booking_mode: "appointment", active: true }, true)).status, 200);
  const { client: patient } = await call("admin/clients", {
    action: "create", first_name: "Persona", last_name: "Ficticia", communication_consent: false
  }, true);
  const plan = { action: "rescheduleBooking", day, id: booking.id, previous_time: "09:00",
    to_day: day, to_time: "09:00", to_service: localized.id, to_client_id: patient.id, client_name: "Persona Ficticia",
    expected_updated_at: old.updated_at, expected_client_id: null, admin_note: "Avisar si cambia el horario." };
  assert.equal((await call("admin", { action: "block", day, time: "10:00" }, true)).status, 201);
  assert.equal((await call("admin", plan, true)).status, 409);
  assert.deepEqual(stored.get(booking.id), old);
  assert.equal(db.prepare("SELECT count(*) AS total FROM appointment_admin_notes").get().total, 0);
  assert.equal((await call("admin", { ...plan, to_time: "11:00" }, true)).status, 200);
  const updated = stored.get(booking.id);
  assert.equal(updated.service_id, localized.id);
  assert.equal(updated.service_duration_snapshot, 90);
  assert.equal(updated.end_at_ms - updated.start_at_ms, 5400000);
  assert.notEqual(old.service_price_snapshot, 55000);
  assert.equal(updated.service_price_snapshot, old.service_price_snapshot);
  assert.equal(updated.service_price_mode_snapshot, old.service_price_mode_snapshot);
  assert.equal(updated.client_id, patient.id);
  assert.equal(updated.client_name, "Persona Ficticia");
  const detailsPath = `admin?day=${day}&booking_edits=${booking.id}`;
  assert.equal((await call(detailsPath)).status, 401);
  const details = await call(detailsPath, null, true);
  assert.equal(details.headers["Cache-Control"], "no-store");
  assert.equal(details.note, plan.admin_note);
  assert.equal(details.changes[0].changes.service.previous_price, old.service_price_snapshot);
  assert.equal(details.changes[0].changes.client, true);
  assert.doesNotMatch(JSON.stringify(details.changes), /Avisar si cambia|Persona Ficticia/);
  assert.doesNotMatch(JSON.stringify(await call("availability?day=" + day)), /Avisar si cambia|Persona Ficticia/);
  assert.equal((await call("admin", { ...plan, previous_time: "11:00", to_time: "12:00" }, true)).error, "booking_stale");
  assert.equal((await call("admin/finance", { action: "record", id: "fa000000-0000-4000-8000-000000000001",
    day: "2026-12-07", kind: "deposit", amount_minor: 100000, method: "cash", booking_id: booking.id }, true)).status, 201);
  assert.equal((await call(detailsPath, null, true)).protected, true);
  const moveWithDeposit = { action: "rescheduleBooking", id: booking.id, day, previous_time: "11:00",
    to_day: day, to_time: "12:00", expected_updated_at: updated.updated_at };
  assert.equal((await call("admin", { ...moveWithDeposit, to_service: "cuerpo-completo" }, true)).error, "booking_ledger_link");
  assert.equal((await call("admin", { ...moveWithDeposit, to_client_id: null }, true)).error, "booking_ledger_link");
  assert.equal((await call("admin", { ...moveWithDeposit, admin_note: "x".repeat(501) }, true)).error, "admin_note");
  assert.deepEqual(stored.get(booking.id), updated);
  assert.equal((await call("admin", moveWithDeposit, true)).status, 200);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM agenda_finance_movements").get().n, 1);
  assert.equal((await call("admin", { action: "complete", day, id: booking.id }, true)).status, 200);
  assert.equal((await call(detailsPath, null, true)).note, plan.admin_note);
  assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
});

test("public holds require and preserve the name without exposing it or creating duplicate client records", async () => {
  const db = new DatabaseSync(":memory:");
  const call = client(db);
  const service = "cuerpo-completo";
  const draft = { day, time: "09:00", service, attempt_id: "a".repeat(32) };
  for (const invalid of [undefined, null, "  ", "a".repeat(81), "Nom\u202ebre", 42]) {
    const result = await call("hold", { ...draft, client_name: invalid });
    assert.equal(result.status, 400);
    assert.equal(result.error, "client_name");
  }
  assert.equal(db.prepare("SELECT COUNT(*) AS total FROM appointments").get().total, 0);
  const { client: person } = await call("admin/clients", {
    action: "create", first_name: "Rocío", last_name: "de Prueba", communication_consent: false
  }, true);
  const hold = { ...draft, client_name: "  Rocío   de Prueba  ", client_id: person.id };
  const { id, status } = await call("hold", hold);
  assert.equal(status, 201);
  assert.equal((await call("hold", hold)).id, id);
  const pending = db.prepare("SELECT client_name, client_id FROM appointments WHERE id = ?");
  assert.equal(pending.get(id).client_name, "Rocío de Prueba");
  assert.equal(pending.get(id).client_id, null);
  assert.doesNotMatch(JSON.stringify(await call("availability?day=" + day)), /Rocío|client_name|client_id/);
  assert.match(JSON.stringify(await call("admin?day=" + day, null, true)), /Rocío de Prueba/);
  assert.equal((await call("admin", { action: "confirm", id, day, client_id: person.id }, true)).status, 200);
  assert.equal(pending.get(id).client_name, "Rocío de Prueba");
  assert.equal(pending.get(id).client_id, person.id);
  const profile = await call("admin/clients?id=" + person.id + "&profile=1", null, true);
  assert.equal(profile.history.find(row => row.id === id).client_name, "Rocío de Prueba");
  assert.equal((await call("admin", { action: "complete", id, day }, true)).status, 200);
  const history = await call("admin/history", null, true);
  assert.equal(history.rows.find(row => row.id === id).client_name, "Rocío de Prueba");
  assert.equal(db.prepare("SELECT COUNT(*) AS total FROM agenda_clients").get().total, 1);
});

test("confirming a legacy hold does not invent a historical name", async () => {
  const db = new DatabaseSync(":memory:");
  const call = client(db);
  const { id } = await call("hold", { day, time: "09:00", service: "cuerpo-completo" });
  db.prepare("UPDATE appointments SET client_name = NULL WHERE id = ?").run(id);
  assert.equal((await call("admin", { action: "confirm", day, id }, true)).status, 200);
  assert.equal((await call("admin", { action: "complete", day, id }, true)).status, 200);
  assert.equal(db.prepare("SELECT client_name FROM appointment_history WHERE id = ?").get(id).client_name, null);
});

function statisticsFixture(clock) {
  const now = Date.parse("2026-12-09T15:00:00Z");
  const db = new DatabaseSync(":memory:");
  // A second handler on the same database keeps the fixture's clock: with the real one, results depend on today's date.
  const reopen = () => client(db, { now: clock || (() => now) });
  const call = reopen();
  let sequence = 0;
  const add = (overrides = {}, table = "appointment_history") => {
    const row = { id: "fixture-" + ++sequence, day: "2026-12-08", time: "10:00", status: "completed",
      record_type: "booking", expires: null, created_at: Date.parse("2026-12-07T13:00:00Z"), updated_at: now - 300000,
      service_id: "retirado", service_name_snapshot: "Servicio retirado", service_price_snapshot: 6000,
      service_price_mode_snapshot: "fixed", service_duration_snapshot: 60, start_at_ms: Date.parse("2026-12-08T13:00:00Z"),
      end_at_ms: null, client_name: "Nombre ficticio no serializable", origin_key: "hmac-no-serializable", ...overrides };
    const keys = Object.keys(row);
    db.prepare(`INSERT INTO ${table} (${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")})`).run(...Object.values(row));
  };
  const statistics = query => call("admin/statistics" + (query ? "?" + query : ""), null, true);
  return { db, reopen, call, add, statistics, now };
}

test("history values use filtered snapshots beyond the visible row limit and only project future valid bookings", async () => {
  const { call, add, now } = statisticsFixture();
  for (let i = 0; i < 205; i++) add();
  add({ service_price_mode_snapshot: "from", service_price_snapshot: 9000 });
  add({ service_price_mode_snapshot: "free", service_price_snapshot: null });
  add({ status: "cancelled" });
  add({ status: "completed", record_type: "block" });
  const future = { day: "2026-12-10", start_at_ms: null };
  add({ ...future, status: "confirmed", service_price_snapshot: 7000 }, "appointments");
  add({ ...future, status: "pending", expires: now + 60000, service_price_snapshot: 3000 }, "appointments");
  add({ ...future, status: "pending", expires: now - 1 }, "appointments");
  add({ status: "confirmed" }, "appointments");
  const full = await call("admin/history", null, true);
  assert.equal(full.rows.length, 200);
  assert.deepEqual(full.summary, { completed: { total: 1230000, unpriced: 1 }, potential: { total: 10000, unpriced: 0 } });
  const filtered = await call("admin/history?from=2026-12-10&status=confirmed", null, true);
  assert.deepEqual(filtered.summary, { completed: { total: 0, unpriced: 0 }, potential: { total: 7000, unpriced: 0 } });
});

test("statistics keeps the raw row limit inclusive and rejects oversized ranges without truncating", async () => {
  const { db, statistics } = statisticsFixture();
  db.exec(`WITH RECURSIVE slots(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM slots WHERE n < 20000)
    INSERT INTO appointment_history(id, day, time, status, record_type)
    SELECT 'cap-' || n, '2026-12-01', '09:00', 'expired', 'booking' FROM slots`);
  const accepted = await statistics("period=custom&from=2026-12-01&to=2026-12-01");
  assert.equal(accepted.status, 200);
  assert.equal(accepted.quality.excluded.expired, 20000);
  db.exec(`INSERT INTO appointment_history(id, day, time, status, record_type)
    VALUES ('cap-more', '2026-12-01', '09:00', 'expired', 'booking')`);
  const refused = await statistics("period=custom&from=2026-12-01&to=2026-12-01");
  assert.equal(refused.status, 422);
  assert.equal(refused.error, "statistics_range_too_large");
  assert.equal((await statistics("period=custom&from=2026-12-03&to=2026-12-03")).status, 200);
});

test("shared statistics aggregate goals and follow-ups and export numbers without private records", async () => {
  const { db, call, statistics } = statisticsFixture();
  const { client: person } = await call("admin/clients", { action: "create", first_name: "Privado QA",
    last_name: "No exportar", phone: "+12025550145", communication_consent: false }, true);
  const schedule = (due_on, kind) => call("admin/followups", { action: "create", client_id: person.id, kind, due_on }, true);
  const { task } = await schedule("2026-12-20", "manual");
  await schedule("2026-12-09", "post_session");
  await call("admin/followups", { action: "resolve", id: task.id, revision: 1, status: "completed" }, true);
  db.prepare("UPDATE agenda_followups SET due_on='2026-12-08' WHERE status='pending'").run();
  await call("admin/planning", { action: "save_goal", cadence: "month", kind: "completed",
    day: "2026-12-09", target: 12, revision: 0 }, true);
  assert.equal((await call("admin/statistics?period=month")).status, 401);
  const data = await statistics("period=custom&from=2026-12-01&to=2026-12-09");
  assert.deepEqual(data.followups, { scheduled: { total: 1, pending: 1, postponed: 0, overdue: 1 },
    resolved: { completed: 1, cancelled: 0 }, through: "2026-12-09" });
  assert.deepEqual(data.goals, { week: 0, month: 1, quarter: 0, year: 0 });
  const past = await statistics("period=custom&from=2026-12-01&to=2026-12-08");
  assert.equal(past.followups.resolved.completed, 0);
  assert.doesNotMatch(JSON.stringify(data), /Privado QA|12025550145|No exportar/);
  const { aggregateCsv, statisticsFilename } = await import("./agenda-statistics-export.mjs");
  const csv = aggregateCsv({ ...data, acquisition: { booking: [{ name: "=FORMULA_PRIVADA", reservations: 0 }] },
    services: [{ name: "no-exportar-servicio" }] });
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.match(csv, /"Tareas completadas";"1";"cantidad";"observado"/);
  assert.match(csv, /"Tasa de realización";"";"%";"sin datos"/);
  assert.doesNotMatch(csv, /FORMULA_PRIVADA|Privado QA|12025550145|no-exportar-servicio/);
  assert.equal(statisticsFilename(data), "tosilab-estadisticas-2026-12-01-2026-12-09.csv");
});

test("planning and follow-up reject unexpected fields without persisting them", async () => {
  const { db, call } = statisticsFixture();
  const { client: person } = await call("admin/clients", { action: "create", first_name: "A",
    last_name: "QA", communication_consent: true }, true);
  const draft = { action: "draft", kind: "thanks", client_id: person.id, unexpected: "No persistir" };
  assert.equal((await call("admin/followups", draft, true)).status, 400);
  assert.equal((await call("admin/followups", ["create"], true)).status, 400);
  const goal = { action: "save_goal", cadence: "month", kind: "completed", day: "2026-12-09", target: 12, revision: 0 };
  assert.equal((await call("admin/planning", { ...goal, unexpected: "No persistir" }, true)).status, 400);
  assert.equal((await call("admin/planning", { action: "constructor" }, true)).status, 400);
  for (const table of ["agenda_goals", "agenda_followups", "agenda_followup_templates", "agenda_planning_baseline"]) {
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM " + table).get().n, 0);
  }
});

test("planning goals share real denominators, calendar periods, revisions and observed progress", async () => {
  const { db, call, add, now } = statisticsFixture();
  const path = "admin/planning";
  const set = (kind, cadence, target, day = "2026-12-09", revision = 0) =>
    call(path, { action: "save_goal", kind, cadence, day, target, revision }, true);
  assert.equal((await call(path)).status, 401);
  assert.deepEqual((await call(path, null, true)).goals, []);
  const { goal } = await set("completed", "week", 5);
  assert.deepEqual([goal.starts_on, goal.ends_on], ["2026-12-07", "2026-12-13"]);
  assert.deepEqual((await set("new_client", "quarter", 10)).goal.starts_on, "2026-10-01");
  assert.deepEqual((await set("recurring", "year", 20)).goal.ends_on, "2026-12-31");
  await set("earned", "month", 20000000);
  await set("conversion", "month", 5000);
  await set("occupancy", "month", 8000);
  const record = { day: "2026-12-08", start_at_ms: Date.parse("2026-12-08T13:00:00Z") };
  add(record);
  add({ ...record, id: "unknown-snapshot", service_price_mode_snapshot: "quote", service_price_snapshot: null });
  add({ ...record, day: "2026-12-11", start_at_ms: Date.parse("2026-12-11T13:00:00Z") });
  const report = await call(path + "?period=month", null, true);
  const get = kind => report.goals.find(row => row.kind === kind).progress;
  assert.deepEqual([get("completed").value, get("completed").achieved_percent, get("completed").days_left,
    get("completed").remaining, get("completed").pace], [2, 40, 4, 3, .75]);
  assert.equal(get("earned").quality, "incomplete");
  assert.equal(get("earned").remaining, null);
  assert.deepEqual(get("earned").coverage, { known: 1, eligible: 2 });
  assert.equal(get("occupancy").value, null);
  assert.equal(get("conversion").reason, "no_local_funnel_sessions");
  assert.equal(get("recurring").quality, "observed");
  const timeline = await call(path + "?goal=" + goal.id, null, true);
  assert.deepEqual(timeline.goal.evolution.map(row => [row.day, row.value]),
    [["2026-12-07", 0], ["2026-12-08", 2], ["2026-12-09", 2]]);
  assert.deepEqual((await Promise.all([set("completed", "week", 7, goal.starts_on, 1), set("completed", "week", 8, goal.starts_on, 1)]))
    .map(row => row.status).sort(), [200, 409]);
  assert.equal((await set("conversion", "month", 10001)).status, 400);
  client(db, { now: () => now });
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM schema_migrations WHERE version='planning-v14'").get().count, 1);
  assert.equal((await call(path + "?period=custom&from=2026-11-01&to=2026-11-30", null, true)).goals.length, 2);
});

test("planning scenarios use weighted margins without writing real finances, services or appointments", async () => {
  const { db, call, add } = statisticsFixture();
  const path = "admin/planning";
  const scenario = { sessions_week: 12, rent_minor: 10000000, fixed_minor: 1000000, ads_minor: 500000, mix: [
    { weight: 1, minutes: 60, price_minor: 4500000, variable_minor: 500000, commission_bps: 1000 },
    { weight: 1, minutes: 30, price_minor: 3500000, variable_minor: 500000, commission_bps: 0 }
  ] };
  for (const day of ["2026-11-10", "2026-11-17", "2026-11-24", "2026-12-01"]) {
    for (const time of ["10:00", "11:00", "12:00"]) add({ day, time, start_at_ms: Date.parse(day + "T15:00:00Z") });
  }
  const snapshot = () => Object.fromEntries(["booking_catalog", "appointments", "appointment_history", "agenda_finance_movements"]
    .map(table => [table, db.prepare("SELECT * FROM " + table).all()]));
  const before = snapshot();
  const calculate = inputs => call(path, { action: "simulate", inputs }, true);
  const testModel = await calculate(scenario);
  assert.equal(testModel.status, 200);
  assert.equal(testModel.reference, null);
  assert.deepEqual(testModel.model, {
    sessions_month: 52, billing_minor: 208000000, costs_minor: 49200000, result_minor: 158800000,
    fixed_minor: 11500000, variable_minor: 26000000, commission_minor: 11700000, price_per_session_minor: 4000000,
    variable_per_session_minor: 500000, commission_per_session_minor: 225000, contribution_minor: 3275000, hours_month: 39,
    break_even_sessions: 4, break_even_hours: 3, break_even_status: "calculated"
  });
  assert.equal(testModel.projection.sessions_week, 3);
  assert.equal(testModel.projection.sessions_month, 13);
  assert.equal((await call(path, { action: "save_baseline", inputs: scenario, revision: 0 }, true)).baseline.revision, 1);
  assert.equal((await call(path, { action: "save_baseline", inputs: scenario, revision: 0 }, true)).status, 409);
  const compared = await calculate({ ...scenario, ads_minor: 1500000 });
  assert.equal(compared.difference.result_minor, -1000000);
  const loss = await calculate({ ...scenario, mix: [{ ...scenario.mix[0], commission_bps: 10000 }] });
  assert.equal(loss.model.break_even_sessions, null);
  assert.equal(loss.model.break_even_status, "not_reachable");
  assert.equal((await calculate({ ...scenario, mix: [{ ...scenario.mix[0], weight: 0 }] })).status, 400);
  assert.deepEqual(snapshot(), before);
  assert.deepEqual(db.prepare("PRAGMA integrity_check").all().map(Object.values), [["ok"]]);
});

test("private follow-ups keep dated tasks and enforce transitions without changing appointments", async () => {
  const { db, call, now, add } = statisticsFixture();
  const path = "admin/followups";
  const write = values => call(path, values, true);
  const { client: person } = await call("admin/clients", { action: "create", first_name: "QA",
    last_name: "Ficticio", communication_consent: false }, true);
  add({ client_id: person.id });
  const before = db.prepare("SELECT * FROM appointment_history").all();
  const create = { action: "create", client_id: person.id, due_on: "2026-12-09", kind: "post_session" };
  assert.equal((await call(path, create)).status, 401);
  assert.equal((await write({ ...create, due_on: "2026-12-08" })).status, 400);
  assert.equal((await write({ ...create, notes: "not stored" })).status, 400);
  const { status, task } = await write(create);
  assert.equal(status, 201);
  assert.equal(task.created_at, now);
  const list = await call(path + "?state=pending&client=" + person.id, null, true);
  assert.equal(list.headers["Cache-Control"], "no-store");
  assert.equal(list.tasks[0].can_contact, 0);
  const postpone = { action: "resolve", id: task.id, revision: 1, status: "postponed", due_on: "2026-12-10" };
  assert.deepEqual((await Promise.all([write(postpone), write(postpone)])).map(x => x.status).sort(), [200, 409]);
  const complete = await write({ ...postpone, revision: 2, status: "completed" });
  assert.deepEqual([complete.task.due_on, complete.task.status, complete.task.resolved_at], ["2026-12-10", "completed", now]);
  assert.equal((await write({ ...postpone, revision: 3 })).status, 409);
  client(db, { now: () => now });
  assert.equal((await call(path + "?state=completed", null, true)).tasks[0].id, task.id);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM schema_migrations WHERE version = 'followups-v12'").get().count, 1);
  assert.deepEqual(db.prepare("SELECT * FROM appointment_history").all(), before);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("local funnel counts sessions once and takes commercial outcomes only from the agenda", async () => {
  const db = new DatabaseSync(":memory:");
  let now = Date.parse("2026-12-09T15:00:00Z");
  const call = client(db, { localFunnel: true, now: () => now });
  const first = "11111111-1111-4111-8111-111111111111";
  const second = "22222222-2222-4222-8222-222222222222";
  const campaign = ["instagram", "social", "prueba-local"];
  await call("admin/attribution", { action: "campaign_create", name: "Campaña de prueba", channel: "instagram",
    utm_source: campaign[0], utm_medium: campaign[1], utm_campaign: campaign[2] }, true);
  const intake = (session, events, extras) => call("funnel", { session, page: "links", events, ...extras });
  assert.equal((await intake(first, ["visit"], { campaign })).status, 200);
  assert.equal((await intake(first, ["visit", "booking_open", "request_start"], { page: "massage" })).status, 200);
  assert.equal((await intake(second, ["visit", "whatsapp_click"])).status, 200);
  assert.equal((await intake(second, ["confirmed"])).status, 400);
  assert.equal((await intake(second, ["visit"], { client_name: "Ficticio" })).status, 400);
  const day = controlledDay(now);
  const input = { day, time: "09:00", service: "cuerpo-completo", attempt_id: "f".repeat(32), funnel_session: first };
  const booking = await call("hold", input);
  assert.equal(booking.status, 201);
  assert.equal((await call("hold", { ...input, funnel_session: second })).status, 200);
  assert.equal((await call("admin", { day, id: booking.id, action: "confirm" }, true)).status, 200);
  assert.equal((await call("admin", { day, id: booking.id, action: "complete" }, true)).status, 200);
  assert.equal((await call("admin/funnel?period=month")).status, 401);
  const result = await call("admin/funnel?period=month", null, true);
  assert.equal(result.status, 200);
  assert.equal(result.headers["Cache-Control"], "no-store");
  assert.equal(result.sessions, 2);
  assert.equal(result.totals.whatsapp_click, 1);
  assert.deepEqual(result.steps.map(row => row.reached), [2, 1, 1, 1, 1, 1]);
  assert.deepEqual(result.steps.slice(1).map(row => row.conversion), [.5, 1, 1, 1, 1]);
  assert.equal(result.entry[0].entry, "links");
  assert.equal(result.campaigns.find(row => row.campaign).confirmed, 1);
  assert.equal(result.days[0].day, "2026-12-09");
  assert.ok(!JSON.stringify(result).includes(first));
  const atRest = ["sessions", "events", "bookings"].flatMap(table => db.prepare("SELECT * FROM agenda_funnel_" + table).all());
  assert.ok(![first, second, booking.id, "prueba-local", "client_name", "origin_key"].some(value => JSON.stringify(atRest).includes(value)));
  now += 31 * 60000;
  assert.equal((await intake(first, ["visit"])).error, "session_expired");
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM agenda_funnel_bookings").get().count, 1);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("funnel defaults to no schema and analytics errors do not affect committed holds or confirmations", async () => {
  const defaultDb = new DatabaseSync(":memory:");
  const disabled = client(defaultDb);
  assert.equal((await disabled("funnel", { event: "visit" })).status, 404);
  assert.equal((await disabled("admin/funnel", null, true)).status, 404);
  assert.equal(defaultDb.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE name LIKE 'agenda_funnel_%'").get().count, 0);
  const db = new DatabaseSync(":memory:");
  const now = Date.parse("2026-12-09T15:00:00Z");
  const call = client(db, { localFunnel: true, now: () => now });
  const session = "33333333-3333-4333-8333-333333333333";
  await call("funnel", { session, page: "massage", events: ["visit", "booking_open", "request_start"] });
  db.exec(`CREATE TRIGGER qa_fail_funnel_event BEFORE INSERT ON agenda_funnel_events
    WHEN NEW.kind = 'hold_created' BEGIN SELECT RAISE(ABORT, 'synthetic funnel failure'); END`);
  const day = controlledDay(now);
  const booked = await call("hold", { day, time: "09:00", service: "cuerpo-completo", funnel_session: session });
  assert.equal(booked.status, 201);
  assert.equal((await call("admin", { day, id: booked.id, action: "confirm" }, true)).status, 200);
  assert.equal(db.prepare("SELECT status FROM appointments WHERE id = ?").get(booked.id).status, "confirmed");
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM agenda_funnel_bookings").get().count, 0);
});

test("WhatsApp drafts require current consent and never persist the resolved message", async () => {
  const { db, call } = statisticsFixture();
  const path = "admin/followups";
  const write = values => call(path, values, true);
  const values = { first_name: "Demo", last_name: "Ficticio", phone: "+1 (202) 555-0148" };
  const { client: person } = await call("admin/clients", { action: "create", ...values, communication_consent: false }, true);
  const draft = { action: "draft", kind: "thanks", client_id: person.id };
  const edit = { action: "save_template", kind: "thanks", body: "Hola, {{nombre}}.", revision: 0 };
  assert.equal((await write({ ...edit, body: "{{telefono}}" })).status, 400);
  assert.equal((await write({ ...edit, kind: "constructor" })).status, 400);
  assert.equal((await write(edit)).status, 200);
  assert.equal((await write(edit)).status, 409);
  assert.equal((await write(draft)).status, 403);
  const update = { action: "update", id: person.id, ...values, communication_consent: true };
  assert.equal((await call("admin/clients", { ...update, revision: 1 }, true)).status, 200);
  const prepared = await write(draft);
  assert.equal(prepared.headers["Cache-Control"], "no-store");
  assert.equal(prepared.message, "Hola, Demo.");
  assert.equal(prepared.destination, "12025550148");
  assert.equal(db.prepare("SELECT body FROM agenda_followup_templates WHERE kind='thanks'").get().body, edit.body);
  assert.equal((await call("admin/clients", { ...update, revision: 2, communication_consent: false }, true)).status, 200);
  assert.equal((await write(draft)).status, 403);
  assert.doesNotMatch(JSON.stringify(await call("catalog")), /followup|Demo|555-0148/);
});

test("private client records have stable IDs, opt-in and optimistic revision checks", async () => {
  const { db, call } = statisticsFixture();
  const path = "admin/clients";
  const values = { first_name: "Ana", last_name: "Prueba", phone: "+54 (221) 555-0100",
    email: "ana@example.invalid", communication_consent: false };
  assert.equal((await call(path, { action: "create", ...values }, false)).status, 401);
  assert.equal((await call(path, { action: "create", ...values, communication_consent: "true" }, true)).status, 400);
  assert.equal((await call(path, { action: "create", ...values, notes: "not accepted" }, true)).status, 400);
  assert.equal((await call(path, { action: "create", ...values, phone: "none" }, true)).status, 400);
  assert.equal((await call(path, { action: "create", ...values, first_name: "a\u0000b" }, true)).status, 400);
  const created = await call(path, { action: "create", ...values }, true);
  assert.equal(created.status, 201);
  assert.equal(created.headers["Cache-Control"], "no-store");
  assert.equal(created.client.communication_consent_at, null);
  const { id, revision } = created.client;
  const update = { action: "update", id, revision, ...values, communication_consent: true };
  const results = await Promise.all([call(path, update, true), call(path, update, true)]);
  assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
  const detail = await call(path + "?id=" + id, null, true);
  assert.equal(detail.client.id, id);
  assert.equal(detail.client.revision, 2);
  assert.ok(detail.client.communication_consent_at > 0);
  const contactChanged = await call(path, { ...update, revision: 2, email: "new-qa@example.invalid" }, true);
  assert.equal(contactChanged.client.communication_consent_at, null);
  assert.equal((await call(path + "?id=" + id)).status, 401);
  assert.equal((await call("clients", null, true)).status, 404);
  assert.doesNotMatch(JSON.stringify(await call("catalog")), /example\.invalid|client_id|communication_consent/);
  assert.equal((await call(path, { action: "archive", id, revision: 3 }, true)).status, 200);
  assert.deepEqual((await call(path, null, true)).clients, []);
  assert.equal((await call(path + "?state=archived", null, true)).clients[0].id, id);
  assert.equal((await call(path, { ...update, revision: 4 }, true)).status, 409);
  assert.equal(db.prepare("SELECT count(*) AS count FROM agenda_clients").get().count, 1);
});

test("client search accepts accentless or reverse names and formatted phones without auto-merging", async () => {
  const { db, reopen, call, add } = statisticsFixture();
  const path = "admin/clients";
  add({ id: "previous", client_name: "María Prueba" });
  db.exec(`DROP TABLE agenda_client_merges; DROP INDEX appointments_by_client; DROP INDEX appointment_history_by_client;
    ALTER TABLE appointments DROP COLUMN client_id; ALTER TABLE appointment_history DROP COLUMN client_id;
    DROP TABLE agenda_clients; DELETE FROM schema_migrations WHERE version IN ('clients-v6', 'client-links-v7')`);
  const upgraded = reopen();
  const values = { first_name: "María", last_name: "Prueba", phone: "221 555-0101",
    email: "test@example.invalid", communication_consent: false };
  const a = await upgraded(path, { action: "create", ...values }, true);
  const b = await upgraded(path, { action: "create", ...values, email: "TEST@example.invalid" }, true);
  assert.notEqual(a.client.id, b.client.id);
  assert.deepEqual(b.possible_duplicates.map(item => [item.id, item.same_name, item.same_phone, item.same_email]), [[a.client.id, 1, 1, 1]]);
  assert.equal((await call(path + "?q=Maria", null, true)).status, 400);
  for (const q of ["prueba maria", "555-0101", "MARIA"]) {
    assert.equal((await call(path, { action: "search", q }, true)).clients.length, 2);
  }
  const importPreviousAgain = reopen();
  assert.equal((await importPreviousAgain(path, null, true)).clients.length, 2);
  assert.equal(db.prepare("SELECT count(*) AS count FROM schema_migrations WHERE version='clients-v6'").get().count, 1);
  assert.equal(db.prepare("SELECT count(*) AS count FROM schema_migrations WHERE version='client-links-v7'").get().count, 1);
  assert.equal(db.prepare("SELECT client_name FROM appointment_history WHERE id='previous'").get().client_name, "María Prueba");
  assert.equal(db.prepare("SELECT client_id FROM appointment_history WHERE id='previous'").get().client_id, null);
  assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
});

test("client directory pages without dropping or repeating people with the same name", async () => {
  const { call } = statisticsFixture();
  const path = "admin/clients";
  for (let i = 0; i < 31; i++) {
    assert.equal((await call(path, { action: "create", first_name: "Prueba", last_name: "QA", communication_consent: false }, true)).status, 201);
  }
  const first = await call(path, null, true);
  const second = await call(path + "?after=" + first.next, null, true);
  assert.equal(first.clients.length, 30);
  assert.equal(second.clients.length, 1);
  assert.equal(second.next, null);
  assert.equal(new Set([...first.clients, ...second.clients].map(row => row.id)).size, 31);
});

test("client links survive booking transitions and explicit merges without rewriting snapshots", async () => {
  const { call, db, add } = statisticsFixture();
  const path = "admin/clients";
  const create = async (first_name, communication_consent) => (await call(path, {
    action: "create", first_name, last_name: "QA", communication_consent
  }, true)).client;
  const source = await create("Origen", true);
  const target = await create("Destino", false);
  const sameName = await create("Origen", false);
  const knownDay = "2026-12-11";
  add({ id: "legacy-booking", client_name: "Origen QA", service_price_snapshot: 42000 });
  const link = (id, client_id, expected_client_id = null, auth = true) =>
    call(path, { action: "link", id, client_id, expected_client_id }, auth);
  assert.equal((await link("legacy-booking", sameName.id, null, false)).status, 401);
  assert.equal(db.prepare("SELECT client_id FROM appointment_history WHERE id='legacy-booking'").get().client_id, null);
  assert.equal((await link("legacy-booking", source.id)).status, 200);
  assert.equal((await link("legacy-booking", sameName.id)).status, 409);
  const created = await call("admin", { action: "createBooking", status: "pending", client_name: "Nombre para el turno",
    client_id: source.id, service: "cuerpo-completo", day: knownDay, time: "09:00" }, true);
  assert.equal(created.status, 201);
  assert.equal((await call("admin", { action: "confirm", day: knownDay, id: created.id }, true)).status, 200);
  const hold = await call("hold", { day: knownDay, time: "10:00", service: "cuerpo-completo", client_id: target.id });
  assert.equal(hold.status, 201);
  assert.equal(db.prepare("SELECT client_id FROM appointments WHERE id=?").get(hold.id).client_id, null);
  assert.equal((await call("admin", { action: "confirm", day: knownDay, id: hold.id, client_id: source.id }, true)).status, 200);
  assert.equal((await call("admin", { action: "cancel", day: knownDay, id: hold.id }, true)).status, 200);
  const profile = id => call(path + "?profile=1&id=" + id, null, true);
  const before = await profile(source.id);
  assert.equal(before.counts.total, 3);
  assert.equal(before.counts.cancelled, 1);
  assert.equal(before.counts.known_historical_value, 42000);
  assert.equal(before.first_session.id, "legacy-booking");
  assert.equal(before.next_appointment.id, created.id);
  assert.equal(before.history[0].id, hold.id);
  assert.equal((await profile(sameName.id)).counts.total, 0);
  const mergeInput = { action: "merge", id: source.id, revision: source.revision, target_id: target.id, target_revision: target.revision };
  const attempts = await Promise.all([call(path, mergeInput, true), call(path, mergeInput, true)]);
  assert.deepEqual(attempts.map(item => item.status).sort(), [200, 409]);
  assert.deepEqual(attempts.find(item => item.status === 200).merge, { source_id: source.id, target_id: target.id, active_count: 1, history_count: 2 });
  assert.equal((await profile(source.id)).client.merged_into, target.id);
  assert.equal((await profile(target.id)).counts.total, 3);
  assert.equal((await profile(target.id)).client.communication_consent_at, null);
  assert.equal(db.prepare("SELECT client_name FROM appointment_history WHERE id='legacy-booking'").get().client_name, "Origen QA");
  assert.equal(db.prepare("SELECT client_name FROM appointments WHERE id=?").get(created.id).client_name, "Nombre para el turno");
  assert.equal((await link("legacy-booking", source.id, target.id)).status, 409);
  assert.equal((await link("legacy-booking", null, target.id)).status, 200);
  assert.equal((await profile(target.id)).counts.total, 2);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM agenda_client_merges").get().count, 1);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("expiration retains a linked booking; block and inactive client links are refused", async () => {
  const { db, call, now } = statisticsFixture();
  const path = "admin/clients";
  const { client: person } = await call(path, { action: "create", first_name: "Demo", last_name: "QA", communication_consent: false }, true);
  const day = "2026-12-11";
  const booking = await call("admin", { action: "createBooking", day, time: "09:00", service: "cuerpo-completo",
    status: "pending", client_name: "Demo QA", client_id: person.id }, true);
  const blocked = await call("admin", { action: "block", day, time: "10:00" }, true);
  assert.equal((await call(path, { action: "link", id: blocked.id, client_id: person.id, expected_client_id: null }, true)).status, 409);
  cleanExpiredState(db, now + 61 * 60000);
  const row = db.prepare("SELECT client_id, status FROM appointment_history WHERE id=?").get(booking.id);
  assert.equal(row.status, "expired");
  assert.equal(row.client_id, person.id);
  assert.equal((await call(path, { action: "archive", id: person.id, revision: 1 }, true)).status, 200);
  assert.equal((await call("admin", { action: "createBooking", day, time: "11:00", service: "cuerpo-completo",
    status: "confirmed", client_name: "Demo QA", client_id: person.id }, true)).status, 409);
  assert.equal((await call(path + "?profile=1&id=" + person.id, null, true)).counts.total, 1);
});

function financeFixture(clock) {
  const f = statisticsFixture(clock);
  let sequence = 0;
  const next = (kind, fields) => ({ action: "record", id: "faca0000-0000-4000-8000-" + String(++sequence).padStart(12, "0"),
    day: "2026-12-09", kind, ...fields });
  const submit = (input, auth = true) => f.call("admin/finance", input, auth);
  return { ...f, next, submit };
}

test("finance keeps completed sessions unpaid until an explicit movement and uses exact, idempotent balances", async () => {
  const { call, add, db, next, submit } = financeFixture();
  const path = "admin/finance";
  add({ id: "finance-booking", service_price_snapshot: 35000 });
  assert.equal((await call(path)).status, 401);
  assert.equal((await call(path + "?booking=finance-booking", null, true)).account, null);
  assert.deepEqual((await call(path, null, true)).movements, []);
  const deposit = next("deposit", { booking_id: "finance-booking", amount_minor: 1234567, method: "cash" });
  assert.equal((await submit(deposit, false)).status, 401);
  assert.equal((await submit({ ...deposit, amount_minor: 12.5 })).status, 400);
  assert.equal((await submit({ ...deposit, day: "2026-12-10" })).status, 400);
  const first = await Promise.all([submit(deposit), submit(deposit)]);
  assert.deepEqual(first.map(reply => reply.status).sort(), [200, 201]);
  assert.equal(first[0].account.amount_minor, 3500000);
  assert.equal(first[0].account.remaining_minor, 2265433);
  assert.equal((await submit({ ...deposit, amount_minor: 1234568 })).status, 409);
  assert.equal((await submit(next("discount", { booking_id: "finance-booking", amount_minor: 5433 }))).status, 201);
  const final = next("balance_payment", { booking_id: "finance-booking", amount_minor: 2260000, method: "transfer" });
  const competing = next("balance_payment", { booking_id: "finance-booking", amount_minor: 2260000, method: "transfer" });
  const balances = await Promise.all([submit(final), submit(competing)]);
  assert.deepEqual(balances.map(reply => reply.status).sort(), [201, 409]);
  const refund = await submit(next("refund", { parent_id: deposit.id, amount_minor: 678, method: "cash" }));
  assert.equal(refund.account.remaining_minor, 678);
  assert.equal((await submit(next("refund", { parent_id: deposit.id, amount_minor: 1234567, method: "cash" }))).status, 409);
  const snapshot = await call(path, null, true);
  assert.equal(snapshot.headers["Cache-Control"], "no-store");
  assert.equal(snapshot.movements.length, 4);
  assert.equal(snapshot.totals.cash_minor, 3493889);
  assert.equal(snapshot.totals.discounts_minor, 5433);
  assert.equal(db.prepare("SELECT service_price_snapshot FROM appointment_history WHERE id='finance-booking'").get().service_price_snapshot, 35000);
  assert.doesNotMatch(JSON.stringify(snapshot), /request_hash/);
  assert.doesNotMatch(JSON.stringify(await call("catalog")), /remaining_minor|paid_minor/);
});

test("finance separates registered expenses, payments, refunds and corrections", async () => {
  const { call, next, submit, db } = financeFixture();
  const { campaign } = await call("admin/attribution", { action: "campaign_create", name: "Fin QA", channel: "instagram",
    utm_source: "ig", utm_medium: "social", utm_campaign: "finqa" }, true);
  const expense = next("expense", { category: "advertising", expense_class: "variable", campaign_id: campaign.id, amount_minor: 12345 });
  assert.equal((await submit({ ...expense, category: "supplies" })).status, 400);
  assert.equal((await submit({ ...expense, reference: "un dato personal" })).status, 400);
  assert.equal((await submit(expense)).status, 201);
  const payment = next("expense_payment", { parent_id: expense.id, amount_minor: 10000, method: "mercado_pago" });
  assert.equal((await submit(payment)).movement.campaign_id, campaign.id);
  assert.equal((await submit(next("expense_void", { parent_id: expense.id, amount_minor: 2346 }))).status, 409);
  assert.equal((await submit(next("expense_refund", { parent_id: payment.id, amount_minor: 995, method: "transfer" }))).status, 201);
  assert.equal((await submit(next("expense_void", { parent_id: expense.id, amount_minor: 3000 }))).status, 201);
  const read = await call("admin/finance", null, true);
  assert.deepEqual(read.totals, { received_minor: 0, refunded_minor: 0, registered_expenses_minor: 12345,
    paid_expenses_minor: 10000, expense_refunds_minor: 995, voided_expenses_minor: 3000, discounts_minor: 0, cash_minor: -9005 });
  assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("finance preserves unknown prices, manual charges and existing data across migration", async () => {
  const { call, add, next, submit, db, reopen } = financeFixture();
  add({ id: "finance-legacy", service_price_mode_snapshot: "quote", service_price_snapshot: null });
  db.exec("DROP TABLE agenda_finance_movements; DROP TABLE agenda_finance_accounts; DELETE FROM schema_migrations WHERE version='finance-v9'");
  reopen();
  const path = "admin/finance?booking=finance-legacy";
  assert.equal((await call(path, null, true)).historical_minor, null);
  assert.equal((await submit(next("payment", { booking_id: "finance-legacy", amount_minor: 100100, method: "cash" }))).status, 409);
  assert.equal((await submit(next("charge", { booking_id: "finance-legacy", amount_minor: 100100 }))).account.remaining_minor, 100100);
  assert.equal((await submit(next("charge", { booking_id: "finance-legacy", amount_minor: 100100 }))).status, 409);
  assert.equal((await submit(next("payment", { booking_id: "finance-legacy", amount_minor: 100100, method: "cash" }))).status, 201);
  const reopened = await reopen()(path, null, true);
  assert.equal(reopened.account.remaining_minor, 0);
  assert.equal(reopened.account.historical_minor, null);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM schema_migrations WHERE version='finance-v9'").get().count, 1);
});

function voucherFixture(clock) {
  const f = financeFixture(clock);
  const payload = (action, values) => ({ action, id: f.next("unused", {}).id, day: "2026-12-09", ...values });
  const write = (action, fields, auth = true) => f.call("admin/vouchers", payload(action, fields), auth);
  return { ...f, payload, write };
}

test("voucher date corrections are private, audited, idempotent and move the calendar reminder", async () => {
  const { call, db, payload, write, now } = voucherFixture();
  const { voucher } = await write("issue", { kind: "amount", buyer_name: "Compra QA", beneficiary_name: "Regalo QA",
    face_minor: 100000, expires_on: "2026-12-12" });
  const edit = payload("dates", { day: undefined, voucher_id: voucher.id, revision: 0, issued_on: "2026-12-08", expires_on: "2026-12-13" });
  const submit = body => call("admin/vouchers", body, true);
  assert.equal((await call("admin/vouchers", edit)).status, 401);
  assert.equal((await submit({ ...edit, issued_on: "2026-12-10" })).status, 400);
  assert.equal((await submit({ ...edit, expires_on: "2026-12-07" })).status, 400);
  const edited = (await submit(edit)).voucher;
  assert.equal(edited.code, voucher.code);
  assert.equal(edited.face_minor, voucher.face_minor);
  assert.deepEqual(edited.history, voucher.history);
  assert.deepEqual(edited.date_changes, [{ revision: 1, recorded_at: now, previous_issued_on: "2026-12-09",
    previous_expires_on: "2026-12-12", issued_on: "2026-12-08", expires_on: "2026-12-13" }]);
  assert.equal((await submit(edit)).voucher.date_changes.length, 1);
  assert.equal((await submit({ ...edit, id: payload("dates", {}).id, expires_on: null })).error, "voucher_dates_stale");
  const week = async () => (await call("admin?week=2026-12-07", null, true)).days;
  const moved = await week();
  assert.equal(moved.find(day => day.day === "2026-12-12").voucher_expirations, 0);
  assert.equal(moved.find(day => day.day === "2026-12-13").voucher_expirations, 1);
  const reopened = client(db, { now: () => now });
  assert.equal((await reopened(`admin/vouchers?id=${voucher.id}`, null, true)).voucher.date_revision, 1);
  const removed = await submit({ ...edit, id: payload("dates", {}).id, revision: 1, expires_on: null });
  assert.equal(removed.voucher.expires_on, null);
  assert.equal((await week()).find(day => day.day === "2026-12-13").voucher_expirations, 0);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("voucher date migration preserves old records and corrections cannot contradict ledger operations", async () => {
  const { add, call, db, now, payload, write } = voucherFixture();
  const { voucher } = await write("issue", { kind: "amount", day: "2026-12-07", buyer_name: "Compra QA", beneficiary_name: "Regalo QA",
    face_minor: 100000, expires_on: "2026-12-13" });
  await write("payment", { voucher_id: voucher.id, day: "2026-12-08", method: "cash", amount_minor: 100000 });
  add({ id: "dates-corrected-booking", service_price_snapshot: 1000 });
  await write("redeem", { voucher_id: voucher.id, booking_id: "dates-corrected-booking", amount_minor: 100000 });
  db.exec("DROP TABLE agenda_voucher_date_changes; DELETE FROM schema_migrations WHERE version = 'voucher-dates-v1'");
  const upgraded = client(db, { now: () => now });
  const original = (await upgraded(`admin/vouchers?id=${voucher.id}`, null, true)).voucher;
  assert.equal(original.issued_on, "2026-12-07");
  assert.equal(original.expires_on, "2026-12-13");
  assert.equal(original.commercial_status, "used");
  assert.equal(original.date_revision, 0);
  const correct = dates => upgraded("admin/vouchers", payload("dates", { day: undefined, voucher_id: voucher.id, revision: 0, ...dates }), true);
  assert.equal((await correct({ issued_on: "2026-12-09", expires_on: "2026-12-13" })).error, "voucher_dates_prior_operation");
  assert.equal((await correct({ issued_on: "2026-12-07", expires_on: "2026-12-08" })).error, "voucher_dates_existing_redemption");
  const success = (await correct({ issued_on: "2026-12-08", expires_on: "2026-12-09" })).voucher;
  assert.equal(success.paid_minor, original.paid_minor);
  assert.equal(success.spent_minor, original.spent_minor);
  assert.equal(success.first_payment_on, original.first_payment_on);
  assert.equal(success.commercial_status, "used");
  assert.deepEqual((await call(`admin/vouchers?id=${voucher.id}`, null, true)).voucher.history, original.history);
});

test("voucher artwork is private, persists independently and rejects stale edits", async () => {
  const { call, db, next, payload, write } = voucherFixture();
  const design = { template: "birthday", recipient: "Persona de prueba", dedication: "Feliz cumple\nQue disfrutes tu regalo", contact: "tosilab.com.ar" };
  const { voucher } = await write("issue", { kind: "amount", buyer_name: "Comprador ficticio", beneficiary_name: "Cliente ficticio",
    face_minor: 100000, expires_on: "2026-12-31", design });
  assert.deepEqual(voucher.design, design);
  assert.equal(voucher.design_revision, 1);
  const edit = payload("design", { voucher_id: voucher.id, revision: 1, design: { ...design, template: "night" } });
  delete edit.day;
  assert.equal((await call("admin/vouchers", edit, false)).status, 401);
  assert.equal((await call("admin/vouchers", { ...edit, expires_on: "2027-01-01" }, true)).status, 400);
  assert.equal((await call("admin/vouchers", edit, true)).status, 200);
  assert.equal((await call("admin/vouchers", edit, true)).status, 200);
  assert.equal((await call("admin/vouchers", { ...edit, id: next("design", {}).id }, true)).status, 409);
  const current = (await call(`admin/vouchers?id=${voucher.id}`, null, true)).voucher;
  assert.deepEqual(current.design, edit.design);
  assert.equal(current.design_revision, 2);
  for (const key of ["code", "face_minor", "expires_on", "issued_on", "beneficiary_name", "history", "payment_status"]) {
    assert.deepEqual(current[key], voucher[key]);
  }
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("voucher typography wraps long names without silently clipping accepted copy", async () => {
  const { fitVoucherText } = await import("./agenda-voucher-art.mjs");
  const measure = (s, size) => [...s].length * size;
  assert.deepEqual(fitVoucherText("María Ana Largo", measure, 60, 2, 10, 6),
    { lines: ["María Ana", "Largo"], size: 6, overflow: false });
  const long = fitVoucherText("A".repeat(45), measure, 60, 3, 10, 5);
  assert.equal(long.overflow, true);
});

test("a private commercial flow reconciles agenda, client, external receipts, commission, voucher and goals", async () => {
  let now = Date.parse("2026-12-09T15:00:00Z");
  const { call, db, next, submit, write, statistics } = voucherFixture(() => now);
  const day = "2026-12-09";
  const privateCall = (route, body) => call("admin/" + route, body, true);
  const { client: person } = await privateCall("clients", { action: "create", first_name: "Cliente",
    last_name: "Ficticio", communication_consent: false });
  assert.equal((await privateCall("attribution", { action: "record", type: "client", id: person.id,
    dimension: "discovery", channel: "referral", evidence: "declared", revision: 0 })).status, 200);
  const book = time => call("hold", { day, time, service: "cuerpo-completo" });
  const pending = await book("13:00");
  assert.equal(pending.status, 201);
  const transition = (id, action, fields) => call("admin", { id, day, action, ...fields }, true);
  assert.equal((await transition(pending.id, "confirm", { client_id: person.id })).status, 200);
  const deposit = next("deposit", { booking_id: pending.id, method: "cash", amount_minor: 1000000 });
  assert.deepEqual((await Promise.all([submit(deposit), submit(deposit)])).map(r => r.status).sort(), [200, 201]);
  const second = await book("14:00");
  assert.equal(second.status, 201);
  assert.equal((await transition(second.id, "confirm", { client_id: person.id })).status, 200);
  now = Date.parse("2026-12-09T17:00:00Z");
  assert.equal((await transition(pending.id, "complete")).status, 200);
  const balance = next("balance_payment", { booking_id: pending.id, method: "transfer", amount_minor: 3500000 });
  assert.equal((await submit(balance)).account.remaining_minor, 0);
  const agreement = next("unused", {}).id;
  assert.equal((await submit({ action: "agreement_create", id: agreement, name: "Comision QA",
    kind: "percentage_commission", rate_bps: 1000 })).status, 201);
  const obligation = await submit({ action: "agreement_apply", id: next("unused", {}).id,
    agreement_id: agreement, revision: 1, booking_id: pending.id, day });
  assert.equal(obligation.movement.amount_minor, 450000);
  assert.equal((await submit(next("expense_payment", { parent_id: obligation.movement.id,
    method: "transfer", amount_minor: 450000 }))).status, 201);

  const { voucher } = await write("issue", { kind: "amount", face_minor: 100000,
    buyer_name: "Compra QA", beneficiary_name: "Regalo QA" });
  assert.equal((await write("payment", { voucher_id: voucher.id, amount_minor: 100000, method: "cash" })).status, 201);
  assert.equal((await write("redeem", { voucher_id: voucher.id, booking_id: second.id, amount_minor: 100000 })).status, 201);
  assert.equal((await privateCall("followups", { action: "create", client_id: person.id, due_on: day, kind: "post_session" })).status, 201);
  assert.equal((await privateCall("planning", { action: "save_goal", kind: "completed", cadence: "month", day, target: 3, revision: 0 })).status, 201);

  const profile = await privateCall("clients?profile=1&id=" + person.id);
  assert.equal(profile.counts.completed, 1);
  assert.equal(profile.finance.paid_minor, 4500000);
  assert.equal(profile.finance.voucher_minor, 100000);
  assert.equal(profile.finance.pending_minor, 4400000);
  assert.equal((await privateCall("attribution?type=client&id=" + person.id)).current.discovery.channel, "referral");
  assert.equal((await privateCall("finance")).totals.cash_minor, 4150000);
  assert.equal((await statistics("period=month")).counts.completed, 1);
  assert.equal((await privateCall("planning?period=month")).goals[0].progress.value, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS total FROM agenda_finance_movements WHERE id = ?").get(deposit.id).total, 1);
  assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("client finance summaries follow explicit links without treating vouchers as cash or closed balances as due", async () => {
  const { call, add, db, write, next, submit } = voucherFixture();
  const clients = "admin/clients";
  const create = async first_name => (await call(clients, { action: "create", first_name, last_name: "QA",
    communication_consent: false }, true)).client;
  const [source, target] = await Promise.all([create("Origen"), create("Destino")]);
  const profile = (person, page = "") => call(clients + "?id=" + person.id + "&profile=1" + page, null, true);
  assert.deepEqual((await profile(source)).finance, {
    bookings: 0, accounted: 0, paid_minor: null, refunded_minor: null, voucher_minor: null, pending_minor: null,
    review_minor: null, review_count: 0, other_income_minor: null
  });
  add({ id: "covered", day: "2026-11-01", start_at_ms: Date.parse("2026-11-01T13:00:00Z"),
    client_id: source.id, service_price_snapshot: 35000 });
  for (let i = 0; i < 32; i++) add({ id: "inc-" + i, client_id: source.id, service_price_snapshot: null,
    service_price_mode_snapshot: "quote" });
  const deposit = next("deposit", { booking_id: "covered", amount_minor: 1000000, method: "cash" });
  assert.equal((await submit(deposit)).status, 201);
  assert.equal((await submit(next("refund", { parent_id: deposit.id, amount_minor: 100000, method: "cash" }))).status, 201);
  const { voucher } = await write("issue", { kind: "amount", face_minor: 200000,
    buyer_name: "Compra QA", beneficiary_name: "Beneficio QA" });
  assert.equal((await write("payment", { voucher_id: voucher.id, amount_minor: 200000, method: "cash" })).status, 201);
  assert.equal((await write("redeem", { voucher_id: voucher.id, booking_id: "covered", amount_minor: 200000 })).status, 201);
  assert.equal((await submit(next("other_income", { client_id: source.id, amount_minor: 25000, method: "cash" }))).status, 201);
  const closed = await call("admin", { action: "createBooking", day: "2026-12-11", time: "10:00",
    service: "cuerpo-completo", status: "confirmed", client_name: "Reserva QA", client_id: source.id }, true);
  assert.equal(closed.status, 201);
  assert.equal((await submit(next("deposit", { booking_id: closed.id, amount_minor: 500000, method: "cash" }))).status, 201);
  assert.equal((await call("admin", { action: "cancel", id: closed.id, day: "2026-12-11" }, true)).status, 200);
  const before = await profile(source);
  assert.ok(before.next && !before.history.some(row => row.id === "covered"));
  assert.deepEqual(before.finance, { bookings: 34, accounted: 2, paid_minor: 1500000, refunded_minor: 100000,
    voucher_minor: 200000, pending_minor: 2400000, review_minor: 4000000, review_count: 1, other_income_minor: 25000 });
  assert.equal((await profile(source, "&after=" + before.next)).finance, undefined);
  assert.equal((await call(clients + "?profile=1&id=" + source.id)).status, 401);
  assert.equal((await call(clients, { action: "link", id: "covered", client_id: null, expected_client_id: source.id }, true)).status, 200);
  assert.equal((await profile(source)).finance.paid_minor, 500000);
  assert.equal((await call(clients, { action: "link", id: "covered", client_id: target.id, expected_client_id: null }, true)).status, 200);
  assert.equal((await profile(target)).finance.paid_minor, 1000000);
  assert.equal(db.prepare("SELECT client_id FROM agenda_finance_accounts WHERE booking_id='covered'").get().client_id, source.id);
  assert.equal((await call(clients, { action: "merge", id: source.id, revision: 1, target_id: target.id, target_revision: 1 }, true)).status, 200);
  assert.deepEqual((await profile(target)).finance, before.finance);
  assert.equal((await profile(source)).finance.other_income_minor, null);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("voucher sales move cash exactly once and concurrent partial redemptions cannot exceed the paid voucher", async () => {
  const { call, add, db, write, payload } = voucherFixture();
  const path = "admin/vouchers";
  const base = { kind: "amount", buyer_name: "Compra ficticia", beneficiary_name: "Regalo ficticio", face_minor: 100000 };
  const request = payload("issue", base);
  assert.equal((await call(path, request)).status, 401);
  const issued = await call(path, request, true);
  assert.equal(issued.status, 201);
  const { voucher } = issued;
  const v = voucher.id;
  assert.match(voucher.code, /^TL(?:-[A-F0-9]{5}){4}$/);
  assert.equal((await call(path, request, true)).voucher.code, voucher.code);
  assert.notEqual((await write("issue", base)).voucher.code, voucher.code);
  assert.equal((await call(path + "?code=" + voucher.code)).status, 401);
  add({ id: "gift-a" });
  add({ id: "gift-b" });
  assert.equal((await write("payment", { voucher_id: v, amount_minor: 40000, method: "cash" })).voucher.payment_status, "partial");
  const redeem = booking_id => payload("redeem", { voucher_id: v, booking_id, amount_minor: 65000 });
  assert.equal((await call(path, redeem("gift-a"), true)).status, 409);
  const balance = payload("payment", { voucher_id: v, amount_minor: 60000, method: "transfer" });
  assert.deepEqual((await Promise.all([call(path, balance, true), call(path, balance, true)])).map(r => r.status).sort(), [200, 201]);
  const [a, b] = [redeem("gift-a"), redeem("gift-b")];
  const race = await Promise.all([call(path, a, true), call(path, b, true)]);
  assert.deepEqual(race.map(r => r.status).sort(), [201, 409]);
  const winner = race[0].status === 201 ? a : b;
  const loser = winner.booking_id === a.booking_id ? b.booking_id : a.booking_id;
  assert.equal((await call(path, winner, true)).voucher.remaining_minor, 35000);
  assert.equal((await write("redeem", { voucher_id: v, booking_id: winner.booking_id, amount_minor: 100 })).status, 409);
  assert.equal((await write("redeem", { voucher_id: v, booking_id: loser, amount_minor: 35000 })).voucher.commercial_status, "used");
  assert.equal((await write("cancel", { voucher_id: v, reason: "administrative_correction" })).status, 409);
  const finance = await call("admin/finance", null, true);
  assert.equal(finance.totals.cash_minor, 100000);
  assert.equal(finance.report.totals.cash_minor, 100000);
  assert.equal(finance.movements.filter(r => r.kind === "voucher_redeem").length, 2);
  assert.equal((await call("admin/finance?booking=" + winner.booking_id, null, true)).account.paid_minor, 0);
  assert.equal((await call("admin/finance?booking=" + winner.booking_id, null, true)).account.voucher_minor, 65000);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  assert.doesNotMatch(JSON.stringify(await call("catalog")), /Regalo ficticio|TL-/);
});

test("an interrupted voucher redemption restores both ledgers and a restart applies the operation once", async () => {
  const { call, add, db, write, payload, now } = voucherFixture();
  const route = "admin/vouchers";
  add({ id: "qa-voucher-recovery" });
  const { voucher } = await write("issue", { kind: "amount", buyer_name: "Compra QA", beneficiary_name: "Regalo QA", face_minor: 100000 });
  assert.equal((await write("payment", { voucher_id: voucher.id, amount_minor: 100000, method: "cash" })).status, 201);
  const input = payload("redeem", { voucher_id: voucher.id, booking_id: "qa-voucher-recovery", amount_minor: 65000 });
  db.exec(`CREATE TRIGGER qa_interrupt_voucher BEFORE INSERT ON agenda_finance_movements
    WHEN NEW.kind = 'voucher_redeem' BEGIN SELECT RAISE(ABORT, 'isolated voucher interruption'); END`);
  await assert.rejects(call(route, input, true), /isolated voucher interruption/);
  assert.equal((await call(route + "?id=" + voucher.id, null, true)).voucher.remaining_minor, 100000);
  assert.equal((await call("admin/finance?booking=qa-voucher-recovery", null, true)).account, null);
  db.exec("DROP TRIGGER qa_interrupt_voucher");
  const reopened = client(db, { now: () => now });
  const attempts = await Promise.all([reopened(route, input, true), reopened(route, input, true)]);
  assert.deepEqual(attempts.map(x => x.status).sort(), [200, 201]);
  assert.equal(attempts[0].voucher.remaining_minor, 35000);
  assert.equal((await reopened("admin/finance", null, true)).totals.cash_minor, 100000);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM agenda_finance_movements WHERE id = ?").get(input.id).count, 1);
  assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("service vouchers honor the issue snapshot after price changes and reverse a canje without moving cash", async () => {
  const { call, add, db, write } = voucherFixture();
  const { voucher } = await write("issue", { kind: "service", buyer_name: "Compra QA", beneficiary_name: "Regalo QA",
    face_minor: 500000, service_id: "cuerpo-completo" });
  const v = voucher.id;
  db.prepare("UPDATE booking_catalog SET name = ?, price = ? WHERE id = ?").run("Nuevo nombre", 9000, "cuerpo-completo");
  const { voucher: paid } = await write("payment", { voucher_id: v, amount_minor: 500000, method: "cash" });
  assert.equal(paid.payment_status, "paid");
  add({ id: "gift-wrong" });
  add({ id: "gift-service", service_id: "cuerpo-completo", service_price_snapshot: 9000 });
  assert.equal((await write("redeem", { voucher_id: v, booking_id: "gift-wrong" })).status, 409);
  const used = await write("redeem", { voucher_id: v, booking_id: "gift-service" });
  assert.equal(used.voucher.commercial_status, "used");
  assert.equal(used.voucher.service_name, voucher.service_name);
  const { account } = await call("admin/finance?booking=gift-service", null, true);
  assert.equal(account.historical_minor, 900000);
  assert.equal(account.voucher_minor, 500000);
  assert.equal(account.discount_minor, 400000);
  assert.equal(account.remaining_minor, 0);
  const event = used.voucher.history.find(row => row.kind === "redeem");
  const reverse = { voucher_id: v, parent_id: event.id, reason: "administrative_correction" };
  assert.equal((await write("reverse", reverse)).voucher.remaining_minor, 500000);
  assert.equal((await write("reverse", reverse)).status, 409);
  assert.equal((await call("admin/finance?booking=gift-service", null, true)).account.remaining_minor, 900000);
  assert.equal((await call("admin/finance", null, true)).totals.cash_minor, 500000);
});

test("voucher without an issue date uses the local civil day and retries preserve it", async () => {
  let now = Date.parse("2026-12-10T02:55:00Z");
  const { call, payload, db, write } = voucherFixture(() => now);
  const fields = { kind: "amount", buyer_name: "Compra ficticia", beneficiary_name: "Regalo ficticio", face_minor: 100000 };
  const request = payload("issue", { ...fields, day: undefined, expires_on: "2026-12-09" });
  const first = await call("admin/vouchers", request, true);
  assert.equal(first.status, 201);
  assert.equal(first.voucher.issued_on, "2026-12-09");
  assert.equal(first.voucher.expires_on, "2026-12-09");
  now = Date.parse("2026-12-10T03:05:00Z");
  const retry = await call("admin/vouchers", { ...request, day: "" }, true);
  assert.equal(retry.status, 200);
  assert.equal(retry.voucher.code, first.voucher.code);
  assert.equal(retry.voucher.issued_on, "2026-12-09");
  assert.equal((await write("issue", { ...fields, day: "", expires_on: "2026-12-09" })).status, 400);
  const next = await write("issue", { ...fields, day: undefined, expires_on: "2026-12-15" });
  assert.equal(next.voucher.issued_on, "2026-12-10");
  assert.equal(next.voucher.expires_on, "2026-12-15");
  assert.equal((await write("payment", { day: undefined, voucher_id: next.voucher.id, amount_minor: 100000, method: "cash" })).status, 400);
  db.close();
});

test("voucher purchase and expiry dates are available in the private calendar without creating appointments", async () => {
  const { call, write, db, add } = voucherFixture();
  const day = "2026-12-12";
  const week = "admin?week=2026-12-07";
  const lookup = "admin/vouchers?expires=" + day;
  const fields = { kind: "amount", buyer_name: "Compra ficticia", beneficiary_name: "Regalo ficticio", face_minor: 100000, expires_on: day };
  const issued = (await write("issue", fields)).voucher;
  assert.equal(issued.issued_on, "2026-12-09");
  assert.equal(issued.first_payment_on, null);
  const paid = (await write("payment", { voucher_id: issued.id, amount_minor: 100000, method: "cash" })).voucher;
  assert.equal(paid.first_payment_on, "2026-12-09");
  const cancelled = (await write("issue", fields)).voucher;
  assert.equal((await write("cancel", { voucher_id: cancelled.id, reason: "administrative_correction" })).status, 201);
  await write("issue", { ...fields, expires_on: "2026-12-14" });
  await write("issue", { ...fields, expires_on: undefined });
  assert.equal((await call(week)).status, 401);
  assert.equal((await call(lookup)).status, 401);
  assert.equal((await call("admin/vouchers?expires=2026-02-30", null, true)).status, 400);
  const calendar = (await call(week, null, true)).days.find(item => item.day === day);
  assert.equal(calendar.voucher_expirations, 1);
  assert.deepEqual(calendar.rows, []);
  assert.ok(calendar.upcoming.length > 0);
  assert.deepEqual((await call(lookup, null, true)).vouchers.map(item => item.id), [issued.id]);
  add({ id: "expiring-voucher-booking", service_price_snapshot: 1000 });
  const redemption = await write("redeem", { voucher_id: issued.id, booking_id: "expiring-voucher-booking", amount_minor: 100000 });
  assert.equal(redemption.voucher.commercial_status, "used");
  assert.equal((await call(week, null, true)).days.find(item => item.day === day).voucher_expirations, 0);
  const reverse = await write("reverse", { voucher_id: issued.id, parent_id: redemption.voucher.history.find(row => row.kind === "redeem").id, reason: "administrative_correction" });
  assert.equal(reverse.status, 201);
  assert.equal((await call(week, null, true)).days.find(item => item.day === day).voucher_expirations, 1);
  db.close();
});

test("voucher expiry requires an explicit administrator exception and cancellation does not refund automatically", async () => {
  const { db, write, payload, add, now } = voucherFixture();
  const early = client(db, { now: () => now - 86400000 });
  const fields = { kind: "amount", buyer_name: "Compra QA", beneficiary_name: "Regalo QA", face_minor: 120000,
    day: "2026-12-08", expires_on: "2026-12-08" };
  const gift = await early("admin/vouchers", payload("issue", fields), true);
  const v = gift.voucher.id;
  const sale = await early("admin/vouchers", payload("payment", { voucher_id: v, day: "2026-12-08", method: "cash", amount_minor: 120000 }), true);
  const paymentId = sale.voucher.history.find(row => row.kind === "payment").id;
  add({ id: "gift-expired" });
  assert.equal((await write("redeem", { voucher_id: v, booking_id: "gift-expired", amount_minor: 120000 })).error, "voucher_expired");
  const permitted = await write("redeem", { voucher_id: v, booking_id: "gift-expired", amount_minor: 120000, expired_reason: "honor_issued_terms" });
  assert.equal(permitted.voucher.history.find(row => row.kind === "redeem").reason, "honor_issued_terms");
  const cancelled = await early("admin/vouchers", payload("issue", fields), true);
  const second = cancelled.voucher.id;
  const payment = await early("admin/vouchers", payload("payment", { voucher_id: second, day: "2026-12-08", method: "cash", amount_minor: 40000 }), true);
  assert.equal((await write("cancel", { voucher_id: second, reason: "administrative_correction" })).voucher.paid_minor, 40000);
  assert.equal((await write("refund", { voucher_id: second, parent_id: paymentId, amount_minor: 40000, method: "cash" })).status, 409);
  const refund = await write("refund", { voucher_id: second, parent_id: payment.voucher.history.find(row => row.kind === "payment").id,
    amount_minor: 40000, method: "cash" });
  assert.equal(refund.voucher.commercial_status, "cancelled");
  assert.equal(refund.voucher.payment_status, "refunded");
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM schema_migrations WHERE version='vouchers-v11'").get().count, 1);
});

test("voucher migration preserves ledger history and honors an explicitly merged beneficiary identity", async () => {
  const { call, db, reopen, now, add, write, submit, next } = voucherFixture();
  const preserved = next("other_income", { amount_minor: 1000, method: "cash" });
  await submit(preserved);
  db.exec(`DROP INDEX finance_movements_by_voucher; DROP TABLE agenda_voucher_events; DROP TABLE agenda_vouchers;
    DELETE FROM schema_migrations WHERE version='vouchers-v11'`);
  client(db, { now: () => now });
  assert.equal((await call("admin/finance", null, true)).totals.cash_minor, 1000);
  const make = async first_name => (await call("admin/clients", { action: "create", first_name, last_name: "QA",
    communication_consent: false }, true)).client;
  const original = await make("Beneficiaria");
  const target = await make("Ficha principal");
  const other = await make("Beneficiaria");
  const { voucher } = await write("issue", { kind: "amount", buyer_name: "Compra QA", beneficiary_name: "Beneficiaria QA",
    beneficiary_client_id: original.id, face_minor: 50000 });
  await write("payment", { voucher_id: voucher.id, amount_minor: 50000, method: "transfer" });
  add({ id: "gift-same-name", client_id: other.id });
  add({ id: "gift-canonical", client_id: target.id });
  assert.equal((await write("redeem", { voucher_id: voucher.id, booking_id: "gift-same-name", amount_minor: 50000 })).status, 409);
  await call("admin/clients", { action: "merge", id: original.id, revision: 1, target_id: target.id, target_revision: 1 }, true);
  assert.equal((await write("redeem", { voucher_id: voucher.id, booking_id: "gift-canonical", amount_minor: 50000 })).status, 201);
  assert.equal((await call("admin/vouchers?client=" + target.id, null, true)).vouchers[0].id, voucher.id);
  assert.equal((await call("admin/vouchers?booking=gift-canonical", null, true)).vouchers[0].id, voucher.id);
  assert.equal((await reopen()("admin/vouchers?id=" + voucher.id, null, true)).voucher.beneficiary_client_id, original.id);
  assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
});

test("voucher and deposit reports reconcile period activity and effective cutoff without rewriting cash", async () => {
  const { call, add, write, submit, next, db } = voucherFixture();
  const people = { kind: "amount", buyer_name: "Compra QA", beneficiary_name: "Regalo QA" };
  const { voucher: sold } = await write("issue", { ...people, day: "2026-11-30", face_minor: 100000 });
  const { voucher: unpaid } = await write("issue", { ...people, day: "2026-12-01", face_minor: 80000 });
  await write("issue", { ...people, day: "2026-12-01", expires_on: "2026-12-02", face_minor: 50000 });
  await write("payment", { voucher_id: unpaid.id, amount_minor: 20000, method: "cash", day: "2026-12-01" });
  await write("payment", { voucher_id: sold.id, amount_minor: 40000, method: "cash", day: "2026-12-01" });
  const { voucher: paid } = await write("payment", { voucher_id: sold.id, amount_minor: 60000, method: "transfer", day: "2026-12-02" });
  const payment = paid.history.find(item => item.amount_minor === 60000);
  add({ id: "report-voucher-booking" });
  add({ id: "report-deposit-booking" });
  add({ id: "report-closed-booking" });
  const redeemed = await write("redeem", { voucher_id: sold.id, booking_id: "report-voucher-booking", amount_minor: 20000, day: "2026-12-04" });
  const canje = redeemed.voucher.history.find(item => item.kind === "redeem");
  await write("reverse", { voucher_id: sold.id, parent_id: canje.id, day: "2026-12-08", reason: "administrative_correction" });
  await write("refund", { voucher_id: sold.id, parent_id: payment.id, amount_minor: 20000, method: "transfer", day: "2026-12-09" });
  await write("payment", { voucher_id: sold.id, amount_minor: 20000, method: "cash", day: "2026-12-09" });
  const deposit = next("deposit", { booking_id: "report-deposit-booking", amount_minor: 12000, method: "cash", day: "2026-12-01" });
  await submit(deposit);
  await submit(next("refund", { parent_id: deposit.id, amount_minor: 3000, method: "cash", day: "2026-12-08" }));
  await submit(next("deposit", { booking_id: "report-closed-booking", amount_minor: 1000, method: "cash", day: "2026-12-03" }));
  db.prepare("UPDATE appointment_history SET status = 'cancelled' WHERE id = ?").run("report-closed-booking");
  const short = await call("admin/finance?from=2026-12-01&to=2026-12-05", null, true);
  const before = short.report.vouchers;
  assert.deepEqual(before.vouchers, { sold: 1, used: 1, pending_payment: 1, expired: 1, available: 1, available_minor: 80000,
    due_minor: 60000, collected_minor: 120000, refunded_minor: 0, net_income_minor: 120000 });
  assert.equal(before.deposits.entries, 2);
  assert.equal(before.deposits.remaining_minor, 588000);
  assert.equal(before.deposits.review_count, 1);
  const live = (await call("admin/vouchers?report=1", null, true)).report;
  assert.deepEqual(live.vouchers, { sold: 1, used: 0, pending_payment: 1, expired: 1, available: 1, available_minor: 100000,
    due_minor: 60000, collected_minor: 140000, refunded_minor: 20000, net_income_minor: 120000 });
  assert.deepEqual(live.deposits, { entries: 2, received_minor: 13000, refunded_minor: 3000, open_count: 1,
    remaining_minor: 591000, review_count: 1, net_received_minor: 10000 });
  const late = await call("admin/statistics?period=custom&from=2026-12-08&to=2026-12-09", null, true);
  assert.equal(late.financial.vouchers.vouchers.sold, 0);
  assert.equal(late.financial.vouchers.vouchers.net_income_minor, 0);
  assert.equal(late.financial.vouchers.deposits.net_received_minor, -3000);
  assert.ok(!JSON.stringify(live).includes(sold.id));
});

test("finance report reconciles cash, earned estimates, direct costs and campaign receipts without guessing", async () => {
  const { call, add, next, submit } = financeFixture();
  const finance = "admin/finance";
  const record = (kind, fields) => submit(next(kind, fields));
  const { client: person } = await call("admin/clients", { action: "create", first_name: "Privado", last_name: "QA", communication_consent: false }, true);
  const { campaign } = await call("admin/attribution", { action: "campaign_create", name: "Campaña prueba",
    channel: "instagram", utm_source: "ig", utm_medium: "social", utm_campaign: "finanzas" }, true);
  add({ id: "fin-report-a", client_id: person.id, service_price_snapshot: 800, service_duration_snapshot: 90 });
  add({ id: "fin-report-b", service_price_snapshot: 400, service_duration_snapshot: null });
  add({ id: "fin-report-c", service_price_snapshot: null, service_price_mode_snapshot: "quote" });
  const source = { action: "record", type: "booking", id: "fin-report-a", evidence: "operator", dimension: "campaign" };
  await call("admin/attribution", { ...source, revision: 0, campaign_id: campaign.id }, true);
  await record("charge", { booking_id: "fin-report-a", amount_minor: 100050, day: "2026-11-30" });
  await record("discount", { booking_id: "fin-report-a", amount_minor: 50, day: "2026-12-01" });
  await record("deposit", { booking_id: "fin-report-a", amount_minor: 20000, day: "2026-11-30", method: "cash" });
  const { movement: booked } = await record("balance_payment", { booking_id: "fin-report-a", amount_minor: 80000, method: "transfer" });
  assert.equal(booked.campaign_id, campaign.id);
  const expense = await record("expense", { booking_id: "fin-report-a", category: "session_commission", expense_class: "variable", amount_minor: 15000 });
  await record("expense_payment", { parent_id: expense.movement.id, amount_minor: 10000, method: "transfer" });
  const advertising = await record("expense", { category: "advertising", expense_class: "variable", campaign_id: campaign.id, amount_minor: 2000 });
  await record("expense_payment", { parent_id: advertising.movement.id, amount_minor: 1000, method: "transfer" });
  const refund = await record("refund", { parent_id: booked.id, amount_minor: 500, method: "cash" });
  const { report } = await call(finance + "?from=2026-12-01&to=2026-12-09", null, true);
  assert.equal(report.totals.cash_minor, 68500);
  assert.equal(report.totals.revenue_minor, 140000);
  assert.equal(report.estimated_minor, 123000);
  assert.equal(report.totals.known_revenue_sessions, 2);
  assert.equal(report.totals.completed_sessions, 3);
  assert.equal(report.totals.outstanding_minor, 500);
  assert.equal(report.totals.unregistered_minor, 40000);
  assert.equal(report.totals.unallocated_expense_minor, 2000);
  assert.equal(report.ticket_minor, 70000);
  assert.equal(report.hourly_minor, 66667);
  assert.equal(report.average_margin_minor, 85000);
  assert.equal(report.services[0].margin_sessions, 1);
  assert.equal(refund.movement.campaign_id, campaign.id);
  const [matched] = report.campaigns;
  assert.equal(matched.acquisition_cost_minor, 1000);
  assert.equal(matched.cash_return_percent, 7850);
  await call("admin/attribution", { ...source, revision: 1, campaign_id: null }, true);
  const revised = await call(finance + "?from=2026-11-30", null, true);
  assert.equal(revised.report.monthly.length, 2);
  assert.equal(revised.report.campaigns[0].net_income_minor, 99500);
  assert.equal(revised.report.campaigns[0].acquisition_cost_minor, null);
  assert.ok(!JSON.stringify(revised.report).includes(person.id));
  assert.doesNotMatch(JSON.stringify(revised.report), /fin-report-a|request_hash/);
  const stats = await call("admin/statistics?period=custom&from=2026-11-30&to=2026-12-09", null, true);
  assert.deepEqual(stats.financial, revised.report);
});

test("finance applies revisioned agreements once per booking, snapshots rounded terms and never pays them automatically", async () => {
  const { call, add, next, submit, db } = financeFixture();
  const { id: agreement } = next("unused", {});
  add({ id: "comm-first", service_price_mode_snapshot: "quote", service_price_snapshot: null });
  add({ id: "comm-second", service_price_snapshot: 200 });
  add({ id: "comm-cancelled", status: "cancelled" });
  const terms = { action: "agreement_create", id: agreement, name: "Comisión QA", kind: "percentage_commission", rate_bps: 1250 };
  assert.equal((await submit(terms, false)).status, 401);
  assert.equal((await submit({ ...terms, rate_bps: 10001 })).status, 400);
  assert.equal((await submit(terms)).status, 201);
  assert.equal((await submit(terms)).status, 200);
  const application = (booking_id, revision) => ({
    action: "agreement_apply", id: next("unused", {}).id, agreement_id: agreement, revision, booking_id, day: "2026-12-09"
  });
  assert.equal((await submit(application("comm-first", 1))).error, "finance_agreement_base_unknown");
  assert.equal((await submit(application("comm-cancelled", 1))).status, 409);
  assert.equal((await submit(next("charge", { booking_id: "comm-first", amount_minor: 12445 }))).status, 201);
  const first = application("comm-first", 1);
  const decisions = await Promise.all([submit(first), submit(application("comm-first", 1))]);
  assert.deepEqual(decisions.map(row => row.status).sort(), [201, 409]);
  const captured = decisions.find(row => row.status === 201);
  assert.equal(captured.movement.amount_minor, 1556);
  assert.equal(captured.movement.method, null);
  assert.equal(captured.application.rate_bps, 1250);
  assert.equal(captured.application.basis_minor, 12445);
  assert.equal((await submit({ ...terms, action: "agreement_update", revision: 1, name: "Comisión nueva", rate_bps: 1000 })).status, 200);
  assert.equal((await submit(first)).status, 200);
  assert.equal((await submit(application("comm-first", 2))).status, 409);
  assert.equal((await submit(application("comm-second", 1))).status, 409);
  assert.equal((await submit(application("comm-second", 2))).movement.amount_minor, 2000);
  const detail = await call("admin/finance?expense=" + captured.movement.id, null, true);
  assert.equal(detail.agreement.name, "Comisión QA");
  assert.equal(detail.agreement.rate_bps, 1250);
  assert.equal(detail.remaining_minor, 1556);
  assert.equal((await call("admin/finance", null, true)).totals.cash_minor, 0);
  const payment = await submit(next("expense_payment", { parent_id: first.id, amount_minor: 1000, method: "cash" }));
  assert.equal(payment.status, 201);
  assert.equal((await call("admin/finance?expense=" + first.id, null, true)).remaining_minor, 556);
  assert.equal((await call("admin/finance?agreements=" + agreement, null, true)).versions.length, 2);
  assert.equal((await submit({ action: "agreement_archive", id: agreement, revision: 2 })).status, 200);
  assert.equal((await submit(application("comm-second", 2))).status, 409);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("monthly rent can be recorded only once per month and agreement migration is additive", async () => {
  const { db, reopen, next, submit, call } = financeFixture();
  const preserved = next("other_income", { amount_minor: 999, method: "cash" });
  await submit(preserved);
  db.exec(`DROP TABLE agenda_finance_agreement_applications; DROP TABLE agenda_finance_agreement_versions;
    DROP TABLE agenda_finance_agreements; DELETE FROM schema_migrations WHERE version='finance-agreements-v10'`);
  reopen();
  const agreement = next("unused", {}).id;
  const rent = { action: "agreement_create", id: agreement, name: "Alquiler ficticio", kind: "monthly_rental", amount_minor: 350001 };
  assert.equal((await submit(rent)).status, 201);
  const apply = day => ({ action: "agreement_apply", id: next("unused", {}).id, day, agreement_id: agreement, revision: 1 });
  assert.equal((await submit(apply("2026-12-01"))).movement.amount_minor, 350001);
  assert.equal((await submit(apply("2026-12-09"))).status, 409);
  assert.equal((await submit(apply("2026-11-30"))).status, 201);
  const after = await reopen()("admin/finance", null, true);
  assert.equal(after.movements.find(row => row.id === preserved.id).amount_minor, 999);
  assert.equal(after.totals.cash_minor, 999);
  assert.equal((await call("admin/finance?agreements=1")).status, 401);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM schema_migrations WHERE version='finance-agreements-v10'").get().count, 1);
  assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
});

test("declared discovery and operator corrections keep optimistic, private attribution history", async () => {
  const { call, db, add } = statisticsFixture();
  const path = "admin/attribution";
  const { client: record } = await call("admin/clients", { action: "create", first_name: "Demo", last_name: "QA", communication_consent: false }, true);
  add({ id: "old-record", client_id: record.id });
  const discovery = { action: "record", type: "client", id: record.id, dimension: "discovery", revision: 0, channel: "referral", evidence: "declared" };
  assert.equal((await call(path, discovery)).status, 401);
  assert.equal((await call(path, { ...discovery, evidence: "technical_utm" }, true)).status, 400);
  assert.equal((await call(path, { ...discovery, channel: "free input" }, true)).status, 400);
  assert.equal((await call(path, discovery, true)).status, 200);
  const updates = await Promise.all(["instagram", "facebook"].map(channel =>
    call(path, { ...discovery, revision: 1, channel, evidence: "operator" }, true)));
  assert.deepEqual(updates.map(item => item.status).sort(), [200, 409]);
  const result = await call(path + "?type=client&id=" + record.id, null, true);
  assert.equal(result.current.discovery.revision, 2);
  assert.equal(result.history[1].evidence, "declared");
  assert.equal(result.history[1].channel, "referral");
  assert.equal(result.headers["Cache-Control"], "no-store");
  const old = await call(path + "?type=booking&id=old-record", null, true);
  assert.deepEqual(old.current, {});
  const manual = await call(path, { action: "record", type: "booking", id: "old-record", dimension: "booking_channel",
    revision: 0, channel: "whatsapp", evidence: "operator" }, true);
  assert.equal(manual.current.booking_channel.channel, "whatsapp");
  assert.equal((await call(path, { ...discovery, type: "booking", id: "old-record" }, true)).status, 400);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM agenda_attributions").get().count, 3);
});

test("web holds match only registered campaigns, keep snapshots and do not reattribute retries", async () => {
  const { call, db, now } = statisticsFixture();
  const path = "admin/attribution";
  const tags = { utm_source: "ig_qa", utm_medium: "social", utm_campaign: "verano" };
  const config = { name: "Campaña QA", channel: "instagram", ...tags };
  const { campaign } = await call(path, { action: "campaign_create", ...config }, true);
  assert.ok(campaign?.id);
  assert.equal((await call(path, { action: "campaign_create", ...config }, true)).status, 409);
  assert.equal((await call(path, { action: "campaign_update", ...config, id: campaign.id, revision: 1, utm_campaign: "otro" }, true)).status, 409);
  const day = "2026-12-11";
  const input = { day, time: "09:00", service: "cuerpo-completo", attempt_id: "a".repeat(32), campaign_tags: tags };
  const created = await call("hold", input);
  assert.equal(created.status, 201);
  assert.ok(!JSON.stringify(created).includes(campaign.id));
  const rename = await call(path, { action: "campaign_update", ...config, name: "Nuevo nombre", id: campaign.id, revision: 1 }, true);
  assert.equal(rename.status, 200);
  const retry = await call("hold", { ...input, campaign_tags: { ...tags, utm_campaign: "otro" } });
  assert.equal(retry.status, 200);
  assert.equal(retry.id, created.id);
  const endpoint = id => path + "?type=booking&id=" + id;
  const evidence = await call(endpoint(created.id), null, true);
  assert.equal(evidence.current.campaign.campaign_name, "Campaña QA");
  assert.equal(evidence.current.campaign.evidence, "technical_utm");
  assert.equal(evidence.current.booking_channel.evidence, "web_turnera");
  assert.equal(evidence.history.length, 2);
  assert.equal((await call(endpoint(created.id))).status, 401);
  const spoof = await call("hold", { ...input, time: "10:00", attempt_id: "b".repeat(32),
    campaign_tags: { ...tags, email: "person@example.invalid" } }, false, "192.0.2.23");
  assert.equal(spoof.status, 201);
  assert.equal((await call(endpoint(spoof.id), null, true)).current.campaign, undefined);
  assert.equal((await call(path, { action: "campaign_archive", id: campaign.id, revision: 2 }, true)).status, 200);
  const archived = await call("hold", { ...input, time: "11:00", attempt_id: "c".repeat(32) }, false, "192.0.2.24");
  assert.equal(archived.status, 201);
  assert.equal((await call(endpoint(archived.id), null, true)).current.campaign, undefined);
  cleanExpiredState(db, now + 61 * 60000);
  assert.equal((await call(endpoint(created.id), null, true)).current.campaign.campaign_id, campaign.id);
  cleanExpiredState(db, now + 366 * 86400000);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM agenda_attributions WHERE subject_type='booking'").get().count, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM agenda_campaigns").get().count, 1);
});

test("campaign details preserve the published tags and report sourced results independently", async () => {
  const { call, db } = statisticsFixture();
  const path = "admin/attribution";
  const tags = { utm_source: "instagram", utm_medium: "paid", utm_campaign: "invierno" };
  const fields = { ...tags, name: "Invierno", channel: "instagram", diffusion: "paid", destination: "massages", budget_minor: 2500000, ad_spend_minor: 1200000 };
  assert.equal((await call(path, { action: "campaign_create", ...fields, destination: "other" }, true)).status, 400);
  const { campaign } = await call(path, { action: "campaign_create", ...fields }, true);
  assert.equal(campaign.ad_spend_minor, 1200000);
  const modified = await call(path, { action: "campaign_update", id: campaign.id, revision: 1, ...fields, name: "Invierno 2", budget_minor: null }, true);
  assert.equal(modified.campaign.budget_minor, null);
  assert.equal(modified.campaign.utm_campaign, tags.utm_campaign);
  assert.equal((await call(path, { action: "campaign_update", id: campaign.id, revision: 1, ...fields }, true)).status, 409);
  const results = path + "?campaign_results=" + campaign.id;
  assert.equal((await call(results)).status, 401);
  const get = async () => (await call(results, null, true)).results;
  assert.deepEqual(await get(), { requests: 0, confirmed: 0, completed: 0, cash_minor: null, visits: null });
  const day = "2026-12-11";
  const hold = { client_name: "Persona ficticia", day, time: "09:00", service: "cuerpo-completo",
    attempt_id: "e".repeat(32), campaign_tags: tags };
  const saved = await call("hold", hold);
  assert.equal(saved.status, 201);
  assert.equal((await call("hold", hold)).id, saved.id);
  assert.equal((await get()).requests, 1);
  await call("admin", { day, id: saved.id, action: "confirm" }, true);
  assert.equal((await get()).confirmed, 1);
  const payment = await call("admin/finance", { action: "record", id: "fa000000-0000-4000-8000-000000000001", day: "2026-12-09",
    kind: "deposit", amount_minor: 100000, method: "cash", booking_id: saved.id }, true);
  assert.equal(payment.status, 201);
  assert.equal((await get()).cash_minor, 100000);
  await call("admin", { day, id: saved.id, action: "complete" }, true);
  assert.deepEqual(await get(), { requests: 1, confirmed: 0, completed: 1, cash_minor: 100000, visits: null });
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM agenda_finance_movements").get().n, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM schema_migrations WHERE version = 'campaign-details-v15'").get().n, 1);
  db.close();
});

test("attribution migrates without retroactive classification and preserves edits across reopening", async () => {
  const { db, reopen, add, call } = statisticsFixture();
  const path = "admin/attribution";
  add({ id: "pre-attribution" });
  db.exec("DROP TABLE agenda_attributions; DROP TABLE agenda_campaigns; DELETE FROM schema_migrations WHERE version='attribution-v8'");
  const migrated = reopen();
  const query = path + "?type=booking&id=pre-attribution";
  assert.deepEqual((await migrated(query, null, true)).current, {});
  assert.equal((await migrated(path, { action: "record", type: "booking", id: "pre-attribution", dimension: "booking_channel",
    revision: 0, channel: "unknown", evidence: "operator" }, true)).status, 200);
  const reopened = reopen();
  assert.equal((await reopened(query, null, true)).current.booking_channel.channel, "unknown");
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM schema_migrations WHERE version='attribution-v8'").get().count, 1);
  assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
  assert.equal((await call(path + "?type=booking&id=does-not-exist", null, true)).status, 404);
});

test("acquisition groups retained bookings, revised discovery and campaign snapshots without assigning unknown data", async () => {
  const { call, add, statistics } = statisticsFixture();
  const path = "admin/attribution";
  const { client: person } = await call("admin/clients", { action: "create", first_name: "Ficticio", last_name: "QA", communication_consent: false }, true);
  const base = { action: "record", type: "client", dimension: "discovery", id: person.id, evidence: "declared" };
  assert.equal((await call(path, { ...base, revision: 0, channel: "unknown" }, true)).status, 200);
  assert.equal((await call(path, { ...base, revision: 1, channel: "referral" }, true)).status, 200);
  add({ id: "acq-earlier", day: "2026-12-05", client_id: person.id, service_price_snapshot: 1000 });
  add({ id: "acq-booked", day: "2026-12-08", client_id: person.id, service_price_snapshot: 12000 });
  add({ id: "acq-other", day: "2026-12-09", client_id: person.id, service_price_snapshot: 18000 });
  add({ id: "acq-without", day: "2026-12-08", service_price_snapshot: 5000 });
  const fields = { name: "Etiqueta anterior", channel: "instagram", utm_source: "ig", utm_medium: "social", utm_campaign: "demo" };
  const { campaign } = await call(path, { action: "campaign_create", ...fields }, true);
  const booking = (id, dimension, data) => call(path, { action: "record", type: "booking", id, dimension,
    revision: 0, evidence: "operator", ...data }, true);
  assert.equal((await booking("acq-booked", "booking_channel", { channel: "whatsapp" })).status, 200);
  assert.equal((await booking("acq-booked", "campaign", { campaign_id: campaign.id })).status, 200);
  assert.equal((await call(path, { action: "campaign_update", ...fields, name: "Etiqueta actual", id: campaign.id, revision: 1 }, true)).status, 200);
  assert.equal((await booking("acq-other", "campaign", { campaign_id: campaign.id })).status, 200);
  const result = await statistics("period=custom&from=2026-12-07&to=2026-12-09");
  assert.deepEqual(result.acquisition.origins, [{ name: "Recomendación", registrations: 1, attended: 1, recurring: 1 }]);
  assert.deepEqual(result.acquisition.booking, [
    { name: "Sin registro", reservations: 2, completed: 2, priced: 2, value: 23000 },
    { name: "WhatsApp", reservations: 1, completed: 1, priced: 1, value: 12000 }
  ]);
  assert.deepEqual(result.acquisition.campaigns, [
    { name: "Etiqueta actual", reservations: 2, completed: 2, priced: 2, value: 30000 },
    { name: "Sin campaña", reservations: 1, completed: 1, priced: 1, value: 5000 }
  ]);
  assert.doesNotMatch(JSON.stringify(result.acquisition), /acq-booked|Ficticio/);
  assert.ok(!JSON.stringify(result.acquisition).includes(person.id));
});

test("client statistics distinguish attended clients, retained cohorts and price coverage without exposing identities", async () => {
  const { call, db, add, statistics, now } = statisticsFixture();
  const create = async first_name => (await call("admin/clients",
    { action: "create", first_name, last_name: "Privado", communication_consent: false }, true)).client;
  const [a, b, c, d] = await Promise.all(["Cliente A", "Cliente B", "Cliente C", "Cliente D"].map(create));
  db.prepare("UPDATE agenda_clients SET created_at = ? WHERE id = ?").run(Date.parse("2026-12-07T02:59:59Z"), a.id);
  db.prepare("UPDATE agenda_clients SET created_at = ? WHERE id = ?").run(Date.parse("2026-12-07T03:00:00Z"), b.id);
  db.prepare("UPDATE agenda_clients SET created_at = ? WHERE id = ?").run(now + 1, c.id);
  const seat = (day, client, extra = {}, table) => add({
    day, client_id: client?.id ?? null, start_at_ms: Date.parse(day + "T13:00:00Z"),
    service_price_snapshot: 12000, ...extra
  }, table);
  seat("2026-12-05", a);
  seat("2026-12-06", c);
  seat("2026-12-02", b);
  seat("2026-12-07", a);
  seat("2026-12-09", a, { service_price_mode_snapshot: "free", service_price_snapshot: null });
  seat("2026-12-08", b, { id: "terminal-only", service_price_mode_snapshot: "quote", service_price_snapshot: null });
  seat("2026-12-08", b, { id: "terminal-only", status: "confirmed" }, "appointments");
  seat("2026-12-08", null);
  seat("2026-12-08", d, { status: "cancelled" });
  seat("2026-12-09", d, { start_at_ms: now + 1000 });
  const response = await statistics("period=custom&from=2026-12-07&to=2026-12-09");
  assert.deepEqual(response.clients, {
    registrations: 2, attended: 2, recurring: 2, linked: 3, completed: 4,
    linkCoverage: { value: 75, count: 4 }, sessionsPerClient: 1.5, firstVisits: 0, firstReturns: 2,
    upcoming: { clients: 0, visits: 0 }, returnDays: { value: 2, median: 2, count: 1 },
    inactivity: { through: "2026-12-09", eligible: 3, since_30: 0, since_60: 0, since_90: 0 },
    retention: { value: 50, count: 2, returned: 1, from: "2026-12-04", to: "2026-12-06" },
    historicalValue: { value: 12000, count: 2, eligible: 3 }, averageKnownValue: { value: 12000, count: 1 },
    serviceKnown: 3, serviceCount: 1, services: [{ name: "Servicio retirado", sessions: 3 }]
  });
  const publicJson = JSON.stringify(response);
  for (const person of [a, b, c, d]) {
    assert.ok(!publicJson.includes(person.id));
    assert.ok(!publicJson.includes(person.first_name));
  }
  const empty = await statistics("period=custom&from=2025-01-01&to=2025-01-03");
  assert.equal(empty.clients.attended, 0);
  assert.equal(empty.clients.sessionsPerClient, null);
  assert.equal(empty.clients.retention, null);
  assert.equal(empty.clients.historicalValue.value, null);
  const noCohort = await statistics("period=custom&from=2026-01-01&to=2026-01-03");
  assert.equal(noCohort.clients.retention.value, null);
  assert.equal(noCohort.clients.retention.count, 0);
  assert.equal((await call("admin/statistics")).status, 401);
});

test("client recurrence spans multiple bounded SQL batches", async () => {
  const { call, add, statistics } = statisticsFixture();
  for (let i = 0; i < 41; i++) {
    const { client: record } = await call("admin/clients", {
      action: "create", first_name: "Prueba", last_name: "Lote " + i, communication_consent: false
    }, true);
    add({ client_id: record.id, day: "2026-12-08" });
    add({ client_id: record.id, day: "2026-12-05", start_at_ms: Date.parse("2026-12-05T13:00:00Z") });
  }
  const result = await statistics("period=custom&from=2026-12-08&to=2026-12-08");
  assert.equal(result.clients.attended, 41);
  assert.equal(result.clients.recurring, 41);
  assert.equal(result.clients.sessionsPerClient, 1);
  assert.equal(result.clients.returnDays.value, null);
});

test("recurrence metrics distinguish second visits, calendar gaps and inactivity as of the selected close", async () => {
  const { call, add, statistics } = statisticsFixture();
  const make = async first_name => (await call("admin/clients", {
    action: "create", first_name, last_name: "Ficticio", communication_consent: false
  }, true)).client;
  const [a, b, c, d, untouched] = await Promise.all(["Uno", "Dos", "Tres", "Cuatro", "Sin visitas"].map(make));
  const seat = (day, person, options = {}, table) => add({
    client_id: person.id, day, start_at_ms: Date.parse(day + "T13:00:00Z"), ...options
  }, table);
  for (const day of ["2026-11-07", "2026-11-09", "2026-11-19", "2026-12-08"]) seat(day, a);
  seat("2026-10-09", b);
  seat("2026-09-09", c);
  seat("2026-09-09", d);
  seat("2026-10-09", d);
  seat("2026-11-10", d);
  seat("2026-12-09", d, { status: "cancelled" });
  seat("2026-12-11", d, { status: "confirmed" }, "appointments");
  seat("2026-12-11", untouched, { status: "confirmed" }, "appointments");
  seat("2026-11-09", a, { id: "paired" });
  seat("2026-11-09", a, { id: "paired", status: "confirmed" }, "appointments");
  const recent = await statistics("period=custom&from=2026-11-01&to=2026-12-31");
  assert.deepEqual([recent.clients.firstVisits, recent.clients.firstReturns, recent.clients.recurring], [1, 1, 2]);
  assert.deepEqual(recent.clients.returnDays, { value: 7.75, median: 6, count: 4 });
  assert.deepEqual(recent.clients.upcoming, { clients: 2, visits: 2 });
  assert.deepEqual(recent.clients.inactivity, { through: "2026-12-09", eligible: 4, since_30: 2, since_60: 2, since_90: 1 });
  const earlier = await statistics("period=custom&from=2026-11-01&to=2026-12-07");
  assert.deepEqual(earlier.clients.inactivity, { through: "2026-12-07", eligible: 4, since_30: 2, since_60: 1, since_90: 0 });
  const profile = "admin/clients?id=" + a.id;
  const detail = await call(profile + "&profile=1", null, true);
  assert.deepEqual(detail.frequency, { from: null, to: null, completed: 5, intervals: 4, mean: 7.75, median: 6 });
  const filtered = profile + "&frequency=1&from=2026-11-08&to=2026-11-20";
  assert.equal((await call(filtered)).status, 401);
  assert.deepEqual((await call(filtered, null, true)).frequency,
    { from: "2026-11-08", to: "2026-11-20", completed: 3, intervals: 2, mean: 5, median: 5 });
  assert.equal((await call(profile + "&frequency=1&from=2026-11-20&to=2026-11-08", null, true)).status, 400);
});

test("statistics keeps historical snapshots, monetary coverage and exact denominators", async () => {
  const { db, add, statistics, now } = statisticsFixture();
  add({ id: "repeated" });
  add({ id: "repeated", status: "confirmed", service_price_snapshot: 999990 }, "appointments");
  add({ service_price_snapshot: 3000, service_duration_snapshot: null, created_at: null });
  add({ service_price_mode_snapshot: "free", service_price_snapshot: null, service_duration_snapshot: 30, created_at: now + 1 });
  add({ service_price_mode_snapshot: "from", service_price_snapshot: 100000, service_duration_snapshot: 30 });
  add({ service_price_mode_snapshot: "quote", service_price_snapshot: null, service_duration_snapshot: null,
    end_at_ms: Date.parse("2026-12-08T13:45:00Z"), created_at: Date.parse("2026-12-08T12:30:00Z") });
  add({ status: "no_show", service_price_snapshot: 2000 });
  add({ status: "cancelled", service_price_snapshot: 1000 });
  const future = { day: "2026-12-11", time: "12:00", start_at_ms: Date.parse("2026-12-11T15:00:00Z") };
  add({ ...future, status: "cancelled", service_price_snapshot: 4000 });
  add({ ...future, status: "confirmed", service_price_snapshot: 5000 }, "appointments");
  add({ ...future, status: "pending", expires: now + 1, service_price_snapshot: 7000 }, "appointments");
  add({ ...future, status: "pending", expires: now }, "appointments");
  add({ status: "expired" });
  add({ status: "blocked", record_type: "block" }, "appointments");
  add({ status: "cancelled", updated_at: now - 365 * 86400000 });
  add({ day: "2026-12-03", time: "82:01" });
  const data = await statistics("period=month");
  assert.equal(data.status, 200);
  assert.equal(data.headers["Cache-Control"], "no-store");
  assert.equal(data.reservations, 10);
  assert.deepEqual(data.money.completed, { value: 9000, count: 3, eligible: 5 });
  assert.deepEqual(data.money.unrealized, { value: 7000, count: 3, eligible: 3 });
  assert.deepEqual(data.money.projected, { value: 12000, count: 2, eligible: 2 });
  assert.equal(data.money.futureConfirmed.value, 5000);
  assert.equal(data.money.futurePending.value, 7000);
  assert.deepEqual(data.worked, { value: 165, count: 4, eligible: 5 });
  assert.equal(data.averageDuration.value, 41.25);
  assert.deepEqual(data.ticket, { value: 3000, count: 3, eligible: 5 });
  assert.deepEqual(data.valuePerHour, { value: 4000, count: 2, eligible: 5 });
  assert.deepEqual(data.realization, { value: 500 / 7, count: 7 });
  assert.deepEqual(data.attendance, { value: 500 / 6, count: 6 });
  assert.equal(data.cancellation.value, 100 / 7);
  assert.equal(data.absence.value, 100 / 7);
  assert.equal(data.quality.first, "2026-12-08");
  assert.equal(data.quality.last, "2026-12-11");
  assert.equal(data.lead.count, 8);
  assert.equal(data.lead.median, 1440);
  assert.equal(data.lead.mean, (1440 * 4 + 30 + 5880 * 3) / 8);
  assert.equal(data.mostRequested.name, "Servicio retirado");
  assert.equal(data.highestValue.value, 9000);
  assert.equal(data.weekdays[1], 7);
  assert.equal(data.hours[2].count, 7);
  assert.deepEqual(data.monthly, [{ period: "2026-12", sessions: 5, value: 9000, priced: 3 }]);
  assert.deepEqual(data.quality.excluded, { duplicates: 1, blocks: 1, expired: 2, undone: 0, retention: 1, invalid: 1 });
  assert.doesNotMatch(JSON.stringify(data), /client_name|origin_key|hmac-no-serializable|Nombre ficticio|repeated/);
  assert.equal(db.prepare("SELECT count(*) AS total FROM appointments").get().total, 5, "statistics does not clean up bookings");
});

test("statistics validates dates and authorizes the GET with the existing admin policy", async () => {
  const { add, call, statistics } = statisticsFixture();
  add({ day: "2026-11-30" });
  add({ day: "2026-12-01", service_price_mode_snapshot: "free", service_price_snapshot: null });
  add({ day: "2026-12-09" });
  add({ day: "2026-12-10", status: "confirmed", start_at_ms: null }, "appointments");
  assert.equal((await call("admin/statistics")).status, 401);
  assert.equal((await call("admin/statistics", {}, true)).status, 405);
  for (const query of ["period=other", "period=month&from=2026-01-01", "period=month&period=all",
    "period=custom&from=2026-02-29&to=2026-03-01", "period=custom&from=2022-01-01&to=2026-12-09",
    "period=custom&from=2026-12-09&to=2026-12-01", "period=custom", "granularity=minute"]) {
    assert.equal((await statistics(query)).status, 400, query);
  }
  const data = await statistics("period=custom&from=2026-12-01&to=2026-12-09");
  assert.equal(data.reservations, 2);
  assert.equal(data.comparison.metrics.completed.delta, 0);
  assert.equal(data.comparison.from, "2026-11-22");
  assert.equal(data.comparison.to, "2026-11-30");
  const exact = await statistics("period=custom&from=2026-12-01&to=2026-12-01");
  assert.equal(exact.money.completed.value, 0);
  const empty = await statistics("period=custom&from=2026-11-20&to=2026-11-20");
  assert.equal(empty.reservations, 0);
  assert.equal(empty.ticket.value, null);
  assert.equal(empty.valuePerHour.value, null);
  assert.equal(empty.attendance.value, null);
  const week = await statistics("period=week");
  assert.deepEqual(week.range, { from: "2026-12-07", to: "2026-12-13" });
  assert.equal(week.futureActive, 1);
  const all = await statistics("period=all");
  assert.deepEqual(all.range, { from: "2026-11-30", to: "2026-12-10" });
});

test("statistics handles 10000 retained fixtures without the history row cap", async t => {
  const { db, statistics, now } = statisticsFixture();
  db.prepare(`WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < 10000)
    INSERT INTO appointment_history (id, day, time, status, record_type, updated_at, service_price_snapshot, service_price_mode_snapshot)
    SELECT 'load-' || n, '2026-12-08', '10:00', 'completed', 'booking', ?, 100, 'fixed' FROM seq`).run(now);
  const started = performance.now();
  const data = await statistics();
  t.diagnostic(`10000 retained rows: ${(performance.now() - started).toFixed(1)} ms (Node local)`);
  assert.equal(data.status, 200);
  assert.equal(data.reservations, 10000);
  assert.equal(data.money.completed.value, 1000000);
  assert.equal(data.worked.value, null);
  assert.equal(data.valuePerHour.value, null);
  db.prepare(`WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < 10001)
    INSERT INTO appointment_history (id, day, time, status, record_type, updated_at)
    SELECT 'extra-' || n, '2026-12-08', '10:00', 'completed', 'booking', ? FROM seq`).run(now);
  assert.equal((await statistics()).status, 422);
});

test("statistics uses Buenos Aires dates and preserves legacy records not eligible for age-based deletion", async () => {
  const { add, statistics } = statisticsFixture();
  add({ day: "2024-10-31", updated_at: null, created_at: null, start_at_ms: null, service_duration_snapshot: null });
  add({ day: "2024-10-30", updated_at: Date.parse("2024-10-30T12:00:00Z") });
  const history = await statistics("period=all");
  assert.equal(history.range.from, "2024-10-31");
  assert.equal(history.quality.excluded.retention, 1);
  assert.equal(history.worked.value, null);
  assert.equal(history.lead.count, 0);

  const db = new DatabaseSync(":memory:");
  const call = client(db, { now: () => Date.parse("2026-12-09T01:00:00Z") });
  const local = await call("admin/statistics?period=today", null, true);
  assert.deepEqual(local.range, { from: "2026-12-08", to: "2026-12-08" });
  assert.equal((await call("admin/statistics?period=custom&from=2025-01-01&to=2027-01-01", null, true)).status, 200);
  assert.equal((await call("admin/statistics?period=custom&from=2025-01-01&to=2027-01-02", null, true)).status, 400);
});

test("private week view, block and unblock, and stale holds", async () => {
  const db = new DatabaseSync(":memory:");
  const call = client(db);
  assert.equal((await call("admin?week=" + day)).status, 401);
  const week = await call("admin?week=" + day, null, true);
  assert.equal(week.days.length, 7);
  assert.equal(week.days[0].day, day);
  assert.equal(week.days[0].hours[0], "09:00");
  const [time] = week.days[0].available;
  assert.equal((await call("admin", { day, time, action: "block" })).status, 401);
  const block = await call("admin", { day, time, action: "block" }, true);
  assert.equal(block.status, 201);
  assert.equal((await call("availability?day=" + day)).available.includes(time), false);
  assert.equal((await call("hold", { day, time, service: "cuerpo-completo" })).status, 409);
  assert.equal((await call("admin", { day, id: block.id, action: "unblock" }, true)).status, 200);
  const releasedBlock = db.prepare("SELECT status, record_type FROM appointment_history WHERE id = ?").get(block.id);
  assert.equal(releasedBlock.status, "cancelled");
  assert.equal(releasedBlock.record_type, "block");
  assert.equal((await call("availability?day=" + day)).available.includes(time), true);
  const hold = await call("hold", { day, time, service: "cuerpo-completo" });
  assert.equal(hold.status, 201, JSON.stringify({ hold, time, row: db.prepare("SELECT * FROM appointments").all() }));
  assert.equal((await call("admin", { day, id: hold.id, action: "unblock" }, true)).status, 409);
  assert.equal((await call("admin", { day, id: hold.id, action: "confirm" }, true)).status, 200);
  assert.equal((await call("availability?day=" + day)).available.includes(time), false);
});

test("manual booking requires admin access and reserves off-grid time atomically with historical snapshots", async () => {
  const db = new DatabaseSync(":memory:");
  const call = client(db);
  const clientName = "Persona de prueba";
  const draft = { action: "createBooking", day, time: "09:05", service: "cuerpo-completo", status: "confirmed", client_name: " Persona   de prueba " };
  assert.equal((await call("admin", draft)).status, 401);
  assert.equal((await call("admin", { ...draft, client_name: "  " }, true)).error, "client_name");
  assert.equal((await call("admin", { ...draft, client_name: "x".repeat(81) }, true)).error, "client_name");
  assert.equal((await call("admin", { ...draft, status: "completed" }, true)).status, 400);
  assert.equal((await call("admin", { ...draft, service: "gift-card" }, true)).status, 409);
  assert.equal((await call("admin", { ...draft, time: "09:06" }, true)).status, 400);
  assert.equal((await call("admin", { ...draft, time: "05:00" }, true)).status, 409);
  const results = await Promise.all([
    call("admin", draft, true),
    call("admin", { ...draft, time: "09:30" }, true)
  ]);
  assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
  const created = results.find(result => result.status === 201);
  const row = db.prepare("SELECT * FROM appointments WHERE id = ?").get(created.id);
  assert.deepEqual([row.status, row.record_type, row.origin_key, row.expires], ["confirmed", "booking", null, null]);
  assert.equal(row.client_name, clientName);
  assert.equal((await call("admin?week=" + day, null, true)).days[0].rows[0].client_name, clientName);
  const publicAvailability = await call("availability?day=" + day);
  assert.ok(!JSON.stringify(publicAvailability).includes(clientName));
  assert.equal((await call("admin/history?from=" + day)).status, 401);
  assert.deepEqual([row.service_id, row.service_price_snapshot, row.service_duration_snapshot], ["cuerpo-completo", 45000, 60]);
  assert.ok(!(await call("availability?day=" + day)).available.includes("09:30"));
  assert.equal((await call("admin", { day, id: created.id, action: "cancel" }, true)).status, 200);
  assert.equal((await call("admin/history?from=" + day, null, true)).rows[0].client_name, clientName);
  assert.ok((await call("availability?day=" + day)).available.includes("09:30"));
  db.close();
});

test("manual agenda can book active private packs while the public booking flow cannot", async () => {
  const db = new DatabaseSync(":memory:");
  const call = client(db);
  await call("catalog");
  const pack = db.prepare("SELECT id FROM booking_catalog WHERE service_type = 'pack' LIMIT 1").get().id;
  const booking = { day, time: "09:00", service: pack, client_name: "Persona ficticia" };
  const manual = { ...booking, action: "createBooking", status: "confirmed" };
  db.prepare("UPDATE booking_catalog SET active = 1, show_in_booking = 0, duration_minutes = NULL WHERE id = ?").run(pack);
  assert.equal((await call("admin", manual, true)).error, "duration_missing");
  db.prepare("UPDATE booking_catalog SET duration_minutes = 45 WHERE id = ?").run(pack);
  assert.equal((await call("catalog")).services.some(service => service.id === pack && service.show_in_booking), false);
  assert.equal((await call("hold", booking)).error, "service_unavailable");
  const result = await call("admin", manual, true);
  assert.equal(result.status, 201);
  assert.equal(db.prepare("SELECT service_duration_snapshot FROM appointments WHERE id = ?").get(result.id).service_duration_snapshot, 45);
  db.prepare("UPDATE booking_catalog SET active = 0 WHERE id = ?").run(pack);
  assert.equal((await call("admin", { ...manual, time: "11:00" }, true)).error, "service_unavailable");
  db.close();
});

test("pending manual booking expires and does not consume the public hold counters", async () => {
  const db = new DatabaseSync(":memory:");
  let clock = Date.now();
  const call = client(db, { now: () => clock });
  const created = await call("admin", { action: "createBooking", day, time: "09:00", service: "cuerpo-completo", status: "pending", client_name: "Cliente ficticio" }, true);
  assert.equal(created.status, 201);
  const row = db.prepare("SELECT expires, origin_key FROM appointments WHERE id = ?").get(created.id);
  assert.equal(row.origin_key, null);
  assert.equal(row.expires, clock + 60 * 60000);
  clock = row.expires;
  assert.ok((await call("availability?day=" + day)).available.includes("09:00"));
  const archived = db.prepare("SELECT status, client_name FROM appointment_history WHERE id = ?").get(created.id);
  assert.deepEqual([archived.status, archived.client_name], ["expired", "Cliente ficticio"]);
  db.close();
});

test("admin corrects only the name of an active booking without extending its hold", async () => {
  const db = new DatabaseSync(":memory:");
  let clock = Date.now();
  const call = client(db, { now: () => clock });
  const pending = await call("admin", { action: "createBooking", day, time: "09:00", service: "cuerpo-completo", status: "pending", client_name: "Persona de prueba" }, true);
  assert.equal(pending.status, 201);
  const named = { action: "renameBooking", id: pending.id, day, client_name: " Nombre   corregido " };
  const row = () => db.prepare("SELECT * FROM appointments WHERE id = ?").get(pending.id);
  const before = row();
  assert.equal((await call("admin", named)).status, 401);
  assert.equal((await call("admin", { ...named, client_name: "  " }, true)).error, "client_name");
  clock += 60_000;
  assert.equal((await call("admin", named, true)).status, 200);
  assert.deepEqual({ ...row() }, { ...before, client_name: "Nombre corregido", updated_at: clock });
  assert.ok(!JSON.stringify(await call("availability?day=" + day)).includes("Nombre corregido"));
  assert.equal((await call("admin", { day, id: pending.id, action: "confirm" }, true)).status, 200);
  assert.equal((await call("admin", { ...named, client_name: "Nombre final" }, true)).status, 200);
  assert.equal((await call("admin", { day, id: pending.id, action: "complete" }, true)).status, 200);
  assert.equal((await call("admin", named, true)).error, "booking_not_editable");
  assert.equal((await call("admin/history?from=" + day, null, true)).rows[0].client_name, "Nombre final");
  const block = await call("admin", { action: "block", day, time: "09:00" }, true);
  assert.equal(block.status, 201);
  assert.equal((await call("admin", { ...named, id: block.id }, true)).error, "booking_not_editable");
  db.close();
});

test("catalog starts with existing options and persists added and hidden services", async () => {
  const db = new DatabaseSync(":memory:");
  const call = client(db);
  const initial = await call("catalog");
  assert.equal(initial.services.length, 14);
  assert.equal(initial.services.find(service => service.id === "cuerpo-completo").price, 45000);
  assert.equal(initial.services.find(service => service.id === "localizado").price, 35000);
  assert.equal(initial.services.find(service => service.id === "gift-card").name, "Voucher");
  assert.equal(initial.services.find(service => service.id === "gift-card").price_mode, "quote");
  assert.equal(initial.services.find(service => service.id === "gift-card").booking_mode, "inquiry");
  assert.equal((await call("admin/catalog", { action: "add", name: "Pack nuevo", kind: "pack" })).status, 401);
  const created = await call("admin/catalog", { action: "add", name: "Pack nuevo", kind: "pack", price: 90000 }, true);
  const added = created.services.find(service => service.name === "Pack nuevo");
  assert.equal(added.kind, "pack");
  assert.equal(added.price, 90000);
  assert.equal((await call("admin/catalog", { action: "add", name: " pack  NUEVO ", kind: "pack" }, true)).status, 409);
  const id = initial.services[0].id;
  await call("admin/catalog", { action: "setActive", id, active: false }, true);
  const reopened = client(db);
  const { services } = await reopened("catalog");
  assert.equal(services.some(option => option.id === id), false);
  assert.equal(services.some(option => option.id === added.id), true);
  const [time] = (await reopened("availability?day=" + day)).available;
  assert.equal((await reopened("hold", { day, time: time || "09:00", service: id })).error, "service_unavailable");
  assert.equal((await reopened("hold", { day, time: "09:00", service: added.id })).error, "duration_missing");
  assert.equal((await reopened("admin/catalog", { action: "setActive", id, active: true }, true)).status, 200);
  assert.equal((await reopened("catalog")).services.some(option => option.id === id), true);
});

test("past weekdays keep their schedule in admin but expose no public slots", async () => {
  const call = client();
  const { days } = await call("admin?week=2025-01-06", null, true);
  assert.equal(days[0].open_time, "09:00");
  assert.deepEqual(days[0].upcoming, []);
  assert.deepEqual((await call("availability?day=2025-01-06")).available, []);
});

test("price migration keeps existing options and prices remain editable", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE booking_catalog (id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, active INTEGER DEFAULT 1);
    INSERT INTO booking_catalog VALUES ('custom', 'Masaje especial', 'massage', 0);`);
  const call = client(db);
  const catalog = await call("admin/catalog", null, true);
  const custom = catalog.services.find(service => service.id === "custom");
  assert.equal(custom.name, "Masaje especial");
  assert.equal(custom.active, 0);
  assert.equal(custom.price, null);
  assert.equal(custom.service_type, "massage");
  assert.equal(custom.price_mode, "quote");
  assert.ok(db.prepare("PRAGMA table_info(appointments)").all().some(column => column.name === "origin_key"));
  const edit = { action: "setPrice", id: "cuerpo-completo", price: 47000 };
  assert.equal((await call("admin/catalog", edit)).status, 401);
  assert.equal((await call("admin/catalog", { ...edit, price: -1 }, true)).status, 400);
  assert.equal((await call("admin/catalog", edit, true)).status, 200);
  const reopened = client(db);
  assert.equal((await reopened("catalog")).services.find(service => service.id === edit.id).price, 47000);
  await reopened("admin/catalog", { ...edit, price: null }, true);
  assert.equal((await reopened("catalog")).services.find(service => service.id === edit.id).price, null);
});

test("catalog CRUD validates fields, synchronizes visibility, archives safely, and preserves booking snapshots", async () => {
  const db = new DatabaseSync(":memory:");
  const call = client(db);
  const draft = {
    action: "create", name: "Masaje de prueba", service_type: "massage", category: "Masajes",
    price: 53000, price_mode: "fixed", duration_minutes: 40, description_short: "Texto ficticio corto",
    description_long: "Texto ficticio ampliado", image_ref: "tosilab-masaje-portada", sort_order: 250,
    active: false, archived: false, booking_mode: "appointment", show_in_booking: false, show_on_services: false
  };
  assert.equal((await call("admin/catalog", draft)).status, 401);
  assert.equal((await call("admin/catalog", { ...draft, price: -1 }, true)).status, 400);
  assert.equal((await call("admin/catalog", { ...draft, image_ref: "https://bad.example/xss" }, true)).status, 400);
  assert.equal((await call("admin/catalog", { ...draft, description_short: "x".repeat(221) }, true)).status, 400);
  const created = await call("admin/catalog", draft, true);
  assert.equal(created.status, 200);
  const item = created.services.find(service => service.name === draft.name);
  assert.ok(item.id);
  assert.equal(item.active, 0);
  assert.equal((await call("catalog")).services.some(service => service.id === item.id), false);
  assert.equal((await call("hold", { day, time: "09:00", service: item.id })).error, "service_unavailable");

  const published = { ...draft, action: "update", id: item.id, active: true, show_in_booking: true, show_on_services: true };
  const update = await call("admin/catalog", published, true);
  assert.equal(update.status, 200);
  const publicService = (await call("catalog")).services.find(service => service.id === item.id);
  assert.equal(publicService.description_short, draft.description_short);
  assert.equal(publicService.sort_order, 250);
  assert.equal(publicService.duration_minutes, 40);
  const publicOrder = (await call("catalog")).services.map(service => service.id);
  assert.ok(publicOrder.indexOf(item.id) > publicOrder.indexOf("gift-card"));

  const [time] = (await call("availability?day=" + day)).available;
  const held = await call("hold", { day, time, service: item.id });
  assert.equal(held.status, 201);
  const snapshotBefore = db.prepare(`SELECT service_id, service_name_snapshot, service_price_snapshot,
    service_price_mode_snapshot, service_duration_snapshot FROM appointments WHERE id = ?`).get(held.id);
  assert.deepEqual({ ...snapshotBefore }, {
    service_id: item.id, service_name_snapshot: "Masaje de prueba", service_price_snapshot: 53000,
    service_price_mode_snapshot: "fixed", service_duration_snapshot: 40
  });

  const edited = { ...published, name: "Masaje cambiado", price: 61000, duration_minutes: 55, description_short: "Cambio posterior" };
  assert.equal((await call("admin/catalog", edited, true)).status, 200);
  const snapshotAfter = db.prepare("SELECT service_name_snapshot, service_price_snapshot, service_duration_snapshot FROM appointments WHERE id = ?").get(held.id);
  assert.deepEqual({ ...snapshotAfter }, { service_name_snapshot: "Masaje de prueba", service_price_snapshot: 53000, service_duration_snapshot: 40 });

  const duplicate = await call("admin/catalog", { action: "duplicate", id: item.id }, true);
  const copy = duplicate.services.find(service => service.name === "Masaje cambiado (copia)");
  assert.ok(copy && copy.id !== item.id);
  assert.equal(copy.active, 0);
  assert.equal(copy.show_in_booking, 0);
  assert.equal((await call("admin/catalog", { action: "archive", id: item.id }, true)).status, 200);
  assert.equal((await call("catalog")).services.some(service => service.id === item.id), false);
  const archived = (await call("admin/catalog", null, true)).services.find(service => service.id === item.id);
  assert.equal(archived.archived, 1);
  assert.equal((await call("hold", { day, time: "10:00", service: item.id })).error, "service_unavailable");
  assert.equal((await call("admin/catalog", { action: "restore", id: item.id }, true)).status, 200);
  const restored = (await call("admin/catalog", null, true)).services.find(service => service.id === item.id);
  assert.equal(restored.archived, 0);
  assert.equal(restored.active, 0);
  assert.equal(restored.show_in_booking, 0);
  assert.ok(db.prepare("SELECT 1 FROM appointments WHERE id = ?").get(held.id));
});

test("legacy catalog migration is repeatable and preserves custom prices and reservation history", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE booking_catalog (id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1, price INTEGER);
    INSERT INTO booking_catalog VALUES ('cuerpo-completo', 'Nombre personalizado', 'massage', 1, 47000);
    CREATE TABLE appointments (id TEXT PRIMARY KEY, day TEXT NOT NULL, time TEXT NOT NULL,
    status TEXT NOT NULL, expires INTEGER, UNIQUE (day, time));
    INSERT INTO appointments VALUES ('legacy', '2030-01-07', '09:00', 'confirmed', NULL);`);
  const call = client(db);
  const first = (await call("admin/catalog", null, true)).services.find(service => service.id === "cuerpo-completo");
  assert.equal(first.name, "Nombre personalizado");
  assert.equal(first.price, 47000);
  assert.equal(first.price_mode, "fixed");
  assert.equal(db.prepare("SELECT service_id FROM appointments WHERE id = 'legacy'").get().service_id, null);
  db.prepare("UPDATE booking_catalog SET description_short = 'Descripción propia' WHERE id = 'cuerpo-completo'").run();
  const reopened = client(db);
  const second = (await reopened("admin/catalog", null, true)).services.find(service => service.id === "cuerpo-completo");
  assert.equal(second.description_short, "Descripción propia");
  assert.ok(db.prepare("SELECT 1 FROM appointments WHERE id = 'legacy'").get());
});

test("agenda schema migration preserves existing pending reservations", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE appointments (
    id TEXT PRIMARY KEY, day TEXT NOT NULL, time TEXT NOT NULL,
    status TEXT NOT NULL, expires INTEGER, UNIQUE (day, time)
  );`);
  db.prepare("INSERT INTO appointments VALUES (?, ?, ?, ?, ?)").run("legacy-hold", day, "09:00", "pending", Date.now() + 60_000);
  const call = client(db);
  const adminWeek = await call("admin?week=" + day, null, true);
  assert.ok(adminWeek.days.some(item => item.day === day && item.rows.some(row => row.id === "legacy-hold")));
  assert.equal((await call("availability?day=" + day)).available.includes("09:00"), false);
  assert.equal(db.prepare("SELECT origin_key FROM appointments WHERE id = ?").all("legacy-hold")[0].origin_key, null);
});

test("admin password visibility control is accessible and cannot submit the login", () => {
  const markup = readFileSync("agenda.html", "utf8");
  const controller = readFileSync("agenda-admin.js", "utf8");
  assert.match(markup, /id="agenda-key" type="password" name="key" autocomplete="current-password"/);
  assert.match(markup, /<button class="password-toggle" type="button" data-password-toggle aria-label="Mostrar contraseña"/);
  assert.match(markup, /<svg data-eye-open[^>]* aria-hidden="true" hidden>/);
  assert.match(markup, /<svg data-eye-closed[^>]* aria-hidden="true">/);
  assert.match(controller, /\[data-eye-open\].*toggleAttribute\("hidden", !showPassword\)/);
  assert.match(controller, /\[data-eye-closed\].*toggleAttribute\("hidden", showPassword\)/);
  assert.match(controller, /passwordInput\.type = showPassword \? "text" : "password"/);
  assert.match(controller, /"Ocultar contraseña" : "Mostrar contraseña"/);
  assert.doesNotMatch(controller, /localStorage|sessionStorage/);
});

test("service booking links use catalog IDs and shared Enlaces turnera uses Masajes form", async () => {
  const page = readFileSync(pagePath("masajes.html"), "utf8");
  const links = [...page.matchAll(/data-booking-service-id="([^"]+)"/g)].map(match => match[1]);
  const script = readFileSync("script.js", "utf8");
  const enlaces = readFileSync(pagePath("index.html"), "utf8");
  assert.equal(links.length, 0);

  const { services } = await client()("catalog");
  const catalogIds = new Set(services.map(service => service.id));
  for (const id of ["cuerpo-completo", "localizado", "Masaje descontracturante", "Pack Recuperación", "orientacion", "gift-card"]) {
    assert.ok(catalogIds.has(id), `missing stable catalog ID: ${id}`);
  }
  assert.match(script, /link\.dataset\.bookingServiceId = service\.id/);
  assert.match(script, /document\.addEventListener\("click"/);
  assert.match(page, /data-service-cards="services"/);
  assert.match(page, /data-service-cards="packs"/);
  assert.doesNotMatch(page, /<option(?:\s|>)\s*(?:Masaje|Pack|Gift Card|No sé qué)/);
  assert.match(script, /item\.id/);
  assert.match(enlaces, /data-booking-source/);
  assert.match(enlaces, /data-booking-disclosure/);
});

test("public booking form handles its empty selection before catalog data loads", () => {
  const script = readFileSync("script.js", "utf8");
  assert.match(script, /const isInquiry = Boolean\(service && \(service\.booking_mode === "inquiry"/);
  assert.match(script, /bookingNote\.textContent = !service\s*\?\s*"Elegí una opción para ver disponibilidad\."/);
});

test("Durable Object consumes SQL cursors before reading rowsWritten", () => {
  const worker = readFileSync("cloudflare-worker.mjs", "utf8");
  assert.match(worker, /const cursor = sql\.exec\(query, \.\.\.params\);\s*cursor\.toArray\(\);\s*return \{ changes: cursor\.rowsWritten \};/);
});

test("terminal history archives and deletes one row via RETURNING in Durable Object SQLite", () => {
  const agenda = readFileSync("agenda.js", "utf8");
  assert.match(agenda, /const source = database\.prepare\(`SELECT[\s\S]*?FROM appointments WHERE day = \? AND id = \? AND status = \? AND record_type = \?`\)/);
  assert.match(agenda, /INSERT INTO appointment_history[\s\S]*?google_calendar_event_id, client_id\)\s+VALUES \((?:\?, ){19}\?\) RETURNING id/);
  assert.match(agenda, /DELETE FROM appointments WHERE day = \? AND id = \? AND status = \?[\s\S]*?RETURNING id/);
});

test("every selectable catalog image is included in the Cloudflare asset bundle", () => {
  const catalog = readFileSync("agenda.js", "utf8");
  const client = readFileSync("script.js", "utf8");
  const admin = readFileSync("agenda-admin.js", "utf8");
  const build = readFileSync("reorganizar.cjs", "utf8");
  const references = [...catalog.matchAll(/"(tosilab-[a-z-]+|hero-masaje-terapeutico)"/g)].map(match => match[1]);
  const imageMap = [...client.matchAll(/^\s*"([a-z-]+)": \{ webp: "(\/assets\/[^\"]+)", fallback: "(\/assets\/[^\"]+)" \}/gm)];
  const adminChoices = [...admin.matchAll(/\["([a-z-]+)", "(?:Foto de masaje|Foto de TosiLab|Imagen de portada)"\]/g)].map(match => match[1]);

  for (const reference of new Set([...references, ...adminChoices])) {
    const paths = imageMap.find(([, id]) => id === reference)?.slice(2);
    assert.ok(paths, `catalog image ${reference} has optimized and fallback paths`);
    for (const path of paths) {
      const filename = path.slice("/assets/".length);
      assert.ok(build.includes(`"assets/${filename}"`), `Cloudflare bundle includes ${filename}`);
      assert.doesNotThrow(() => readFileSync(`assets/${filename}`), `asset ${filename} exists`);
    }
  }
});

test("optimized monogram prefers WebP while retaining the transparent PNG fallback", () => {
  const build = readFileSync("reorganizar.cjs", "utf8");
  const localServer = readFileSync("serve-tosilab.js", "utf8");
  const original = readFileSync("assets/tosilab-monograma.png");
  const optimized = readFileSync("assets/tosilab-monograma.webp");
  assert.ok(optimized.length < original.length * 0.35);
  assert.match(build, /"assets\/tosilab-monograma\.webp"/);
  assert.match(localServer, /\["\/assets\/tosilab-monograma\.webp", \["assets\/tosilab-monograma\.webp", "image\/webp"\]\]/);
  for (const file of ["index.html", "enlaces.html", "masajes.html", "agenda.html"]) {
    const markup = readFileSync(pagePath(file), "utf8");
    assert.match(markup, /<source srcset="\/assets\/tosilab-monograma\.webp" type="image\/webp">/);
    assert.match(markup, /src="\/assets\/tosilab-monograma\.png(?:\?v=2)?"/);
  }
});

test("remaining large photography and logos use compact WebP assets with public fallbacks", () => {
  const build = readFileSync("reorganizar.cjs", "utf8");
  const localServer = readFileSync("serve-tosilab.js", "utf8");
  for (const [name, limit] of [["hero-masaje-terapeutico", 0.15], ["logo-tosilab", 0.5]]) {
    const original = readFileSync(`assets/${name}.png`);
    const optimized = readFileSync(`assets/${name}.webp`);
    assert.ok(optimized.length < original.length * limit, `${name} WebP is materially smaller`);
    assert.ok(build.includes(`"assets/${name}.webp"`));
    assert.match(localServer, new RegExp(`\\[\\"/assets/${name}\\.webp\\"`));
  }
  const faviconPng = readFileSync("assets/tosilab-favicon.png");
  const faviconWebp = readFileSync("assets/tosilab-favicon.webp");
  assert.ok(faviconPng.length < 40000);
  assert.ok(faviconWebp.length < 20000);
  for (const extension of ["png", "webp"]) {
    assert.ok(build.includes(`"assets/tosilab-favicon.${extension}"`));
    assert.match(localServer, new RegExp(`\\[\\"/assets/tosilab-favicon\\.${extension}\\"`));
  }
  for (const file of ["index.html", "enlaces.html", "masajes.html", "agenda.html"]) {
    assert.match(readFileSync(pagePath(file), "utf8"), /href="\/assets\/tosilab-favicon\.webp"/);
  }
  assert.match(readFileSync(pagePath("masajes.html"), "utf8"), /<source srcset="\/assets\/logo-tosilab\.webp" type="image\/webp">/);
});

test("public brand link includes its visible text in the accessible name and admin has a local favicon", () => {
  assert.match(readFileSync(pagePath("masajes.html"), "utf8"), /aria-label="TosiLab La Plata, inicio"/);
  assert.match(readFileSync("agenda.html", "utf8"), /<link rel="icon" type="image\/webp" href="\/assets\/tosilab-favicon\.webp">/);
  assert.match(readFileSync("agenda.html", "utf8"), /<link rel="icon" type="image\/png" href="\/assets\/tosilab-favicon\.png">/);
});

test("service duration controls start-to-end display and prevents overlapping reservations", async () => {
  const db = new DatabaseSync(":memory:");
  const call = client(db);
  await call("catalog");
  db.prepare("UPDATE booking_catalog SET duration_minutes = 35 WHERE id = 'cuerpo-completo'").run();
  const available = await call(`availability?day=${day}&service=cuerpo-completo`);
  assert.equal(available.slots[0].time, "09:00");
  assert.equal(available.slots[0].end_time, "09:35");
  assert.equal((await call("hold", { day, time: "09:00", service: "cuerpo-completo" })).status, 201);
  const remaining = await call(`availability?day=${day}&service=cuerpo-completo`);
  assert.equal(remaining.available.includes("09:00"), false);
  assert.equal(remaining.available.includes("09:15"), false);
  assert.equal(remaining.available.includes("09:30"), false);
  assert.equal(remaining.available.includes("09:45"), true);
  assert.equal((await call("hold", { day, time: "09:15", service: "cuerpo-completo" })).status, 409);
});

test("public and admin catalogs label legacy gift cards as vouchers without changing stored values", async () => {
  const db = new DatabaseSync(":memory:");
  const call = client(db);
  const setLabels = db.prepare("UPDATE booking_catalog SET name = ?, category = ? WHERE id = 'gift-card'");
  setLabels.run("Gift Card", "Gift Cards");
  for (const response of [await call("catalog"), await call("admin/catalog", undefined, true)]) {
    const voucher = response.services.find(service => service.id === "gift-card");
    assert.equal(voucher.name, "Voucher");
    assert.equal(voucher.category, "Vouchers");
    assert.equal(voucher.service_type, "gift_card");
    assert.equal(voucher.booking_mode, "inquiry");
  }
  assert.equal(db.prepare("SELECT name FROM booking_catalog WHERE id = 'gift-card'").get().name, "Gift Card");
  setLabels.run("Regalo especial", "Regalos de fin de año");
  const custom = (await call("catalog")).services.find(service => service.id === "gift-card");
  assert.equal(custom.name, "Regalo especial");
  assert.equal(custom.category, "Regalos de fin de año");
  db.close();
});

test("test-only catalog durations 30, 35, 40, 60 and 90 minutes map to exact local end times", async () => {
  const db = new DatabaseSync(":memory:");
  const call = client(db);
  await call("catalog");
  for (const duration of [30, 35, 40, 60, 90]) {
    db.prepare("UPDATE booking_catalog SET duration_minutes = ? WHERE id = 'cuerpo-completo'").run(duration);
    const { slots } = await call(`availability?day=${day}&service=cuerpo-completo`);
    assert.equal(slots[0].time, "09:00");
    assert.equal(slots[0].duration_minutes, duration);
    const endMinute = 9 * 60 + duration;
    assert.equal(slots[0].end_time, `${String(Math.floor(endMinute / 60)).padStart(2, "0")}:${String(endMinute % 60).padStart(2, "0")}`);
  }
});

test("appointment duration remains server-authoritative and missing durations cannot hold time", async () => {
  const db = new DatabaseSync(":memory:");
  const call = client(db);
  await call("catalog");
  assert.equal((await call(`availability?day=${day}&service=localizado`)).reason, "duration_missing");
  assert.equal((await call("hold", { day, time: "09:00", service: "localizado", duration_minutes: 35 })).error, "duration_missing");
  assert.equal((await call(`availability?day=${day}&service=gift-card`)).reason, "inquiry");
  assert.equal((await call("hold", { day, time: "09:00", service: "gift-card" })).error, "inquiry_only");
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM appointments").get().count, 0);
});

test("admin config controls the public interval, preparation, weekly hours and date exceptions", async () => {
  const call = client();
  const initial = await call("admin/settings", null, true);
  assert.equal(initial.settings.granularity_minutes, 5);
  assert.equal(initial.settings.public_interval_minutes, 15);
  assert.equal(initial.settings.preparation_minutes, 0);
  const settings = { public_interval_minutes: 5, preparation_minutes: 10 };
  const weekly = initial.weekly_hours.map(item => item.weekday === new Date(day + "T00:00:00Z").getUTCDay()
    ? { ...item, closed: false, open_time: "10:00", close_time: "12:00" } : item);
  const saved = await call("admin/settings", { action: "save", settings, weekly_hours: weekly }, true);
  assert.equal(saved.status, 200);
  const publicSchedule = (await call("catalog")).weekly_hours.find(item => item.weekday === new Date(day + "T00:00:00Z").getUTCDay());
  assert.equal(publicSchedule.open_time, "10:00");
  assert.equal(publicSchedule.close_time, "12:00");
  const availability = await call(`availability?day=${day}&service=cuerpo-completo`);
  assert.equal(availability.slots[0].time, "10:00");
  assert.equal(availability.slots[0].end_time, "11:00");
  assert.equal(availability.available.includes("10:05"), true);
  assert.equal(availability.available.includes("11:05"), false);
  const closed = await call("admin/settings", { action: "exceptionSave", day, closed: true }, true);
  assert.equal(closed.exceptions[0].closed, true);
  assert.deepEqual((await call(`availability?day=${day}&service=cuerpo-completo`)).available, []);
  const reopened = await call("admin/settings", { action: "exceptionDelete", id: closed.exceptions[0].id }, true);
  assert.equal(reopened.exceptions.length, 0);
  assert.equal((await call("admin/settings", { action: "save", settings: { ...settings, preparation_minutes: 3 }, weekly_hours: weekly }, true)).status, 400);
});

test("manual interval and full-day blocks conflict with availability and can be removed", async () => {
  const call = client();
  const created = await call("admin", { action: "block", day, start_time: "12:00", end_time: "12:35" }, true);
  assert.equal(created.status, 201);
  const available = await call(`availability?day=${day}&service=cuerpo-completo`);
  assert.equal(available.available.includes("12:00"), false);
  assert.equal(available.available.includes("12:15"), false);
  assert.equal((await call("admin", { day, id: created.id, action: "unblock" }, true)).status, 200);
  const fullDay = await call("admin", { action: "block", day, full_day: true }, true);
  assert.equal(fullDay.status, 201);
  assert.deepEqual((await call(`availability?day=${day}&service=cuerpo-completo`)).available, []);
});

test("weekly quick blocks expose only free 30/60 minute spans and share public availability", async () => {
  const monday = "2030-01-07";
  const call = client(new DatabaseSync(":memory:"), { now: () => Date.parse(monday + "T11:50:00Z") });
  const path = "admin?week=" + monday;
  const firstDay = async () => (await call(path, null, true)).days[0];
  const initial = await firstDay();
  assert.deepEqual(initial.quick_blocks[60][0], { time: "09:00", end_time: "10:00" });
  assert.deepEqual(initial.quick_blocks[60].at(-1), { time: "14:00", end_time: "15:00" });
  assert.deepEqual(initial.quick_blocks[30].at(-1), { time: "14:30", end_time: "15:00" });
  const settings = await call("admin/settings", null, true);
  assert.equal((await call("admin/settings", {
    action: "save", settings: { public_interval_minutes: 15, preparation_minutes: 10 }, weekly_hours: settings.weekly_hours
  }, true)).status, 200);
  assert.equal((await call("hold", { day: monday, time: "10:00", service: "cuerpo-completo" })).status, 201);
  const afterHold = await firstDay();
  assert.ok(afterHold.quick_blocks[30].some(slot => slot.time === "09:30"));
  assert.ok(!afterHold.quick_blocks[30].some(slot => slot.time === "11:00"));
  assert.ok(afterHold.quick_blocks[30].some(slot => slot.time === "11:15"));
  const stale = { action: "block", day: monday, start_time: "09:30", end_time: "10:30" };
  assert.equal((await call("admin", stale, true)).status, 409);
  const block = await call("admin", { ...stale, start_time: "09:00", end_time: "10:00" }, true);
  assert.equal(block.status, 201);
  assert.ok(!(await firstDay()).quick_blocks[60].some(slot => slot.time === "09:00"));
  assert.ok(!(await call(`availability?day=${monday}`)).available.includes("09:00"));
  assert.equal((await call("admin", { action: "unblock", day: monday, id: block.id }, true)).status, 200);
  assert.ok((await firstDay()).quick_blocks[60].some(slot => slot.time === "09:00"));
  const week = (await call(path, null, true)).days;
  assert.deepEqual(week[6].quick_blocks, { 30: [], 60: [] });
  assert.deepEqual((await call("admin?week=2025-01-06", null, true)).days[0].quick_blocks, { 30: [], 60: [] });
});

test("weekly summary counts appointments by day without counting blocks or cancellations as bookings", async () => {
  const day = "2030-01-07";
  const call = client(new DatabaseSync(":memory:"), {
    now: () => Date.parse(day + "T11:50:00Z"), limits: { activeHolds: 10, holdAttempts: 10 }
  });
  const book = async time => {
    const hold = await call("hold", { day, time, service: "cuerpo-completo" });
    assert.equal(hold.status, 201);
    return hold.id;
  };
  const change = async (id, action) => {
    assert.equal((await call("admin", { day, id, action }, true)).status, 200);
  };
  const completed = await book("09:00");
  await change(completed, "confirm");
  await change(completed, "complete");
  const confirmed = await book("10:00");
  await change(confirmed, "confirm");
  await book("11:00");
  await change(await book("12:00"), "cancel");
  const block = await call("admin", { action: "block", day, start_time: "13:00", end_time: "14:00" }, true);
  assert.equal(block.status, 201);
  const path = "admin?week=" + day;
  assert.equal((await call(path)).status, 401);
  const { days } = await call(path, null, true);
  assert.deepEqual(days[0].summary, { confirmed: 1, pending: 1, completed: 1, blocked: 1 });
  assert.deepEqual(days[1].summary, { confirmed: 0, pending: 0, completed: 0, blocked: 0 });
  assert.ok((await call("availability?day=" + day)).available.includes("09:00"));
  await change(block.id, "unblock");
  assert.equal((await call(path, null, true)).days[0].summary.blocked, 0);
});

test("weekly summary stays consistent under repeated contention and exact hold expiration", async () => {
  const day = "2030-01-07";
  const db = new DatabaseSync(":memory:");
  let now = Date.parse(day + "T10:00:00Z");
  const call = client(db, { now: () => now });
  const path = "admin?week=" + day;
  const summary = async () => (await call(path, null, true)).days[0].summary;
  for (let round = 0; round < 5; round++) {
    const results = await Promise.all(Array.from({ length: 40 }, (_, index) =>
      call("hold", { day, time: "14:00", service: "cuerpo-completo" }, false, `192.0.2.${index + 1}`)));
    assert.equal(results.filter(result => result.status === 201).length, 1);
    assert.equal(results.filter(result => result.status === 409).length, 39);
    assert.deepEqual(await summary(), { confirmed: 0, pending: 1, completed: 0, blocked: 0 });
    now += 60 * 60000 - 1;
    assert.equal((await summary()).pending, 1);
    now++;
    assert.equal((await summary()).pending, 0);
    assert.ok((await call("availability?day=" + day)).available.includes("14:00"));
  }
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM appointments").get().count, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM appointment_history WHERE status = 'expired'").get().count, 5);
  assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
});

test("weekly totals are complete beyond the history page limit and isolated at year boundaries", async () => {
  const start = "2029-12-31";
  const now = Date.parse("2030-01-08T10:00:00Z");
  const db = new DatabaseSync(":memory:");
  const call = client(db, { now: () => now });
  const insert = db.prepare(`INSERT INTO appointment_history
    (id, day, time, status, record_type, updated_at) VALUES (?, ?, '12:00', ?, ?, ?)`);
  for (let i = 0; i < 230; i++) insert.run(`fixture-${i}`, "2030-01-01", "completed", "booking", now);
  insert.run("end-of-week", "2030-01-06", "completed", "booking", now);
  insert.run("before-week", "2029-12-30", "completed", "booking", now);
  insert.run("after-week", "2030-01-07", "completed", "booking", now);
  insert.run("cancelled-block", "2030-01-01", "cancelled", "block", now);
  insert.run("absent", "2030-01-01", "no_show", "booking", now);
  insert.run("past-retention", "2030-01-01", "completed", "booking", now - 365 * 86400000);
  const path = "admin?week=" + start;
  const denied = await call(path);
  assert.equal(denied.status, 401);
  assert.equal("days" in denied, false);
  const week = await call(path, null, true);
  assert.equal(week.headers["Cache-Control"], "no-store");
  assert.deepEqual(week.days.map(day => [day.day, day.summary.completed]), [
    ["2029-12-31", 0], ["2030-01-01", 230], ["2030-01-02", 0], ["2030-01-03", 0],
    ["2030-01-04", 0], ["2030-01-05", 0], ["2030-01-06", 1]
  ]);
  assert.equal((await call("admin/history?from=2029-12-31&to=2030-01-06", null, true)).rows.length, 200);
  const paged = number => call("admin/history?from=2029-12-31&to=2030-01-06&page=" + number, null, true);
  const first = await paged(1), seen = [...first.rows];
  assert.equal(first.rows.length, 20);
  assert.equal(first.pages, Math.ceil(first.total / 20));
  assert.equal(Object.values(first.counts).reduce((sum, count) => sum + count, 0), first.total);
  for (let number = 2; number <= first.pages; number++) seen.push(...(await paged(number)).rows);
  assert.equal(new Set(seen.map(row => row.id)).size, first.total);
  assert.equal(seen.length, first.total);
  assert.equal((await paged(9999)).page, first.pages);
  for (const bad of ["0", "-1", "1.5", "x", ""]) assert.equal((await paged(bad)).status, 400);
  assert.deepEqual((await call("admin?week=2030-01-07", null, true)).days.map(day => day.summary.completed), [1, 0, 0, 0, 0, 0, 0]);
  assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
});

const rawScenarioSeed = process.env.TOSILAB_QA_SEED ?? "12012";

test(`seeded weekly fixture reconciles API summaries and stored states (seed ${rawScenarioSeed})`, async () => {
  assert.match(rawScenarioSeed, /^\d{1,10}$/, "TOSILAB_QA_SEED must be an unsigned 32-bit integer");
  let seed = Number(rawScenarioSeed);
  assert.ok(seed <= 0xffffffff, "TOSILAB_QA_SEED exceeds 32 bits");
  function shuffled(values) {
    const items = [...values];
    for (let i = items.length - 1; i > 0; i--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const j = Math.floor(seed / 0x100000000 * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  }
  const monday = "2030-01-07";
  const db = new DatabaseSync(":memory:");
  let now = Date.parse(monday + "T10:00:00Z");
  const call = client(db, { now: () => now });
  const expected = [];
  const initial = await call("catalog");
  for (let offset = 0; offset < 5; offset++) {
    const day = new Date(Date.parse(monday) + offset * 86400000).toISOString().slice(0, 10);
    const states = shuffled(["completed", "cancelled", "no_show", "confirmed", "expired", "blocked"]);
    for (const [index, status] of states.entries()) {
      const time = String(9 + index).padStart(2, "0") + ":00";
      const label = `seed ${rawScenarioSeed}, ${day} ${time}, ${status}`;
      if (status === "blocked") {
        const result = await call("admin", { action: "block", day, start_time: time,
          end_time: String(10 + index).padStart(2, "0") + ":00" }, true);
        assert.equal(result.status, 201, label);
      } else {
        const result = await call("hold", { day, time, service: "cuerpo-completo" }, false, `192.0.2.${offset * 6 + index + 1}`);
        assert.equal(result.status, 201, label);
        if (status !== "expired") {
          assert.equal((await call("admin", { day, id: result.id, action: "confirm" }, true)).status, 200, label);
          const action = { completed: "complete", cancelled: "cancel", no_show: "no_show" }[status];
          if (action) assert.equal((await call("admin", { day, id: result.id, action }, true)).status, 200, label);
        }
      }
      expected.push({ day, time, status });
    }
  }
  now += 60 * 60000;
  const week = await call("admin?week=" + monday, null, true);
  assert.equal(week.status, 200);
  for (const day of week.days.slice(0, 5)) {
    assert.deepEqual(day.summary, { confirmed: 1, pending: 0, completed: 1, blocked: 1 }, day.day);
    const { available } = await call("availability?day=" + day.day);
    for (const slot of expected.filter(slot => slot.day === day.day)) {
      assert.equal(available.includes(slot.time), !["blocked", "confirmed"].includes(slot.status), JSON.stringify(slot));
    }
  }
  const history = await call("admin/history?from=" + monday + "&to=2030-01-11", null, true);
  assert.deepEqual(history.rows.map(({ day, time, status }) => ({ day, time, status })).reverse(), expected);
  assert.deepEqual(db.prepare(`SELECT day, time, status FROM appointments
    UNION ALL SELECT day, time, status FROM appointment_history ORDER BY day, time`).all().map(row => ({ ...row })), expected);
  assert.deepEqual((await call("catalog")).services, initial.services);
  assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
});

test("the catalog determines the full reserved interval regardless of extra client fields", async () => {
  const db = new DatabaseSync(":memory:");
  const call = client(db);
  const result = await call("hold", { day, time: "09:00", end_time: "09:05", service: "cuerpo-completo" });
  assert.equal(result.status, 201);
  assert.equal(result.end_time, "10:00");
  assert.equal(db.prepare("SELECT end_at_ms - start_at_ms AS length FROM appointments").get().length, 3600000);
  assert.ok(!(await call("availability?day=" + day)).available.includes("09:15"));
});

test("retry after response loss recovers only the matching pending hold without extending it", async () => {
  const db = new DatabaseSync(":memory:");
  let now = Date.now();
  const call = client(db, { now: () => now });
  const request = { day, time: "09:00", service: "cuerpo-completo", attempt_id: "a".repeat(32) };
  const first = await call("hold", request);
  assert.equal(first.status, 201);
  const initial = db.prepare("SELECT expires FROM appointments WHERE id = ?").get(first.id).expires;
  assert.equal((await call("hold", request, false, "192.0.2.18")).status, 409);
  assert.equal((await call("hold", { ...request, time: "10:00" })).status, 409);
  const replay = await call("hold", request);
  assert.equal(replay.status, 200);
  assert.equal(replay.id, first.id);
  assert.equal(replay.end_time, first.end_time);
  assert.equal(db.prepare("SELECT expires FROM appointments WHERE id = ?").get(replay.id).expires, initial);
  assert.equal(db.prepare("SELECT COUNT(*) AS total FROM appointments").get().total, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS total FROM security_attempts WHERE category = 'hold'").get().total, 1);
  now = initial;
  assert.equal((await call("hold", request)).status, 409);
  assert.equal(db.prepare("SELECT status FROM appointment_history WHERE id = ?").get(first.id).status, "expired");
  assert.equal(db.prepare("SELECT COUNT(*) AS total FROM appointments").get().total, 0);
});

test("rejected date, time and administrator inputs leave booking and catalog state unchanged", async () => {
  const db = new DatabaseSync(":memory:");
  const monday = "2030-01-07";
  const call = client(db, { now: () => Date.parse(monday + "T11:50:00Z") });
  const catalog = (await call("catalog")).services;
  const valid = { day: monday, time: "09:00", service: "cuerpo-completo" };
  for (const [patch, status] of [
    [{ day: "2030-02-30" }, 400], [{ day: "2030-03-01" }, 400], [{ day: "" }, 400],
    [{ day: 20300107 }, 400], [{ time: [] }, 400], [{ time: "9:0" }, 400],
    [{ time: "08:00" }, 409], [{ time: "14:30" }, 409], [{ time: "09:20" }, 409],
    [{ service: "missing" }, 409], [{ attempt_id: "invalid" }, 400]
  ]) {
    assert.equal((await call("hold", { ...valid, ...patch })).status, status, JSON.stringify(patch));
  }
  assert.equal((await call("admin", { action: "block", day: monday, start_time: "12:00", end_time: "11:00" }, true)).status, 400);
  assert.equal((await call("admin/catalog", { action: "setPrice", id: valid.service, price: 1 })).status, 401);
  assert.equal((await call("admin/catalog", { action: "setPrice", id: valid.service, price: -1 }, true)).status, 400);
  assert.deepEqual((await call("catalog")).services, catalog);
  assert.equal(db.prepare("SELECT COUNT(*) AS total FROM appointments").get().total, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS total FROM appointment_history").get().total, 0);
  assert.ok((await call(`availability?day=${monday}`)).available.includes("09:00"));
});

test("a failed terminal transaction rolls back its archive insert and can be retried", async () => {
  const db = new DatabaseSync(":memory:");
  const call = client(db);
  const { id } = await call("hold", { day, time: "09:00", service: "cuerpo-completo" });
  assert.ok(id);
  assert.equal((await call("admin", { action: "confirm", day, id }, true)).status, 200);
  const catalog = (await call("catalog")).services;
  db.exec(`CREATE TEMP TRIGGER qa_write_failure BEFORE DELETE ON appointments
    BEGIN SELECT RAISE(ABORT, 'qa write failure'); END;`);
  await assert.rejects(call("admin", { action: "complete", day, id }, true), /qa write failure/);
  assert.equal(db.prepare("SELECT status FROM appointments WHERE id = ?").get(id).status, "confirmed");
  assert.equal(db.prepare("SELECT id FROM appointment_history WHERE id = ?").get(id), undefined);
  assert.ok(!(await call(`availability?day=${day}`)).available.includes("09:00"));
  db.exec("DROP TRIGGER qa_write_failure");
  const restarted = client(db);
  assert.equal((await restarted("admin", { action: "complete", day, id }, true)).status, 200);
  assert.equal(db.prepare("SELECT status FROM appointment_history WHERE id = ?").get(id).status, "completed");
  assert.equal(db.prepare("SELECT id FROM appointments WHERE id = ?").get(id), undefined);
  assert.deepEqual((await restarted("catalog")).services, catalog);
  assert.ok((await restarted(`availability?day=${day}`)).available.includes("09:00"));
  assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
});

test("concurrent origins cannot hold the same service interval twice", async () => {
  const call = client(new DatabaseSync(":memory:"), { limits: { holdAttempts: 10, activeHolds: 10 } });
  const results = await Promise.all([
    call("hold", { day, time: "09:00", service: "cuerpo-completo" }, true, "203.0.113.21"),
    call("hold", { day, time: "09:00", service: "cuerpo-completo" }, true, "203.0.113.22")
  ]);
  assert.equal(results.filter(result => result.status === 201).length, 1);
  assert.equal(results.filter(result => result.status === 409).length, 1);
});

test("hold limits are per-origin, count valid attempts, and leave availability and catalog readable", async () => {
  let now = Date.UTC(2026, 11, 6, 0);
  const db = new DatabaseSync(":memory:");
  const call = client(db, { now: () => now, limits: { activeHolds: 10 } });
  const targetDay = controlledDay(now);

  for (let index = 0; index < 8; index++) {
    assert.equal((await call("catalog")).status, 200);
    assert.equal((await call("availability?day=" + targetDay)).status, 200);
  }
  for (const time of ["09:00", "10:00", "11:00", "12:00"]) {
    assert.equal((await call("hold", { day: targetDay, time, service: "cuerpo-completo" })).status, 201);
  }
  const limited = await call("hold", { day: targetDay, time: "13:00", service: "cuerpo-completo" });
  assert.equal(limited.status, 429);
  assert.equal(limited.headers["Retry-After"], "600");
  assert.equal(limited.message, "Realizaste varias solicitudes en poco tiempo. Esperá unos minutos antes de volver a intentar");
  assert.equal((await call("hold", { day: targetDay, time: "13:00", service: "cuerpo-completo" }, true, "203.0.113.11")).status, 201);
});

test("active hold cap counts only live pending holds and releases free capacity", async () => {
  let now = Date.UTC(2026, 11, 6, 0);
  const call = client(new DatabaseSync(":memory:"), {
    now: () => now,
    limits: { holdAttempts: 10 }
  });
  const targetDay = controlledDay(now);
  const first = await call("hold", { day: targetDay, time: "09:00", service: "cuerpo-completo" });
  assert.equal(first.status, 201);
  assert.equal((await call("hold", { day: targetDay, time: "10:00", service: "cuerpo-completo" })).status, 201);
  const activeLimited = await call("hold", { day: targetDay, time: "11:00", service: "cuerpo-completo" });
  assert.equal(activeLimited.status, 429);
  assert.equal(activeLimited.headers["Retry-After"], "3600");
  assert.equal((await call("admin", { day: targetDay, id: first.id, action: "release" }, true)).status, 200);
  assert.equal((await call("hold", { day: targetDay, time: "11:00", service: "cuerpo-completo" })).status, 201);
});

test("duplicate hold retries return the same conflict and never create a second active hold", async () => {
  const call = client();
  const booking = { day, time: "09:00", service: "cuerpo-completo" };
  assert.equal((await call("hold", booking)).status, 201);
  assert.equal((await call("hold", booking)).status, 409);
  assert.equal((await call("hold", booking, true, "203.0.113.11")).status, 409);
});

test("hold counters and pending holds expire and are cleaned up", async () => {
  let now = Date.UTC(2026, 11, 6, 0);
  const db = new DatabaseSync(":memory:");
  const call = client(db, { now: () => now, limits: { activeHolds: 10 } });
  const targetDay = controlledDay(now);
  for (const time of ["09:00", "10:00", "11:00", "12:00"]) {
    assert.equal((await call("hold", { day: targetDay, time, service: "cuerpo-completo" })).status, 201);
  }
  assert.equal((await call("hold", { day: targetDay, time: "13:00", service: "cuerpo-completo" })).status, 429);
  now += 10 * 60 * 1000 + 1;
  assert.equal((await call("hold", { day: targetDay, time: "13:00", service: "cuerpo-completo" })).status, 201);
  now += 50 * 60 * 1000 + 1;
  assert.equal((await call("hold", { day: targetDay, time: "14:00", service: "cuerpo-completo" })).status, 201);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM security_attempts").all()[0].count, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM appointments WHERE status = 'pending'").all()[0].count, 2);
  const next = nextCleanupAt(db);
  assert.equal(next, now + 10 * 60 * 1000 - 1);
  now = next;
  cleanExpiredState(db, now);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM security_attempts").all()[0].count, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM appointments WHERE status = 'pending'").all()[0].count, 1);
  now += 1;
  cleanExpiredState(db, now);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM security_attempts").all()[0].count, 0);
  now += 50 * 60 * 1000 + 1;
  cleanExpiredState(db, now);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM appointments WHERE status = 'pending'").all()[0].count, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM appointment_history WHERE status = 'expired'").all()[0].count, 6);
  const retentionDue = db.prepare("SELECT MIN(updated_at + ?) AS due FROM appointment_history WHERE status = 'expired'").get(365 * 24 * 60 * 60 * 1000).due;
  assert.equal(nextCleanupAt(db), retentionDue);
  now = db.prepare("SELECT MAX(updated_at + ?) AS due FROM appointment_history WHERE status = 'expired'").get(365 * 24 * 60 * 60 * 1000).due;
  cleanExpiredState(db, now);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM appointment_history").all()[0].count, 0);
  assert.equal(nextCleanupAt(db), null);
});

test("booking transitions preserve snapshots and release availability only at terminal states", async () => {
  let now = Date.UTC(2026, 11, 6, 0);
  const db = new DatabaseSync(":memory:");
  const call = client(db, { now: () => now, limits: { activeHolds: 10 } });
  const targetDay = controlledDay(now);
  const hold = await call("hold", { day: targetDay, time: "09:00", service: "cuerpo-completo" });
  assert.equal(hold.status, 201);
  const original = db.prepare("SELECT created_at, updated_at, service_name_snapshot, service_price_snapshot, service_duration_snapshot FROM appointments WHERE id = ?").get(hold.id);
  assert.equal(original.created_at, now);
  assert.equal(original.updated_at, now);
  assert.equal(original.service_name_snapshot, "Masaje de cuerpo completo (60 min)");
  assert.equal(original.service_price_snapshot, 45000);
  assert.equal(original.service_duration_snapshot, 60);
  assert.equal((await call("admin", { day: targetDay, id: hold.id, action: "complete" }, true)).status, 409);
  assert.equal((await call("admin", { day: targetDay, id: hold.id, action: "confirm" }, true)).status, 200);
  assert.equal((await call("availability?day=" + targetDay)).available.includes("09:00"), false);
  now += 1;
  assert.equal((await call("admin", { day: targetDay, id: hold.id, action: "complete" }, true)).status, 200);
  assert.equal((await call("availability?day=" + targetDay)).available.includes("09:00"), true);
  assert.equal((await call("admin", { day: targetDay, id: hold.id, action: "confirm" }, true)).status, 409);
  const history = await call("admin/history?status=completed&service=cuerpo-completo", null, true);
  assert.equal(history.status, 200);
  assert.equal(history.rows.length, 1);
  assert.equal(history.rows[0].service_price_snapshot, 45000);
  assert.equal(history.rows[0].duration_minutes, 60);
  assert.equal(history.rows[0].created_at, now - 1);
  assert.equal(history.rows[0].updated_at, now);
  assert.equal("name" in history.rows[0], false);
  assert.equal("phone" in history.rows[0], false);
  const replacement = await call("hold", { day: targetDay, time: "09:00", service: "cuerpo-completo" }, true, "203.0.113.12");
  assert.equal(replacement.status, 201);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM appointment_history WHERE day = ? AND time = '09:00'").get(targetDay).count, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM appointments WHERE day = ? AND time = '09:00'").get(targetDay).count, 1);
});

test("confirmed appointments can be cancelled or marked absent without deleting history", async () => {
  const db = new DatabaseSync(":memory:");
  const call = client(db, { limits: { activeHolds: 10 } });
  const cancelled = await call("hold", { day, time: "09:00", service: "cuerpo-completo" });
  assert.equal((await call("admin", { day, id: cancelled.id, action: "confirm" }, true)).status, 200);
  assert.equal((await call("admin", { day, id: cancelled.id, action: "cancel" }, true)).status, 200);
  assert.equal((await call("admin", { day, id: cancelled.id, action: "cancel" }, true)).status, 409);
  const absent = await call("hold", { day, time: "10:00", service: "cuerpo-completo" }, true, "203.0.113.13");
  assert.equal((await call("admin", { day, id: absent.id, action: "confirm" }, true)).status, 200);
  assert.equal((await call("admin", { day, id: absent.id, action: "no_show" }, true)).status, 200);
  assert.equal(db.prepare("SELECT status FROM appointment_history WHERE id = ?").get(cancelled.id).status, "cancelled");
  assert.equal(db.prepare("SELECT status FROM appointment_history WHERE id = ?").get(absent.id).status, "no_show");
  assert.equal((await call("admin?week=" + day, null, true)).days[0].rows.length, 0);
  assert.equal((await call("admin/history?status=no_show", null, true)).rows.length, 1);
  assert.equal((await call("admin/history", null, false)).status, 401);
});

test("simultaneous terminal actions archive a confirmed appointment exactly once", async () => {
  const db = new DatabaseSync(":memory:");
  const call = client(db);
  const hold = await call("hold", { day, time: "09:00", service: "cuerpo-completo" });
  assert.equal((await call("admin", { day, id: hold.id, action: "confirm" }, true)).status, 200);
  const results = await Promise.all(["complete", "cancel"].map(action =>
    call("admin", { day, id: hold.id, action }, true)));
  assert.deepEqual(results.map(item => item.status).sort(), [200, 409]);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM appointment_history WHERE id = ?").get(hold.id).count, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM appointments WHERE id = ?").get(hold.id).count, 0);
});

test("history filters validate inputs and include administrative blocks as distinct records", async () => {
  const db = new DatabaseSync(":memory:");
  const call = client(db);
  const blocked = await call("admin", { day, time: "09:00", end_time: "10:00", action: "block" }, true);
  assert.equal(blocked.status, 201);
  assert.equal((await call("admin", { day, id: blocked.id, action: "unblock" }, true)).status, 200);
  const history = await call("admin/history?status=cancelled", null, true);
  assert.equal(history.status, 200);
  assert.equal(history.rows[0].record_type, "block");
  assert.equal(history.rows[0].service_name_snapshot, null);
  assert.equal(history.rows[0].duration_minutes, 60);
  assert.equal((await call("admin/history?from=2030-01-02&to=2030-01-01", null, true)).status, 400);
  assert.equal((await call("admin/history?status=unknown", null, true)).status, 400);
});

test("admin history UI exposes labeled filters and visible status text with decorative SVGs", () => {
  const markup = readFileSync("agenda.html", "utf8");
  const controller = readFileSync("agenda-admin.js", "utf8");
  assert.match(markup, /href="#historial">\s*<svg aria-hidden="true"[^>]*>[^]*?<\/svg>\s*Historial de turnos<\/a>/);
  assert.match(markup, /data-history-filters/);
  assert.match(markup, /name="from" type="date"/);
  assert.match(markup, /name="to" type="date"/);
  for (const label of ["Pendiente", "Confirmado", "Bloqueado", "Completado", "Cancelado", "Ausente", "Vencido"]) {
    assert.ok(markup.includes(label) || controller.includes(`"${label}"`), `missing visible label: ${label}`);
  }
  assert.match(controller, /function stateBadge/);
  assert.match(controller, /"aria-hidden": "true"/);
  assert.match(controller, /request\("\/history\?"/);
});

test("state migration preserves legacy rows and leaves unknown historical timestamps blank", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE appointments (
    id TEXT PRIMARY KEY, day TEXT NOT NULL, time TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'blocked')), expires INTEGER,
    origin_key TEXT, service_id TEXT, service_name_snapshot TEXT, service_price_snapshot INTEGER,
    service_price_mode_snapshot TEXT, service_duration_snapshot INTEGER, start_at_ms INTEGER,
    end_at_ms INTEGER, prep_minutes_snapshot INTEGER NOT NULL DEFAULT 0, UNIQUE(day, time));
    INSERT INTO appointments (id, day, time, status, service_id, service_name_snapshot,
      service_price_snapshot, service_price_mode_snapshot, service_duration_snapshot, start_at_ms, end_at_ms)
      VALUES ('legacy-booking', '2030-01-07', '09:00', 'confirmed', 'legacy-service', 'Masaje anterior', 42000, 'fixed', 45, 1894003200000, 1894005900000);
    INSERT INTO appointments (id, day, time, status, service_duration_snapshot)
      VALUES ('legacy-block', '2030-01-07', '10:00', 'blocked', 60);`);
  const call = client(db);
  const migrated = await call("admin/history", null, true);
  assert.equal(migrated.rows.length, 2);
  const booking = migrated.rows.find(row => row.id === "legacy-booking");
  const block = migrated.rows.find(row => row.id === "legacy-block");
  assert.equal(booking.service_name_snapshot, "Masaje anterior");
  assert.equal(booking.service_price_snapshot, 42000);
  assert.equal(booking.service_duration_snapshot, 45);
  assert.equal(booking.created_at, null);
  assert.equal(booking.updated_at, null);
  assert.equal(block.record_type, "block");
  assert.equal(block.status, "blocked");
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM schema_migrations WHERE version = 'states-v4'").get().count, 1);
  const reopened = client(db);
  assert.equal((await reopened("admin/history", null, true)).rows.length, 2);
});

test("state migration transfers already-expired holds to history without fabricating creation time", async () => {
  const now = Date.UTC(2026, 11, 6, 0);
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE appointments (
    id TEXT PRIMARY KEY, day TEXT NOT NULL, time TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'blocked')), expires INTEGER,
    origin_key TEXT, service_id TEXT, service_name_snapshot TEXT, service_price_snapshot INTEGER,
    service_price_mode_snapshot TEXT, service_duration_snapshot INTEGER, start_at_ms INTEGER,
    end_at_ms INTEGER, prep_minutes_snapshot INTEGER NOT NULL DEFAULT 0, UNIQUE(day, time));`);
  db.prepare(`INSERT INTO appointments
    (id, day, time, status, expires, service_name_snapshot, service_price_snapshot, service_duration_snapshot)
    VALUES ('expired-legacy', '2030-01-07', '09:00', 'pending', ?, 'Masaje previo', 42000, 45)`).run(now - 1);
  const call = client(db, { now: () => now });
  const history = await call("admin/history?status=expired", null, true);
  assert.equal(history.rows.length, 1);
  assert.equal(history.rows[0].id, "expired-legacy");
  assert.equal(history.rows[0].service_name_snapshot, "Masaje previo");
  assert.equal(history.rows[0].service_price_snapshot, 42000);
  assert.equal(history.rows[0].created_at, null);
  assert.equal(history.rows[0].updated_at, now - 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM appointments WHERE id = 'expired-legacy'").get().count, 0);
});

test("concurrent valid holds cannot exceed the per-origin attempt or active limit", async () => {
  let now = Date.UTC(2026, 11, 6, 0);
  const call = client(new DatabaseSync(":memory:"), {
    now: () => now,
    limits: { activeHolds: 10 }
  });
  const targetDay = controlledDay(now);
  const results = await Promise.all(["09:00", "10:00", "11:00", "12:00", "13:00", "14:00"].map(time =>
    call("hold", { day: targetDay, time, service: "cuerpo-completo" })
  ));
  assert.equal(results.filter(result => result.status === 201).length, 4);
  assert.equal(results.filter(result => result.status === 429).length, 2);
});

test("admin failures are limited per origin, expire automatically, and valid sessions clear failures", async () => {
  let now = Date.UTC(2026, 11, 6, 0);
  const call = client(new DatabaseSync(":memory:"), { now: () => now });
  const targetDay = controlledDay(now);
  for (let index = 0; index < 3; index++) {
    assert.equal((await call("admin?week=" + targetDay, null, "Bearer wrong-key")).status, 401);
  }
  assert.equal((await call("admin?week=" + targetDay, null, true)).status, 200);
  for (let index = 0; index < 5; index++) {
    assert.equal((await call("admin?week=" + targetDay, null, "Bearer wrong-key")).status, 401);
  }
  const locked = await call("admin?week=" + targetDay, null, "Bearer wrong-key");
  assert.equal(locked.status, 429);
  assert.equal(locked.headers["Retry-After"], "900");
  assert.equal((await call("admin?week=" + targetDay, null, true)).status, 200);
  for (let index = 0; index < 5; index++) {
    assert.equal((await call("admin?week=" + targetDay, null, "Bearer wrong-key")).status, 401);
  }
  assert.equal((await call("admin?week=" + targetDay, null, "Bearer wrong-key")).status, 429);
  assert.equal((await call("admin?week=" + targetDay, null, "Bearer wrong-key", "203.0.113.11")).status, 401);
  assert.equal((await call("admin/catalog", null, true, "203.0.113.11")).status, 200);
  now += 15 * 60 * 1000 + 1;
  assert.equal((await call("admin?week=" + targetDay, null, "Bearer wrong-key")).status, 401);
  assert.equal((await call("admin?week=" + targetDay, null, true)).status, 200);
});

test("protected routes fail closed without an origin, and public reads remain available", async () => {
  let handler = createAgenda(new DatabaseSync(":memory:"), key, { originHmacConfigured: true });
  async function request(path, method = "GET", body, source = "203.0.113.40") {
    let status;
    await handler({
      method, headers: { authorization: key },
      async *[Symbol.asyncIterator]() { yield JSON.stringify(body); }
    }, { writeHead(code) { status = code; }, end() {} }, new URL("/api/agenda/" + path, "http://localhost"), source ? createOriginKey(hmacSecret, source) : "");
    return status;
  }
  assert.equal(await request("catalog"), 200);
  assert.equal(await request("availability?day=" + day + "&service=cuerpo-completo"), 200);
  assert.equal(await request("hold", "POST", { day, time: "09:00", service: "Orientación" }, ""), 503);
  assert.equal(await request("admin?week=" + day, "GET", undefined, ""), 503);
  assert.equal(await request("admin/catalog", "GET", undefined, ""), 503);
  assert.equal(await request("admin/history", "GET", undefined, ""), 503);

  handler = createAgenda(new DatabaseSync(":memory:"), key, { originHmacConfigured: false });
  assert.equal(await request("catalog"), 200);
  assert.equal(await request("availability?day=" + day + "&service=cuerpo-completo"), 200);
  assert.equal(await request("hold", "POST", { day, time: "09:00", service: "Orientación" }), 503);
  assert.equal(await request("admin?week=" + day), 503);
});

test("Worker forwards only an HMAC of Cloudflare's origin and replaces spoofable headers", async () => {
  const request = new Request("https://tosilab.test/api/agenda/hold", {
    method: "POST",
    headers: {
      "CF-Connecting-IP": "198.51.100.44",
      "CF-Connecting-IPv6": "2001:db8::44",
      "CF-Pseudo-IPv4": "192.0.2.44",
      "True-Client-IP": "192.0.2.45",
      "X-Forwarded-For": "203.0.113.99",
      "X-Forwarded": "for=203.0.113.98",
      "X-Client-IP": "203.0.113.97",
      "X-Cluster-Client-IP": "203.0.113.96",
      "X-Real-IP": "203.0.113.100",
      Forwarded: "for=203.0.113.95",
      [trustedOriginHeader]: "forged-origin-key"
    },
    body: "{}"
  });
  const forwarded = withTrustedOrigin(request, hmacSecret);
  const token = forwarded.headers.get(trustedOriginHeader);
  assert.equal(token, createOriginKey(hmacSecret, "198.51.100.44"));
  assert.match(token, /^[a-f0-9]{64}$/);
  assert.equal(forwarded.headers.has("CF-Connecting-IP"), false);
  assert.equal(forwarded.headers.has("CF-Connecting-IPv6"), false);
  assert.equal(forwarded.headers.has("CF-Pseudo-IPv4"), false);
  assert.equal(forwarded.headers.has("True-Client-IP"), false);
  assert.equal(forwarded.headers.has("X-Forwarded-For"), false);
  assert.equal(forwarded.headers.has("X-Forwarded"), false);
  assert.equal(forwarded.headers.has("X-Client-IP"), false);
  assert.equal(forwarded.headers.has("X-Cluster-Client-IP"), false);
  assert.equal(forwarded.headers.has("X-Real-IP"), false);
  assert.equal(forwarded.headers.has("Forwarded"), false);
  assert.equal(forwarded.headers.get(trustedOriginHeader), token);
  const worker = readFileSync("cloudflare-worker.mjs", "utf8");
  assert.match(worker, /withTrustedOrigin\(request, env\.TOSILAB_RATE_LIMIT_HMAC_KEY\)/);
  assert.doesNotMatch(worker, /CF-Connecting-IPv6|CF-Pseudo-IPv4|True-Client-IP|X-Forwarded-For|x-real-ip/i);
});

test("security storage and responses contain neither raw origins nor credentials", async () => {
  const db = new DatabaseSync(":memory:");
  const source = "198.51.100.73";
  const call = client(db);
  assert.equal((await call("admin?week=" + day, null, "Bearer top-secret-test-value", source)).status, 401);
  const privateFields = {
    name: "Cliente Ficticio",
    phone: "+54 221 555 0199",
    observations: "dolor cervical de prueba; mensaje ficticio"
  };
  assert.equal((await call("hold", { ...privateFields, day, time: "09:00", service: "cuerpo-completo" }, true, source)).status, 201);
  const rows = db.prepare("SELECT category, origin_key, occurred_at FROM security_attempts").all();
  const stored = JSON.stringify(rows);
  assert.equal(rows.length, 2);
  assert.match(rows[0].origin_key, /^[a-f0-9]{64}$/);
  assert.equal(stored.includes(source), false);
  assert.equal(stored.includes("top-secret-test-value"), false);
  const appointments = JSON.stringify(db.prepare("SELECT * FROM appointments").all());
  for (const privateValue of Object.values(privateFields)) assert.equal(appointments.includes(privateValue), false);
  assert.equal(readFileSync("agenda.js", "utf8").includes("console."), false);
  assert.match(readFileSync("serve-tosilab.js", "utf8"), /console\.error\("Agenda request failed\."\)/);
  assert.doesNotMatch(readFileSync("serve-tosilab.js", "utf8"), /console\.(?:log|error)\([^\n]*(?:request\.headers|request\.body|error\.message)/);
  const worker = readFileSync("cloudflare-worker.mjs", "utf8");
  assert.match(worker, /function apiError\(error, status\) \{\s*return Response\.json\(\{ error \}, \{ status, headers: \{ "Cache-Control": "no-store" \} \}\)/);
  assert.match(worker, /if \(!this\.handle\) return apiError\("agenda_disabled", 503\)/);
  assert.match(worker, /return apiError\("agenda_error", 500\)/);
});

test("rate-limit settings are configurable and reject unsafe values in favor of defaults", () => {
  assert.deepEqual(rateLimitsFromEnv({
    TOSILAB_HOLD_MAX_ATTEMPTS: "6",
    TOSILAB_HOLD_WINDOW_SECONDS: "300",
    TOSILAB_ACTIVE_HOLDS_PER_ORIGIN: "3",
    TOSILAB_ADMIN_MAX_FAILURES: "7",
    TOSILAB_ADMIN_WINDOW_SECONDS: "1200"
  }), {
    holdAttempts: 6,
    holdWindowMs: 300000,
    activeHolds: 3,
    adminFailures: 7,
    adminWindowMs: 1200000
  });
  assert.deepEqual(rateLimitsFromEnv({ TOSILAB_HOLD_MAX_ATTEMPTS: "-1" }), {
    holdAttempts: 4,
    holdWindowMs: 600000,
    activeHolds: 2,
    adminFailures: 5,
    adminWindowMs: 900000
  });
  const cloudflareConfig = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
  assert.deepEqual(cloudflareConfig.secrets.required, ["TOSILAB_AGENDA_KEY", "TOSILAB_RATE_LIMIT_HMAC_KEY"]);
});

test("undoing a booking frees the slot, leaves history trace, excludes it from cancellations/stats, and blocks when ledger exists", async () => {
  const { db, call, statistics } = statisticsFixture();
  const targetDay = "2026-12-11";
  const pending = await call("admin", { action: "createBooking", day: targetDay, time: "09:00", service: "cuerpo-completo", status: "pending", client_name: "Error Pendiente" }, true);
  assert.equal(pending.status, 201);
  const confirmed = await call("admin", { action: "createBooking", day: targetDay, time: "10:00", service: "cuerpo-completo", status: "confirmed", client_name: "Error Confirmado" }, true);
  assert.equal(confirmed.status, 201);
  const realCancel = await call("admin", { action: "createBooking", day: targetDay, time: "11:00", service: "cuerpo-completo", status: "confirmed", client_name: "Cancelacion Real" }, true);
  assert.equal(realCancel.status, 201);
  const paid = await call("admin", { action: "createBooking", day: targetDay, time: "12:00", service: "cuerpo-completo", status: "confirmed", client_name: "Con Pago" }, true);
  assert.equal(paid.status, 201);

  assert.equal((await call("admin/finance", { action: "record", id: "fa000000-0000-4000-8000-000000000099",
    day: "2026-12-07", kind: "deposit", amount_minor: 10000, method: "cash", booking_id: paid.id }, true)).status, 201);
  const blockedUndo = await call("admin", { action: "undo", day: targetDay, id: paid.id }, true);
  assert.equal(blockedUndo.status, 409);
  assert.equal(blockedUndo.error, "undo_has_financial_activity");
  assert.equal(db.prepare("SELECT status FROM appointments WHERE id = ?").get(paid.id).status, "confirmed");

  assert.equal((await call("admin", { action: "undo", day: targetDay, id: pending.id }, true)).status, 200);
  assert.equal((await call("admin", { action: "undo", day: targetDay, id: confirmed.id }, true)).status, 200);
  assert.equal((await call("admin", { action: "cancel", day: targetDay, id: realCancel.id }, true)).status, 200);

  // Freed slots can be booked again immediately.
  assert.equal((await call("admin", { action: "createBooking", day: targetDay, time: "10:00", service: "cuerpo-completo", status: "confirmed", client_name: "Reuso" }, true)).status, 201);

  // History preserves the undone rows and filters them cleanly.
  const undoneHistory = await call("admin/history?status=undone", null, true);
  assert.equal(undoneHistory.status, 200);
  assert.deepEqual(undoneHistory.rows.map(row => row.id).sort(), [pending.id, confirmed.id].sort());

  // Statistics exclude undone bookings completely and count only the real cancellation.
  const stats = await statistics("period=custom&from=2026-12-01&to=2026-12-31");
  assert.equal(stats.counts.cancelled, 1);
  assert.equal(stats.quality.excluded.undone, 2);
});

test("history-undone-v16 migration preserves existing history rows when upgrading legacy CHECK constraint", () => {
  const db = new DatabaseSync(":memory:");
  let now = Date.UTC(2026, 11, 20, 12);
  createAgenda(db, "Bearer secret-key", { now: () => now });
  // Simulate a pre-v16 database with existing history rows and old CHECK constraint.
  db.exec(`
    CREATE TABLE appointment_history_old (
      id TEXT PRIMARY KEY, day TEXT NOT NULL, time TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('completed', 'cancelled', 'no_show', 'expired')),
      expires INTEGER, origin_key TEXT, record_type TEXT NOT NULL CHECK (record_type IN ('booking', 'block')),
      created_at INTEGER, updated_at INTEGER, service_id TEXT, service_name_snapshot TEXT,
      service_price_snapshot INTEGER, service_price_mode_snapshot TEXT, service_duration_snapshot INTEGER,
      start_at_ms INTEGER, end_at_ms INTEGER, prep_minutes_snapshot INTEGER NOT NULL DEFAULT 0,
      client_name TEXT, google_calendar_event_id TEXT DEFAULT NULL, client_id TEXT REFERENCES agenda_clients(id)
    );
    INSERT INTO appointment_history_old (id, day, time, status, record_type, updated_at, client_name, google_calendar_event_id)
      VALUES ('existing-session-1', '2026-12-18', '10:00', 'completed', 'booking', ${now - 86400000}, 'Sesion Preso 1', 'ev-1'),
             ('existing-session-2', '2026-12-19', '11:00', 'completed', 'booking', ${now - 43200000}, 'Sesion Preso 2', 'ev-2');
    DROP VIEW appointment_history_visible;
    DROP TABLE appointment_history;
    ALTER TABLE appointment_history_old RENAME TO appointment_history;
    DELETE FROM schema_migrations WHERE version IN ('history-undone-v16', 'history-deleted-v18');
  `);
  createAgenda(db, "Bearer secret-key", { now: () => now });
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM schema_migrations WHERE version = 'history-undone-v16'").get().count, 1);
  const preserved = db.prepare("SELECT id, status, client_name, google_calendar_event_id FROM appointment_history ORDER BY id").all();
  assert.equal(preserved.length, 2);
  assert.equal(preserved[0].id, "existing-session-1");
  assert.equal(preserved[1].id, "existing-session-2");
  // Now inserting 'undone' succeeds and integrity_check passes.
  db.prepare("INSERT INTO appointment_history (id, day, time, status, record_type) VALUES ('u-1', '2026-12-20', '12:00', 'undone', 'booking')").run();
  assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
});

const mondayAt = time => Date.parse("2026-12-21T" + time + ":00-03:00");
const mondayBooking = { action: "createBooking", day: "2026-12-21", service: "cuerpo-completo", status: "confirmed", client_name: "Persona ficticia" };

test("admin can book a session in progress as confirmed, but not as pending, completed or already finished", async () => {
  const call = client(new DatabaseSync(":memory:"), { now: () => mondayAt("14:10") });
  const current = { ...mondayBooking, time: "14:00" };
  assert.equal((await call("admin", { ...current, status: "pending" }, true)).error, "booking_time");
  assert.equal((await call("admin", { ...current, action: "logSession" }, true)).error, "booking_time");
  assert.equal((await call("admin", { ...current, time: "13:10" }, true)).error, "booking_time");
  assert.equal((await call("admin", current)).status, 401);
  assert.equal((await call("hold", { day: current.day, time: "14:00", service: current.service })).error, "unavailable");
  const saved = await call("admin", current, true);
  assert.equal(saved.status, 201);
  assert.equal((await call("admin", { ...current, time: "13:55" }, true)).error, "unavailable");
  assert.equal((await call("admin", { action: "rescheduleBooking", id: saved.id, day: current.day, previous_time: "14:00",
    to_day: current.day, to_time: "13:50" }, true)).status, 200);
});

test("admin needs an explicit confirmation outside business hours while the public flow never offers them", async () => {
  let now = mondayAt("18:00");
  const call = client(new DatabaseSync(":memory:"), { now: () => now });
  const late = { ...mondayBooking, time: "19:00" };
  assert.equal((await call("admin", late, true)).error, "outside_hours");
  assert.equal((await call("admin", { ...late, outside_hours: "true" }, true)).error, "outside_hours");
  const saved = await call("admin", { ...late, outside_hours: true }, true);
  assert.equal(saved.status, 201);
  assert.equal((await call("admin", { ...late, time: "19:30", outside_hours: true }, true)).error, "unavailable");
  assert.equal((await call("admin", { ...late, time: "23:30", outside_hours: true }, true)).error, "unavailable");
  assert.equal((await call("hold", { day: late.day, time: "20:00", service: late.service, outside_hours: true })).error, "unavailable");
  assert.deepEqual((await call("availability?day=" + late.day)).available, []);
  const move = { action: "rescheduleBooking", id: saved.id, day: late.day, previous_time: "19:00", to_day: late.day, to_time: "20:00" };
  assert.equal((await call("admin", move, true)).error, "outside_hours");
  assert.equal((await call("admin", { ...move, outside_hours: true }, true)).status, 200);
  // Domingo cerrado y sesión ya realizada fuera de hora.
  assert.equal((await call("admin", { ...late, day: "2026-12-27", time: "10:00" }, true)).error, "outside_hours");
  assert.equal((await call("admin", { ...late, day: "2026-12-27", time: "10:00", outside_hours: true }, true)).status, 201);
  now = mondayAt("23:00");
  const logged = { ...late, action: "logSession", time: "17:00" };
  assert.equal((await call("admin", logged, true)).error, "outside_hours");
  assert.equal((await call("admin", { ...logged, outside_hours: true }, true)).status, 201);
});

test("admin can correct a completed session, keeping its price, payments and a trace of the change", async () => {
  const db = new DatabaseSync(":memory:");
  const call = client(db, { now: () => Date.parse("2026-12-22T14:00:00-03:00") });
  const log = (time, day = "2026-12-22") => call("admin", { ...mondayBooking, action: "logSession", day, time }, true);
  const wrong = await log("09:00");
  await log("11:00");
  assert.equal(wrong.status, 201);
  assert.equal((await call("admin/finance", { action: "record", kind: "payment", id: "00000000-0000-4000-8000-000000000033",
    day: "2026-12-22", booking_id: wrong.id, amount_minor: 4500000, method: "cash" }, true)).status, 201);
  const read = () => db.prepare("SELECT * FROM appointment_history WHERE id = ?").get(wrong.id);
  const before = read(), payment = db.prepare("SELECT * FROM agenda_finance_movements").all();
  const fix = { action: "correctSession", id: wrong.id, day: "2026-12-22", previous_time: "09:00",
    expected_updated_at: before.updated_at, to_day: "2026-12-21", to_time: "19:00" };
  assert.equal((await call("admin", fix)).status, 401);
  assert.equal((await call("admin", fix, true)).error, "outside_hours");
  assert.equal((await call("admin", { ...fix, expected_updated_at: 1 }, true)).error, "booking_stale");
  assert.equal((await call("admin", { ...fix, to_day: "2026-12-22", to_time: "13:30" }, true)).error, "booking_time");
  assert.equal((await call("admin", { ...fix, to_day: "2026-12-22", to_time: "11:30" }, true)).error, "unavailable");
  assert.equal((await call("admin", { ...fix, to_time: "19:03" }, true)).status, 400);
  assert.deepEqual(read(), before);
  assert.equal((await call("admin", { ...fix, outside_hours: true }, true)).status, 200);
  const after = read();
  assert.deepEqual([after.day, after.time, after.start_at_ms, after.end_at_ms],
    ["2026-12-21", "19:00", mondayAt("19:00"), mondayAt("20:00")]);
  assert.deepEqual([after.status, after.service_price_snapshot, after.client_name, after.created_at],
    [before.status, before.service_price_snapshot, before.client_name, before.created_at]);
  assert.deepEqual(db.prepare("SELECT * FROM agenda_finance_movements").all(), payment);
  const { changes } = await call("admin?day=2026-12-21&booking_edits=" + wrong.id, null, true);
  assert.deepEqual([changes.length, changes[0].previous_day, changes[0].previous_time, changes[0].next_day, changes[0].next_time],
    [1, "2026-12-22", "09:00", "2026-12-21", "19:00"]);
  const completed = async date => (await call("admin?week=2026-12-21", null, true)).days.find(item => item.day === date).summary.completed;
  assert.deepEqual([await completed("2026-12-21"), await completed("2026-12-22")], [1, 1]);
  assert.equal((await call("admin", { ...fix, outside_hours: true }, true)).error, "session_not_editable");
  const active = await call("admin", { ...mondayBooking, day: "2026-12-23", time: "10:00" }, true);
  assert.equal((await call("admin", { ...fix, id: active.id, day: "2026-12-23", previous_time: "10:00", expected_updated_at: undefined }, true)).error, "session_not_editable");
});

test("admin hides a past session from every reading without losing its row, unless it has payments", async () => {
  const db = new DatabaseSync(":memory:");
  const call = client(db, { now: () => Date.parse("2026-12-22T14:00:00-03:00") });
  const log = async time => (await call("admin", { ...mondayBooking, action: "logSession", day: "2026-12-22", time }, true)).id;
  const wrong = await log("09:00"), paid = await log("11:00");
  const person = await call("admin/clients", { action: "create", first_name: "Persona", last_name: "Ficticia", communication_consent: false }, true);
  assert.equal(person.status, 201);
  db.prepare("UPDATE appointment_history SET client_id = ?").run(person.client.id);
  assert.equal((await call("admin/finance", { action: "record", kind: "payment", id: "00000000-0000-4000-8000-000000000034",
    day: "2026-12-22", booking_id: paid, amount_minor: 4500000, method: "cash" }, true)).status, 201);
  const read = id => db.prepare("SELECT * FROM appointment_history WHERE id = ?").get(id);
  const before = read(wrong);
  const remove = { action: "deleteHistory", id: wrong, day: "2026-12-22", expected_updated_at: before.updated_at };
  assert.equal((await call("admin", remove)).status, 401);
  assert.equal((await call("admin", { ...remove, expected_updated_at: 1 }, true)).error, "booking_stale");
  assert.equal((await call("admin", { ...remove, day: "2026-12-21" }, true)).error, "history_not_found");
  assert.equal((await call("admin", { ...remove, id: paid, expected_updated_at: read(paid).updated_at }, true)).error, "history_has_financial_activity");
  const active = await call("admin", { ...mondayBooking, day: "2026-12-23", time: "10:00" }, true);
  assert.equal((await call("admin", { ...remove, id: active.id, day: "2026-12-23" }, true)).error, "history_not_found");
  assert.deepEqual([read(wrong).deleted_at, read(paid).deleted_at], [null, null]);

  assert.equal((await call("admin", remove, true)).changed, true);
  assert.equal((await call("admin", remove, true)).changed, false);
  const { deleted_at: deletedAt, ...kept } = read(wrong), { deleted_at: none, ...original } = before;
  assert.equal(none, null);
  assert.ok(deletedAt > 0);
  assert.deepEqual(kept, original);
  const history = await call("admin/history", null, true);
  assert.deepEqual(history.rows.map(row => row.id).sort(), [paid, active.id].sort());
  const week = await call("admin?week=2026-12-21", null, true);
  assert.equal(week.days.find(item => item.day === "2026-12-22").summary.completed, 1);
  for (const route of ["admin/clients?id=" + person.client.id, "admin/statistics?period=custom&from=2026-12-22&to=2026-12-22",
    "admin/finance?from=2026-12-22&to=2026-12-22"]) {
    const result = await call(route, null, true);
    assert.equal(result.status, 200, route);
    assert.doesNotMatch(JSON.stringify(result), new RegExp(wrong), route);
  }
  const { report } = await call("admin/finance?from=2026-12-22&to=2026-12-22", null, true);
  if (report?.sessions !== undefined) assert.equal(report.sessions, 1);
  assert.equal((await call("admin/finance", { action: "record", kind: "payment", id: "00000000-0000-4000-8000-000000000035",
    day: "2026-12-22", booking_id: wrong, amount_minor: 100000, method: "cash" }, true)).error, "finance_target_not_found");
  assert.equal((await call("admin", { action: "correctSession", id: wrong, day: "2026-12-22", previous_time: "09:00",
    to_day: "2026-12-22", to_time: "10:00" }, true)).error, "session_not_editable");
  // El horario queda libre para cargar la sesión correcta.
  assert.ok(await log("09:00"));
});

function correctionFixture() {
  const fixture = financeFixture();
  let sequence = 0;
  const operation = () => `00000000-0000-4000-9000-${String(++sequence).padStart(12, "0")}`;
  const send = (body, auth = true) => fixture.call("admin/finance", body, auth);
  return { ...fixture, send,
    edit: (move, changes = {}) => ({ action: "movement_edit", id: operation(), movement_id: move.id, revision: 0, day: move.day,
      amount_minor: move.amount_minor, ...(move.method ? { method: move.method } : {}), ...changes }),
    remove: (move, revision = 0) => ({ action: "movement_delete", id: operation(), movement_id: move.id, revision }),
    balance: async id => (await fixture.call("admin/finance?booking=" + id, null, true)).account?.remaining_minor ?? null };
}

test("payments can be edited within the balance, keeping every previous value", async () => {
  const { add, next, submit, send, edit, balance, call, db } = correctionFixture();
  add({ id: "edited", service_price_snapshot: 45000 });
  const payment = next("payment", { booking_id: "edited", amount_minor: 4500000, method: "cash" });
  assert.equal((await submit(payment)).status, 201);
  const change = edit(payment, { amount_minor: 4000000, method: "transfer", reference: "corregido" });
  assert.equal((await send(change, false)).status, 401);
  assert.equal((await send({ ...change, amount_minor: 4500001 })).error, "finance_balance_conflict");
  assert.equal((await send({ ...change, amount_minor: 0 })).status, 400);
  assert.equal((await send({ ...change, day: "2099-01-01" })).status, 400);
  assert.equal((await send({ ...change, method: undefined })).status, 400);
  assert.equal((await send({ ...change, kind: "deposit" })).status, 400);
  const saved = await send(change);
  assert.equal(saved.status, 200);
  assert.deepEqual([saved.movement.kind, saved.movement.amount_minor, saved.movement.method, saved.movement.reference, saved.movement.revision],
    ["partial_payment", 4000000, "transfer", "corregido", 1]);
  assert.equal(await balance("edited"), 500000);
  assert.equal((await send(change)).movement.revision, 1);
  assert.equal((await send({ ...change, amount_minor: 1 })).status, 409);
  assert.equal((await send(edit(payment))).error, "finance_movement_stale");
  assert.equal((await call("admin/finance", null, true)).totals.cash_minor, 4000000);
  const { changes } = await call("admin/finance?changes=1", null, true);
  assert.equal((await call("admin/finance?changes=1")).status, 401);
  assert.equal(changes.length, 1);
  assert.deepEqual([changes[0].previous.amount_minor, changes[0].previous.method, changes[0].next.amount_minor], [4500000, "cash", 4000000]);
  const refund = next("refund", { parent_id: payment.id, amount_minor: 1000000, method: "cash" });
  assert.equal((await submit(refund)).status, 201);
  assert.equal((await send(edit(payment, { revision: 1, amount_minor: 999999 }))).error, "finance_balance_conflict");
  assert.equal((await send(edit(refund, { amount_minor: 4000001 }))).error, "finance_balance_conflict");
  assert.equal((await send(edit(refund, { day: "2026-01-01" }))).error, "finance_date_conflict");
  assert.equal((await send(edit(refund, { amount_minor: 500000 }))).status, 200);
  assert.equal(await balance("edited"), 1000000);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("deleting payments restores the booking and never lets a late retry recreate them", async () => {
  const { add, next, submit, send, remove, balance, call, db } = correctionFixture();
  add({ id: "deleted", service_price_snapshot: 45000 });
  const payment = next("payment", { booking_id: "deleted", amount_minor: 4500000, method: "cash" });
  await submit(payment);
  const refund = next("refund", { parent_id: payment.id, amount_minor: 4500000, method: "cash" });
  await submit(refund);
  assert.equal((await send(remove(payment))).error, "finance_has_children");
  const again = next("balance_payment", { booking_id: "deleted", amount_minor: 4500000, method: "cash" });
  assert.equal((await submit(again)).status, 201);
  assert.equal((await send(remove(refund))).error, "finance_balance_conflict");
  assert.equal((await send(remove(again))).status, 200);
  assert.equal((await send(remove(refund))).status, 200);
  assert.equal(await balance("deleted"), 0);
  const removal = remove(payment);
  const gone = await send(removal);
  assert.deepEqual([gone.status, gone.deleted, gone.account], [200, true, null]);
  assert.equal((await send(removal)).status, 200);
  assert.equal((await submit(payment)).status, 409);
  assert.equal((await send(remove(payment))).status, 404);
  assert.equal((await call("admin/finance", null, true)).totals.cash_minor, 0);
  const stored = JSON.parse(db.prepare("SELECT previous FROM agenda_finance_revisions WHERE movement_id = ?").get(payment.id).previous);
  assert.equal(stored.amount_minor, 4500000);
  assert.equal(stored.account.amount_minor, 4500000);
  assert.equal((await submit(next("payment", { booking_id: "deleted", amount_minor: 4500000, method: "transfer" }))).status, 201);
});

test("agreed amounts, expenses and voucher movements keep their own limits when corrected", async () => {
  const { add, next, submit, send, edit, remove, balance, call, db } = correctionFixture();
  add({ id: "charged", service_price_snapshot: null, service_price_mode_snapshot: "quote" });
  const charge = next("charge", { booking_id: "charged", amount_minor: 3000000 });
  assert.equal((await submit(charge)).status, 201);
  const deposit = next("deposit", { booking_id: "charged", amount_minor: 1000000, method: "cash" });
  await submit(deposit);
  assert.equal((await send(edit(charge, { amount_minor: 999999 }))).error, "finance_balance_conflict");
  assert.equal((await send(edit(charge, { amount_minor: 2500000 }))).status, 200);
  assert.equal(await balance("charged"), 1500000);
  assert.equal((await send(remove(charge, 1))).error, "finance_has_children");
  assert.equal((await send(remove(deposit))).status, 200);
  assert.equal((await send(remove(charge, 1))).status, 200);
  assert.equal(await balance("charged"), null);

  const expense = next("expense", { category: "supplies", expense_class: "variable", amount_minor: 10000 });
  await submit(expense);
  const paid = next("expense_payment", { parent_id: expense.id, amount_minor: 6000, method: "cash" });
  await submit(paid);
  const returned = next("expense_refund", { parent_id: paid.id, amount_minor: 1000, method: "cash" });
  await submit(returned);
  assert.equal((await send(edit(expense, { amount_minor: 4999 }))).error, "finance_balance_conflict");
  assert.equal((await send(edit(expense, { amount_minor: 5000 }))).status, 200);
  assert.equal((await send(remove(returned))).error, "finance_balance_conflict");
  assert.equal((await send(edit(paid, { amount_minor: 6001 }))).error, "finance_balance_conflict");
  assert.equal((await send(remove(paid))).error, "finance_has_children");
  assert.equal((await send(remove(expense, 1))).error, "finance_has_children");
  assert.equal((await send(edit(expense, { revision: 1, amount_minor: 10000 }))).status, 200);
  for (const [move, revision] of [[returned, 0], [paid, 0], [expense, 2]]) assert.equal((await send(remove(move, revision))).status, 200);
  assert.equal((await call("admin/finance", null, true)).movements.length, 0);

  const id = suffix => `00000000-0000-4000-a000-00000000000${suffix}`;
  const { voucher } = await call("admin/vouchers", { action: "issue", id: id(1), day: charge.day, kind: "amount", face_minor: 200000,
    buyer_name: "Compra QA", beneficiary_name: "Beneficio QA" }, true);
  assert.equal((await call("admin/vouchers", { action: "payment", id: id(2), day: charge.day, voucher_id: voucher.id,
    amount_minor: 200000, method: "cash" }, true)).status, 201);
  const [sale] = (await call("admin/finance", null, true)).movements;
  assert.equal((await send(remove(sale))).error, "finance_voucher_movement");
  assert.equal((await send(edit(sale, { amount_minor: 1 }))).error, "finance_voucher_movement");
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("deleting an agreement expense allows applying the agreement again", async () => {
  const { next, send, remove, db } = correctionFixture();
  const id = suffix => `00000000-0000-4000-b000-00000000000${suffix}`;
  const day = next("other_income", {}).day;
  assert.ok((await send({ action: "agreement_create", id: id(1), name: "Alquiler QA", kind: "monthly_rental", amount_minor: 900000 })).status < 300);
  const apply = suffix => send({ action: "agreement_apply", id: id(suffix), agreement_id: id(1), revision: 1, day });
  assert.equal((await apply(2)).status, 201);
  assert.equal((await apply(3)).status, 409);
  assert.equal((await send(remove({ id: id(2) }))).status, 200);
  assert.equal((await apply(2)).status, 409);
  assert.equal((await apply(3)).status, 201);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("the corrections migration is additive, atomic and preserves existing movements", async () => {
  const { add, next, submit, db } = correctionFixture();
  add({ id: "kept", service_price_snapshot: 45000 });
  await submit(next("payment", { booking_id: "kept", amount_minor: 4500000, method: "cash" }));
  const snapshot = () => ["agenda_finance_movements", "agenda_finance_accounts"].map(table => db.prepare("SELECT * FROM " + table).all());
  const before = snapshot();
  db.exec("DROP TABLE agenda_finance_revisions; DELETE FROM schema_migrations WHERE version = 'finance-revisions-v17'");
  db.exec(`CREATE TRIGGER interrupt_v17 BEFORE INSERT ON schema_migrations WHEN NEW.version = 'finance-revisions-v17'
    BEGIN SELECT RAISE(ABORT, 'interrupted'); END`);
  assert.throws(() => createAgenda(db, key), /interrupted/);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'agenda_finance_revisions'").get().n, 0);
  assert.deepEqual(snapshot(), before);
  db.exec("DROP TRIGGER interrupt_v17");
  for (let start = 0; start < 2; start++) createAgenda(db, key);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM schema_migrations WHERE version = 'finance-revisions-v17'").get().n, 1);
  assert.deepEqual(snapshot(), before);
});
