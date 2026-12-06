const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { readFileSync } = require("node:fs");
const { createAgenda, cleanExpiredState, nextCleanupAt, rateLimitsFromEnv } = require("./agenda.js");
const { createOriginKey, withTrustedOrigin, trustedOriginHeader } = require("./origin-context.js");

const key = "Bearer agenda-test";
const hmacSecret = "test-only-hmac-secret";
const date = new Date(Date.now() + 86400000);
while (date.getUTCDay() === 0) date.setUTCDate(date.getUTCDate() + 1);
const day = date.toISOString().slice(0, 10);

function client(db = new DatabaseSync(":memory:"), options = {}) {
  const handler = createAgenda(db, key, {
    originHmacConfigured: true,
    ...options
  });
  return async (path, body, auth, source = "203.0.113.10") => {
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

test("private week view, block and unblock, and stale holds", async () => {
  const call = client();
  assert.equal((await call("admin?week=" + day)).status, 401);
  const week = await call("admin?week=" + day, null, true);
  assert.equal(week.days.length, 6);
  assert.equal(week.days[0].day, day);
  assert.equal(week.days[0].hours[0], "09:00");
  const [time] = week.days[0].available;
  assert.equal((await call("admin", { day, time, action: "block" })).status, 401);
  const block = await call("admin", { day, time, action: "block" }, true);
  assert.equal(block.status, 201);
  assert.equal((await call("availability?day=" + day)).available.includes(time), false);
  assert.equal((await call("hold", { day, time, service: "Orientación" })).status, 409);
  assert.equal((await call("admin", { day, id: block.id, action: "unblock" }, true)).status, 200);
  assert.equal((await call("availability?day=" + day)).available.includes(time), true);
  const hold = await call("hold", { day, time, service: "Orientación" });
  assert.equal(hold.status, 201);
  assert.equal((await call("admin", { day, id: hold.id, action: "unblock" }, true)).status, 409);
  assert.equal((await call("admin", { day, id: hold.id, action: "confirm" }, true)).status, 200);
  assert.equal((await call("availability?day=" + day)).available.includes(time), false);
});

test("catalog starts with existing options and persists added and hidden services", async () => {
  const db = new DatabaseSync(":memory:");
  const call = client(db);
  const initial = await call("catalog");
  assert.equal(initial.services.length, 12);
  assert.equal(initial.services.find(service => service.id === "cuerpo-completo").price, 45000);
  assert.equal(initial.services.find(service => service.id === "localizado").price, 35000);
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
  assert.equal((await reopened("hold", { day, time, service: id })).error, "service_unavailable");
  assert.equal((await reopened("hold", { day, time, service: added.id })).status, 201);
  assert.equal((await reopened("admin/catalog", { action: "setActive", id, active: true }, true)).status, 200);
  assert.equal((await reopened("catalog")).services.some(option => option.id === id), true);
});

test("past weekdays keep their schedule in admin but expose no public slots", async () => {
  const call = client();
  const { days } = await call("admin?week=2025-01-06", null, true);
  assert.equal(days[0].hours[0], "09:00");
  assert.deepEqual(days[0].upcoming, []);
  assert.deepEqual((await call("availability?day=2025-01-06")).available, []);
});

test("price migration keeps existing options and prices remain editable", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE booking_catalog (id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, active INTEGER DEFAULT 1);
    INSERT INTO booking_catalog VALUES ('custom', 'Masaje especial', 'massage', 0);`);
  const call = client(db);
  const catalog = await call("admin/catalog", null, true);
  assert.deepEqual(catalog.services.find(service => service.id === "custom"), {
    id: "custom", name: "Masaje especial", kind: "massage", active: 0, price: null
  });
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
  assert.match(markup, /data-eye-open[\s\S]*?aria-hidden="true"/);
  assert.match(markup, /data-eye-closed[\s\S]*?aria-hidden="true" hidden/);
  assert.match(controller, /passwordInput\.type = showPassword \? "text" : "password"/);
  assert.match(controller, /"Ocultar contraseña" : "Mostrar contraseña"/);
  assert.doesNotMatch(controller, /localStorage|sessionStorage/);
});

test("service booking links use catalog IDs and shared Enlaces turnera uses Masajes form", async () => {
  const page = readFileSync("masajes.html", "utf8");
  const links = [...page.matchAll(/data-booking-service-id="([^"]+)"/g)].map(match => match[1]);
  const script = readFileSync("script.js", "utf8");
  const enlaces = readFileSync("index.html", "utf8");
  assert.equal(links.length, 10);
  assert.equal(new Set(links).size, links.length);

  const { services } = await client()("catalog");
  const catalogIds = new Set(services.map(service => service.id));
  for (const id of links) assert.ok(catalogIds.has(id), `unknown catalog service ID: ${id}`);
  assert.match(script, /querySelectorAll\("\[data-booking-service-id\]"\)/);
  assert.match(script, /item\.id/);
  assert.match(enlaces, /data-booking-source/);
  assert.match(enlaces, /data-booking-disclosure/);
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
    assert.equal((await call("hold", { day: targetDay, time, service: "Orientación" })).status, 201);
  }
  const limited = await call("hold", { day: targetDay, time: "13:00", service: "Orientación" });
  assert.equal(limited.status, 429);
  assert.equal(limited.headers["Retry-After"], "600");
  assert.equal(limited.message, "Realizaste varias solicitudes en poco tiempo. Esperá unos minutos antes de volver a intentar");
  assert.equal((await call("hold", { day: targetDay, time: "13:00", service: "Orientación" }, true, "203.0.113.11")).status, 201);
});

test("active hold cap counts only live pending holds and releases free capacity", async () => {
  let now = Date.UTC(2026, 11, 6, 0);
  const call = client(new DatabaseSync(":memory:"), {
    now: () => now,
    limits: { holdAttempts: 10 }
  });
  const targetDay = controlledDay(now);
  const first = await call("hold", { day: targetDay, time: "09:00", service: "Orientación" });
  assert.equal(first.status, 201);
  assert.equal((await call("hold", { day: targetDay, time: "10:00", service: "Orientación" })).status, 201);
  const activeLimited = await call("hold", { day: targetDay, time: "11:00", service: "Orientación" });
  assert.equal(activeLimited.status, 429);
  assert.equal(activeLimited.headers["Retry-After"], "1800");
  assert.equal((await call("admin", { day: targetDay, id: first.id, action: "release" }, true)).status, 200);
  assert.equal((await call("hold", { day: targetDay, time: "11:00", service: "Orientación" })).status, 201);
});

test("duplicate hold retries return the same conflict and never create a second active hold", async () => {
  const call = client();
  const booking = { day, time: "09:00", service: "Orientación" };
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
    assert.equal((await call("hold", { day: targetDay, time, service: "Orientación" })).status, 201);
  }
  assert.equal((await call("hold", { day: targetDay, time: "13:00", service: "Orientación" })).status, 429);
  now += 10 * 60 * 1000 + 1;
  assert.equal((await call("hold", { day: targetDay, time: "13:00", service: "Orientación" })).status, 201);
  now += 20 * 60 * 1000 + 1;
  assert.equal((await call("hold", { day: targetDay, time: "14:00", service: "Orientación" })).status, 201);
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
  now += 20 * 60 * 1000 + 1;
  cleanExpiredState(db, now);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM appointments WHERE status = 'pending'").all()[0].count, 0);
  assert.equal(nextCleanupAt(db), null);
});

test("concurrent valid holds cannot exceed the per-origin attempt or active limit", async () => {
  let now = Date.UTC(2026, 11, 6, 0);
  const call = client(new DatabaseSync(":memory:"), {
    now: () => now,
    limits: { activeHolds: 10 }
  });
  const targetDay = controlledDay(now);
  const results = await Promise.all(["09:00", "10:00", "11:00", "12:00", "13:00", "14:00"].map(time =>
    call("hold", { day: targetDay, time, service: "Orientación" })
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
  assert.equal(await request("availability?day=" + day), 200);
  assert.equal(await request("hold", "POST", { day, time: "09:00", service: "Orientación" }, ""), 503);
  assert.equal(await request("admin?week=" + day, "GET", undefined, ""), 503);
  assert.equal(await request("admin/catalog", "GET", undefined, ""), 503);

  handler = createAgenda(new DatabaseSync(":memory:"), key, { originHmacConfigured: false });
  assert.equal(await request("catalog"), 200);
  assert.equal(await request("availability?day=" + day), 200);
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
  assert.equal((await call("hold", { ...privateFields, day, time: "09:00", service: "Orientación" }, true, source)).status, 201);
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
  assert.match(readFileSync("cloudflare-worker.mjs", "utf8"), /if \(!this\.handle\) return Response\.json\(\{ error: "agenda_disabled" \}, \{ status: 503 \}\)/);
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
