const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const limits = { wallMs: 120000, diskBytes: 64 * 1024 ** 2, freeBytes: 256 * 1024 ** 2,
  stateBytes: 128 * 1024 ** 2,
  runnerRss: 512 * 1024 ** 2, requestMs: 6000, slowMs: 1200, slowBatches: 3, rounds: 12, seeded: 4800 };
const shift = (day, days) => new Date(Date.parse(day + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);
const roundMs = n => Math.round(n * 10) / 10;
const ranked = values => [...values].sort((a, b) => a - b);
function timings(values) {
  if (!values.length) return null;
  const data = ranked(values);
  return { n: data.length, p50_ms: roundMs(data[Math.ceil(data.length * .5) - 1]),
    p95_ms: roundMs(data[Math.ceil(data.length * .95) - 1]),
    p99_ms: roundMs(data[Math.ceil(data.length * .99) - 1]), max_ms: roundMs(data.at(-1)) };
}

async function runCommercial({ base, key, today, day, service, dir, bytes, stateBytes, editOffline, auditOffline, restart }) {
  const url = new URL(base);
  assert.equal(url.protocol, "http:");
  assert.equal(url.hostname, "127.0.0.1", "local QA must not target an external host");
  const started = performance.now();
  const cpuStart = process.cpuUsage();
  const resultPath = path.join(dir, "commercial-results.json");
  const measurement = { baseline: [], mixed: [], afterRestart: [] };
  const allDurations = [];
  const operations = {};
  const responses = {};
  const rows = [];
  const financeOps = new Map();
  let sequence = 0, peakDisk = 0, peakState = 0, peakRss = 0, slow = 0;
  let restarts = 0, beforeCash, expectedCashIncrease = 0, interrupted = false, droppedReply = false, integrity;
  const id = () => "c0110000-0000-4000-8000-" + String(++sequence).padStart(12, "0");

  function checkBudget() {
    const space = fs.statfsSync(dir);
    peakDisk = Math.max(peakDisk, bytes());
    peakState = Math.max(peakState, stateBytes());
    peakRss = Math.max(peakRss, process.memoryUsage.rss());
    assert.ok(performance.now() - started < limits.wallMs, "time limit");
    assert.ok(peakDisk <= limits.diskBytes, "isolated SQLite size limit");
    assert.ok(peakState <= limits.stateBytes, "isolated runtime state and trace size limit");
    assert.ok(space.bavail * space.bsize >= limits.freeBytes, "insufficient free disk");
    assert.ok(peakRss <= limits.runnerRss, "QA runner RSS limit");
  }

  async function request(group, route, { data, admin = true, origin = "192.0.2.180", expected = [200], drop = false, batch = null } = {}) {
    assert.ok(performance.now() - started < limits.wallMs, "time limit before request");
    const tick = performance.now();
    const response = await fetch(base + "/api/agenda/" + route, {
      method: data ? "POST" : "GET",
      headers: { "CF-Connecting-IP": origin, ...(admin ? { Authorization: "Bearer " + key } : {}),
        ...(data ? { "Content-Type": "application/json" } : {}) },
      body: data ? JSON.stringify(data) : undefined,
      signal: AbortSignal.timeout(limits.requestMs), redirect: "error"
    });
    const elapsed = performance.now() - tick;
    allDurations.push(elapsed);
    if (batch) measurement[batch].push(elapsed);
    operations[group] = (operations[group] ?? 0) + 1;
    responses[response.status] = (responses[response.status] ?? 0) + 1;
    assert.ok(expected.includes(response.status), group + " unexpected status " + response.status);
    assert.equal(response.headers.get("cache-control"), "no-store", group + " including error responses");
    if (drop) { await response.body.cancel(); return { status: response.status }; }
    return { status: response.status, ...await response.json() };
  }

  async function stats(batch) {
    const from = shift(today, -125);
    const value = await request("statistics", "admin/statistics?period=custom&from=" + from + "&to=" + today, { batch });
    assert.equal(typeof value.counts?.completed, "number");
    if (batch && batch !== "baseline") assert.ok(value.counts.completed >= limits.seeded, "analytics must read the seeded records");
    return value;
  }
  const finance = (data, expected = [201], drop = false) => request("finance", "admin/finance", { data, expected, drop });
  const vouchers = (data, expected = [201]) => request("vouchers", "admin/vouchers", { data, expected });
  function plan(day, time, clientId = null) {
    return request("manual_booking", "admin", { expected: [201], data: { action: "createBooking", day, time,
      service, status: "confirmed", client_name: "Reserva ficticia", ...(clientId ? { client_id: clientId } : {}) } });
  }
  const writeOp = (action, values) => ({ action, id: id(), day: today, ...values });
  const paid = (bookingId, amount) => writeOp("record", { kind: "payment", booking_id: bookingId, amount_minor: amount, method: "cash" });
  function verifiedWrite(value) { financeOps.set(value.id, value.amount_minor); }
  function seed(db) {
    const q = db.prepare(`INSERT INTO appointment_history
      (id, day, time, status, record_type, created_at, updated_at, service_id, service_name_snapshot,
       service_price_snapshot, service_price_mode_snapshot, service_duration_snapshot, start_at_ms, end_at_ms, prep_minutes_snapshot)
      VALUES (?, ?, ?, 'completed', 'booking', ?, ?, ?, 'Servicio sintetico de carga', 15000, 'fixed', 5, ?, ?, 0)`);
    db.exec("BEGIN");
    try {
      for (let i = 0; i < limits.seeded; i++) {
        if (i % 250 === 0) checkBudget();
        const workday = shift(today, -120 + Math.floor(i / 120));
        const minute = (i % 120) * 5;
        const time = String(Math.floor(minute / 60)).padStart(2, "0") + ":" + String(minute % 60).padStart(2, "0");
        const start = Date.parse(workday + "T" + time + ":00-03:00");
        q.run("qa-commercial-volume-" + i, workday, time, start - 86400000, start + 300000,
          "qa-commercial-service", start, start + 300000);
      }
      db.exec("COMMIT");
    } catch (error) { db.exec("ROLLBACK"); throw error; }
  }
  function writeSummary(state, error) {
    fs.writeFileSync(resultPath, JSON.stringify({ state, elapsed_ms: roundMs(performance.now() - started),
      limits, seeded_sessions: limits.seeded, completed_rounds: rows.length, operations, responses, restarts,
      expected_cash_increase_minor: expectedCashIncrease, interrupted, droppedReply, integrity,
      stats: Object.fromEntries(Object.entries(measurement).map(([name, values]) => [name, timings(values)])),
      requests: timings(allDurations), isolation: "Wrangler loopback, generated fixture data",
      peak_sqlite_bytes: peakDisk, peak_runtime_state_bytes: peakState,
      peak_qa_runner_rss_bytes: peakRss, runner_cpu_us: process.cpuUsage(cpuStart),
      ...(error ? { error: error.message } : {}) }, null, 2) + "\n");
  }

  try {
    checkBudget();
    await stats(null);
    for (let i = 0; i < 6; i++) await stats("baseline");
    beforeCash = (await request("finance_report", "admin/finance?from=" + today + "&to=" + today)).totals.cash_minor;
    await editOffline(seed);
    restarts++;
    const fixture = (await request("catalog", "catalog", { admin: false })).services.find(row => row.id === service);
    assert.ok(fixture?.price > 0);
    const amount = fixture.price * 100;
    let contenderDay = shift(day, 7);
    for (let index = 0; index < limits.rounds; index++) {
      checkBudget();
      if (index && index % 3 === 0) contenderDay = shift(contenderDay, 1);
      if (new Date(contenderDay + "T00:00:00Z").getUTCDay() === 0) contenderDay = shift(contenderDay, 1);
      const hour = (index % 3) * 2 + 9;
      const time = (h, m) => String(h).padStart(2, "0") + ":" + m;
      const person = (await request("client_create", "admin/clients", { expected: [201],
        data: { action: "create", first_name: "Cliente ficticio", last_name: "Carga " + index, communication_consent: false } })).client;
      const payload = { day: contenderDay, time: time(hour, "00"), service };
      const [holds, revisions] = await Promise.all([
        Promise.all(Array.from({ length: 6 }, (_, i) => request("hold", "hold", { admin: false,
          origin: "192.0.2." + (40 + index * 6 + i), expected: [201, 409], data: payload }))),
        Promise.all([1, 2].map(n => request("client_revision", "admin/clients", { expected: [200, 409],
          data: { action: "update", id: person.id, revision: 1, first_name: "Cliente ficticio",
            last_name: "Carga revisada " + n, communication_consent: false } }))),
        ...Array.from({ length: 3 }, () => stats("mixed"))
      ]);
      assert.deepEqual(holds.map(row => row.status).sort(), [201, 409, 409, 409, 409, 409]);
      assert.deepEqual(revisions.map(row => row.status).sort(), [200, 409]);
      const holding = holds.find(row => row.status === 201);
      assert.equal((await request("availability", `availability?day=${contenderDay}&service=${service}`, { admin: false }))
        .available.includes(payload.time), false);
      await request("confirm", "admin", { data: { action: "confirm", day: contenderDay, id: holding.id, client_id: person.id } });
      const bookingB = await plan(contenderDay, time(hour, "35"), person.id);
      // Place the third booking on a separate date so the test races never introduce incompatible intervals.
      let voucherDay = shift(contenderDay, 7);
      if (new Date(voucherDay + "T00:00:00Z").getUTCDay() === 0) voucherDay = shift(voucherDay, 1);
      const bookingC = await plan(voucherDay, time(hour, "00"), person.id);
      const contenders = [paid(holding.id, amount), paid(holding.id, amount)];
      const paymentRace = await Promise.all(contenders.map(op => finance(op, [201, 409])));
      assert.deepEqual(paymentRace.map(row => row.status).sort(), [201, 409]);
      const winner = contenders[paymentRace.findIndex(row => row.status === 201)];
      verifiedWrite(winner);
      const issued = writeOp("issue", { kind: "amount", face_minor: 100000,
        buyer_name: "Compra ficticia", beneficiary_name: "Beneficiario ficticio" });
      const gift = (await vouchers(issued)).voucher;
      const sale = writeOp("payment", { voucher_id: gift.id, amount_minor: 100000, method: "cash" });
      await vouchers(sale);
      verifiedWrite(sale);
      const uses = [bookingB.id, bookingC.id].map(booking_id => writeOp("redeem", {
        voucher_id: gift.id, booking_id, amount_minor: 65000
      }));
      const usesRace = await Promise.all(uses.map(op => vouchers(op, [201, 409])));
      assert.deepEqual(usesRace.map(row => row.status).sort(), [201, 409]);
      const redeem = uses[usesRace.findIndex(row => row.status === 201)];
      verifiedWrite(redeem);
      assert.equal((await vouchers(redeem, [200])).voucher.remaining_minor, 35000);
      expectedCashIncrease += amount + 100000;
      const unusedBooking = redeem.booking_id === bookingB.id ? bookingC.id : bookingB.id;
      rows.push({ person: person.id, booked: [holding.id, bookingB.id, bookingC.id], voucher: gift.id, unusedBooking });

      if (index === 5) {
        const retained = paid(unusedBooking, amount);
        await finance(retained, [201], true);
        droppedReply = true;
        await restart();
        restarts++;
        assert.equal((await finance(retained, [200])).account.remaining_minor, 0);
        verifiedWrite(retained);
        expectedCashIncrease += amount;
        await stats("afterRestart");
      }
      const last = measurement.mixed.slice(-3);
      slow = timings(last).p95_ms > limits.slowMs ? slow + 1 : 0;
      assert.ok(slow < limits.slowBatches, "sustained statistics latency limit");
    }

    const noAccount = rows.at(-1).unusedBooking;
    const interruptedOp = paid(noAccount, amount);
    assert.equal((await request("account", "admin/finance?booking=" + noAccount)).account, null);
    await editOffline(db => db.exec(`CREATE TRIGGER qa_interrupt_payment BEFORE INSERT ON agenda_finance_movements
      WHEN NEW.id = '${interruptedOp.id}' BEGIN SELECT RAISE(ABORT, 'isolated qa interruption'); END`));
    restarts++;
    await finance(interruptedOp, [500]);
    assert.equal((await request("account", "admin/finance?booking=" + noAccount)).account, null, "interrupted payment must roll back the account too");
    await editOffline(db => db.exec("DROP TRIGGER qa_interrupt_payment"));
    restarts++;
    await finance(interruptedOp);
    verifiedWrite(interruptedOp);
    interrupted = true;
    expectedCashIncrease += amount;
    await stats("afterRestart");
    const actual = await request("finance_report", "admin/finance?from=" + today + "&to=" + today);
    assert.equal(actual.totals.cash_minor, beforeCash + expectedCashIncrease, "reconcile cash without double counting voucher redemption");
    checkBudget();
    integrity = await auditOffline(db => {
      const check = db.prepare("PRAGMA integrity_check").get().integrity_check;
      assert.equal(check, "ok");
      const orphanCount = db.prepare("PRAGMA foreign_key_check").all().length;
      assert.equal(orphanCount, 0);
      const overlap = db.prepare(`SELECT COUNT(*) AS count FROM appointments a JOIN appointments b
        ON a.id < b.id AND a.day = b.day AND a.start_at_ms < b.end_at_ms AND b.start_at_ms < a.end_at_ms`).get().count;
      assert.equal(overlap, 0);
      const movement = db.prepare("SELECT amount_minor FROM agenda_finance_movements WHERE id = ?");
      for (const [op, total] of financeOps) assert.deepEqual(movement.all(op).map(row => row.amount_minor), [total]);
      const client = db.prepare("SELECT revision FROM agenda_clients WHERE id = ?");
      const confirmed = db.prepare("SELECT status FROM appointments WHERE id = ?");
      const debit = db.prepare("SELECT SUM(amount_minor) AS total FROM agenda_finance_movements WHERE voucher_id = ? AND kind = 'voucher_redeem'");
      const count = db.prepare("SELECT COUNT(*) AS count FROM appointment_history WHERE id LIKE 'qa-commercial-volume-%'").get().count;
      assert.equal(count, limits.seeded);
      for (const row of rows) {
        assert.equal(client.get(row.person).revision, 2);
        assert.equal(debit.get(row.voucher).total, 65000);
        for (const key of row.booked) assert.equal(confirmed.get(key).status, "confirmed");
      }
      return { sqlite: check, overlaps: overlap, foreign_key_violations: orphanCount, verified_financial_operations: financeOps.size,
        unchanged_volume_rows: count };
    });
    writeSummary("passed");
  } catch (error) {
    writeSummary("failed", error);
    throw error;
  } finally { console.log("Commercial QA report:", resultPath); }
}

module.exports = { runCommercial };
