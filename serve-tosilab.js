const http = require("node:http");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { createAgenda, json, rateLimitsFromEnv, cleanExpiredState } = require("./agenda");
const { createOriginKey } = require("./origin-context");
const { calendarOptions } = require("./agenda-calendar");
const { DatabaseSync } = require("node:sqlite");
const { ensurePages, pagePath } = require("./site-pages.cjs");
const mascot = require("./assets/mascot/frames.json");
const adminKey = process.env.TOSILAB_AGENDA_KEY;
const limits = rateLimitsFromEnv(process.env);
const agendaPath = process.env.TOSILAB_AGENDA_DB || path.join(__dirname, ".tosilab-agenda.sqlite");
const reviewMode = process.env.TOSILAB_REVIEW_FIXTURES === "1";
const reviewPacks = process.env.TOSILAB_REVIEW_PACKS === "1";
if (reviewPacks && !reviewMode) throw new Error("La revisión de Packs requiere el modo de datos ficticios.");
if (reviewMode && (!adminKey || agendaPath !== ":memory:" || process.env.GCAL_WEBHOOK_URL || process.env.GCAL_WEBHOOK_SECRET)) {
  throw new Error("La revisión requiere clave ficticia, SQLite en memoria y Calendar desconectado.");
}
const reviewPages = reviewMode && require("./ejercicios-demo-assets.cjs")
  .exerciseDemoAssets(require("node:fs").readFileSync(path.join(__dirname, "ejercicios-demo.html"), "utf8"));
const staticRoot = reviewMode ? path.join(__dirname, ".cloudflare-staging") : __dirname;
if (reviewMode) {
  const build = require("node:child_process").spawnSync(process.execPath,
    [path.join(__dirname, "reorganizar.cjs"), "--staging"], { stdio: "inherit" });
  if (build.status !== 0) throw new Error("No se puede iniciar la revisión sin los enlaces externos simulados.");
}
if (!reviewMode) ensurePages();
const database = adminKey
  ? new DatabaseSync(agendaPath)
  : null;
const agenda = database ? createAgenda(database, "Bearer " + adminKey, {
  originHmacConfigured: Boolean(process.env.TOSILAB_RATE_LIMIT_HMAC_KEY),
  localFunnel: process.env.TOSILAB_FUNNEL_LOCAL === "1",
  localPacks: reviewPacks,
  calendar: calendarOptions(process.env),
  limits
}) : null;
if (reviewMode) {
  const seed = database.prepare(`INSERT INTO agenda_clients
    (id, first_name, last_name, name_key, reverse_name_key, created_at, updated_at)
    VALUES (?, ?, 'Ejemplo', ?, ?, ?, ?)`);
  const now = Date.now();
  seed.run("00000000-0000-4000-8000-000000000001", "María", "maria ejemplo", "ejemplo maria", now, now);
  seed.run("00000000-0000-4000-8000-000000000002", "Julián", "julian ejemplo", "ejemplo julian", now, now);
  if (reviewPacks) {
    database.prepare("UPDATE booking_catalog SET booking_mode = 'appointment', duration_minutes = 60 WHERE id = ?")
      .run("Pack Recuperación");
  }
}
if (database) {
  const cleanupTimer = setInterval(() => cleanExpiredState(database, Date.now(), limits), 60_000);
  cleanupTimer.unref();
}

