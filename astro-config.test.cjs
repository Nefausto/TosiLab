const assert = require("node:assert/strict");
const { existsSync } = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

test("Astro dev proxies the legacy Masajes form without intercepting Astro pages", async () => {
  const { default: config } = await import("./astro.config.mjs");
  const rules = Object.entries(config.vite.server.proxy);
  const proxyFor = url => rules.find(([rule]) => new RegExp(rule).test(url))?.[1];
  const masajesMigrated = existsSync(path.join(__dirname, "src", "pages", "masajes.astro"));
  const localSite = "http://127.0.0.1:5184";

  for (const url of ["/masajes", "/masajes.html", "/masajes?preview=1"]) {
    assert.equal(proxyFor(url), masajesMigrated ? undefined : localSite, url);
  }
  for (const url of ["/", "/enlaces", "/masajes-otro"]) {
    assert.equal(proxyFor(url), undefined, url);
  }
  assert.equal(proxyFor("/api/agenda/catalog"), localSite);
});
