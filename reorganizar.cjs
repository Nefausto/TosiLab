const fs = require("node:fs");
const path = require("node:path");

const output = path.join(__dirname, ".cloudflare-public");
const productionOrigin = "https://tosilab.cheddar-droplet.workers.dev";
const files = [
  "index.html", "enlaces.html", "masajes.html", "styles.css", "script.js",
  "agenda.html", "agenda-admin.js", "assets/logo-tosilab.png", "assets/logo-tosilab.webp",
  "assets/hero-masaje-terapeutico.png", "assets/hero-masaje-terapeutico.webp",
  "assets/tosilab-favicon.png", "assets/tosilab-favicon.webp",
  "assets/tosilab-monograma.png", "assets/tosilab-monograma.webp", "assets/tosilab-foto-portada.png",
  "assets/tosilab-masaje-portada.png", "assets/tosilab-masaje-portada.webp",
  "assets/tosilab-foto-portada.webp"
];

for (const file of files) {
  const destination = path.join(output, file);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  const source = path.join(__dirname, file);
  if (["index.html", "enlaces.html", "masajes.html"].includes(file)) {
    const markup = fs.readFileSync(source, "utf8");
    const canonical = markup.match(/<link rel="canonical" href="([^"]+)"/);
    fs.writeFileSync(destination, markup.replaceAll(new URL(canonical[1]).origin, productionOrigin));
  } else {
    fs.copyFileSync(source, destination);
  }
}

// Keep stale files from earlier builds out of the public upload.
const allowed = ["*", "!/assets/", ...files.map(file => "!/" + file)];
fs.writeFileSync(path.join(output, ".assetsignore"), allowed.join("\n") + "\n");
console.log("TosiLab preparado para Cloudflare.");
