const assert = require("node:assert/strict");
const { execFileSync, spawn, spawnSync } = require("node:child_process");
const { once } = require("node:events");
const { copyFileSync, existsSync, mkdirSync, mkdtempSync } = require("node:fs");
const { publicPages } = require("./business-location.cjs");
const { pagePath } = require("./site-pages.cjs");
const { createServer } = require("node:net");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");

const key = "pack-panel-fictitious-key";
const hmac = "pack-panel-fictitious-origin";
const service = "cuerpo-completo";
const clientId = "00000000-0000-4000-8000-000000000001";

/** Carga la versión de Playwright fijada para QA. */
function playwright() {
  for (const bin of (process.env.PATH || "").split(path.delimiter)) {
    if (path.basename(bin) !== ".bin") continue;
    const dir = path.resolve(bin, "..", "playwright");
    const manifest = path.join(dir, "package.json");
    if (existsSync(manifest) && require(manifest).version === "1.58.2") return require(dir);
  }
  throw new Error("Usar Playwright 1.58.2 disponible en PATH; Google Chrome puede usarse con TOSILAB_QA_CHANNEL=chrome.");
}

/** Copia la revisión actual de los archivos versionados de aplicación, sin estado local. */
function projection() {
  const dir = mkdtempSync(path.join(tmpdir(), "tosilab-qa-panel-packs-"));
  const relative = path.relative(__dirname, dir);
  assert.ok(relative.startsWith(".." + path.sep) || path.isAbsolute(relative), "la proyección queda fuera del repo");
  const files = execFileSync("git", ["ls-files", "-z", "--", "assets", "*.html", "*.css", "*.js", "*.mjs", "*.cjs",
    "robots.txt", "sitemap.xml", "_headers"], { cwd: __dirname, encoding: "utf8" }).split("\0").filter(Boolean);
  for (const file of files) {
    if (!file.startsWith("assets/") && (file.includes("/") || /^(?:\.|qa-)|\.test\./.test(file))) continue;
    const destination = path.join(dir, file);
    mkdirSync(path.dirname(destination), { recursive: true });
    copyFileSync(path.join(__dirname, file), destination);
  }
  for (const file of publicPages) copyFileSync(pagePath(file), path.join(dir, file));
  return dir;
}

/** Configura un proceso local sin heredar credenciales de Agenda o Cloudflare. */
function fixtureEnv(port, enabled) {
  return { PATH: process.env.PATH, HOME: process.env.HOME, LANG: "C.UTF-8", TOSILAB_PORT: String(port),
    TOSILAB_REVIEW_FIXTURES: "1", ...(enabled ? { TOSILAB_REVIEW_PACKS: "1" } : {}),
    TOSILAB_AGENDA_DB: ":memory:", TOSILAB_AGENDA_KEY: key, TOSILAB_RATE_LIMIT_HMAC_KEY: hmac };
}

/** Corre la prueba contra una instancia efímera nueva y se asegura de cerrarla. */
async function preview(dir, enabled, check) {
  const reservation = createServer().listen(0, "127.0.0.1");
  await once(reservation, "listening");
  const { port } = reservation.address();
  await new Promise(resolve => reservation.close(resolve));
  const base = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, ["serve-tosilab.js"], { cwd: dir, env: fixtureEnv(port, enabled), stdio: ["ignore", "inherit", "inherit"] });
  try {
    let ready = false;
    for (let i = 0; i < 75 && server.exitCode === null && !ready; i++) {
      ready = await fetch(base + "/agenda").then(response => response.ok, () => false);
      if (!ready) await delay(100);
    }
    assert.ok(ready, "el servidor de revisión no arrancó");
    await check(base);
  } finally {
    if (server.exitCode === null && server.signalCode === null) {
      const stopped = once(server, "exit");
      server.kill();
      await stopped;
    }
  }
}

/** Crea una sesión Playwright que solo puede hacer solicitudes al servidor ficticio. */
async function browserSession(browser, base, mobile) {
  const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 900 },
    isMobile: mobile, hasTouch: mobile, timezoneId: "America/Argentina/Buenos_Aires" });
  context.setDefaultTimeout(12000);
  await context.route("**/*", route => route.request().url().startsWith(base + "/") ? route.continue() : route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  return { context, page, errors };
}

