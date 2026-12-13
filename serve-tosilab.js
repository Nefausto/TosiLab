const http = require("node:http");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { createAgenda, json, rateLimitsFromEnv, cleanExpiredState } = require("./agenda");
const { createOriginKey } = require("./origin-context");
const { calendarOptions } = require("./agenda-calendar");
const { DatabaseSync } = require("node:sqlite");
const mascot = require("./assets/mascot/frames.json");
const publicPreview = process.env.TOSILAB_PUBLIC_PREVIEW === "1";
const publicHost = process.env.TOSILAB_PREVIEW_LAN_HOST;
const assetRoot = publicPreview && process.env.TOSILAB_PREVIEW_ASSET_ROOT
  ? path.resolve(process.env.TOSILAB_PREVIEW_ASSET_ROOT) : __dirname;
if (publicPreview && !/^(192\.168\.\d{1,3}\.(?:[1-9]|[1-9]\d|1\d\d|2[0-4]\d|25[0-4])|127\.0\.0\.1)$/.test(publicHost || "")) {
  throw new Error("Specify a private IPv4 address for TOSILAB_PREVIEW_LAN_HOST");
}
const adminKey = publicPreview ? undefined : process.env.TOSILAB_AGENDA_KEY;
const limits = rateLimitsFromEnv(process.env);
const database = adminKey
  ? new DatabaseSync(process.env.TOSILAB_AGENDA_DB || path.join(__dirname, ".tosilab-agenda.sqlite"))
  : null;
const agenda = database ? createAgenda(database, "Bearer " + adminKey, {
  originHmacConfigured: Boolean(process.env.TOSILAB_RATE_LIMIT_HMAC_KEY),
  localFunnel: process.env.TOSILAB_FUNNEL_LOCAL === "1",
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
  ["/agenda-panel.css", ["agenda-panel.css", "text/css; charset=utf-8"]],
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

const port = Number(process.env.TOSILAB_PORT || 5184);

http.createServer(async (request, response) => {
  const route = request.url.split("?")[0];
  if (publicPreview) {
    const address = request.socket.remoteAddress;
    if (!address?.startsWith(publicHost.slice(0, publicHost.lastIndexOf(".") + 1))) {
      response.writeHead(403).end();
      return;
    }
    if (!/^\/(?:|(?:index|enlaces|masajes)(?:\.html)?|styles\.css|script\.js|mascot\.(?:css|js))$/.test(route) &&
        !route.startsWith("/assets/")) {
      response.writeHead(404).end();
      return;
    }
    response.setHeader("X-Robots-Tag", "noindex, nofollow");
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Content-Security-Policy", "connect-src 'self'; frame-src 'none'; form-action 'none'");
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
  const file = files.get(route);
  if (!file || !["GET", "HEAD"].includes(request.method)) {
    response.writeHead(404).end();
    return;
  }

  try {
    const [filename, type] = file;
    const content = await readFile(path.join(assetRoot, filename));
    response.writeHead(200, { "Content-Type": type, "Content-Length": content.length });
    response.end(request.method === "HEAD" ? undefined : content);
  } catch {
    response.writeHead(500).end();
  }
}).listen(port, publicPreview ? publicHost : "127.0.0.1");
