const fs = require("node:fs");
const path = require("node:path");

const location = Object.freeze({
  streetAddress: "Calle 16 y 59 N° 1302",
  addressLocality: "La Plata",
  addressRegion: "Buenos Aires",
  addressCountry: "AR",
  mapUrl: "https://maps.app.goo.gl/ZHR1LzteH9Lveiqg9",
  mapPin: "-34.928436,-57.951771"
});
const fullAddress = [location.streetAddress, location.addressLocality, location.addressRegion].join(", ");
const embedUrl = new URL("https://www.google.com/maps");
embedUrl.search = new URLSearchParams({ q: location.mapPin, z: "17", output: "embed" });
const publicPages = ["index.html", "enlaces.html", "masajes.html"];
const locationPages = [...publicPages, "agenda.html"];

// Only public pages with an Astro source stop using the HTML file in the root.
const isGenerated = file => publicPages.includes(file)
  && fs.existsSync(path.join(__dirname, "src", "pages", file.replace(/\.html$/, ".astro")));

const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const html = value => value.replace(/[&<>"']/g, char => entities[char]);

function renderBusinessLocation(source) {
  return source
    .replace(/(data-business-address(?:="full")?>)[^<]*/g, (match, opening) =>
      opening + html(opening.includes('"full"') ? fullAddress : location.streetAddress))
    .replace(/(data-business-map href=")[^"]*(")/g, (_, open, close) => open + html(location.mapUrl) + close)
    .replace(/(data-business-map-embed src=")[^"]*(")/g, (_, open, close) => open + html(embedUrl.href) + close)
    .replace(/(<script type="application\/ld\+json" data-business-schema>)([\s\S]*?)(<\/script>)/g,
      (_, open, json, close) => {
        const business = JSON.parse(json);
        const { streetAddress, addressLocality, addressRegion, addressCountry, mapUrl } = location;
        business.address = { ...business.address, streetAddress, addressLocality, addressRegion, addressCountry };
        business.hasMap = mapUrl;
        const indent = json.match(/\n([ \t]*)\{/)[1];
        return open + "\n" + JSON.stringify(business, null, 2).replace(/^/gm, indent) + "\n" + indent + close;
      });
}

if (require.main === module) {
  const write = process.argv[2] === "--write";
  for (const page of locationPages) {
    if (isGenerated(page)) continue;
    const file = path.join(__dirname, page);
    const source = fs.readFileSync(file, "utf8");
    const rendered = renderBusinessLocation(source.replaceAll("\r\n", "\n"));
    const preserved = source.includes("\r\n") ? rendered.replaceAll("\n", "\r\n") : rendered;
    if (source === preserved) continue;
    if (write) fs.writeFileSync(file, preserved);
    else { console.error("Update location in " + page + " with node business-location.cjs --write"); process.exitCode = 1; }
  }
}

module.exports = { location, fullAddress, publicPages, locationPages, isGenerated, renderBusinessLocation };
