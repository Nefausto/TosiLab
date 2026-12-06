const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { readFileSync } = require("node:fs");
const { createAgenda } = require("./agenda.js");

const key = "Bearer agenda-test";
const date = new Date(Date.now() + 86400000);
while (date.getUTCDay() === 0) date.setUTCDate(date.getUTCDate() + 1);
const day = date.toISOString().slice(0, 10);

function client(db = new DatabaseSync(":memory:")) {
  const handler = createAgenda(db, key);
  return async (path, body, auth) => {
    const url = new URL("/api/agenda/" + path, "http://localhost");
    let status;
    let result;
    await handler({
      method: body ? "POST" : "GET",
      headers: auth ? { authorization: key } : {},
      async *[Symbol.asyncIterator]() { yield JSON.stringify(body); }
    }, {
      writeHead(code) { status = code; },
      end(value) { result = JSON.parse(value); }
    }, url);
    return { status, ...result };
  };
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
  const edit = { action: "setPrice", id: "cuerpo-completo", price: 47000 };
  assert.equal((await call("admin/catalog", edit)).status, 401);
  assert.equal((await call("admin/catalog", { ...edit, price: -1 }, true)).status, 400);
  assert.equal((await call("admin/catalog", edit, true)).status, 200);
  const reopened = client(db);
  assert.equal((await reopened("catalog")).services.find(service => service.id === edit.id).price, 47000);
  await reopened("admin/catalog", { ...edit, price: null }, true);
  assert.equal((await reopened("catalog")).services.find(service => service.id === edit.id).price, null);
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
