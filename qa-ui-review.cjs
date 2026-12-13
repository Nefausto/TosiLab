const assert = require("node:assert/strict");
const { execFileSync, spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const { createServer } = require("node:net");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { setTimeout: wait } = require("node:timers/promises");
const { DatabaseSync } = require("node:sqlite");

const root = process.env.TOSILAB_QA_REPO || __dirname;
const key = "fixture-ui-review";
const flags = ["--disable-background-timer-throttling", "--disable-renderer-backgrounding"];
const scopes = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];
const modules = [
  ["Agenda", "#horarios", "[data-open-booking]"], ["Historial", "#historial"],
  ["Catálogo", "#servicios", "[data-open-catalog]"], ["Disponibilidad", "#configuracion"],
  ["Clientes", "#clientes", "[data-open-client]"], ["Captación", "#captacion", "[data-open-campaign]"],
  ["Finanzas", "#finanzas", "[data-finance-expense]"], ["Vouchers", "#vouchers", "[data-open-voucher]"],
  ["Biblioteca", "#ejercicios"],
  ["Estadísticas", "#estadisticas"]
];

function toolchain() {
  for (const bin of (process.env.PATH || "").split(path.delimiter)) {
    const tools = path.resolve(bin, "..");
    const manifest = path.join(tools, "playwright", "package.json");
    if (fs.existsSync(manifest) && require(manifest).version === "1.58.2") return require(path.join(tools, "playwright"));
  }
  throw new Error("Playwright 1.58.2 must be available on PATH");
}
function git(args) { return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim(); }
function snapshot(ref, target) {
  const directory = path.join(target, ref);
  fs.mkdirSync(directory);
  const archive = path.join(target, ref + ".tar");
  git(["archive", "--format=tar", "--output=" + archive, ref]);
  execFileSync("tar", ["-xf", archive, "-C", directory]);
  return directory;
}
function seedStatistics(directory, count, day) {
  const file = path.join(directory, "synthetic-statistics.sqlite");
  const database = new DatabaseSync(file);
  try {
    require(path.join(directory, "agenda.js")).createAgenda(database, "Bearer " + key, { originHmacConfigured: true });
    const insert = database.prepare(`INSERT INTO appointment_history (id, day, time, status, record_type, service_id,
      service_name_snapshot, service_price_snapshot, service_duration_snapshot, service_price_mode_snapshot,
      start_at_ms, end_at_ms, updated_at) VALUES (?, ?, ?, 'completed', 'booking', 'fixture-perf', 'QA', 12345, 5, 'fixed', ?, ?, ?)`);
    const epoch = Date.parse(day + "T03:00:00Z");
    database.exec("BEGIN");
    for (let i = 0; i < count; i++) {
      const minute = i % 1440;
      const start = epoch + minute * 60000;
      const time = String(Math.floor(minute / 60)).padStart(2, "0") + ":" + String(minute % 60).padStart(2, "0");
      insert.run("qa-statistics-browser-" + i, day, time, start, start + 300000, epoch + 3600000);
    }
    database.exec("COMMIT");
  } finally { database.close(); }
  return file;
}
async function launch(directory, statisticsFixture) {
  const spare = createServer();
  spare.listen(0, "127.0.0.1");
  await once(spare, "listening");
  const { port } = spare.address();
  await new Promise(resolve => spare.close(resolve));
  const environment = Object.fromEntries(Object.entries(process.env)
    .filter(([name]) => !/^(TOSILAB_|GCAL_WEBHOOK_|CLOUDFLARE_|CF_API_)/i.test(name)));
  const base = "http://127.0.0.1:" + port;
  const child = spawn(process.execPath, ["serve-tosilab.js"], { cwd: directory, windowsHide: true, stdio: "ignore",
    env: { ...environment, TOSILAB_PORT: String(port), TOSILAB_AGENDA_DB: statisticsFixture ?? ":memory:",
      TOSILAB_AGENDA_KEY: key, TOSILAB_RATE_LIMIT_HMAC_KEY: "fixture-ui-origin" } });
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const exit = once(child, "exit");
      child.kill();
      await exit;
    }
  };
  try {
    for (let i = 0; i < 40 && child.exitCode === null; i++) {
      if (await fetch(base + "/agenda", { signal: AbortSignal.timeout(1000) }).then(response => response.ok, () => false)) return { base, stop };
      await wait(100);
    }
    throw new Error("isolated fixture did not start");
  } catch (error) { await stop(); throw error; }
}

