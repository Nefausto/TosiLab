const assert = require("node:assert/strict");
const fs = require("node:fs");
const { test } = require("node:test");
const { location, fullAddress, locationPages, renderBusinessLocation } = require("./business-location.cjs");
const { pagePath } = require("./site-pages.cjs");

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
