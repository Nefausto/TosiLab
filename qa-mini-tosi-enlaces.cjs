const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const directory = path.join(__dirname, ".cloudflare-public");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".webp": "image/webp", ".png": "image/png" };
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const file = path.join(directory, url.pathname === "/" ? "index.html"
      : ["/enlaces", "/masajes"].includes(url.pathname) ? url.pathname.slice(1) + ".html" : url.pathname);
    assert(file.startsWith(directory + path.sep));
    const data = await fs.readFile(file);
    res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404).end();
  }
});

/** Espera únicamente la presión activa de Mini Tosi y señala si excede el plazo. */
async function waitForPress(surface) {
  return surface.evaluate(async element => {
    const presses = element.getAnimations().filter(animation => {
      if (animation instanceof CSSAnimation || animation instanceof CSSTransition) return false;
      const effect = animation.effect;
      return effect && effect.getTiming().duration === 180 &&
        (animation.playState === "running" || animation.playState === "pending") &&
        effect.getKeyframes().some(frame => /^scale\(0?\.98\)$/.test(frame.transform || ""));
    });
    if (!presses.length) return false;
    let timer;
    try {
      await Promise.race([
        Promise.all(presses.map(animation => animation.finished.catch(() => {}))),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error("Mini Tosi press animation did not finish or cancel within 500 ms")), 500);
        })
      ]);
    } finally {
      clearTimeout(timer);
    }
    return true;
  });
}

