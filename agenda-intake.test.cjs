const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { mkdtempSync, rmSync } = require("node:fs");
const http = require("node:http");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const test = require("node:test");
const { createIntake } = require("./agenda-intake.cjs");
const { createAgenda, json } = require("./agenda.js");

const path = "/api/agenda/admin/intake";
const fakeAuthorization = "Bearer only-fake-qa";
const fields = { day: "2026-12-09", age: "30", reason: "Razón ficticia", discomfort: "", history: "", injuries: "", medication: "", allergies: "",
  checkin: "", areas: "", notes: "", pressure: "", consent: "" };
const pdf = Buffer.from("%PDF-1.7\nFICTITIOUS FILE\n%%EOF");
const photo = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5gAAAABJRU5ErkJggg==", "base64");

function fixture(disk, enabled = true) {
  const agenda = new DatabaseSync(":memory:");
  const handle = createAgenda(agenda, fakeAuthorization, { originHmacConfigured: true });
  const standalone = enabled ? createIntake(disk, json) : null;
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");
    // The old contract is exercised only through this isolated fixture, not Agenda.
    const task = standalone && url.pathname === path
      ? request.headers.authorization === fakeAuthorization
        ? standalone(request, response, url)
        : Promise.resolve(json(response, 401, { error: "unauthorized" }))
      : handle(request, response, url, "a".repeat(64));
    task.catch(() => json(response, 500, {}));
  });
  return {
    async start() { await new Promise((resolve, reject) => { server.on("error", reject); server.listen(0, "127.0.0.1", resolve); }); },
    async call(suffix = "", body, authorized = true) {
      const headers = authorized ? { Authorization: fakeAuthorization } : {};
      if (body) headers["Content-Type"] = "application/json";
      return fetch(`http://127.0.0.1:${server.address().port}${path}${suffix}`, { headers,
        ...(body ? { method: "POST", body: JSON.stringify(body) } : {}) });
    },
    async close() { if (server.listening) await new Promise(resolve => server.close(resolve)); agenda.close(); }
  };
}

test("private intake persists across server restart and does not mix patients or attachments", async () => {
  const directory = mkdtempSync(join(tmpdir(), "tosilab-intake-fixtures-"));
  const file = join(directory, "synthetic.sqlite");
  let db = new DatabaseSync(file);
  let api = fixture(db);
  const first = { id: randomUUID(), revision: 0, name: "Paciente Ficticio", fields, attachment: pdf.toString("base64") };
  const second = { id: randomUUID(), revision: 0, name: first.name, fields: { ...fields, reason: "Otro registro ficticio" }, attachment: photo.toString("base64") };
  const detail = `?id=${first.id}`;
  const attachment = `${detail}&attachment=1`;
  try {
    await api.start();
    assert.equal((await api.call("", first, false)).status, 401);
    assert.equal((await api.call("", first)).status, 201);
    assert.equal((await api.call("", second)).status, 201);
    assert.equal((await api.call("", { ...first, id: randomUUID(), attachment: Buffer.from("<svg/>").toString("base64") })).status, 400);
    assert.equal((await api.call(attachment, undefined, false)).status, 401);
    await api.close();
    db.close();
    db = new DatabaseSync(file);
    api = fixture(db);
    await api.start();
    const listing = await (await api.call()).json();
    assert.deepEqual(new Set(listing.patients.map(patient => patient.id)), new Set([first.id, second.id]));
    assert.deepEqual((await (await api.call(detail)).json()).patient.fields, fields);
    const saved = await api.call(attachment);
    assert.match(saved.headers.get("cache-control"), /no-store/);
    assert.equal(saved.headers.get("content-disposition"), 'attachment; filename="anamnesis.pdf"');
    assert.deepEqual(Buffer.from(await saved.arrayBuffer()), pdf);
    const jpegOrPng = await api.call(`?id=${second.id}&attachment=1`);
    assert.equal(jpegOrPng.headers.get("content-type"), "image/png");
    assert.deepEqual(Buffer.from(await jpegOrPng.arrayBuffer()), photo);
    const { attachment: unused, ...edit } = first;
    assert.equal((await api.call("", { ...edit, revision: 1 })).status, 200);
    assert.equal((await api.call("", { ...edit, revision: 1, attachment: null })).status, 409);
    assert.equal((await api.call(attachment)).status, 200);
    assert.equal((await api.call("", { ...edit, revision: 2, attachment: null })).status, 200);
    assert.equal((await api.call(attachment)).status, 404);
    assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
  } finally { await api.close(); db.close(); rmSync(directory, { recursive: true, force: true }); }
});

test("intake is unavailable without the explicit local database", async () => {
  const api = fixture(null, false);
  try { await api.start(); assert.equal((await api.call()).status, 404); }
  finally { await api.close(); }
});
