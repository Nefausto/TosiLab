const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const { once } = require("node:events");
const { readFile } = require("node:fs/promises");
const net = require("node:net");
const path = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");

async function verify() {
  const bin = process.env.PATH.split(path.delimiter).find(dir => {
    try { return require(path.resolve(dir, "../playwright/package.json")).version === "1.58.2"; }
    catch { return false; }
  });
  assert.ok(bin, "Playwright 1.58.2 must be available through npm exec.");
  const { chromium } = require(path.resolve(bin, "../playwright"));
  const socket = net.createServer().listen(0, "127.0.0.1");
  await once(socket, "listening");
  const { port } = socket.address();
  await new Promise(resolve => socket.close(resolve));
  const base = "http://127.0.0.1:" + port;
  const key = randomBytes(24).toString("hex");
  const env = { ...process.env };
  for (const name of Object.keys(env)) if (/^(TOSILAB_|GCAL_WEBHOOK_)/i.test(name)) delete env[name];
  const server = spawn(process.execPath, ["serve-tosilab.js"], {
    cwd: __dirname,
    env: { ...env, TOSILAB_REVIEW_FIXTURES: "1", TOSILAB_PORT: String(port), TOSILAB_AGENDA_DB: ":memory:",
      TOSILAB_AGENDA_KEY: key, TOSILAB_RATE_LIMIT_HMAC_KEY: randomBytes(32).toString("hex") },
    stdio: ["ignore", "inherit", "inherit"]
  });
  let browser;
  try {
    let ready = false;
    for (let i = 0; i < 50 && server.exitCode === null && !ready; i++) {
      ready = await fetch(base + "/agenda").then(r => r.ok, () => false);
      if (!ready) await wait(100);
    }
    assert.ok(ready, "Fixture server did not start.");
    for (const route of ["/", "/enlaces", "/masajes", "/script.js"]) {
      const response = await fetch(base + route);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow");
      assert.doesNotMatch((await response.text()).replaceAll("http://www.w3.org/2000/svg", ""), /https?:\/\/|\b(?:mailto|tel):/i);
    }
    assert.match(await (await fetch(base + "/qa-contact?via=whatsapp")).text(), /No se enviaron mensajes/);
    assert.equal((await fetch(base + "/sitemap.xml")).status, 404);
    const headers = { Authorization: "Bearer " + key };
    for (const route of ["/admin/intake", "/admin/packs"]) {
      assert.equal((await fetch(base + "/api/agenda" + route, { headers })).status, 404);
    }
    const result = await fetch(base + "/api/agenda/admin/clients?id=00000000-0000-4000-8000-000000000001", { headers });
    assert.equal(result.status, 200);
    assert.match(JSON.stringify(await result.json()), /María/);
    browser = await chromium.launch({ channel: process.env.TOSILAB_QA_CHANNEL || undefined });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.route("**/*", route => route.request().url().startsWith(base + "/") ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", err => errors.push(err.message));
    await page.goto(base + "/enlaces");
    const contact = page.locator('a[href="/qa-contact?via=whatsapp"]').first();
    const target = await contact.getAttribute("href");
    assert.equal(target, "/qa-contact?via=whatsapp");
    await page.goto(base + target);
    await page.getByRole("heading", { name: "Contacto de prueba" }).waitFor();
    await page.goto(base + "/agenda#pacientes");
    await page.locator("#agenda-key").fill(key);
    await page.getByRole("button", { name: "Ingresar", exact: true }).click();
    await page.getByRole("link", { name: "Abrir revisión con datos ficticios" }).click();
    await page.locator("#library-count").filter({ hasText: "400" }).waitFor();
    assert.match(await page.locator("#linked-client").innerText(), /0001/);
    await page.locator('.exercise input[name="intensity"]').first().fill("Suave");
    await page.locator('.exercise input[name="duration"]').first().fill("45");
    await page.locator('.exercise select[name="side"]').first().selectOption("Bilateral");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    assert.match(await page.locator("#routine-versions").innerText(), /Cargar versión 1/);
    const exported = page.waitForEvent("download");
    await page.getByRole("button", { name: "Exportar CSV" }).click();
    const csv = await readFile(await (await exported).path(), "utf8");
    assert.match(csv, /Suave;"45";"Bilateral"|"Suave";"45";"Bilateral"/);
    assert.doesNotMatch(csv, /consentimiento|contraindicaciones/i);
    await page.evaluate(() => { window.print = () => {}; });
    await page.getByRole("button", { name: "Imprimir planilla" }).click();
    await page.emulateMedia({ media: "print" });
    assert.equal(await page.locator("#print-sheet").isVisible(), true);
    assert.equal(await page.locator("#intake-dialog").isVisible(), false);
    await page.emulateMedia({ media: "screen" });
    const session = page.locator("#review-session");
    await session.locator('[name="day"]').fill("2026-12-13");
    await session.locator('[name="location"]').selectOption("Gabinete");
    await session.locator('[name="duration"]').fill("45");
    await session.locator('[name="materials"]').fill("Silla de prueba");
    await session.getByRole("button", { name: "Registrar sesión ficticia" }).click();
    assert.match(await page.locator("#review-sessions").innerText(), /Gabinete.*45 min.*Silla/);
    await page.goto(base + "/ejercicios-demo.html?vista=anamnesis");
    const form = page.locator("#intake-form");
    await form.waitFor();
    await form.locator('[name="conditions"]').fill("Solo datos ficticios");
    const input = form.locator("#intake-file");
    await input.setInputFiles({ name: "ejemplo-ficticio.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\nDEMO\n%%EOF") });
    await form.locator('button[type="submit"]').click();
    await page.reload();
    await form.waitFor();
    assert.equal(await form.locator('[name="conditions"]').inputValue(), "Solo datos ficticios");
    assert.match(await form.locator("#intake-file-name").innerText(), /ejemplo-ficticio.pdf/);
    assert.deepEqual(errors, []);
    console.log("Entrega local: directorio ficticio, rutinas, versiones, planilla, sesiones y anamnesis aislada verificados.");
  } finally {
    if (browser) await browser.close();
    if (server.exitCode === null && server.signalCode === null) {
      const exited = once(server, "exit");
      server.kill();
      await exited;
    }
  }
}

verify().catch(error => { console.error(error); process.exitCode = 1; });