async function contextAt(browser, base, width) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 },
    hasTouch: width < 600, isMobile: width < 600, deviceScaleFactor: 1,
    timezoneId: "America/Argentina/Buenos_Aires", reducedMotion: "reduce", serviceWorkers: "block" });
  await ctx.route("**/*", route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
  return ctx;
}

async function enter(page, base) {
  await page.goto(base + "/agenda#horarios");
  await page.locator("#agenda-key").fill(key);
  await page.locator("#agenda-key").press("Enter");
  await page.locator("[data-week-overview]").waitFor();
}

async function perf(browser, base, fixtureRows) {
  const context = await contextAt(browser, base, 390);
  try {
    await context.addInitScript(() => {
      window.reviewMetrics = { lcp: null, cls: 0, longTaskMs: 0 };
      for (const type of ["largest-contentful-paint", "layout-shift", "longtask"]) {
        const observer = new PerformanceObserver(list => {
          for (const item of list.getEntries()) {
            if (type === "largest-contentful-paint") reviewMetrics.lcp = item.startTime;
            if (type === "layout-shift" && !item.hadRecentInput) reviewMetrics.cls += item.value;
            if (type === "longtask") reviewMetrics.longTaskMs += item.duration;
          }
        });
        observer.observe({ type, buffered: true });
      }
    });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 40,
      downloadThroughput: 5 * 1024 * 1024 / 8, uploadThroughput: 2 * 1024 * 1024 / 8 });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await cdp.send("Performance.enable");
    await page.goto(base + "/agenda#horarios");
    await page.locator("#agenda-key").waitFor();
    await page.waitForFunction(() => performance.getEntriesByName("first-contentful-paint").length > 0);
    await wait(350);
    const paint = await page.evaluate(() => ({ ...window.reviewMetrics,
      fcp: performance.getEntriesByName("first-contentful-paint")[0].startTime }));
    await page.locator("#agenda-key").fill(key);
    let start = performance.now();
    await page.locator("#agenda-key").press("Enter");
    await page.locator("[data-week-overview]").waitFor();
    const agendaMs = performance.now() - start;
    const metrics = () => page.evaluate(() => {
      const resources = performance.getEntriesByType("resource").filter(entry => new URL(entry.name).origin === location.origin);
      return { requests: resources.length + 1, scriptCss: resources.filter(({ name }) => /\.(?:m?js|css)(?:\?|$)/.test(name))
        .reduce((sum, row) => sum + row.decodedBodySize, 0) };
    });
    const initial = await metrics();
    const cpuMetrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics
      .filter(row => ["ScriptDuration", "LayoutDuration", "RecalcStyleDuration", "TaskDuration"].includes(row.name))
      .map(row => [row.name, row.value]));
    const before = await cpuMetrics();
    const response = fixtureRows && page.waitForResponse(res => new URL(res.url()).pathname === "/api/agenda/admin/statistics");
    const statisticsStart = await page.evaluate(() => performance.now());
    start = performance.now();
    await page.locator('nav a[href="#estadisticas"]').press("Enter");
    await page.locator("[data-statistics-content]").getByRole("heading", { name: "Calidad de los datos" }).waitFor();
    const statisticsMs = performance.now() - start;
    const after = await cpuMetrics();
    const cpu = Object.fromEntries(Object.keys(before).map(name => [name, (after[name] - before[name]) * 1000]));
    if (response) {
      assert.equal((await (await response).json()).counts.completed, fixtureRows);
    }
    const statisticsBreakdown = await page.evaluate(from => ({
      rendered: performance.now() - from,
      domNodes: document.querySelectorAll("[data-statistics-content] *").length,
      resources: performance.getEntriesByType("resource").filter(row =>
        row.startTime >= from && new URL(row.name).origin === location.origin).map(row => ({
        route: new URL(row.name).pathname,
        elapsed: row.duration,
        responseWait: row.responseStart ? row.responseStart - row.requestStart : null,
        bytes: row.decodedBodySize
      }))
    }), statisticsStart);
    return { ...paint, agendaMs, statisticsMs, initial, statistics: await metrics(), statisticsBreakdown, cpu };
  } finally { await context.close(); }
}