async function check(browser, origin, route, width, reducedMotion) {
  const context = await browser.newContext({ viewport: { width, height: 760 }, isMobile: true,
    hasTouch: true, reducedMotion });
  try {
    await context.route("**/*", route => route.request().url().startsWith(origin + "/")
      ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(() => {
      window.miniTosiPresses = [];
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (frames, options) {
        const animation = animate.call(this, frames, options);
        if (Array.isArray(frames) && frames.some(frame => frame.transform === "scale(.98)")) {
          window.miniTosiPresses.push(this.matches(".visit") ? "visit" : this.matches("[data-mini-tosi-whatsapp]") ? "whatsapp" : "unexpected");
        }
        return animation;
      };
      document.addEventListener("click", event => {
        const link = event.target.closest("a");
        if (!link) return;
        event.preventDefault();
        window.lastLink = link.getAttribute("href");
      }, true);
    });
    await page.goto(origin + route);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    const map = page.locator("[data-business-map]");
    const postal = map.locator(".location-preview");
    assert.equal(await postal.isVisible(), false, "The map should stay hidden until its card is active");
    assert.match(await postal.evaluate(node => getComputedStyle(node).backgroundImage), /plaza-moreno-preview\.webp/);
    for (const [anchor, link, label, destination, gap] of [
      ['a[href^="https://wa.me/"] > .icon', 'a[href^="https://wa.me/"]', 'strong', 'https://wa.me/', 0],
      [".visit-label", ".website", ".visit-label", "/masajes", 0]
    ]) {
      const pressName = link === ".website" ? "visit" : "whatsapp";
      const target = page.locator(anchor);
      await page.evaluate(() => { window.lastLink = undefined; });
      await target.evaluate(element => element.scrollIntoView({ block: "center" }));
      const button = page.locator(link);
      const mascot = target.locator("canvas.mini-tosi-contact-sprite");
      const surface = button.locator(link === ".website" ? ".visit" : ".icon");
      const colors = () => surface.evaluate(element => {
        const { backgroundImage, backgroundColor, color, transform } = getComputedStyle(element);
        return [backgroundImage, backgroundColor, color, transform];
      });
      const initialColors = await colors();
      if (reducedMotion === "reduce") {
        await page.waitForTimeout(350);
        assert.equal(await mascot.count(), 0);
        assert.deepEqual(await page.evaluate(() => window.miniTosiPresses), []);
      } else {
        await mascot.waitFor({ state: "visible", timeout: 9000 });
        // A yellow spark can be opaque too. Sample skin on the extended hand.
        await page.waitForFunction(selector => {
          const canvas = document.querySelector(selector);
          if (!canvas || canvas.getAnimations().length) return false;
          const skin = canvas.getContext("2d").getImageData(87, 43, 3, 5).data;
          return skin.some((value, i) => i % 4 === 0 && value > 180 && skin[i + 1] > 60 &&
            skin[i + 2] >= 45 && skin[i + 3] > 200);
        }, anchor + " > canvas.mini-tosi-contact-sprite", { timeout: 2500 });
        const scene = await mascot.evaluate((canvas, textSelector) => {
          const a = canvas.parentNode.getBoundingClientRect();
          const c = canvas.getBoundingClientRect();
          const text = canvas.closest("a").querySelector(textSelector).getBoundingClientRect();
          const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
          let left = canvas.width, right = 0;
          for (let offset = 3; offset < data.length; offset += 4) {
            if (data[offset] < 128) continue;
            const x = ((offset - 3) / 4) % canvas.width;
            left = Math.min(left, x);
            right = Math.max(right, x);
          }
          const paintedRight = getComputedStyle(canvas).clipPath === "none" ? right : Math.min(right, canvas.width * .71);
          return { x: c.left + c.width * 90 / 128 - a.left,
            y: c.top + c.height * 44 / 112 - (a.top + a.height / 2),
            left: c.left + left * c.width / canvas.width, right: c.left + paintedRight * c.width / canvas.width,
            text: text.left, anchorLeft: a.left, pointer: getComputedStyle(canvas).pointerEvents };
        }, label);
        assert(Math.abs(scene.x + gap) <= 1 && Math.abs(scene.y) <= 1, JSON.stringify(scene));
        assert(scene.left < scene.anchorLeft, "Mini Tosi must approach from the left of the button anchor");
        assert(scene.left >= 0 && scene.right <= scene.text + 1, JSON.stringify(scene));
        assert.equal(scene.pointer, "none");
        await page.waitForFunction(name => window.miniTosiPresses.includes(name), pressName);
        assert.equal(await page.evaluate(name => window.miniTosiPresses.filter(press => press === name).length, pressName), 1);
      }
      assert.equal(await page.evaluate(() => window.lastLink), undefined, "the mascot must not click the button");
      const tappable = button.locator(label);
      await tappable.tap();
      assert((await page.evaluate(() => window.lastLink)).startsWith(destination));
      await target.evaluate(element => {
        element.dispatchEvent(new TouchEvent("touchstart", { bubbles: true }));
        window.scrollBy(0, 90);
        element.dispatchEvent(new TouchEvent("touchend", { bubbles: true }));
      });
      const waitedForPress = await waitForPress(link === ".website" ? surface : target.locator('xpath=ancestor::a[1]'));
      assert.deepEqual(await colors(), initialColors);
      if (waitedForPress) {
        await page.evaluate(() => { window.lastLink = undefined; });
        await tappable.tap();
        assert((await page.evaluate(() => window.lastLink)).startsWith(destination));
      }
    }
    await map.evaluate(node => node.scrollIntoView({ block: "center" }));
    if (reducedMotion === "no-preference") {
      await page.waitForFunction(() => document.querySelector(".location-preview").getAnimations().length > 0);
    }
    await postal.waitFor({ state: "visible" });
    assert.equal(await postal.textContent(), "");
    assert.equal(await postal.evaluate(node => node.getAnimations().length > 0), reducedMotion === "no-preference");
    assert(await map.evaluate(node => node.querySelector("small").getBoundingClientRect().right <=
      node.querySelector(".location-preview").getBoundingClientRect().left));
    await map.locator("strong").tap();
    assert.equal(await page.evaluate(() => window.lastLink), "https://maps.app.goo.gl/ZHR1LzteH9Lveiqg9");
    if (reducedMotion === "no-preference" && width === 390) {
      await page.setViewportSize({ width: 760, height: 390 });
      await page.locator(".visit-label").evaluate(node => node.scrollIntoView({ block: "center" }));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 760);
      assert.equal(await page.locator(".mini-tosi-contact-sprite").count() <= 1, true);
      await page.locator(".visit-label").tap();
      assert.equal(await page.evaluate(() => window.lastLink), "/masajes");
    }
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

async function keyboard(browser, origin, engine) {
  const context = await browser.newContext({ viewport: { width: 1100, height: 800 }, reducedMotion: "reduce" });
  try {
    await context.route("**/*", route => route.request().url().startsWith(origin + "/")
      ? route.continue() : route.abort());
    const page = await context.newPage();
    await page.goto(origin + "/enlaces");
    if (engine === "webkit") {
      // This WebKit port does not tab through links with its default preference.
      for (const selector of ['.links > a[href^="https://wa.me/"]', ".website"]) {
        const link = page.locator(selector);
        await link.evaluate(element => {
          window.activated = false;
          element.addEventListener("click", event => {
            event.preventDefault();
            window.activated = true;
          }, { once: true });
        });
        await link.focus();
        assert(await link.evaluate(element => element.tabIndex === 0 && document.activeElement === element));
        await page.keyboard.press("Enter");
        assert(await page.evaluate(() => window.activated));
      }
      return;
    }
    const focused = [];
    for (let index = 0; index < 25; index++) {
      await page.keyboard.press("Tab");
      const link = await page.evaluate(() => {
        const element = document.activeElement;
        if (!element.matches(".website, .links > a[href^='https://wa.me/']")) return null;
        return [element.classList.contains("website") ? "visit" : "whatsapp",
          element.matches(":focus-visible"), getComputedStyle(element).outlineStyle];
      });
      if (link) {
        assert.equal(link[1], true);
        assert.notEqual(link[2], "none");
        focused.push(link[0]);
      }
      if (focused.includes("visit") && focused.includes("whatsapp")) return;
    }
    assert.fail("Both CTAs must be reachable by Tab");
  } finally {
    await context.close();
  }
}

async function checkMassageLinks(browser, origin) {
  for (const [width, height, mobile] of [[320, 568, true], [390, 844, true], [844, 390, true], [1440, 900, false]]) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });
    try {
      await page.route("**/*", route => {
        const url = new URL(route.request().url());
        return url.origin === origin && route.request().method() === "GET" && !url.pathname.startsWith("/api/")
          ? route.continue() : route.abort();
      });
      await page.goto(origin + "/masajes");
      const nav = page.getByRole("navigation", { name: "Accesos rápidos a redes" });
      assert.equal(await nav.evaluate(node => getComputedStyle(node).position), mobile ? "static" : "fixed");
      const links = nav.getByRole("link");
      assert.equal(await links.count(), 4);
      assert.equal(await nav.getByRole("link", { name: "Abrir Facebook" }).getAttribute("href"), "https://www.facebook.com/Tosilab.ok/");
      assert.equal(await nav.getByRole("link", { name: "Abrir TikTok" }).getAttribute("href"), "https://www.tiktok.com/@tosi.lab");
      for (const bounds of await links.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()))) {
        assert.equal(bounds.width, mobile ? 44 : 48);
        assert.equal(bounds.height, bounds.width);
        assert(bounds.left >= 0 && bounds.right <= width);
      }
      if (mobile) {
        assert(await nav.evaluate(node => [".location-map", ".location-actions", "[data-booking-form]"].every(selector =>
          node.getBoundingClientRect().top > document.querySelector(selector).getBoundingClientRect().bottom)));
      }
    } finally {
      await page.close();
    }
  }
}

(async () => {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + server.address().port;
  try {
    for (const [engine, options] of [[chromium, { channel: "msedge" }], [webkit, {}]]) {
      const browser = await engine.launch(options);
      try {
        for (const route of ["/", "/enlaces"]) {
          for (const [width, motion] of [[320, "no-preference"], [360, "no-preference"],
            [390, "no-preference"], [430, "no-preference"], [390, "reduce"]]) {
            await check(browser, origin, route, width, motion);
            console.log(engine.name(), route, width, motion, "OK");
          }
        }
        await keyboard(browser, origin, engine.name());
        console.log(engine.name(), "keyboard OK");
        await checkMassageLinks(browser, origin);
        console.log(engine.name(), "Masajes social links OK");
      } finally {
        await browser.close();
      }
    }
  } finally {
    server.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
