const fs = require("node:fs");
const path = require("node:path");

const output = path.join(__dirname, ".cloudflare-public");
const files = [
  "index.html", "enlaces.html", "masajes.html", "styles.css", "script.js",
  "agenda.html", "agenda-admin.js", "assets/logo-tosilab.png",
  "assets/tosilab-monograma.png", "assets/tosilab-foto-portada.png",
  "assets/tosilab-masaje-portada.png"
];

for (const file of files) {
  const destination = path.join(output, file);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(path.join(__dirname, file), destination);
}

// Keep stale files from earlier builds out of the public upload.
const allowed = ["*", "!/assets/", ...files.map(file => "!/" + file)];
fs.writeFileSync(path.join(output, ".assetsignore"), allowed.join("\n") + "\n");
console.log("TosiLab preparado para Cloudflare.");