async function accessibility(browser, base, tools, out) {
  const review = [];
  const navigation = [];
  for (const width of [320, 390, 768, 1024, 1440]) {
    const ctx = await contextAt(browser, base, width);
    try {
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      async function audit(name) {
        if (!(await page.evaluate(() => Boolean(window.axe)))) await page.addScriptTag({ path: path.join(tools, "axe-core", "axe.min.js") });
        const result = await page.evaluate(tags => axe.run(document, { runOnly: { type: "tag", values: tags } }), scopes);
        review.push({ name, width, rulesPassed: result.passes.length,
          overflow: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
          incomplete: result.incomplete.map(item => item.id),
          violations: result.violations.map(item => ({ id: item.id, impact: item.impact, targets: item.nodes.map(node => node.target) })) });
      }
      for (const route of ["/", "/enlaces", "/masajes", "/agenda", "/biblioteca-ejercicios.html"]) {
        await page.goto(base + route);
        if (route === "/biblioteca-ejercicios.html") await page.locator("#library-count").filter({ hasText: "400 de 400" }).waitFor();
        await audit(route);
        if (route === "/" || route === "/enlaces") {
          await page.locator("[data-booking-disclosure] > summary").press("Enter");
          await page.locator("[data-booking-form]").waitFor();
          const target = await page.locator("[data-booking-source]").boundingBox();
          assert.ok(target && target.height >= 44, "booking link target height");
          await audit(route + " · turnera");
        }
      }
      await page.goto(base + "/agenda");
      const created = await fetch(base + "/api/agenda/admin/clients", {
        method: "POST", signal: AbortSignal.timeout(3500), redirect: "error",
        headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create", first_name: "Ficha ficticia", last_name: "A11y " + width, communication_consent: false })
      });
      assert.equal(created.status, 201);
      await enter(page, base);
      const dashboardResources = () => page.evaluate(() => performance.getEntriesByType("resource")
        .filter(entry => new URL(entry.name).origin === location.origin)
        .map(({ name, decodedBodySize }) => ({ name: new URL(name).pathname, bytes: decodedBodySize })));
      for (const [name, route, modal] of modules) {
        const before = (await dashboardResources()).length;
        const tick = performance.now();
        await page.locator(`nav a[href="${route}"]`).press("Enter");
        await page.locator(route).waitFor();
        const elapsed = performance.now() - tick;
        const received = (await dashboardResources()).slice(before);
        navigation.push({ name, width, elapsed, requests: received.length,
          scriptBytes: received.filter(row => /\.(?:m?js|css)$/.test(row.name)).reduce((sum, row) => sum + row.bytes, 0) });
        await audit(name);
        if (modal) {
          await page.locator(modal).press("Enter");
          await page.locator("dialog[open]").waitFor();
          await audit(name + " · diálogo");
          await page.keyboard.press("Escape");
          await page.locator("dialog[open]").waitFor({ state: "hidden" });
        }
        const openModalities = page.locator("[data-open-modalities]");
        if (route === "#servicios" && await openModalities.isVisible()) {
          await openModalities.press("Enter");
          const dialog = page.locator("#catalog-modalities");
          await dialog.waitFor();
          await audit("Modalidades · lugares");
          await dialog.locator('[data-modality-mode="rules"]').press("Enter");
          await audit("Modalidades · servicio");
          await page.keyboard.press("Escape");
          await dialog.waitFor({ state: "hidden" });
          assert(await openModalities.evaluate(node => document.activeElement === node), "modality modal restores focus");
        }
        if (route === "#clientes") {
          await page.getByRole("button", { name: new RegExp("Ficha ficticia A11y " + width) }).press("Enter");
          await page.locator("[data-client-profile]").waitFor();
          await audit("Clientes · ficha");
          await page.getByText("Seguimiento y mensajes", { exact: true }).press("Enter");
          await page.getByRole("button", { name: "Editar plantillas" }).waitFor();
          await audit("Fidelización · ficha");
          await page.getByRole("button", { name: "Nueva tarea" }).press("Enter");
          await page.locator("#followup-dialog").waitFor();
          await audit("Fidelización · diálogo");
          await page.keyboard.press("Escape");
          await page.locator("dialog[open]").waitFor({ state: "hidden" });
        }
      }
      await page.locator("[data-planning] > summary").press("Enter");
      await page.getByRole("button", { name: "Nueva meta" }).waitFor();
      await page.getByText("Simulador comercial", { exact: true }).press("Enter");
      await audit("Metas y simulador");
      await page.getByRole("button", { name: "Nueva meta" }).press("Enter");
      await page.locator("#planning-goal").waitFor();
      await audit("Metas · diálogo");
      await page.screenshot({ path: path.join(out, "metas-" + width + ".png") });
      await page.keyboard.press("Escape");
      assert.deepEqual(errors, [], "uncaught page errors");
    } finally { await ctx.close(); }
  }
  return { review, navigation };
}

