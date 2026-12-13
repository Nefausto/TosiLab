const http = require("node:http");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { createAgenda, json, rateLimitsFromEnv, cleanExpiredState } = require("./agenda");
const { createOriginKey } = require("./origin-context");
const { calendarOptions } = require("./agenda-calendar");
const { DatabaseSync } = require("node:sqlite");
const mascot = require("./assets/mascot/frames.json");
const { exerciseDemoAssets } = require("./ejercicios-demo-assets.cjs");
const { createIntake } = require("./agenda-intake.cjs");
const adminKey = process.env.TOSILAB_AGENDA_KEY;
const limits = rateLimitsFromEnv(process.env);
const agendaPath = process.env.TOSILAB_AGENDA_DB || path.join(__dirname, ".tosilab-agenda.sqlite");
const intakePath = process.env.TOSILAB_INTAKE_DEMO_DB;
if (intakePath && intakePath !== ":memory:" && path.resolve(intakePath) === path.resolve(agendaPath)) {
  throw new Error("La base de anamnesis de prueba debe estar separada de Agenda.");
}
const database = adminKey
  ? new DatabaseSync(agendaPath)
  : null;
const intake = database && intakePath ? createIntake(new DatabaseSync(intakePath), json) : null;
const agenda = database ? createAgenda(database, "Bearer " + adminKey, {
  originHmacConfigured: Boolean(process.env.TOSILAB_RATE_LIMIT_HMAC_KEY),
  localFunnel: process.env.TOSILAB_FUNNEL_LOCAL === "1",
  intake,
  calendar: calendarOptions(process.env),
  limits
}) : null;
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
  ["/assets/plaza-moreno-preview.webp", ["assets/plaza-moreno-preview.webp", "image/webp"]],
  ["/assets/review-stars.webp", ["assets/review-stars.webp", "image/webp"]],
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
  ["/ejercicios-demo.html", "text/html; charset=utf-8"],
  ["/ejercicios-demo.css", "text/css; charset=utf-8"],
  ["/ejercicios-demo.js", "text/javascript; charset=utf-8"],
  ["/ejercicios-catalogo.js", "text/javascript; charset=utf-8"]
]);
const port = Number(process.env.TOSILAB_PORT || 5184);

http.createServer(async (request, response) => {
  const route = request.url.split("?")[0];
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
      const content = filename === "ejercicios-catalogo.js"
        ? await readFile(path.join(__dirname, filename))
        : exerciseDemoAssets(await readFile(path.join(__dirname, "ejercicios-demo.html"), "utf8"))[filename];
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
    const content = await readFile(path.join(__dirname, filename));
    response.writeHead(200, { "Content-Type": type, "Content-Length": content.length,
      ...(route === "/agenda" ? { "X-Robots-Tag": "noindex, nofollow" } : {}) });
    response.end(request.method === "HEAD" ? undefined : content);
  } catch {
    response.writeHead(500).end();
  }
}).listen(port, "127.0.0.1");