const files = new Map([
  ["/masajes", ["masajes.html", "text/html; charset=utf-8"]],
  ["/masajes.html", ["masajes.html", "text/html; charset=utf-8"]],
  ["/enlaces", ["enlaces.html", "text/html; charset=utf-8"]],
  ["/enlaces.html", ["enlaces.html", "text/html; charset=utf-8"]],
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/robots.txt", ["robots.txt", "text/plain; charset=utf-8"]],
  ["/sitemap.xml", ["sitemap.xml", "application/xml; charset=utf-8"]],
  ["/assets/og-inicio.jpg", ["assets/og-inicio.jpg", "image/jpeg"]],
  ["/assets/og-masajes.jpg", ["assets/og-masajes.jpg", "image/jpeg"]],
  ["/assets/og-enlaces.jpg", ["assets/og-enlaces.jpg", "image/jpeg"]],
  ["/assets/apple-touch-icon.png", ["assets/apple-touch-icon.png", "image/png"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/script.js", ["script.js", "text/javascript; charset=utf-8"]],
  ["/agenda-funnel-web.js", ["agenda-funnel-web.js", "text/javascript; charset=utf-8"]],
  ["/mascot.js", ["mascot.js", "text/javascript; charset=utf-8"]],
  ["/mascot.css", ["mascot.css", "text/css; charset=utf-8"]],
  ["/assets/review-stars.webp", ["assets/review-stars.webp", "image/webp"]],
  ["/assets/plaza-moreno-preview.webp", ["assets/plaza-moreno-preview.webp", "image/webp"]],
  ["/assets/mascot/frames.json", ["assets/mascot/frames.json", "application/json"]],
  ...Object.keys(mascot.frames).map(name => {
    const file = "assets/mascot/" + name + ".webp";
    return ["/" + file, [file, "image/webp"]];
  }),
  ["/agenda", ["agenda.html", "text/html; charset=utf-8"]],
  ["/agenda-admin.js", ["agenda-admin.js", "text/javascript; charset=utf-8"]],
  ["/agenda-statistics-ui.js", ["agenda-statistics-ui.js", "text/javascript; charset=utf-8"]],
  ["/agenda-statistics-export.mjs", ["agenda-statistics-export.mjs", "text/javascript; charset=utf-8"]],
  ["/agenda-clients-ui.js", ["agenda-clients-ui.js", "text/javascript; charset=utf-8"]],
  ["/agenda-followups-ui.js", ["agenda-followups-ui.js", "text/javascript; charset=utf-8"]],
  ["/agenda-planning-ui.js", ["agenda-planning-ui.js", "text/javascript; charset=utf-8"]],
  ["/agenda-attribution-ui.js", ["agenda-attribution-ui.js", "text/javascript; charset=utf-8"]],
  ["/agenda-finance-ui.js", ["agenda-finance-ui.js", "text/javascript; charset=utf-8"]],
  ["/agenda-finance-report-ui.js", ["agenda-finance-report-ui.js", "text/javascript; charset=utf-8"]],
  ["/agenda-vouchers-ui.js", ["agenda-vouchers-ui.js", "text/javascript; charset=utf-8"]],
  ["/agenda-voucher-art.mjs", ["agenda-voucher-art.mjs", "text/javascript; charset=utf-8"]],
  ["/agenda-panel.css", ["agenda-panel.css", "text/css; charset=utf-8"]],
  ["/assets/qrcode-generator-2.0.4.mjs", ["assets/qrcode-generator-2.0.4.mjs", "text/javascript; charset=utf-8"]],
  ["/assets/logo-tosilab.png", ["assets/logo-tosilab.png", "image/png"]],
  ["/assets/logo-tosilab.webp", ["assets/logo-tosilab.webp", "image/webp"]],
  ["/assets/tosilab-favicon.png", ["assets/tosilab-favicon.png", "image/png"]],
  ["/assets/tosilab-favicon.webp", ["assets/tosilab-favicon.webp", "image/webp"]],
  ["/assets/tosilab-monograma.png", ["assets/tosilab-monograma.png", "image/png"]],
  ["/assets/tosilab-monograma.webp", ["assets/tosilab-monograma.webp", "image/webp"]],
  ["/assets/hero-masaje-terapeutico.png", ["assets/hero-masaje-terapeutico.png", "image/png"]],
  ["/assets/hero-masaje-terapeutico.webp", ["assets/hero-masaje-terapeutico.webp", "image/webp"]],
  ["/assets/tosilab-foto-portada.png", ["assets/tosilab-foto-portada.png", "image/png"]],
  ["/assets/tosilab-masaje-portada.png", ["assets/tosilab-masaje-portada.png", "image/png"]],
  ["/assets/tosilab-masaje-portada.webp", ["assets/tosilab-masaje-portada.webp", "image/webp"]],
  ["/assets/tosilab-foto-portada.webp", ["assets/tosilab-foto-portada.webp", "image/webp"]]
]);

const exerciseTypes = new Map([
  ["/biblioteca-ejercicios.html", "text/html; charset=utf-8"],
  ["/biblioteca-ejercicios.css", "text/css; charset=utf-8"],
  ["/biblioteca-ejercicios.js", "text/javascript; charset=utf-8"],
  ["/ejercicios-catalogo.js", "text/javascript; charset=utf-8"]
]);
if (reviewMode) {
  files.set("/qa-contact", ["qa-contact.html", "text/html; charset=utf-8"]);
  files.delete("/sitemap.xml");
}
const port = Number(process.env.TOSILAB_PORT || 5184);
const reviewTypes = { "ejercicios-demo.html": "text/html; charset=utf-8",
  "ejercicios-demo.css": "text/css; charset=utf-8", "ejercicios-demo.js": "text/javascript; charset=utf-8" };
const reviewHeaders = {
  "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer", "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'"
};

http.createServer(async (request, response) => {
  const route = request.url.split("?")[0];
  if (reviewPages && Object.hasOwn(reviewTypes, route.slice(1)) && ["GET", "HEAD"].includes(request.method)) {
    const filename = route.slice(1);
    response.writeHead(200, { "Content-Type": reviewTypes[filename], "X-Robots-Tag": "noindex, nofollow", "Cache-Control": "no-store" });
    return response.end(request.method === "HEAD" ? undefined : reviewPages[filename]);
  }
  if (route.startsWith("/api/agenda/")) {
    try {
      if (!agenda) return json(response, 503, { error: "agenda_disabled" });
      const originKey = createOriginKey(process.env.TOSILAB_RATE_LIMIT_HMAC_KEY, request.socket.remoteAddress);
      return await agenda(request, response, new URL(request.url, "http://localhost"), originKey);
    } catch {
      console.error("Agenda request failed.");
      return json(response, 500, { error: "agenda_error" });
    }
  }
  if (exerciseTypes.has(route) && ["GET", "HEAD"].includes(request.method)) {
    try {
      const filename = route.slice(1);
      const content = await readFile(path.join(staticRoot, filename));
      response.writeHead(200, { "Content-Type": exerciseTypes.get(route), "X-Robots-Tag": "noindex, nofollow", "Cache-Control": "no-store" });
      response.end(request.method === "HEAD" ? undefined : content);
    } catch {
      response.writeHead(500).end();
    }
    return;
  }
  const file = files.get(route);
  if (!file || !["GET", "HEAD"].includes(request.method)) {
    response.writeHead(404).end();
    return;
  }

  try {
    const [filename, type] = file;
    let content = await readFile(reviewMode ? path.join(staticRoot, filename) : pagePath(filename));
    if (reviewMode && route === "/agenda") {
      let html = content.toString().replace(/<!-- entrega-local:(pacientes|anamnesis|planillas) -->/g,
        (_, view) => '<p><a href="/ejercicios-demo.html?vista=' + view + '">Abrir revisión con datos ficticios</a></p>');
      if (reviewPacks) html = html.replace("<body>", "<body data-review-packs>");
      content = Buffer.from(html);
    }
    response.writeHead(200, { "Content-Type": type, "Content-Length": content.length,
      ...(reviewMode ? reviewHeaders : route === "/agenda" ? { "X-Robots-Tag": "noindex, nofollow" } : {}) });
    response.end(request.method === "HEAD" ? undefined : content);
  } catch {
    response.writeHead(500).end();
  }
}).listen(port, "127.0.0.1");
