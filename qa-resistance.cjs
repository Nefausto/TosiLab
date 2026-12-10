const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { performance } = require("node:perf_hooks");
const { setTimeout: wait } = require("node:timers/promises");

async function runResistance({ base, key, day, service, dir, inspect, seconds, concurrency }) {
  assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
  const rawSeed = process.env.TOSILAB_QA_SEED ?? "12012";
  assert.match(rawSeed, /^\d{1,10}$/);
  let seed = Number(rawSeed);
  assert.ok(seed <= 0xffffffff);
  const stopFile = path.join(dir, "STOP");
  const report = path.join(dir, "resistance.json");
  const start = performance.now();
  const timeLeft = () => seconds === 0 || performance.now() - start < seconds * 1000;
  const profiles = Array.from({ length: 100 }, (_, i) => i + 1);
  for (let i = profiles.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = Math.floor(seed / 0x100000000 * (i + 1));
    [profiles[i], profiles[j]] = [profiles[j], profiles[i]];
  }
  const stats = { seed: Number(rawSeed), profiles: profiles.length, targetSeconds: seconds, concurrency,
    batches: 0, responses: {}, contention: [], expectedRejections: 0, successful: 0, operations: 0, unexpected: 0 };
  const histogram = new Map();
  let stopped = false;
  const interrupt = () => { stopped = true; };
  process.on("SIGINT", interrupt);
  const stopping = () => stopped || fs.existsSync(stopFile);

  async function call(route, { body, admin = false, source = 1, expected = [200] } = {}) {
    const since = performance.now();
    stats.operations++;
    try {
      const res = await fetch(base + "/api/agenda/" + route, {
        method: body ? "POST" : "GET",
        headers: { "CF-Connecting-IP": "192.0.2." + source,
          ...(admin ? { Authorization: "Bearer " + key } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(8000)
      });
      stats.responses[res.status] = (stats.responses[res.status] || 0) + 1;
      assert.ok(expected.includes(res.status), `${route}: unexpected HTTP ${res.status}`);
      if (res.status < 400) stats.successful++;
      else stats.expectedRejections++;
      return { status: res.status, ...(await res.json()) };
    } catch (error) {
      stats.unexpected++;
      throw error;
    } finally {
      const ms = Math.min(8000, Math.round(performance.now() - since));
      histogram.set(ms, (histogram.get(ms) || 0) + 1);
    }
  }

  function write(status, note) {
    const sorted = [...histogram].sort(([a], [b]) => a - b);
    const msAt = fraction => {
      let seen = 0;
      for (const [ms, count] of sorted) {
        seen += count;
        if (seen >= Math.ceil(stats.operations * fraction)) return ms;
      }
      return null;
    };
    fs.writeFileSync(report, JSON.stringify({ ...stats, status, note,
      durationSeconds: Math.round((performance.now() - start) / 1000), latencyMs: { median: msAt(.5), p95: msAt(.95), p99: msAt(.99) },
      harnessRssBytes: process.memoryUsage().rss }, null, 2) + "\n");
  }

  const book = (source, time, expected) => call("hold", {
    source, expected, body: { day, time, service, client_name: "Cliente QA" }
  });
  const change = (id, action) => call("admin", { admin: true, body: { day, id, action } });
  const slot = async () => (await call(`availability?day=${day}&service=${service}`)).available;
  const initialCatalog = (await call("catalog")).services;
  let terminal = 0;
  async function verify() {
    assert.ok((await slot()).includes("12:00"), "slot released after the batch");
    assert.deepEqual((await call("catalog")).services, initialCatalog, "catalog unchanged by bookings");
    const current = inspect();
    assert.equal(current.appointments.filter(row => row.day === day).length, 0, "no active test slots left");
    assert.equal(current.appointment_history.filter(row => row.day === day).length, terminal, "one archive row per terminal action");
    stats.historyRows = current.appointment_history.length;
    stats.persistedBytes = current.bytes;
  }
  try {
    let offset = 0;
    for (const size of [2, 5, 10, 25, 50].filter(size => size <= concurrency)) {
      if (stopping() || !timeLeft()) break;
      const cohort = profiles.slice(offset, offset + size);
      offset += size;
      const replies = await Promise.allSettled(cohort.map((source, i) =>
        book(source, i % 2 === 0 ? "12:00" : "12:15", [201, 409])));
      const failure = replies.find(item => item.status === "rejected");
      if (failure) throw failure.reason;
      const results = replies.map(item => item.value);
      const won = results.filter(item => item.status === 201);
      assert.equal(won.length, 1, `exactly one overlapping hold at concurrency ${size}`);
      assert.equal(results.filter(item => item.status === 409).length, size - 1);
      assert.ok(!(await slot()).includes(won[0].start_time));
      await change(won[0].id, "cancel");
      terminal++;
      stats.contention.push({ size, accepted: 1, conflicts: size - 1 });
      await verify();
    }
    do {
      for (const [i, source] of profiles.entries()) {
        if (stopping() || !timeLeft()) break;
        const response = await book(source, "12:00", [201, 429]);
        if (response.status === 201) {
          await change(response.id, "confirm");
          await change(response.id, ["complete", "cancel", "no_show"][i % 3]);
          terminal++;
        }
        await call("admin?week=" + day, { admin: true });
        await call(`admin/history?from=${day}&to=${day}`, { admin: true });
        if (i % 20 === 19) await verify();
      }
      await verify();
      stats.batches++;
      write("running");
      if (seconds > 0 && !stopping()) await wait(1000);
    } while (!stopping() && seconds > 0 && timeLeft());
    write(stopping() ? "stopped" : "passed");
    console.log("QA resistance:", JSON.stringify(stats), report);
  } catch (error) {
    write("failed", error.message);
    throw error;
  } finally { process.off("SIGINT", interrupt); }
}

module.exports = { runResistance };
