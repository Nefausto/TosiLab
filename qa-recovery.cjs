const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");

async function auditRecovery({ api, read, day, service, inquiry, expireFixture }) {
  const original = read();
  const source = "192.0.2.212";
  const make = time => ({ day, service, time, attempt_id: randomBytes(16).toString("hex") });
  const initial = make("09:00");
  const hold = (payload, status, origin = source) => api("hold", { payload, status, origin });
  const admin = (route, payload, status = 200) => api("admin" + route, { admin: true, payload, status });
  const change = (id, action) => admin("", { day, id, action });
  const stored = id => read().appointments.find(row => row.id === id);
  const evidence = await hold(initial, 201);
  const before = stored(evidence.id);
  assert.equal((await hold(initial, 200)).id, evidence.id);
  await hold(initial, 409, "192.0.2.213");
  await hold({ ...initial, attempt_id: evidence.id }, 400);
  await hold({ ...initial, attempt_id: evidence.id.slice(0, 32) }, 409);
  await hold({ ...initial, time: "09:15" }, 409);
  await hold({ ...initial, service: inquiry }, 409);
  await hold({ ...initial, attempt_id: "invalid" }, 400);
  assert.deepEqual(stored(evidence.id), before);

  const entry = (await admin("/catalog")).services.find(item => item.id === service);
  const { price, duration_minutes } = entry;
  await admin("/catalog", { ...entry, action: "update", price: price + 100, duration_minutes: duration_minutes + 5 });
  const replay = await hold(initial, 200);
  assert.equal(replay.id, evidence.id);
  assert.equal(replay.duration_minutes, duration_minutes);
  assert.equal(replay.end_time, evidence.end_time);
  assert.deepEqual(stored(evidence.id), before);
  await change(evidence.id, "cancel");
  await hold(initial, 409);
  const archived = read().appointment_history.find(row => row.id === evidence.id);
  assert.deepEqual([archived.status, archived.service_price_snapshot, archived.service_duration_snapshot], ["cancelled", price, duration_minutes]);

  for (const time of ["10:00", "11:00", "12:00"]) {
    const request = make(time);
    const inserted = await hold(request, 201);
    if (time !== "12:00") {
      await change(inserted.id, "cancel");
      continue;
    }
    const denied = await hold(make("13:00"), 429);
    assert.equal(denied.error, "rate_limited");
    assert.equal((await hold(request, 200)).id, inserted.id);
    assert.equal((await hold(make("13:00"), 429)).error, "rate_limited");
    await change(inserted.id, "cancel");
  }
  await admin("/catalog", { ...entry, action: "update" });
  const expiry = make("14:00"), expiryOrigin = "192.0.2.214";
  const expiring = await hold(expiry, 201, expiryOrigin);
  await expireFixture(expiring.id);
  await hold(expiry, 409, expiryOrigin);
  const current = read();
  assert.deepEqual(current.appointments, original.appointments);
  assert.deepEqual(current.booking_catalog, original.booking_catalog);
  assert.equal(current.appointment_history.length, original.appointment_history.length + 5);
  assert.deepEqual(current.appointment_history.find(row => row.id === evidence.id), archived);
  const expired = current.appointment_history.find(row => row.id === expiring.id);
  assert.deepEqual([expired.status, expired.service_price_snapshot, expired.service_duration_snapshot], ["expired", price, duration_minutes]);
  console.log("PASS: real recovery, origin binding, mismatched, cancelled and expired attempts, snapshots and rate limits.");
}

module.exports = { auditRecovery };
