const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { location, fullAddress, locationPages, renderBusinessLocation } = require("./business-location.cjs");
const { pagePath } = require("./site-pages.cjs");

test("the location CLI skips migrated pages but reports missing legacy HTML", t => {
  const root = fs.mkdtempSync(path.join(tmpdir(), "tosilab-location-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cli = path.join(root, "business-location.cjs");
  fs.copyFileSync(require.resolve("./business-location.cjs"), cli);
  const pages = path.join(root, "src", "pages");
  fs.mkdirSync(pages, { recursive: true });
  for (const name of ["index", "enlaces", "agenda"]) fs.writeFileSync(path.join(pages, name + ".astro"), "");
  const run = () => spawnSync(process.execPath, [cli], { cwd: root, encoding: "utf8" });

  const noMasajes = run();
  assert.equal(noMasajes.status, 1, noMasajes.stderr);
  assert.match(noMasajes.stderr, /ENOENT.*masajes\.html/);
  fs.writeFileSync(path.join(root, "masajes.html"), "<main>Masajes</main>");

  const noAgenda = run();
  assert.equal(noAgenda.status, 1, noAgenda.stderr);
  assert.match(noAgenda.stderr, /ENOENT.*agenda\.html/);
  fs.writeFileSync(path.join(root, "agenda.html"), "<main>Agenda</main>");

  const complete = run();
  assert.equal(complete.status, 0, complete.stderr);
});

for (const file of locationPages) {
  test(file + " renders the current public location without relying on JavaScript", () => {
    const source = fs.readFileSync(pagePath(file), "utf8").replaceAll("\r\n", "\n");
    assert.equal(source, renderBusinessLocation(source), "Regenerate public location markup");
    if (["index.html", "enlaces.html"].includes(file)) {
      assert.match(source, /class="location location-address"/);
      assert(source.includes("<span data-business-address>" + location.streetAddress + "</span>"));
    } else assert(source.includes(fullAddress));
    assert(source.includes('data-business-map href="' + location.mapUrl + '"'));
    assert.doesNotMatch(source, /calle 12|47 y 48|aD9Xj8rGpx4TvyZc9|34\.9179509|location-caption/i);
    assert.equal(source.includes('class="location-preview"'), ["index.html", "enlaces.html"].includes(file));
    if (file === "masajes.html") {
      const schema = JSON.parse(source.match(/<script type="application\/ld\+json" data-business-schema>([\s\S]+?)<\/script>/)[1]);
      assert.equal(schema.address.streetAddress, location.streetAddress);
      assert.equal(schema.address.addressLocality, location.addressLocality);
      assert.equal(schema.hasMap, location.mapUrl);
      const embedded = source.match(/data-business-map-embed src="([^"]+)"/)[1].replaceAll("&amp;", "&");
      assert.equal(new URL(embedded).searchParams.get("q"), location.mapPin);
    }
  });
}
