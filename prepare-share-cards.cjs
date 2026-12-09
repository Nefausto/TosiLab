const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const cards = [
  { name: "inicio", label: "LA PLATA, BUENOS AIRES", title: "Masajes<br>en La Plata", description: "Bienestar y movimiento", crop: "center 56%" },
  { name: "masajes", label: "SESIONES PERSONALIZADAS", title: "Masajes y<br>tratamientos", description: "Descontracturantes, deportivos<br>y relajantes", crop: "center 78%" },
  { name: "enlaces", label: "LA PLATA, BUENOS AIRES", title: "Turnos y<br>contacto", description: "Reservas, ubicación y redes", crop: "center 67%" }
];

function playwright() {
  for (const entry of (process.env.PATH || process.env.Path || "").split(path.delimiter)) {
    if (path.basename(entry) !== ".bin") continue;
    const dir = path.resolve(entry, "../playwright");
    const manifest = path.join(dir, "package.json");
    if (fs.existsSync(manifest) && require(manifest).version === "1.58.2") return require(dir);
  }
  throw new Error("Use the local Playwright 1.58.2 toolchain");
}

const asset = (name, type) => "data:image/" + type + ";base64," +
  fs.readFileSync(path.join(__dirname, "assets", name)).toString("base64");
const logo = asset("logo-tosilab.png", "png");
const photo = asset("tosilab-masaje-portada.png", "png");

function markup(card) {
  return `<!doctype html><html lang="es-AR"><meta charset="utf-8"><style>
    * { box-sizing: border-box }
    body { margin: 0; width: 1200px; height: 630px; background: #081724; color: #FCFAF5;
      font: 500 28px/1.3 system-ui, sans-serif }
    .copy { position: absolute; inset: 0 auto 0 0; width: 678px; padding: 50px 58px 42px 72px;
      border-right: 2px solid #D8AA62; background: #081724; display: flex; flex-direction: column }
    .photo { position: absolute; right: 0; top: 0; width: 524px; height: 630px; object-fit: cover;
      object-position: ${card.crop}; background: #10283B }
    .brand { width: 154px; height: 120px; padding: 7px 11px; border: 1px solid #D8AA62;
      background: #FCFAF5; border-radius: 7px; object-fit: contain }
    .label { color: #35C7BA; font-size: 23px; font-weight: 700; margin: 34px 0 12px }
    h1 { font: 400 82px/.99 Georgia, serif; letter-spacing: 0; margin: 0 }
    .description { font-size: 29px; line-height: 1.2; margin: 22px 0 0 }
    footer { display: flex; align-items: center; gap: 14px; margin-top: auto; color: #D8AA62;
      font-size: 23px; font-weight: 650 }
    footer::before { content: ""; height: 2px; width: 44px; background: #D8AA62 }
    </style><img class="photo" src="${photo}" alt=""><main class="copy">
    <img class="brand" src="${logo}" alt="TOSI LAB">
    <p class="label">${card.label}</p><h1>${card.title}</h1><p class="description">${card.description}</p>
    <footer>tosilab.com.ar</footer></main></html>`;
}

(async () => {
  const { chromium } = playwright();
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, offline: true });
    for (const card of cards) {
      await page.setContent(markup(card));
      await page.evaluate(() => Promise.all([...document.images].map(img => img.decode())));
      assert.ok(await page.evaluate(() => document.querySelector(".description").getBoundingClientRect().bottom <
        document.querySelector("footer").getBoundingClientRect().top));
      const image = await page.screenshot({ type: "jpeg", quality: 88 });
      assert.ok(image.length < 300000, card.name + " must be below 300 KB");
      fs.writeFileSync(path.join(__dirname, "assets", "og-" + card.name + ".jpg"), image);
      console.log(card.name + ": " + image.length + " bytes");
    }
    await page.setViewportSize({ width: 180, height: 180 });
    await page.setContent(`<!doctype html><style>body{margin:0;background:#FCFAF5;display:grid;place-items:center;height:180px}img{width:148px;height:148px;object-fit:contain}</style><img src="${logo}" alt="TOSI LAB">`);
    await page.locator("img").evaluate(img => img.decode());
    await page.screenshot({ path: path.join(__dirname, "assets", "apple-touch-icon.png") });
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
