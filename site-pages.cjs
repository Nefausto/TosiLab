const { spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { publicPages } = require("./business-location.cjs");

const root = __dirname;
const output = path.join(root, "dist");
const stamp = path.join(output, ".fingerprint");
const lock = path.join(root, ".site-build.lock");
const inputs = ["src", "astro.config.mjs", "pnpm-lock.yaml", "business-location.cjs", "script.js", "styles.css", "mascot.js", "mascot.css"];

function fingerprint() {
  const hash = createHash("sha256");
  const visit = name => {
    const file = path.join(root, name);
    if (!fs.existsSync(file)) return;
    if (fs.statSync(file).isDirectory()) return fs.readdirSync(file).sort().forEach(entry => visit(name + "/" + entry));
    hash.update(name + "\0").update(fs.readFileSync(file)).update("\0");
  };
  inputs.forEach(visit);
  return hash.digest("hex");
}

/** A page belongs to Astro once it has a source in src/pages; until then it is the HTML file in the root. */
const isGenerated = file => publicPages.includes(file)
  && fs.existsSync(path.join(root, "src", "pages", file.replace(/\.html$/, ".astro")));

const isCurrent = expected => fs.existsSync(stamp) && fs.readFileSync(stamp, "utf8") === expected
  && publicPages.filter(isGenerated).every(file => fs.existsSync(path.join(output, file)));

function build(expected) {
  const astro = path.join(root, "node_modules", "astro");
  if (!fs.existsSync(astro)) throw new Error("Faltan las dependencias del sitio. Ejecutá: pnpm install");
  const { bin } = JSON.parse(fs.readFileSync(path.join(astro, "package.json"), "utf8"));
  const result = spawnSync(process.execPath, [path.join(astro, typeof bin === "string" ? bin : bin.astro), "build"], {
    cwd: root, encoding: "utf8", env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" }
  });
  if (result.status !== 0) throw new Error("Astro no pudo generar el sitio:\n" + result.stdout + result.stderr);
  fs.writeFileSync(stamp, expected);
}

/**
 * Generates the pages already moved to Astro, only when their sources changed.
 * Tests run in parallel processes, so only one of them builds while the others wait.
 * The lock is an empty SQLite file: the system releases it when its process ends, even if it is killed.
 */
function ensurePages() {
  if (!publicPages.some(isGenerated)) return;
  const expected = fingerprint();
  if (isCurrent(expected)) return;
  const mutex = new DatabaseSync(lock, { timeout: 90_000 });
  try {
    mutex.exec("BEGIN IMMEDIATE");
    if (!isCurrent(expected)) build(expected);
  } finally { mutex.close(); }
}

/** Path of a page's HTML, wherever it comes from. */
function pagePath(file) {
  if (!isGenerated(file)) return path.join(root, file);
  ensurePages();
  return path.join(output, file);
}

module.exports = { ensurePages, pagePath };
