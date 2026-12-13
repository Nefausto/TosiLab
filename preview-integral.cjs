const assert = require("node:assert/strict");
const { spawn, spawnSync } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const { networkInterfaces } = require("node:os");
const path = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");
const { applyApprovedCatalog } = require("./aplicar-catalogo-local.cjs");

const host = process.argv[2] ?? "127.0.0.1";
const port = Number(process.argv[3] ?? 5442);
const privateIPv4 = /^(?:127\.0\.0\.1|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/;
const local = Object.values(networkInterfaces()).flat().find(entry => entry?.family === "IPv4" && entry.address === host);
assert(local && privateIPv4.test(host), "Choose an explicit private IPv4 address assigned to this computer.");
assert(Number.isInteger(port) && port > 1024 && port < 65536, "Choose a local preview port.");
const key = process.env.TOSILAB_PREVIEW_KEY;
assert(/^[a-zA-Z0-9_-]{16,128}$/.test(key || ""), "Set a unique fictional TOSILAB_PREVIEW_KEY before starting.");

const config = JSON.parse(fs.readFileSync(path.join(__dirname, "wrangler.staging.jsonc"), "utf8"));
assert.equal(config.name, "tosilab-staging");
assert.equal(config.workers_dev, false);
assert.equal(config.preview_urls, false);
assert(!config.routes && !config.route && !config.env);
assert.deepEqual(config.durable_objects.bindings, [{ name: "CALENDAR", class_name: "BookingCalendar" }]);
assert.equal(config.assets.directory, "./.cloudflare-staging");
assert(!fs.readdirSync(__dirname).some(file => /^(?:\.env|\.dev\.vars)(?:\.|$)/i.test(file)),
  "Use the clean review checkout; do not start next to real bindings or credential files.");

const fromPath = (process.env.PATH || "").split(path.delimiter).map(dir => path.join(dir, "../wrangler/bin/wrangler.js"))
  .find(file => fs.existsSync(file));
const wrangler = path.resolve(process.env.TOSILAB_WRANGLER_CLI || fromPath || "node_modules/wrangler/bin/wrangler.js");
assert.equal(require(path.join(path.dirname(wrangler), "../package.json")).version, "4.171.0");
const env = Object.fromEntries(Object.entries(process.env)
  .filter(([name]) => !/^(?:CLOUDFLARE_|CF_API_|TOSILAB_|GCAL_WEBHOOK_)/i.test(name)));
Object.assign(env, { CI: "true", WRANGLER_SEND_METRICS: "false" });
const asNumber = ip => ip.split(".").reduce((result, part) => (result << 8) | Number(part), 0);
const mask = asNumber(local.netmask);
const network = asNumber(host) & mask;
const state = path.join(__dirname, ".wrangler");
fs.mkdirSync(state, { recursive: true });

async function launch() {
  const build = spawnSync(process.execPath, ["reorganizar.cjs", "--staging"], { cwd: __dirname, env, stdio: "inherit" });
  assert.equal(build.status, 0, "Local packaging failed.");
  const probe = http.createServer();
  await new Promise(resolve => probe.listen(0, "127.0.0.1", resolve));
  const backend = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const scratchState = fs.mkdtempSync(path.join(state, "integral-fixture-"));
  const worker = spawn(process.execPath, [wrangler, "dev", "--config", "wrangler.staging.jsonc",
    "--local", "--ip", "127.0.0.1", "--port", String(backend), "--persist-to", scratchState,
    "--var", "TOSILAB_AGENDA_KEY:" + key, "--var", "TOSILAB_RATE_LIMIT_HMAC_KEY:" + randomBytes(32).toString("hex")],
  { cwd: __dirname, env, stdio: "ignore", windowsHide: true });
  function stop() {
    if (!worker.pid || worker.exitCode !== null) return;
    if (process.platform === "win32") {
      spawnSync("taskkill.exe", ["/PID", String(worker.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    } else worker.kill();
  }
  process.on("exit", stop);
  process.on("SIGINT", () => process.exit(0));
  process.on("SIGTERM", () => process.exit(0));
  for (let retry = 0; retry < 60; retry++) {
    if (worker.exitCode !== null) throw new Error("Isolated local Worker exited.");
    const response = await fetch("http://127.0.0.1:" + backend + "/enlaces", { signal: AbortSignal.timeout(500) }).catch(() => null);
    if (response?.ok) break;
    if (retry === 59) throw new Error("Isolated local Worker did not start.");
    await wait(250);
  }

  const options = await applyApprovedCatalog({ port: backend, key, localWorker: true });
  console.log(options + " opciones del catálogo aprobado en la SQLite ficticia.");
  const server = http.createServer((req, res) => {
    const remote = req.socket.remoteAddress ?? "";
    if (!privateIPv4.test(remote) || (asNumber(remote) & mask) !== network) {
      return res.writeHead(403).end("Vista local: red no autorizada.");
    }
    if (!req.url?.startsWith("/") || req.url.startsWith("//") ||
        !["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"].includes(req.method)) return res.writeHead(405).end();
    // Keep origin metadata derived from the socket and the upstream fixed to loopback.
    const headers = { ...req.headers, host: "127.0.0.1:" + backend, "cf-connecting-ip": remote };
    for (const name of ["connection", "upgrade", "transfer-encoding", "forwarded", "x-forwarded-for", "x-tosilab-origin-key"]) delete headers[name];
    const request = http.request({ hostname: "127.0.0.1", port: backend, method: req.method,
      path: req.url, headers }, upstream => {
      res.writeHead(upstream.statusCode, { ...upstream.headers, "x-robots-tag": "noindex, nofollow" });
      upstream.pipe(res);
    });
    request.on("error", () => { if (!res.headersSent) res.writeHead(502); res.end("Vista local no disponible."); });
    req.on("aborted", () => request.destroy());
    req.pipe(request);
  });
  server.on("error", error => { console.error(error.message); process.exit(1); });
  worker.on("exit", () => process.exit(1));
  server.listen(port, host, () => {
    console.log("TOSI LAB local: http://" + host + ":" + port + "/ · Agenda /agenda");
  });
}

launch().catch(error => { console.error(error.message); process.exit(1); });
