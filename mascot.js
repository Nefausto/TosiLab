(() => {
  const settings = {
    assetRoot: "/assets/mascot/",
    assetVersion: "?v=2",
    reviewVersion: "?v=5",
    storageKey: "tosilab-mini-tosi",
    desktop: "(min-width: 880px)",
    rest: [11000, 19000],
    roamingSize: 96,
    curiousSize: 122,
    curiousHandRows: [108, 108, 108, 108, 104, 104, 104, 104, 99, 99, 99, 101],
    walkSpeed: 110,
    contact: { peek: [94, 82], push: [91, 62], point: [93, 46] },
    pushTravel: [0, 0, 0, 0, 0, 0, 2, 5, 2, 0, 0, 0],
    copy: {
      greeting: "¡Hola! Bienvenido a TOSI LAB.",
      welcome: "¡Hola! Soy Faus. Te ayudo a coordinar tu sesión. ¿Qué tipo de masaje te interesa?",
      service: "¿Qué tipo de masaje te interesa?",
      date: "¿Qué día te gustaría venir?",
      loading: "Estoy buscando los horarios disponibles.",
      time: "¿Qué horario te queda más cómodo?",
      unavailable: "Revisá el aviso de la turnera antes de seguir.",
      name: "Si querés, contame cómo te llamás.",
      notes: "Contame un poco más sobre qué te molesta y si tenés alguna lesión o patología que deba tener en cuenta. Es opcional.",
      ready: "¡Listo! Podemos coordinar tu sesión por WhatsApp.",
      inquiry: "Esta opción se coordina directamente por WhatsApp.",
      sending: "Estoy esperando la respuesta de la agenda.",
      success: "El horario quedó guardado temporalmente. La confirmación se coordina por WhatsApp."
    },
    links: {
      ".links > a[href^='https://wa.me/']": "push",
      ".website": "visit",
      ".links a[href*='writereview']": "peek",
      ".links a[href*='aD9Xj8rGpx4TvyZc9']": "curious",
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
  const touch = matchMedia("(hover: none)");
  const dock = document.createElement("div");
  dock.className = "mini-tosi-dock";
  dock.hidden = Boolean(disclosure);
  dock.innerHTML = '<span class="mini-tosi-home" aria-hidden="true"></span><p class="mini-tosi-dialog" aria-hidden="true" hidden></p>';
  if (disclosure) mount.before(dock);
  else mount.append(dock);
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
  const { canvas, play, clock, stop } = ambient;

  let enabled = true;
  try { enabled = localStorage.getItem(settings.storageKey) !== "off"; } catch {}
  document.documentElement.toggleAttribute("data-mini-tosi-hidden", !enabled);
  let manifest, form, observer, field, roaming;
  let greeted = false, openGreet = false, bookingStage = "", guideActive = false, guideKey = "", guideOwnsSpace = false;
  const touchVisible = new Set();
  const touchPlayed = new WeakSet();
  const images = new Map();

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
        if (card.querySelector(".location-preview, .review-stars")) {
          card.setAttribute("data-mascot-in-view", "");
          dismissals.set(card, setTimeout(() => clear(card), card.querySelector(".review-stars") ? 3300 : 2800));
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
        if (!touch.matches) continue;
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
    let request = 0, timer, motion, pushMotion;
    const clock = (fn, ms) => { clearTimeout(timer); timer = setTimeout(fn, ms); };
    function stop() {
      ++request;
      clearTimeout(timer);
      motion?.cancel();
      motion = null;
      pushMotion?.cancel();
      pushMotion = null;
    }
    async function play(name, { flip = false, done, pressTarget, pressOrigin } = {}) {
      if (!ctx || !enabled || document.hidden) return;
      stop();
      const token = request;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      stateTarget.dataset.state = name;
      const data = await loadFrames();
      if (token !== request) return;
      if (!data) { done?.(); return; }
      const selected = reduced.matches && name !== "massage" ? "idle" : name;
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
        if (selected === "push" && pressTarget && settings.pushTravel[index] !== undefined) {
          // Sample the visual response on the same clock as the sprite.
          if (!pushMotion) {
            pushMotion = pressTarget.animate(
              settings.pushTravel.map(distance => ({ scale: String(1 - distance * .005), transformOrigin: pressOrigin })),
              { duration: settings.pushTravel.length - 1, fill: "both" }
            );
            pushMotion.pause();
          }
          pushMotion.currentTime = index;
        }
        clock(() => index < delays.length - 1 ? next(index + 1) : done?.(), delays[index]);
      }
      next(0);
    }
    return { canvas, play, stop, clock, track: animation => { motion = animation; } };
  }

  function park(parent = home) {
    roaming?.target.removeAttribute("data-mini-tosi-actor");
    roaming = null;
    delete document.documentElement.dataset.miniTosiRoaming;
    canvas.hidden = false;
    canvas.classList.remove("mini-tosi-roaming");
    canvas.style.clipPath = "";
    canvas.style.removeProperty("--mini-tosi-size");
    parent.append(canvas);
  }

  function rest() {
    bubble.hidden = true;
    park();
    if (disclosure) {
      stop();
      nextTouchCard();
      return;
    }
    play("idle", { done: () => clock(() => {
      const review = document.querySelector(".links a[href*='writereview']");
      if (review && desktop.matches && Math.random() < .25) {
        const box = review.getBoundingClientRect();
        if (box.top >= 90 && box.bottom <= innerHeight) { react(review, "peek"); return; }
      }
      play(Math.random() < .7 ? "blink" : "thinking", { done: rest });
    }, settings.rest[0] + Math.random() * (settings.rest[1] - settings.rest[0])) });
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
    dock.hidden = !enabled || Boolean(disclosure);
    syncGuide();
    bubble.hidden = true;
    if (!enabled || document.hidden) {
      park();
      canvas.hidden = true;
      dock.dataset.state = "hidden";
      return;
    }
    canvas.hidden = false;
    if (!disclosure && !greeted && !reduced.matches) {
      greeted = true;
      park();
      bubble.textContent = settings.copy.greeting;
      bubble.hidden = false;
      play("greeting", { done: () => clock(rest, 1300) });
    } else rest();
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
      touchPlayed.add(target);
      if (react(target, actionFor(target))) return;
    }
  }

  function placement(target, name) {
    const pressTarget = name === "visit" ? target.querySelector(".visit") : name === "push" ? target : null;
    if (name === "visit" && !pressTarget) return null;
    const bounds = (pressTarget || target).getBoundingClientRect();
    const outer = desktop.matches && !touch.matches;
    const inside = ["social", "review"].includes(name) || !outer;
    // On narrow screens the map and Google stars occupy the only artwork slot.
    if (!outer && ["curious", "peek"].includes(name)) return null;
    if (bounds.width <= 0 || bounds.bottom <= 0 || bounds.top >= innerHeight) return null;
    const label = name === "social" ? target.querySelector(".mini-tosi-social-label")?.getBoundingClientRect() : null;
    const size = inside ? (label ? 48 : name === "visit" ? 56 : name === "push" ? 76 : 68) : name === "curious" ? settings.curiousSize : settings.roamingSize;
    const roomLeft = bounds.left >= size + 4;
    const roomRight = innerWidth - bounds.right >= size + 4;
    if (!inside && !roomLeft && !roomRight) return null;
    const action = pressTarget ? "push" : name;
    const flip = !inside && !roomLeft;
    const [anchorX, anchorY] = settings.contact[action] || [128, 56];
    const icon = action === "curious" ? target.querySelector(".icon")?.getBoundingClientRect() : null;
    const left = label ? label.left + (label.width - size) / 2 : inside
      ? bounds.right - (pressTarget ? anchorX / 128 : 1) * size - 5
      : action === "curious"
        ? (icon ? icon.left + icon.width / 2 : bounds.left + 39) - size * 61 / 128
        : flip ? bounds.right - (128 - anchorX) * size / 128 : bounds.left - anchorX * size / 128;
    const top = label ? Math.max(label.bottom + 4, bounds.bottom - size * 7 / 8 - 5)
      : action === "curious" ? bounds.top - size * 109 / 128 + 2
      : bounds.top + bounds.height / 2 - anchorY * size / 128;
    return { action, pressTarget, size, left: Math.min(innerWidth - size, Math.max(0, left)), top, flip, inside, anchorX };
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
    const position = placement(roaming.target, roaming.name);
    if (position) positionSprite(position);
    else {
      canvas.hidden = true;
      delete document.documentElement.dataset.miniTosiRoaming;
    }
  }

  function react(target, name) {
    if (!enabled || document.hidden || guideOwnsSpace || reduced.matches || !name) return false;
    if (roaming?.target === target) return false;
    const position = placement(target, name);
    if (!position) return false;
    const { action, pressTarget, flip, inside } = position;
    bubble.hidden = true;
    park(document.body);
    roaming = { target, name };
    target.setAttribute("data-mini-tosi-actor", "");
    canvas.classList.add("mini-tosi-roaming");
    positionSprite(position);
    if (!pressTarget) { play(action, { flip, done: rest }); return true; }
    const approach = inside ? "translateY(12px)" : `translateX(${flip ? 68 : -68}px)`;
    function travel(from, to, done, reverse = false) {
      play("walk", { flip: reverse ? !flip : flip });
      const movement = canvas.animate([{ transform: from }, { transform: to }], { duration: inside ? 280 : 465, easing: "ease-out" });
      ambient.track(movement);
      movement.onfinish = done;
    }
    travel(approach, "none", () => play("push", {
      flip, pressTarget, pressOrigin: inside || flip ? "right center" : "left center",
      done: () => travel("none", approach, rest, true)
    }));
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
  window.addEventListener("resize", reposition);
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
  resume();
})();
