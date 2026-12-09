const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { mkdtempSync } = require("node:fs");
const { createServer } = require("node:net");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");

async function run() {
  const socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const { port } = socket.address();
  await new Promise(resolve => socket.close(resolve));
  const dir = mkdtempSync(path.join(tmpdir(), "tosilab-node-qa-"));
  const env = Object.fromEntries(Object.entries(process.env)
    .filter(([name]) => !/^(TOSILAB_|GCAL_WEBHOOK_|CLOUDFLARE_|CF_API_)/i.test(name)));
  const fakeKey = "fixture-node-admin";
  Object.assign(env, { TOSILAB_PORT: String(port), TOSILAB_AGENDA_DB: path.join(dir, "fixture.sqlite"),
    TOSILAB_AGENDA_KEY: fakeKey, TOSILAB_RATE_LIMIT_HMAC_KEY: "fixture-node-origin", TOSILAB_FUNNEL_LOCAL: "1" });
  const child = spawn(process.execPath, [path.join(__dirname, "serve-tosilab.js")], { env, stdio: "ignore", windowsHide: true });
  const base = "http://127.0.0.1:" + port;
  child.on("error", () => {});
  const fetchLocal = (route, init = {}) => fetch(base + route, { ...init, signal: AbortSignal.timeout(1500), redirect: "error" });
  try {
    let ready = false;
    for (let i = 0; i < 35 && child.exitCode === null; i++) {
      if (await fetchLocal("/agenda").then(response => response.ok, () => false)) { ready = true; break; }
      await wait(100);
    }
    assert.ok(ready, "fixture Node server did not start");
    const modules = ["agenda-funnel-web.js", "agenda-statistics-export.mjs", "agenda-followups-ui.js", "agenda-planning-ui.js"];
    for (const module of modules) {
      const response = await fetchLocal("/" + module + "?v=1");
      assert.equal(response.status, 200, module);
      assert.match(response.headers.get("content-type"), /javascript/);
      assert.ok((await response.text()).startsWith("const "));
    }
    const privatePath = "/api/agenda/admin/planning?period=month";
    const denied = await fetchLocal(privatePath);
    assert.equal(denied.status, 401);
    assert.equal(denied.headers.get("cache-control"), "no-store");
    const authenticated = await fetchLocal(privatePath, { headers: { Authorization: "Bearer " + fakeKey } });
    assert.equal(authenticated.status, 200);
    assert.equal(authenticated.headers.get("cache-control"), "no-store");
    assert.deepEqual((await authenticated.json()).goals, []);
    assert.deepEqual(await (await fetchLocal("/api/agenda/funnel")).json(), { local: true });
    assert.equal((await fetchLocal("/fixture.sqlite")).status, 404);
    assert.equal((await fetchLocal("/.dev.vars")).status, 404);
    console.log("PASS: isolated Node server, JavaScript modules, private API cache policy and static allowlist.");
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const stopped = once(child, "exit");
      child.kill();
      await stopped;
    }
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
