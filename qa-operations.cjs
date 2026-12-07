const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { randomBytes } = require("node:crypto");
const { performance } = require("node:perf_hooks");
const { setTimeout: wait } = require("node:timers/promises");

const profiles = { QUICK: 900, INTENSIVE: 7200, SOAK: 28800, DAILY: 86400 };

function integer(name, fallback, min, max) {
  const raw = process.env[name] ?? String(fallback);
  assert.match(raw, /^\d+$/, name);
  const value = Number(raw);
  assert.ok(Number.isInteger(value) && value >= min && value <= max, name);
  return value;
}

async function runOperations({ base, key, day, service, dir, read, restart }) {
  assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
  const profile = process.env.TOSILAB_QA_PROFILE || "QUICK";
  assert.ok(Object.hasOwn(profiles, profile));
  const seconds = integer("TOSILAB_QA_SECONDS", profiles[profile], 0, 86400);
  const clients = integer("TOSILAB_QA_CLIENTS", 100, 2, 200);
  const concurrency = integer("TOSILAB_QA_CONCURRENCY", Math.min(clients, 10), 2, Math.min(clients, 50));
  const intervalMs = integer("TOSILAB_QA_INTERVAL_MS", 1000, 100, 60000);
  const invalidPct = integer("TOSILAB_QA_INVALID_PCT", 15, 0, 100);
  const failurePct = integer("TOSILAB_QA_FAILURE_PCT", 10, 0, 100);
  const seed = integer("TOSILAB_QA_SEED", 12012, 0, 0xffffffff);
  let prng = seed;
  const next = () => (prng = (Math.imul(prng, 1664525) + 1013904223) >>> 0) / 0x100000000;
  const start = performance.now();
  const report = path.join(dir, "operations.ndjson");
  const stopFile = path.join(dir, "STOP");
  let stopping = false, lastRestart = 0, batch = 0;
  const stop = () => { stopping = true; };
  process.on("SIGINT", stop);
  const alive = () => !stopping && !fs.existsSync(stopFile);
  const stats = { operations: 0, accepted: 0, rejected: 0, unexpected: 0, restarts: 0, recovered: 0 };
  const histogram = new Map();
  const client = index => "198.51.100." + (index % clients + 1);
  const remembered = new Map();

  async function req(route, { body, admin = false, origin = client(0), expect = [200] } = {}) {
    const since = performance.now();
    stats.operations++;
    try {
      const response = await fetch(base + "/api/agenda/" + route, {
        method: body ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(8000),
        headers: { "CF-Connecting-IP": origin, ...(admin ? { Authorization: "Bearer " + key } : {}),
          ...(body ? { "Content-Type": "application/json" } : {}) }, body: body && JSON.stringify(body)
      });
      assert.ok(expect.includes(response.status), `${route}: unexpected HTTP ${response.status}`);
      if (response.ok) stats.accepted++;
      else stats.rejected++;
      return { ...(await response.json()), status: response.status };
    } catch (error) {
      stats.unexpected++;
      throw error;
    } finally {
      const ms = Math.min(8000, Math.round(performance.now() - since));
      histogram.set(ms, (histogram.get(ms) || 0) + 1);
    }
  }

  const admin = (route, body) => req("admin" + route, { body, admin: true, expect: route === "" && body?.action === "block" ? [201] : [200] });
  const change = (id, action) => admin("", { day, id, action });
  const available = async () => (await req(`availability?day=${day}&service=${service}`)).available;
  const attempt = time => ({ day, time, service, attempt_id: randomBytes(16).toString("hex") });
  const hold = (body, origin, expect = [201]) => req("hold", { body, origin, expect });
  const relevant = row => [row.id, row.day, row.time, row.service_id, row.service_price_snapshot, row.service_duration_snapshot, row.start_at_ms, row.end_at_ms];
  const starting = read();
  for (const row of starting.appointment_history) remembered.set(row.id, [...relevant(row), row.status]);

  function inspect() {
    const state = read();
    const rows = [...state.appointments, ...state.appointment_history];
    const byId = new Map(rows.map(row => [row.id, row]));
    assert.equal(byId.size, rows.length, "duplicate booking ID");
    for (const [id, expected] of remembered) {
      assert.ok(byId.has(id), "terminal record lost");
      assert.deepEqual([...relevant(byId.get(id)), byId.get(id).status], expected, "terminal record or snapshot changed");
    }
    for (const previous of starting.appointments) {
      const current = byId.get(previous.id);
      assert.ok(current, "baseline booking or block lost");
      assert.deepEqual(relevant(current), relevant(previous), "baseline snapshot changed");
      if (previous.status === "pending" && previous.expires <= Date.now()) assert.equal(current.status, "expired");
      else assert.equal(current.status, previous.status, "unexpected transition of a baseline record");
    }
    const active = state.appointments.toSorted((a, b) => a.start_at_ms - b.start_at_ms);
    for (const [i, row] of active.entries()) {
      assert.ok(row.start_at_ms < row.end_at_ms, "invalid active interval");
      if (row.status === "pending") assert.ok(row.expires > Date.now(), "stale hold blocks availability");
      if (i) assert.ok(active[i - 1].end_at_ms + active[i - 1].prep_minutes_snapshot * 60000 <= row.start_at_ms, "active intervals overlap");
    }
    return state;
  }

  function save(status, scenario, error) {
    let current;
    try { current = inspect(); } catch (failure) { if (!error) throw failure; }
    const percentile = q => {
      let count = 0;
      for (const [ms, amount] of [...histogram].sort(([a], [b]) => a - b)) {
        count += amount;
        if (count >= Math.ceil(stats.operations * q)) return ms;
      }
      return null;
    };
    fs.appendFileSync(report, JSON.stringify({
      at: new Date().toISOString(), profile, seconds, seed, clients, concurrency, intervalMs, invalidPct, failurePct,
      status, scenario, batch, error: error?.message, ...stats,
      latencyMs: { p50: percentile(.5), p95: percentile(.95), p99: percentile(.99) }, harnessRssBytes: process.memoryUsage().rss,
      sqliteBytes: current?.bytes, active: current?.appointments.length, history: current?.appointment_history.length,
      expired: current?.appointment_history.filter(row => row.status === "expired").length,
      securityCounters: current?.securityCounters, integrity: current ? "ok" : "failed", browserJsErrors: null
    }) + "\n");
  }

  async function terminal(id, action) {
    const before = read().appointments.find(row => row.id === id);
    assert.ok(before);
    await change(id, action);
    const row = read().appointment_history.find(item => item.id === id);
    assert.ok(row);
    assert.deepEqual(relevant(row), relevant(before));
    remembered.set(id, [...relevant(row), row.status]);
  }

  let scenario = "setup";
  try {
    const sourceA = client(0), sourceB = client(1);
    const entry = (await admin("/catalog")).services.find(item => item.id === service);
    scenario = "B-full-day";
    await admin("/settings", { action: "exceptionSave", day, open_time: "09:00", close_time: "09:35", closed: false });
    assert.deepEqual(await available(), ["09:00"]);
    const full = await hold(attempt("09:00"), sourceA);
    await change(full.id, "confirm");
    assert.deepEqual(await available(), []);
    await terminal(full.id, "cancel");
    assert.deepEqual(await available(), ["09:00"]);
    const exception = (await admin("/settings")).exceptions.find(item => item.day === day);
    await admin("/settings", { action: "exceptionDelete", id: exception.id });
    const block = await admin("", { action: "block", day, full_day: true });
    assert.deepEqual(await available(), []);
    await terminal(block.id, "unblock");
    assert.ok((await available()).includes("09:00"));
    save("running", scenario);

    scenario = "C-E-G-catalog-schedule-restart";
    const body = attempt("09:00");
    const pending = await hold(body, sourceA);
    const reserved = await hold(attempt("10:00"), sourceB);
    await change(reserved.id, "confirm");
    const partial = await admin("", { action: "block", day, start_time: "11:00", end_time: "12:00" });
    const priorPending = read().appointments.find(row => row.id === pending.id);
    await admin("/catalog", { ...entry, action: "update", price: entry.price + 100, duration_minutes: entry.duration_minutes + 5 });
    await admin("/settings", { action: "exceptionSave", day, open_time: "10:00", close_time: "15:00", closed: false });
    await admin("/catalog", { action: "setActive", id: service, active: false });
    assert.ok(!(await req("catalog")).services.some(item => item.id === service));
    const beforeRestart = inspect();
    await restart();
    stats.restarts++;
    const afterRestart = inspect();
    assert.deepEqual(afterRestart.appointments, beforeRestart.appointments);
    assert.deepEqual(afterRestart.appointment_history, beforeRestart.appointment_history);
    assert.deepEqual(afterRestart.booking_catalog, beforeRestart.booking_catalog);
    const replay = await hold(body, sourceA, [200]);
    assert.equal(replay.id, pending.id);
    assert.equal(replay.duration_minutes, entry.duration_minutes);
    assert.deepEqual(afterRestart.appointments.find(row => row.id === pending.id), priorPending);
    stats.recovered++;
    await change(pending.id, "confirm");
    await terminal(pending.id, "complete");
    await terminal(reserved.id, "no_show");
    await terminal(partial.id, "unblock");
    const shortened = (await admin("/settings")).exceptions.find(item => item.day === day);
    await admin("/settings", { action: "exceptionDelete", id: shortened.id });
    await admin("/catalog", { ...entry, action: "update" });
    save("running", scenario);

    do {
      if (!alive()) break;
      batch++;
      scenario = next() * 100 < invalidPct ? "F-invalid" : "A-D-mixed";
      const before = inspect();
      const first = Math.floor(next() * clients);
      if (scenario === "F-invalid") {
        await req("admin/catalog", { body: { action: "setPrice", id: service, price: -1 }, origin: "203.0.113.19", expect: [401, 429] });
        await hold(attempt("25:00"), client(first), [400]);
        assert.deepEqual(inspect().appointments, before.appointments);
        assert.deepEqual(inspect().booking_catalog, before.booking_catalog);
      } else {
        const requests = Array.from({ length: concurrency }, (_, i) => ({ input: attempt("12:00"), origin: client(first + i) }));
        const replies = await Promise.allSettled(requests.map(item => hold(item.input, item.origin, [201, 409, 429])));
        const failure = replies.find(result => result.status === "rejected");
        if (failure) throw failure.reason;
        const winners = replies.flatMap((result, i) => result.value.status === 201 ? [{ ...requests[i], ...result.value }] : []);
        assert.ok(winners.length <= 1, "overlap race created multiple winners");
        if (winners.length === 1) {
          const winner = winners[0];
          assert.ok(!(await available()).includes("12:00"));
          if (next() * 100 < failurePct) {
            const replayed = await hold(winner.input, winner.origin, [200]);
            assert.equal(replayed.id, winner.id);
            stats.recovered++;
            if (performance.now() - lastRestart > 60000 && seconds > 0) {
              const checkpoint = inspect();
              await restart();
              stats.restarts++;
              lastRestart = performance.now();
              assert.deepEqual(inspect().appointments, checkpoint.appointments);
            }
          }
          await change(winner.id, "confirm");
          await terminal(winner.id, ["complete", "cancel", "no_show"][Math.floor(next() * 3)]);
          assert.ok((await available()).includes("12:00"));
        }
        await admin(`/history?from=${day}&to=${day}`);
      }
      save("running", scenario);
      if (seconds > 0 && alive() && performance.now() - start < seconds * 1000) await wait(intervalMs);
    } while (alive() && seconds > 0 && performance.now() - start < seconds * 1000);
    save(alive() ? "passed" : "stopped", scenario);
    console.log("QA operations:", JSON.stringify(stats), report);
  } catch (error) {
    save("failed", scenario, error);
    throw error;
  } finally { process.off("SIGINT", stop); }
}

module.exports = { runOperations };
