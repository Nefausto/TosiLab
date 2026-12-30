const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { randomBytes } = require("node:crypto");

const [mode = "check", ...extra] = process.argv.slice(2);
assert.ok(["check", "serve"].includes(mode) && !extra.length, "Use check or serve; no Wrangler arguments are accepted");
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "tosilab-026-staging-"));
const archive = path.join(cwd, "source.tar");
function local(command, args, directory, env) {
  const run = spawnSync(command, args, { cwd: directory, env, stdio: "inherit" });
  if (run.error) throw run.error;
  assert.equal(run.status, 0, command);
}
local("git", ["archive", "--format=tar", "--output=" + archive, "HEAD"], __dirname);
local("tar", ["-xf", archive, "-C", cwd], cwd);
// The public pages are generated from HEAD with the dependencies already installed here.
fs.symlinkSync(path.join(__dirname, "node_modules"), path.join(cwd, "node_modules"), "junction");
const configPath = path.join(cwd, "wrangler.staging.jsonc");
const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
assert.equal(config.name, "tosilab-staging");
assert.equal(config.main, "cloudflare-worker.mjs");
assert.equal(config.workers_dev, false);
assert.equal(config.preview_urls, false);
assert.equal(config.assets.directory, "./.cloudflare-staging");
assert.deepEqual(config.durable_objects.bindings, [{ name: "CALENDAR", class_name: "BookingCalendar" }]);
assert.deepEqual(config.migrations, [{ tag: "v1", new_sqlite_classes: ["BookingCalendar"] }]);
assert.deepEqual(Object.keys(config).sort(), ["assets", "compatibility_date", "compatibility_flags", "durable_objects",
  "main", "migrations", "name", "preview_urls", "secrets", "vars", "workers_dev"]);
assert.ok(Object.keys(config.vars).every(name => /^TOSILAB_(HOLD_|ACTIVE_HOLDS_|ADMIN_)/.test(name)));
assert.doesNotMatch(JSON.stringify(config), /tosilab\.com\.ar|GCAL_WEBHOOK|TOSILAB_FUNNEL|script_name|remote/i);

const env = Object.fromEntries(Object.entries(process.env)
  .filter(([name]) => !/^(CLOUDFLARE_|CF_|TOSILAB_|GCAL_WEBHOOK_|WRANGLER_)/i.test(name)));
Object.assign(env, { CI: "true", WRANGLER_SEND_METRICS: "false" });
local(process.execPath, ["reorganizar.cjs", "--staging"], cwd, env);
assert.ok(fs.existsSync(path.join(cwd, ".cloudflare-staging", "qa-contact.html")));
const assets = fs.readFileSync(path.join(cwd, ".cloudflare-staging", ".assetsignore"), "utf8");
assert.match(assets, /^!\/biblioteca-ejercicios\.html$/m);
assert.doesNotMatch(assets, /ejercicios-demo|agenda-intake|preview-integral|verificar-respaldo/);
console.log("Staging local: namespace propio, sin rutas, credenciales reales ni webhook.");
if (mode === "serve") {
  for (const file of fs.readdirSync(cwd)) {
    assert.ok(!/^(?:\.env|\.dev\.vars)(?:\.|$)/i.test(file) || file.endsWith(".example"),
      "The staging checkout must contain no credential files");
  }
  const packageRoot = (env.PATH || env.Path || "").split(path.delimiter).filter(dir => path.basename(dir) === ".bin")
    .map(dir => path.resolve(dir, "../wrangler"))
    .find(dir => fs.existsSync(path.join(dir, "package.json")) &&
      JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")).version === "4.171.0");
  assert.ok(packageRoot, "Run with the pinned local Wrangler 4.171.0");
  const state = fs.mkdtempSync(path.join(os.tmpdir(), "tosilab-026-staging-"));
  console.log("SQLite ficticia independiente:", state);
  const run = spawnSync(process.execPath, [path.join(packageRoot, "bin/wrangler.js"), "dev", "--local",
    "--ip", "127.0.0.1", "--port", "8799", "--config", configPath, "--persist-to", state,
    "--var", "TOSILAB_AGENDA_KEY:staging-ficticia-solo-local",
    "--var", "TOSILAB_RATE_LIMIT_HMAC_KEY:" + randomBytes(32).toString("hex")],
  { cwd, env, stdio: "inherit" });
  process.exitCode = run.status ?? (run.signal === "SIGINT" ? 0 : 1);
}
