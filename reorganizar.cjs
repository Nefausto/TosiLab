const fs = require("node:fs");
const path = require("node:path");
const mascot = require("./assets/mascot/frames.json");
const { exerciseDemoAssets } = require("./ejercicios-demo-assets.cjs");
const { locationPages, renderBusinessLocation } = require("./business-location.cjs");

const args = process.argv.slice(2);
if (args.length && (args.length !== 1 || args[0] !== "--staging")) throw new Error("Expected --staging or no arguments");
const staging = args.length === 1;
const output = path.join(__dirname, staging ? ".cloudflare-staging" : ".cloudflare-public");
const productionOrigin = "https://tosilab.com.ar";
const files = [
  "index.html", "enlaces.html", "masajes.html", "styles.css", "script.js", "agenda-funnel-web.js",
  "agenda.html", "agenda-admin.js", "agenda-panel.css", "agenda-statistics-ui.js", "agenda-statistics-export.mjs", "agenda-planning-ui.js", "agenda-clients-ui.js", "agenda-followups-ui.js", "agenda-attribution-ui.js", "agenda-finance-ui.js", "agenda-finance-report-ui.js", "agenda-vouchers-ui.js", "assets/logo-tosilab.png", "assets/logo-tosilab.webp",
  "assets/hero-masaje-terapeutico.png", "assets/hero-masaje-terapeutico.webp",
  "assets/tosilab-favicon.png", "assets/tosilab-favicon.webp",
  "assets/tosilab-monograma.png", "assets/tosilab-monograma.webp", "assets/tosilab-foto-portada.png",
  "assets/tosilab-masaje-portada.png", "assets/tosilab-masaje-portada.webp",
  "assets/tosilab-foto-portada.webp", "mascot.js", "mascot.css", "assets/mascot/frames.json",
  "assets/review-stars.webp", "assets/qrcode-generator-2.0.4.mjs", "agenda-voucher-art.mjs",
  "assets/og-inicio.jpg", "assets/og-masajes.jpg", "assets/og-enlaces.jpg", "assets/apple-touch-icon.png",
  ...Object.keys(mascot.frames).map(name => "assets/mascot/" + name + ".webp")
];
if (!staging) files.push("sitemap.xml", "robots.txt", "_headers");

const sink = "/qa-contact";
function stagingHtml(markup) {
  return markup
    .replace(" data-local-exercises", "")
    .replace(/<script type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/g, "")
    .replace(/^\s*<link [^\n]*https:\/\/fonts\.[^\n]*\r?\n/gm, "\n")
    .replace(/https?:\/\/[^\s"'<>]+/g, value => {
      if (value === "http://www.w3.org/2000/svg") return value;
      const url = new URL(value);
      if (url.origin === productionOrigin) return url.pathname;
      if (url.hostname === "wa.me") return sink + "?via=whatsapp";
      if (url.hostname === "maps.app.goo.gl") return sink + "#map";
      if (url.hostname === "search.google.com") return sink + "#writereview";
      return sink;
    });
}

function stagingText(file, code) {
  if (file.endsWith(".html")) return stagingHtml(code);
  if (file === "script.js") {
    const handoff = /^([ \t]*)window\.location\.href = `https:\/\/wa\.me\/.*?;$/m;
    if (!handoff.test(code)) throw new Error("Review the staging WhatsApp handoff before packaging");
    return code.replace(handoff, '$1window.location.href = "/qa-contact?via=whatsapp";')
      .replace(/^const whatsappNumber = .*;\r?\n/m, "");
  }
  if (file === "mascot.js" || file === "mascot.css") {
    return code
      .replaceAll("https://wa.me/", "/qa-contact?via=whatsapp");
  }
  return code;
}

const locationTexts = new Map(locationPages.map(file => [
  file, renderBusinessLocation(fs.readFileSync(path.join(__dirname, file), "utf8"))
]));
const stagingTexts = new Map();
if (staging) {
  for (const file of files.filter(file => /\.(?:html|js|css)$/.test(file))) {
    const content = stagingText(file, locationTexts.get(file) ?? fs.readFileSync(path.join(__dirname, file), "utf8"));
    const checked = content.replaceAll("http://www.w3.org/2000/svg", "");
    if (/https?:\/\/|\b(?:mailto|tel):|\b(?:href|src|action)=["']\/\//i.test(checked)) {
      throw new Error("Review residual destinations in staging asset " + file);
    }
    stagingTexts.set(file, content);
  }
}

for (const file of files) {
  const destination = path.join(output, file);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  const source = path.join(__dirname, file);
  if (stagingTexts.has(file)) {
    fs.writeFileSync(destination, stagingTexts.get(file));
  } else if (!staging && file === "agenda.html") {
    fs.writeFileSync(destination, locationTexts.get(file).replace(" data-local-exercises", ""));
  } else if (locationTexts.has(file)) {
    fs.writeFileSync(destination, locationTexts.get(file));
  } else {
    fs.copyFileSync(source, destination);
  }
}

if (staging) {
  fs.writeFileSync(path.join(output, "robots.txt"), "User-agent: *\nDisallow: /\n");
  fs.writeFileSync(path.join(output, "qa-contact.html"), '<!doctype html><html lang="es"><meta charset="utf-8"><title>Contacto de prueba</title><h1>Contacto de prueba</h1><p>No se enviaron mensajes ni se guardaron datos de contacto.</p><a href="/enlaces">Volver a Enlaces</a></html>\n');
  fs.writeFileSync(path.join(output, "_headers"), "/*\n  X-Robots-Tag: noindex, nofollow\n  Referrer-Policy: no-referrer\n  Content-Security-Policy: default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'\n");
  files.push("qa-contact.html", "_headers", "robots.txt");
}

const exercises = fs.readFileSync(path.join(__dirname, "ejercicios-demo.html"), "utf8");
const exerciseMarkup = exercises.replace('<html lang="es-AR">', '<html lang="es-AR" data-library-only>');
for (const [name, content] of Object.entries(exerciseDemoAssets(exerciseMarkup))) {
  fs.writeFileSync(path.join(output, name), content);
  files.push(name);
}
fs.copyFileSync(path.join(__dirname, "ejercicios-catalogo.js"), path.join(output, "ejercicios-catalogo.js"));
files.push("ejercicios-catalogo.js");

// Keep stale files from earlier builds out of the public upload.
const allowed = ["*", "!/assets/", "!/assets/mascot/", ...files.map(file => "!/" + file)];
fs.writeFileSync(path.join(output, ".assetsignore"), allowed.join("\n") + "\n");
console.log(staging ? "TosiLab staging preparado localmente." : "TosiLab preparado para Cloudflare.");