/** Abre una ficha ficticia a través de los controles del panel. */
async function openClient(page, client) {
  await page.locator("[data-pending]").first().waitFor({ state: "detached" });
  await page.getByRole("link", { name: "Clientes", exact: true }).click();
  await page.locator("#clientes").waitFor();
  await page.locator("[data-pending]").first().waitFor({ state: "detached" });
  await page.locator("[data-client-list]").getByRole("button", { name: new RegExp(client) }).click();
  const profile = page.locator("[data-client-profile]");
  await profile.getByRole("heading", { name: client, exact: true }).waitFor();
  return profile;
}

/** Ingresa con una clave ficticia sin usar credenciales de la máquina. */
async function login(page, base) {
  await page.goto(base + "/agenda");
  await page.locator("#agenda-key").fill(key);
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
}

/** Hace una consulta local desde la página para verificar el estado que respalda la interfaz. */
function api(page, route, body) {
  return page.evaluate(async ({ key, route, body }) => {
    const response = await fetch("/api/agenda/" + route, { method: body ? "POST" : "GET",
      headers: { Authorization: "Bearer " + key, ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, ...await response.json() };
  }, { key, route, body });
}

/** Escoge una fecha futura en una semana normal de atención. */
function nextMonday() {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + ((8 - date.getUTCDay()) % 7 || 7));
  return date.toISOString().slice(0, 10);
}

/** Selecciona una fecha para operar sobre los turnos que muestra Agenda. */
async function openDay(page, day) {
  await page.locator("[data-pending]").first().waitFor({ state: "detached" });
  await page.getByRole("link", { name: "Agenda", exact: true }).click();
  await page.locator("#horarios").waitFor();
  await page.locator("[data-pending]").first().waitFor({ state: "detached" });
  const dayButton = page.locator(`[data-select-day="${day}"]`).first();
  for (let i = 0; i < 3 && !(await dayButton.isVisible()); i++) {
    const next = page.waitForResponse(response => response.url().includes("/api/agenda/admin?week=") && response.ok());
    await page.getByRole("button", { name: "Semana siguiente" }).click();
    await next;
    await page.locator("[data-pending]").first().waitFor({ state: "detached" });
  }
  if (await dayButton.getAttribute("aria-pressed") !== "true") await dayButton.click();
  return page.locator(".day").filter({ has: page.locator(`[data-day-heading="${day}"]`) });
}

/** Comprueba el ciclo visual de un pack y que el turno común conserva sus controles. */
async function packFlow(browser, base, dir, mobile) {
  const { context, page, errors } = await browserSession(browser, base, mobile);
  const client = "María Ejemplo";
  try {
    await login(page, base);
    const profile = await openClient(page, client);
    const section = profile.locator("[data-client-packs]");
    if (mobile) await section.locator("summary").tap();
    else {
      await section.locator("summary").focus();
      await section.locator("summary").press("Enter");
    }
    const create = section.locator("[data-pack-create]");
    await create.getByLabel("Cantidad de cupos").fill("4");
    await create.getByLabel("Importe total acordado en pesos").fill("24000");
    if (!mobile) {
      let lost = false;
      await page.route(base + "/api/agenda/admin/packs", async route => {
        const data = route.request().method() === "POST" ? route.request().postDataJSON() : null;
        if (!lost && data?.action === "create") {
          lost = true;
          const response = await route.fetch({ maxRedirects: 0 });
          assert.equal(response.status(), 201);
          return route.abort("failed");
        }
        return route.fallback();
      });
      await create.getByRole("button", { name: "Asignar pack" }).click();
      await section.getByText("No se pudo completar la acción. Podés reintentar.", { exact: true }).waitFor();
      assert.equal(lost, true);
    }
    await create.getByRole("button", { name: "Asignar pack" }).click();
    await section.locator("[data-pack-balance]").getByText("4 libres · 0 programados · 0 consumidos", { exact: true }).waitFor();
    const original = (await api(page, "admin/packs?client_id=" + clientId)).packs;
    assert.equal(original.length, 1);
    const packId = original[0].id;
    const packButton = container => container.getByRole("button", { name: new RegExp(`Ver pack.*${packId}`) });
    if (!mobile) {
      await create.getByLabel("Cantidad de cupos").fill("4");
      await create.getByLabel("Importe total acordado en pesos").fill("24000");
      await create.getByRole("button", { name: "Asignar pack" }).click();
      await section.getByRole("button", { name: /Ver pack.*4 cupos/ }).nth(1).waitFor();
      const other = (await api(page, "admin/packs?client_id=" + clientId)).packs.find(pack => pack.id !== packId);
      assert.ok(other);
      await page.locator("[data-pending]").first().waitFor({ state: "detached" });
      await packButton(section).click();
      await section.getByText(`Ref. ${packId}`, { exact: true }).waitFor();
      await page.locator("[data-pending]").first().waitFor({ state: "detached" });
      await section.getByRole("button", { name: new RegExp(`Ver pack.*${other.id}`) }).click();
      await section.getByText(`Ref. ${other.id}`, { exact: true }).waitFor();
      await page.locator("[data-pending]").first().waitFor({ state: "detached" });
      await packButton(section).click();
      await section.getByText(`Ref. ${packId}`, { exact: true }).waitFor();
    }

    const day = nextMonday();
    const ordinary = await api(page, "admin", { action: "createBooking", day, time: "09:00", service,
      status: "confirmed", client_name: "Turno común ficticio" });
    assert.equal(ordinary.status, 201);
    const schedule = section.locator("[data-pack-schedule]");
    await schedule.getByLabel("Fecha de la sesión").fill(day);
    await schedule.getByLabel("Hora de la sesión").fill("09:00");
    await schedule.getByRole("button", { name: "Agendar sesión" }).click();
    await section.getByText("El horario ya no está disponible. Elegí otro.", { exact: true }).waitFor();
    await schedule.getByLabel("Hora de la sesión").fill("11:00");
    await schedule.getByRole("button", { name: "Agendar sesión" }).click();
    await section.getByText("3 libres · 1 programados · 0 consumidos", { exact: true }).waitFor();
    const first = (await api(page, "admin?day=" + day)).rows.find(row => row.pack);
    assert.ok(first?.id, "turno visible en la Agenda privada");

    const daySection = await openDay(page, day);
    const row = daySection.locator(`[data-appointment="${first.id}"]`);
    await row.getByText("Pack · cupo 1", { exact: true }).waitFor();
    assert.equal(await row.getByRole("button", { name: "Finanzas del turno", exact: true }).count(), 0);
    await row.getByRole("button", { name: "Reprogramar", exact: true }).click();
    const dialog = page.locator("#reschedule-booking");
    await dialog.getByRole("button", { name: "Guardar cambios" }).waitFor();
    for (const name of ["client_name", "to_service", "to_modality"]) assert.equal(await dialog.locator(`[name="${name}"]`).isDisabled(), true);
    await dialog.locator('[name="to_time"]').fill("13:00");
    await dialog.getByRole("button", { name: "Guardar cambios" }).click();
    await dialog.waitFor({ state: "hidden" });
    await row.getByText(/^13:00/).first().waitFor();
    const moved = (await api(page, "admin?day=" + day)).rows.find(turn => turn.id === first.id);
    assert.equal(moved.time, "13:00");
    assert.deepEqual(moved.pack, first.pack);

    await row.getByRole("button", { name: "Cancelar y devolver cupo", exact: true }).click();
    await page.locator("dialog[open]").getByRole("button", { name: "Cancelar y devolver cupo", exact: true }).click();
    await row.waitFor({ state: "hidden" });
    const common = daySection.locator(`[data-appointment="${ordinary.id}"]`);
    await common.getByRole("button", { name: "Finanzas del turno", exact: true }).waitFor();
    await common.getByRole("button", { name: "Reprogramar", exact: true }).click();
    await dialog.getByRole("button", { name: "Guardar cambios" }).waitFor();
    assert.equal(await dialog.locator('[name="client_name"]').isDisabled(), false);
    await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    await common.getByRole("button", { name: "Cancelar turno", exact: true }).click();
    await page.locator("dialog[open]").getByRole("button", { name: "Cancelar turno", exact: true }).click();
    await common.waitFor({ state: "hidden" });

    async function detailAgain() {
      const nextProfile = await openClient(page, client);
      const next = nextProfile.locator("[data-client-packs]");
      await next.locator("summary").click();
      await packButton(next).click();
      return next;
    }
    const returned = await detailAgain();
    await returned.getByText("4 libres · 0 programados · 0 consumidos", { exact: true }).waitFor();
    await returned.locator("[data-pack-schedule]").getByLabel("Fecha de la sesión").fill(day);
    await returned.locator("[data-pack-schedule]").getByLabel("Hora de la sesión").fill("13:00");
    await returned.getByRole("button", { name: "Agendar sesión" }).click();
    await returned.getByText("3 libres · 1 programados · 0 consumidos", { exact: true }).waitFor();
    const replacement = (await api(page, "admin?day=" + day)).rows.find(turn => turn.pack);
    assert.notEqual(replacement.id, first.id);
    assert.deepEqual(replacement.pack, first.pack);
    const again = (await openDay(page, day)).locator(`[data-appointment="${replacement.id}"]`);
    await again.getByRole("button", { name: "Registrar ausencia", exact: true }).click();
    await page.locator("dialog[open]").getByRole("button", { name: "Registrar ausencia", exact: true }).click();
    await again.waitFor({ state: "hidden" });
    const closed = await detailAgain();
    await closed.getByText("3 libres · 0 programados · 1 consumidos", { exact: true }).waitFor();
    assert.match(await closed.getByText(/Cupo 1 · Ausencia/).innerText(), /13:00/);
    await closed.locator("[data-pack-schedule]").getByLabel("Cupo libre").selectOption("2");
    await closed.locator("[data-pack-schedule]").getByLabel("Fecha de la sesión").fill(day);
    await closed.locator("[data-pack-schedule]").getByLabel("Hora de la sesión").fill("13:00");
    await closed.getByRole("button", { name: "Agendar sesión" }).click();
    await closed.getByText("2 libres · 1 programados · 1 consumidos", { exact: true }).waitFor();
    const withoutCredit = (await api(page, "admin?day=" + day)).rows.find(turn => turn.pack?.number === 2);
    const consumed = (await openDay(page, day)).locator(`[data-appointment="${withoutCredit.id}"]`);
    await consumed.getByRole("button", { name: "Cancelar sin devolver cupo", exact: true }).click();
    await page.locator("dialog[open]").getByRole("button", { name: "Cancelar sin devolver cupo", exact: true }).click();
    await consumed.waitFor({ state: "hidden" });
    const finished = await detailAgain();
    await finished.getByText("2 libres · 0 programados · 2 consumidos", { exact: true }).waitFor();
    await finished.getByText(/Cupo 2 · Cancelado sin devolución/).waitFor();
    const history = await api(page, `admin/history?from=${day}&to=${day}&status=cancelled`);
    assert.ok(history.rows.some(turn => turn.id === first.id));
    const finance = await api(page, "admin/finance");
    assert.equal(finance.status, 200);
    assert.deepEqual(finance.movements, []);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true);
    assert.deepEqual(errors, []);
    await page.screenshot({ path: path.join(dir, mobile ? "packs-mobile.png" : "packs-desktop.png") });
    console.log(`PASS Packs ${mobile ? "móvil" : "escritorio"}: alta, conflicto, mover, cancelar, reasignar, ausencia y saldo.`);
  } finally { await context.close(); }
}