async function lighthouseReview(base, tools, output) {
  const absolute = (name, entry) => pathToFileURL(path.join(tools, name, entry));
  const lh = (await import(absolute("lighthouse", "core/index.js"))).default;
  const { launch: chromeLaunch } = await import(absolute("chrome-launcher", "dist/index.js"));
  const desktop = (await import(absolute("lighthouse", "core/config/desktop-config.js"))).default;
  const chrome = await chromeLaunch({ chromeFlags: ["--headless=new", ...flags,
    "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1",
    "--disable-background-networking"] });
  try {
    const result = await lh(base + "/agenda", { port: chrome.port, logLevel: "error", output: "json",
      onlyCategories: ["performance", "accessibility"], blockedUrlPatterns: ["https://*"] }, desktop);
    const { audits, categories, runtimeError } = result.lhr;
    fs.writeFileSync(output, JSON.stringify(result.lhr, null, 2));
    return { error: runtimeError?.code ?? null, performance: categories.performance.score,
      accessibility: categories.accessibility.score, fcp: audits["first-contentful-paint"].numericValue ?? null,
      lcp: audits["largest-contentful-paint"].numericValue ?? null, cls: audits["cumulative-layout-shift"].numericValue ?? null,
      tbt: audits["total-blocking-time"].numericValue ?? null };
  } finally { await chrome.kill(); }
}

async function run() {
  const mode = process.env.TOSILAB_QA_UI_MODE;
  const compare = mode === "statistics";
  const lighthouseOnly = mode === "lighthouse";
  const performanceOnly = mode === "performance";
  const tools = process.env.TOSILAB_QA_UI_TOOLS;
  if (!compare && !performanceOnly) {
    assert.ok(path.isAbsolute(tools ?? ""), "Set TOSILAB_QA_UI_TOOLS to the local node_modules with Lighthouse and axe-core");
    assert.equal(require(path.join(tools, "axe-core", "package.json")).version, "4.14.0");
    assert.equal(require(path.join(tools, "lighthouse", "package.json")).version, "13.6.0");
  }
  const { chromium } = toolchain();
  const out = fs.mkdtempSync(path.join(tmpdir(), "tosilab-ui-review-"));
  const baseRef = git(["rev-parse", process.env.TOSILAB_QA_UI_BASE || (compare ? "da06e38" : "ea209e3")]);
  const candidateRef = git(["rev-parse", process.env.TOSILAB_QA_UI_CANDIDATE || "HEAD"]);
  assert.notEqual(baseRef, candidateRef);
  const cleanup = [];
  console.log("UI review artifacts:", out);
  try {
    const fixtureRows = compare ? 5000 : 0;
    const fixtureDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
    const start = directory => launch(directory, fixtureRows ? seedStatistics(directory, fixtureRows, fixtureDay) : null);
    const baseline = await start(snapshot(baseRef, out));
    cleanup.push(baseline.stop);
    const candidate = await start(snapshot(candidateRef, out));
    cleanup.push(candidate.stop);
    const browser = lighthouseOnly ? null : await chromium.launch({ channel: "chrome", args: flags });
    if (browser) cleanup.push(() => browser.close());
    const measurements = { baseline: [], candidate: [] };
    if (!lighthouseOnly && mode !== "accessibility") for (let i = 0; i < (compare ? 10 : 5); i++) {
      for (const name of i % 2 ? ["candidate", "baseline"] : ["baseline", "candidate"]) {
        measurements[name].push(await perf(browser, name === "baseline" ? baseline.base : candidate.base, fixtureRows));
      }
    }
    const { review: axe, navigation } = compare || lighthouseOnly || performanceOnly
      ? { review: [], navigation: [] } : await accessibility(browser, candidate.base, tools, out);
    const report = { baseRef, candidateRef, chrome: browser?.version(), fixtureRows, measurements, axe, navigation };
    if (!compare && !performanceOnly && mode !== "accessibility") {
      report.lighthouse = {};
      for (const [name, instance] of [["baseline", baseline], ["candidate", candidate]]) {
        try { report.lighthouse[name] = await lighthouseReview(instance.base, tools, path.join(out, "lighthouse-" + name + ".json")); }
        catch (error) { report.lighthouse[name] = { error: error.code || error.message }; }
      }
    }
    const results = path.join(out, "ui-review.json");
    fs.writeFileSync(results, JSON.stringify(report, null, 2) + "\n");
    console.log("UI review saved:", results);
    if (axe.some(row => row.overflow || row.violations.length) ||
        Object.values(report.lighthouse || {}).some(item => item.error || item.performance == null)) process.exitCode = 1;
  } finally { for (const stop of cleanup.reverse()) await stop(); }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
