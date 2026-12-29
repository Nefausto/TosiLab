(() => {
  const settings = {
    assetRoot: "/assets/mascot/",
    assetVersion: "?v=2",
    reviewVersion: "?v=6",
    storageKey: "tosilab-mini-tosi",
    desktop: "(min-width: 880px)",
    roamingSize: 96,
    curiousSize: 122,
    curiousHandRows: [108, 108, 108, 108, 104, 104, 104, 104, 99, 99, 99, 101],
    walkSpeed: 110,
    contact: { peek: [94, 82], point: [93, 46] },
    copy: {
      welcome: "¡Hola! Soy Faus. Te ayudo a coordinar tu sesión. ¿Qué tipo de masaje te interesa?",
      service: "¿Qué tipo de masaje te interesa?",
      date: "¿Qué día te gustaría venir?",
      loading: "Estoy buscando los horarios disponibles.",
      time: "¿Qué horario te queda más cómodo?",
      unavailable: "Revisá el aviso de la turnera antes de seguir.",
      name: "Ingresá tu nombre para coordinar el turno.",
      notes: "Podés elegir una consulta sobre tu reserva. Es opcional.",
      ready: "¡Listo! Podemos coordinar tu sesión por WhatsApp.",
      inquiry: "Esta opción se coordina directamente por WhatsApp.",
      sending: "Estoy esperando la respuesta de la agenda.",
      success: "El horario quedó guardado temporalmente. La confirmación se coordina por WhatsApp."
    },
    links: {
      ".links > a:is([data-mini-tosi-whatsapp], [href^='https://wa.me/'])": "push",
      ".website": "visit",
      ".links a[href*='writereview']": "peek",
      ".links a[data-business-map]": "curious",
      "[data-mascot-review]": "review",
      "[data-mascot-social] > a": "social",
      "[data-service-cards] article": "massage"
    }
  };

  const disclosure = document.querySelector("[data-booking-disclosure]");
  const mount = disclosure?.closest("nav") || document.querySelector(".booking-copy");
  if (!mount) return;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const desktop = matchMedia(settings.desktop);
  const touch = matchMedia(document.querySelector("[data-mini-tosi-whatsapp]") ? "(hover: none), (pointer: coarse)" : "(hover: none)");
  const dock = document.createElement("div");
  dock.className = "mini-tosi-dock";
  dock.hidden = true;
  dock.innerHTML = '<span class="mini-tosi-home" aria-hidden="true"></span><p class="mini-tosi-dialog" aria-hidden="true" hidden></p>';
  if (disclosure) mount.before(dock);
  const home = dock.querySelector(".mini-tosi-home");
  const bubble = dock.querySelector(".mini-tosi-dialog");
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "mini-tosi-toggle";
  (document.querySelector(".footer-hours") || document.querySelector("footer") || mount).append(toggle);
  const guide = document.createElement("div");
  guide.className = "mini-tosi-guide";
  guide.hidden = true;
  guide.setAttribute("aria-hidden", "true");
  const guideHome = document.createElement("span");
  guideHome.className = "mini-tosi-home";
  const guideBubble = document.createElement("p");
  guideBubble.className = "mini-tosi-dialog";
  guide.append(guideHome, guideBubble);
  const ambient = createPlayer(home, dock);
  const assistant = createPlayer(guideHome, guide);
  const { canvas, play, stop } = ambient;

  let enabled = true;
  try { enabled = localStorage.getItem(settings.storageKey) !== "off"; } catch {}
  document.documentElement.toggleAttribute("data-mini-tosi-hidden", !enabled);
  let manifest, form, observer, field, roaming;
  let openGreet = false, bookingStage = "", guideActive = false, guideKey = "", guideOwnsSpace = false;
  const touchVisible = new Set();
  const touchPlayed = new WeakSet();
  const images = new Map();
  const social = disclosure && document.querySelector("[data-mascot-social]");
  const group = document.createElement("div");
  group.className = "mini-tosi-group";
  group.setAttribute("aria-hidden", "true");
  group.innerHTML = '<span class="mini-tosi-group-label">¡Seguime!</span><span class="mini-tosi-group-sprite"></span>';
  let groupPlayer, groupVisible = false, groupRunning = false;

  function bindTouchCards() {
    if (!disclosure || !("IntersectionObserver" in window)) return;
    const cards = document.querySelectorAll(Object.keys(settings.links).join(","));
    const dismissals = new Map();
    function clear(card) {
      clearTimeout(dismissals.get(card));
      dismissals.delete(card);
      card.removeAttribute("data-mascot-in-view");
    }
    const visibility = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const card = entry.target.closest(".website") || entry.target;
        if (!touch.matches || entry.intersectionRatio < .7) {
          touchVisible.delete(card);
          touchPlayed.delete(card);
          clear(card);
          continue;
        }
        touchVisible.add(card);
        const preview = card.querySelector(".location-preview, .review-stars");
        if (preview) {
          clear(card);
          card.setAttribute("data-mascot-in-view", "");
          dismissals.set(card, setTimeout(() => clear(card), preview.matches(".review-stars") ? 3300 : 2800));
        }
      }
      nextTouchCard();
    }, { threshold: .7, rootMargin: "-18% 0px -18% 0px" });
    function sync() {
      visibility.disconnect();
      for (const card of cards) {
        card.toggleAttribute("data-touch-card", touch.matches);
        touchVisible.delete(card);
        touchPlayed.delete(card);
        clear(card);
        if (!touch.matches || card.closest("[data-mascot-social]")) continue;
        visibility.observe(card.querySelector(".visit") || card);
      }
    }
    touch.addEventListener("change", sync);
    sync();
  }

  function sheet(name) {
    if (!images.has(name)) {
      const img = new Image();
      img.src = settings.assetRoot + name + ".webp" + (name === "review" ? settings.reviewVersion : settings.assetVersion);
      images.set(name, img.decode().then(() => img).catch(() => {
        images.delete(name);
        return null;
      }));
    }
    return images.get(name);
  }

  function loadFrames() {
    if (!manifest) {
      manifest = fetch(settings.assetRoot + "frames.json" + settings.reviewVersion)
        .then(response => {
          if (!response.ok) throw new Error("Sprite metadata unavailable");
          return response.json();
        })
        .catch(() => { manifest = undefined; return null; });
    }
    return manifest;
  }

  function createPlayer(parent, stateTarget) {
    const canvas = document.createElement("canvas");
    canvas.className = "mini-tosi-sprite";
    canvas.setAttribute("aria-hidden", "true");
    const ctx = canvas.getContext("2d");
    parent.append(canvas);
    let request = 0, timer, motion;
    const clock = (fn, ms) => { clearTimeout(timer); timer = setTimeout(fn, ms); };
    function stop() {
      ++request;
      clearTimeout(timer);
      motion?.cancel();
      motion = null;
    }
    async function play(name, { flip = false, done, onFrame } = {}) {
      if (!ctx || !enabled || document.hidden) return;
      stop();
      const token = request;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      stateTarget.dataset.state = name;
      const data = await loadFrames();
      if (token !== request) return;
      if (!data) { done?.(); return; }
      const selected = reduced.matches && !["massage", "social"].includes(name) ? "idle" : name;
      const img = await sheet(selected);
      if (token !== request) return;
      if (!img) { done?.(); return; }
      const { width, height, columns, frames } = data;
      canvas.width = width;
      canvas.height = height;
      ctx.imageSmoothingEnabled = false;
      const delays = frames[selected];
      function next(index) {
        if (token !== request) return;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, width, height);
        if (flip) ctx.setTransform(-1, 0, 0, 1, width, 0);
        // The GIF drifts upward in groups of frames. Keep the planted hand on the same row.
        const handRow = selected === "curious" ? settings.curiousHandRows[index] : undefined;
        const offsetY = handRow === undefined ? 0 : settings.curiousHandRows[0] - handRow;
        ctx.drawImage(img, index % columns * width, Math.floor(index / columns) * height,
          width, height, 0, offsetY, width, height);
        if (reduced.matches) return;
        onFrame?.(index);
        clock(() => index < delays.length - 1 ? next(index + 1) : done?.(), delays[index]);
      }
      next(0);
    }
    return { canvas, play, stop, clock, track: animation => { motion = animation; } };
  }

  // On touch screens one Mini Tosi below the networks lights each card with his bone.
  function pointAt(positions = []) {
    social.querySelectorAll(":scope > a").forEach((card, position) =>
      card.toggleAttribute("data-mini-tosi-pointed", positions.includes(position)));
  }

  // One swing of the bone per card, from the nearest up, and a last one for all three.
  function loopGroup(swing = 0) {
    const cards = [[2], [1], [0], [0, 1, 2]][swing];
    groupPlayer.play("social", {
      onFrame: index => pointAt(index >= 2 && index <= 7 ? cards : []),
      done: () => swing < 3 ? loopGroup(swing + 1) : groupPlayer.clock(loopGroup, 1000)
    });
  }

  function syncGroup() {
    if (!groupPlayer) return;
    const active = enabled && touch.matches;
    social.toggleAttribute("data-mini-tosi-grouped", active);
    group.hidden = !active;
    group.toggleAttribute("data-visible", active && groupVisible);
    const running = active && groupVisible && !document.hidden;
    if (running === groupRunning) return;
    groupRunning = running;
    if (running) loopGroup();
    else { groupPlayer.stop(); pointAt(); }
  }

  function bindGroup() {
    if (!social || !("IntersectionObserver" in window)) return;
    social.append(group);
    groupPlayer = createPlayer(group.querySelector(".mini-tosi-group-sprite"), group);
    new IntersectionObserver(([entry]) => {
      groupVisible = entry.isIntersecting;
      syncGroup();
    }, { threshold: .5 }).observe(social);
    touch.addEventListener("change", syncGroup);
    reduced.addEventListener("change", () => { groupPlayer.stop(); groupRunning = false; pointAt(); });
  }

  function park(parent = home) {
    roaming?.press?.cancel();
    roaming?.target.removeAttribute("data-mini-tosi-actor");
    roaming?.anchor?.classList.remove("mini-tosi-contact");
    roaming = null;
    delete document.documentElement.dataset.miniTosiRoaming;
    canvas.hidden = false;
    canvas.classList.remove("mini-tosi-roaming", "mini-tosi-contact-sprite");
    canvas.style.removeProperty("left");
    canvas.style.removeProperty("top");
    canvas.style.clipPath = "";
    canvas.style.removeProperty("--mini-tosi-size");
    parent.append(canvas);
  }

  function rest() {
    bubble.hidden = true;
    park();
    stop();
    nextTouchCard();
  }

  function clearTarget() {
    field?.classList.remove("mini-tosi-target");
    field = null;
  }

  function guideStep() {
    if (!form || !guideActive) return;
    const { service, date, time, name, notes } = form.elements;
    const submit = form.querySelector('button[type="submit"]');
    const active = document.activeElement;
    const slotLabel = time.options[0]?.text || "";
    let key, target, animation = "point";
    if (bookingStage === "success") { key = "success"; animation = "celebrate"; }
    else if (bookingStage === "sending") { key = "sending"; animation = "thinking"; }
    else if (bookingStage === "error" || service.disabled) { key = "unavailable"; animation = "thinking"; }
    else if (!service.value || active === service) {
      const welcome = !openGreet || (guideKey === "welcome" && active !== service);
      key = welcome ? "welcome" : "service"; target = service;
      animation = welcome ? "greeting" : "point"; openGreet = true;
    }
    else if (date.disabled) { key = "inquiry"; target = submit; }
    else if (!date.value || active === date) { key = "date"; target = date; }
    else if (time.disabled) {
      key = slotLabel.startsWith("Buscando") ? "loading" : "unavailable";
      if (key === "unavailable") target = date;
      animation = "thinking";
    } else if (!time.value || active === time) { key = "time"; target = time; }
    else if (active === notes) { key = "notes"; target = notes; }
    else if (active === submit) { key = "ready"; target = submit; }
    else { key = "name"; target = name; }
    if (key === guideKey && field === (target || null)) return;
    guideKey = key;
    clearTarget();
    field = target || null;
    field?.classList.add("mini-tosi-target");
    guideBubble.textContent = settings.copy[key];
    assistant.play(animation);
    if (!reduced.matches && ["name", "notes", "ready"].includes(key)) sheet("celebrate");
  }

  function syncGuide() {
    const visible = Boolean(enabled && !document.hidden && form && (disclosure ? disclosure.open : guide.dataset.visible === "true"));
    guide.dataset.reserved = String(enabled && !disclosure);
    guide.hidden = !visible;
    syncActor();
    if (guideActive === visible) return;
    guideActive = visible;
    guideKey = "";
    clearTarget();
    if (visible) guideStep();
    else assistant.stop();
  }

  function resume() {
    stop();
    assistant.stop();
    clearTarget();
    guideActive = false;
    guideKey = "";
    toggle.textContent = enabled ? "Ocultar personaje" : "Mostrar personaje";
    document.documentElement.toggleAttribute("data-mini-tosi-hidden", !enabled);
    syncGuide();
    syncGroup();
    bubble.hidden = true;
    if (!enabled || document.hidden) {
      park();
      canvas.hidden = true;
      dock.dataset.state = "hidden";
      return;
    }
    rest();
  }

  function bind(candidate) {
    if (!candidate || candidate === form) return;
    observer?.disconnect();
    form = candidate;
    form.prepend(guide);
    if (!disclosure) {
      new IntersectionObserver(([entry]) => {
        if (guide.dataset.visible === String(entry.isIntersecting)) return;
        guide.dataset.visible = String(entry.isIntersecting);
        syncGuide();
      }, { rootMargin: "180px" }).observe(form);
    }
    observer = new MutationObserver(guideStep);
    for (const name of ["service", "date", "time"]) {
      observer.observe(form.elements[name], { childList: true, attributes: true, attributeFilter: ["disabled"] });
    }
    form.addEventListener("change", () => { bookingStage = ""; guideStep(); });
    form.addEventListener("focusin", () => {
      if (bookingStage === "error") bookingStage = "";
      guideStep();
    });
    form.addEventListener("invalid", () => { bookingStage = "error"; guideStep(); }, true);
    form.addEventListener("tosilab:hold", event => {
      bookingStage = event.detail;
      guideStep();
    });
    syncGuide();
  }

  function syncActor() {
    const box = guide.getBoundingClientRect();
    const owns = !guide.hidden && box.height > 0 && box.top < innerHeight && box.bottom > 0;
    if (owns === guideOwnsSpace) return;
    guideOwnsSpace = owns;
    document.documentElement.toggleAttribute("data-mini-tosi-guide-visible", owns);
    if (owns && roaming) { stop(); park(); }
  }

  function actionFor(target) {
    return Object.entries(settings.links).find(([selector]) => target.matches(selector))?.[1];
  }

  function nextTouchCard() {
    if (!touch.matches || roaming || guideOwnsSpace || reduced.matches || !enabled || document.hidden) return;
    const center = innerHeight / 2;
    for (const target of [...touchVisible].filter(card => !touchPlayed.has(card)).sort((a, b) =>
      Math.abs(a.getBoundingClientRect().top - center) - Math.abs(b.getBoundingClientRect().top - center))) {
      if (react(target, actionFor(target))) {
        touchPlayed.add(target);
        return;
      }
    }
  }

  function placement(target, name) {
    const bounds = target.getBoundingClientRect();
    const outer = desktop.matches && !touch.matches;
    const inside = ["social", "review"].includes(name) || !outer;
    // On narrow screens the map and Google stars occupy the only artwork slot.
    if (!outer && ["curious", "peek"].includes(name)) return null;
    if (bounds.width <= 0 || bounds.bottom <= 0 || bounds.top >= innerHeight) return null;
    const label = name === "social" ? target.querySelector(".mini-tosi-social-label")?.getBoundingClientRect() : null;
    const reviewSize = bounds.width <= 420 ? 82 : 92;
    const size = inside ? (label ? 48 : name === "review" ? reviewSize : 68)
      : name === "curious" ? settings.curiousSize : settings.roamingSize;
    const roomLeft = bounds.left >= size + 4;
    const roomRight = innerWidth - bounds.right >= size + 4;
    if (!inside && !roomLeft && !roomRight) return null;
    const action = name;
    const flip = !inside && !roomLeft;
    const [anchorX, anchorY] = settings.contact[action] || [128, 56];
    const icon = action === "curious" ? target.querySelector(".icon")?.getBoundingClientRect() : null;
    const left = label ? label.left + (label.width - size) / 2 : inside
      ? bounds.right - size - 5
      : action === "curious"
        ? (icon ? icon.left + icon.width / 2 : bounds.left + 39) - size * 61 / 128
        : flip ? bounds.right - (128 - anchorX) * size / 128 : bounds.left - anchorX * size / 128;
    const top = label ? Math.max(label.bottom + 4, bounds.bottom - size * 7 / 8 - 5)
      : action === "curious" ? bounds.top - size * 109 / 128 + 2
      : bounds.top + bounds.height / 2 - anchorY * size / 128;
    return { action, size, left: Math.min(innerWidth - size, Math.max(0, left)), top, flip, anchorX };
  }

  function positionSprite({ action, size, left, top, flip, anchorX }) {
    canvas.hidden = false;
    document.documentElement.dataset.miniTosiRoaming = "";
    canvas.style.left = left + "px";
    canvas.style.top = top + "px";
    canvas.style.setProperty("--mini-tosi-size", size + "px");
    canvas.style.clipPath = action === "peek"
      ? flip ? `inset(0 0 0 ${100 - anchorX / 128 * 100}%)` : `inset(0 ${100 - anchorX / 128 * 100}% 0 0)`
      : "";
  }

  function reposition() {
    syncActor();
    if (!roaming) { nextTouchCard(); return; }
    if (roaming.anchor || roaming.name === "massage") {
      if (!roaming.target.isConnected || (roaming.anchor && !contactVisible(roaming.anchor))) rest();
      return;
    }
    const position = placement(roaming.target, roaming.name);
    if (position) positionSprite(position);
    else {
      canvas.hidden = true;
      delete document.documentElement.dataset.miniTosiRoaming;
    }
  }

  function contactVisible(anchor) {
    const rect = anchor.getBoundingClientRect();
    const viewport = window.visualViewport;
    const left = viewport?.offsetLeft ?? 0;
    const top = viewport?.offsetTop ?? 0;
    return rect.width > 0 && rect.left < left + (viewport?.width ?? innerWidth) &&
      rect.right > left && rect.top < top + (viewport?.height ?? innerHeight) && rect.bottom > top;
  }

  function playContact(target, name) {
    const anchor = target.querySelector(name === "visit" ? ".visit-label" : ".icon");
    const surface = name === "visit" ? target.querySelector(".visit") : target;
    if (!anchor || !surface || !contactVisible(anchor)) return false;
    stop();
    park(anchor);
    const scene = { target, name, anchor };
    roaming = scene;
    target.setAttribute("data-mini-tosi-actor", "");
    anchor.classList.add("mini-tosi-contact");
    canvas.classList.add("mini-tosi-contact-sprite");
    canvas.hidden = true;
    const away = "translateX(-8%)";
    function walk(from, to, done, flip = false) {
      play("walk", { flip });
      const movement = canvas.animate([{ transform: from }, { transform: to }], { duration: 280, easing: "ease-out" });
      ambient.track(movement);
      movement.onfinish = done;
    }
    Promise.all([loadFrames(), sheet("walk"), sheet("push")]).then(resources => {
      if (roaming !== scene) return;
      if (!resources.every(Boolean) || !contactVisible(anchor) || reduced.matches) { rest(); return; }
      canvas.hidden = false;
      walk(away, "none", () => play("push", {
        onFrame(index) {
          // The fingertip reaches the anchor on frame 7 of the push sprite.
          if (index !== 7 || roaming !== scene || !contactVisible(anchor)) return;
          scene.press = surface.animate([
            { transform: "scale(1)" },
            { transform: "scale(.98)", offset: .35 },
            { transform: "scale(1)" }
          ], { duration: 180, easing: "ease-out" });
        },
        done: () => walk("none", away, rest, true)
      }));
    });
    return true;
  }

  function react(target, name) {
    if (!enabled || document.hidden || guideOwnsSpace || reduced.matches || !name) return false;
    if (roaming?.target === target) return false;
    if (name === "social" && touch.matches) return false;
    if (name === "push" || name === "visit") return playContact(target, name);
    if (name === "massage") {
      const bookingLink = target.querySelector(":scope > [data-booking-service-id]");
      if (!bookingLink) return false;
      bubble.hidden = true;
      park(bookingLink);
      roaming = { target, name };
      play("massage", { done: rest });
      return true;
    }
    const position = placement(target, name);
    if (!position) return false;
    const { action, flip } = position;
    bubble.hidden = true;
    park(document.body);
    roaming = { target, name };
    target.setAttribute("data-mini-tosi-actor", "");
    canvas.classList.add("mini-tosi-roaming");
    positionSprite(position);
    play(action, { flip, done: rest });
    return true;
  }

  const targets = Object.keys(settings.links).join(",");
  function onTarget(event) {
    const target = event.target.closest?.(targets);
    if (!target) return;
    if (event.relatedTarget instanceof Node && target.contains(event.relatedTarget)) return;
    react(target, actionFor(target));
  }
  document.addEventListener("pointerover", event => { if (event.pointerType === "mouse") onTarget(event); });
  document.addEventListener("focusin", onTarget);
  window.addEventListener("scroll", reposition, { passive: true });
  let pendingViewportFrame = 0;
  function onViewportChange() {
    if (pendingViewportFrame) return;
    pendingViewportFrame = requestAnimationFrame(() => {
      pendingViewportFrame = 0;
      reposition();
    });
  }
  window.addEventListener("resize", onViewportChange);
  window.visualViewport?.addEventListener("resize", onViewportChange);
  window.visualViewport?.addEventListener("scroll", onViewportChange, { passive: true });
  if ("ResizeObserver" in window) {
    const resize = new ResizeObserver(reposition);
    resize.observe(mount);
    resize.observe(guide);
  }
  document.addEventListener("visibilitychange", resume);
  reduced.addEventListener("change", resume);
  toggle.addEventListener("click", () => {
    enabled = !enabled;
    try { localStorage.setItem(settings.storageKey, enabled ? "on" : "off"); } catch {}
    resume();
  });
  if (disclosure) {
    new MutationObserver(() => bind(disclosure.querySelector("[data-booking-form]")))
      .observe(disclosure.querySelector("[data-booking-body]"), { childList: true });
    disclosure.addEventListener("toggle", () => {
      if (!disclosure.open) { openGreet = false; bookingStage = ""; }
      syncGuide();
    });
  }
  bind(document.querySelector("[data-booking-form]"));
  bindTouchCards();
  bindGroup();
  resume();
})();