/** Verifica preview desactivada y los dos recorridos sobre bases ficticias independientes. */
async function main() {
  const dir = projection();
  console.log("QA artifacts:", dir);
  const forbiddenDb = path.join(dir, "do-not-create.sqlite");
  const invalid = { ...fixtureEnv(0, true), TOSILAB_REVIEW_FIXTURES: "0", TOSILAB_AGENDA_DB: forbiddenDb };
  const refused = spawnSync(process.execPath, ["serve-tosilab.js"], { cwd: dir, env: invalid, encoding: "utf8" });
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /requiere el modo de datos ficticios/);
  assert.equal(existsSync(forbiddenDb), false);
  const { chromium } = playwright();
  const browser = await chromium.launch({ channel: process.env.TOSILAB_QA_CHANNEL || undefined });
  try {
    await preview(dir, false, async base => {
      const { context, page } = await browserSession(browser, base, false);
      try {
        await login(page, base);
        const profile = await openClient(page, "María Ejemplo");
        assert.equal(await profile.locator("[data-client-packs]").count(), 0);
        assert.equal((await api(page, "admin/packs?client_id=" + clientId)).status, 404);
        console.log("PASS modo normal: sin interfaz de Packs y sin ruta activa.");
      } finally { await context.close(); }
    });
    for (const mobile of [false, true]) await preview(dir, true, base => packFlow(browser, base, dir, mobile));
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
