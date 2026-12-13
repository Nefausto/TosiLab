const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const host = process.argv[2] || "127.0.0.1";
const port = Number(process.argv[3] || 5436);
if (!/^(?:127\.0\.0\.1|192\.168\.(?:\d{1,3}\.)\d{1,3}|10\.(?:\d{1,3}\.){2}\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/.test(host)) {
  throw new Error("Use loopback or an explicit private IPv4 address");
}
const published = "3c5e21d1e87d696bca1b44df6807d97558d6f2ca";
const local = file => fs.readFileSync(path.join(__dirname, file));
const original = file => execFileSync("git", ["show", published + ":" + file], { cwd: __dirname });
const manifest = JSON.parse(local("assets/mascot/frames.json"));
const assets = new Set([
  "enlaces-mascot.js", "enlaces-mascot.css", "script.js", "styles.css",
  "assets/mascot/frames.json", "assets/apple-touch-icon.png", "assets/og-enlaces.jpg",
  ...Object.keys(manifest.frames).map(name => "assets/mascot/" + name + ".webp"),
  ...["logo-tosilab", "tosilab-monograma", "tosilab-favicon", "tosilab-masaje-portada"]
    .flatMap(name => ["assets/" + name + ".webp", "assets/" + name + ".png"]),
  "assets/plaza-moreno-preview.webp", "assets/review-stars.webp"
]);
const instrument = source => {
  const frame = "width, height, 0, offsetY, width, height);";
  if (!source.includes(frame)) throw new Error("Sprite renderer changed; recalibrate preview instrumentation");
  return source.replace(frame, frame + "\n        window.tosiFrame?.(canvas, selected, index, flip);")
    .replace("  function park(parent = home) {", "  function park(parent = home) {\n    window.tosiEnd?.(canvas);");
};
const security = {
  "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
};
const types = { ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" };

http.createServer((req, res) => {
  const send = (code, type, body) => res.writeHead(code, { ...security, "Content-Type": type }).end(body);
  const peer = req.socket.remoteAddress;
  if (peer !== host && peer !== "127.0.0.1" && peer?.split(".").slice(0, 3).join(".") !== host.split(".").slice(0, 3).join(".")) {
    return send(403, "text/plain", "Solo red local");
  }
  if (req.method !== "GET") return send(405, "text/plain", "Solo lectura");
  try {
    const route = new URL(req.url, "http://localhost");
    const baseline = route.searchParams.has("publicado");
    const debug = route.searchParams.has("debug");
    if (route.pathname === "/enlaces") {
      const flags = [baseline && "publicado=1", debug && "debug=1"].filter(Boolean).join("&");
      let html = (baseline ? original("enlaces.html") : local("enlaces.html")).toString("utf8");
      html = html.replace(/(enlaces-mascot\.(?:css|js)\?v=1)/g, "$1" + (flags ? "&amp;" + flags.replaceAll("&", "&amp;") : ""));
      html = html.replace("</body>", '<script defer src="/__preview.js' + (flags ? "?" + flags.replaceAll("&", "&amp;") : "") + '"></script></body>');
      return send(200, "text/html; charset=utf-8", html);
    }
    if (route.pathname === "/__preview.js") {
      return send(200, "text/javascript; charset=utf-8", local("preview-mini-tosi-debug.js"));
    }
    const file = route.pathname.slice(1);
    if (!assets.has(file)) return send(404, "text/plain", "Recurso no disponible en la vista privada");
    let body = baseline && /^enlaces-mascot\./.test(file) ? original(file) : local(file);
    if (debug && file === "enlaces-mascot.js") body = instrument(String(body));
    return send(200, types[path.extname(file)], body);
  } catch {
    return send(404, "text/plain", "Recurso no disponible");
  }
}).listen(port, host, () => console.log("http://" + host + ":" + port + "/enlaces?debug=1"));
