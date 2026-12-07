(() => {
  const settings = {
    assetRoot: "/assets/mascot/",
    assetVersion: "?v=2",
    storageKey: "tosilab-mini-tosi",
    desktop: "(min-width: 880px)",
    rest: [11000, 19000],
    roamingSize: 80,
    curiousSize: 136,
    curiousHandRows: [108, 108, 108, 108, 104, 104, 104, 104, 99, 99, 99, 101],
    walkSpeed: 110,
    contact: { peek: [94, 82], push: [91, 62], point: [93, 46] },
    pushTravel: [0, 0, 0, 0, 0, 0, 2, 5, 2, 0, 0, 0],
    copy: {
      greeting: "¡Hola! Bienvenido a TOSI LAB.",
      service: "¡Hola! Te ayudo a reservar tu sesión. ¿Qué tipo de masaje te interesa?",
      date: "¿Qué día te queda cómodo?",
      loading: "Estoy buscando los horarios disponibles.",
      time: "Elegí uno de los horarios disponibles.",
      unavailable: "Revisá el aviso de la turnera antes de seguir.",
      name: "¿Cómo te llamás? Si preferís, podés dejar este campo vacío.",
      notes: "Si querés, contame algo que deba tener en cuenta. Es opcional.",
      ready: "¡Todo listo! Tocá el botón para coordinar tu sesión por WhatsApp.",
      inquiry: "Esta opción se coordina directamente por WhatsApp.",
      sending: "Estoy esperando la respuesta de la agenda.",
      success: "¡Genial! Ahora podés coordinar la confirmación por WhatsApp."
    },
    links: {
      ".links a[href^='https://wa.me/']": "push",
      ".website": "visit",
      ".links a[href*='writereview']": "peek",
      ".links a[href*='aD9Xj8rGpx4TvyZc9']": "curious",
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
  let greeted = false, openGreet = false, bookingStage = "", guideActive = false, guideKey = "";
  const images = new Map();

  function bindTouchCards() {
    if (!disclosure || !("IntersectionObserver" in window)) return;
    const cards = document.querySelectorAll(
      "[data-mascot-social] > a, [data-mascot-review], .links > a:has(> .location-preview, > .review-stars), .links > a[href^='https://wa.me/'], .website"
    );
    const dismissals = new Map();
    function clear(card) {
      clearTimeout(dismissals.get(card));
      dismissals.delete(card);
      card.removeAttribute("data-mascot-in-view");
    }
    const visibility = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const card = entry.target.closest(".website") || entry.target;
        clear(card);
        if (!touch.matches || entry.intersectionRatio < .7) continue;
        card.setAttribute("data-mascot-in-view", "");
        dismissals.set(card, setTimeout(() => clear(card), card.matches(":has(> .review-stars)") ? 3300 : 2800));
      }
    }, { threshold: .7, rootMargin: "-18% 0px -18% 0px" });
    function sync() {
      visibility.disconnect();
      for (const card of cards) {
        card.toggleAttribute("data-touch-card", touch.matches);
        clear(card);
        if (!touch.matches) continue;
        const slot = card.matches(".website") ? card.querySelector(".visit")
          : card.matches("a[href^='https://wa.me/']") ? card : null;
        if (slot && !slot.querySelector(".mini-tosi-touch-art")) {
          const art = document.createElement("span");
          art.className = "mini-tosi-touch-art";
          art.setAttribute("aria-hidden", "true");
          slot.append(art);
        }
        visibility.observe(card.matches(".website") && slot ? slot : card);
      }
    }
    touch.addEventListener("change", sync);
    sync();
  }

  function sheet(name) {
    if (!images.has(name)) {
      const img = new Image();
      img.src = settings.assetRoot + name + ".webp" + settings.assetVersion;
      images.set(name, img.decode().then(() => img).catch(() => {
        images.delete(name);
        return null;
      }));
    }
    return images.get(name);
  }

  function loadFrames() {
    if (!manifest) {
      manifest = fetch(settings.assetRoot + "frames.json" + settings.assetVersion)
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
    async function play(name, { flip = false, done, pushTarget, pressTarget } = {}) {
      if (!ctx || !enabled || document.hidden) return;
      stop();
      const token = request;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      stateTarget.dataset.state = name;
      const data = await loadFrames();
      if (!data || token !== request) return;
      const selected = reduced.matches && name !== "massage" ? "idle" : name;
      const img = await sheet(selected);
      if (!img || token !== request) return;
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
        if (selected === "push" && (pushTarget || pressTarget) && settings.pushTravel[index] !== undefined) {
          // Sample the visual response on the same clock as the sprite.
          if (!pushMotion) {
            const direction = flip ? -1 : 1;
            pushMotion = (pressTarget || pushTarget).animate(
              settings.pushTravel.map(distance => pressTarget
                ? { scale: String(1 - distance * .006) }
                : { translate: `${direction * distance}px` }),
              { duration: settings.pushTravel.length - 1, fill: "both" }
            );
            pushMotion.pause();
          }
          pushMotion.currentTime = index;
        }
        clock(() => index + 1 < delays.length ? next(index + 1) : done?.(), delays[index]);
      }
      next(0);
    }
    return { canvas, play, stop, clock, track: animation => { motion = animation; } };
  }

  function park(parent = home) {
    roaming = null;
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
    else if (!service.value) { key = "service"; target = service; animation = openGreet ? "point" : "greeting"; openGreet = true; }
    else if (date.disabled) { key = "inquiry"; target = submit; }
    else if (!date.value) { key = "date"; target = date; }
    else if (time.disabled) {
      key = slotLabel.startsWith("Buscando") ? "loading" : "unavailable";
      if (key === "unavailable") target = date;
      animation = "thinking";
    } else if (!time.value) { key = "time"; target = time; }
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
    form.addEventListener("focusin", guideStep);
    form.addEventListener("invalid", () => { bookingStage = "error"; guideStep(); }, true);
    form.addEventListener("tosilab:hold", event => {
      bookingStage = event.detail;
      guideStep();
      if (bookingStage !== "success" || !guideActive || reduced.matches || document.hidden) return;
      const bounds = guide.getBoundingClientRect();
      if (bounds.top >= 0 && bounds.bottom <= innerHeight) event.preventDefault();
    });
    syncGuide();
  }

  function placement(target, name) {
    const pressTarget = name === "visit" ? target.querySelector(".visit") : null;
    const targetBounds = target.getBoundingClientRect();
    const bounds = pressTarget?.getBoundingClientRect() || targetBounds;
    const size = name === "curious" ? settings.curiousSize : settings.roamingSize;
    const roomLeft = targetBounds.left >= size + 4;
    const roomRight = innerWidth - targetBounds.right >= size + 4;
    if ((!roomLeft && !roomRight) || bounds.top < 90 || bounds.top + bounds.height / 2 > innerHeight - 8) return null;
    const action = pressTarget ? "push" : name;
    const [anchorX, anchorY] = settings.contact[action] || [128, 56];
    const icon = action === "curious" ? target.querySelector(".icon")?.getBoundingClientRect() : null;
    // The sprite has transparent padding: align the midpoint between its hands, not its canvas edge.
    const left = action === "curious"
      ? Math.max(4, (icon ? icon.left + icon.width / 2 : bounds.left + 39) - size * 61 / 128)
      : roomLeft ? bounds.left - anchorX * size / 128
      : bounds.right - (128 - anchorX) * size / 128;
    const top = action === "curious" ? bounds.top - size * 109 / 128 + 2
      : Math.max(0, Math.min(innerHeight - size * 7 / 8,
      bounds.top + bounds.height / 2 - anchorY * size / 128));
    return { action, pressTarget, size, left, top, roomLeft, anchorX };
  }

  function positionSprite({ action, size, left, top, roomLeft, anchorX }) {
    canvas.hidden = false;
    canvas.style.left = left + "px";
    canvas.style.top = top + "px";
    canvas.style.setProperty("--mini-tosi-size", size + "px");
    canvas.style.clipPath = action === "peek"
      ? roomLeft ? `inset(0 ${100 - anchorX / 128 * 100}% 0 0)`
        : `inset(0 0 0 ${100 - anchorX / 128 * 100}%)`
      : "";
  }

  function reposition() {
    if (!roaming) return;
    const position = desktop.matches && placement(roaming.target, roaming.name);
    if (position) positionSprite(position);
    else canvas.hidden = true;
  }

  function react(target, name) {
    if (!enabled || document.hidden || reduced.matches || !desktop.matches || !name) return;
    const position = placement(target, name);
    if (!position) return;
    const previous = canvas.getBoundingClientRect();
    const { action, pressTarget, roomLeft, left } = position;
    bubble.hidden = true;
    park(document.body);
    roaming = { target, name };
    canvas.classList.add("mini-tosi-roaming");
    positionSprite(position);
    const finish = () => {
      play(action, { flip: !roomLeft, done: rest, pressTarget, pushTarget: name === "push" ? target : null });
    };
    if (!pressTarget) { finish(); return; }
    const dx = Math.max(-85, Math.min(85, previous.left - left)) || -55;
    play("walk", { flip: dx > 0 });
    const travel = canvas.animate([{ transform: `translateX(${dx}px)` }, { transform: "translateX(0)" }],
      { duration: Math.abs(dx) / settings.walkSpeed * 1000, easing: "linear" });
    ambient.track(travel);
    travel.onfinish = finish;
  }

  const targets = Object.keys(settings.links).join(",");
  function onTarget(event) {
    const target = event.target.closest?.(targets);
    if (!target || (event.relatedTarget instanceof Node && target.contains(event.relatedTarget))) return;
    react(target, Object.keys(settings.links).map(selector => target.matches(selector) && settings.links[selector]).find(Boolean));
  }
  document.addEventListener("pointerover", event => { if (event.pointerType === "mouse") onTarget(event); });
  document.addEventListener("focusin", onTarget);
  window.addEventListener("scroll", reposition, { passive: true });
  window.addEventListener("resize", reposition);
  if ("ResizeObserver" in window) new ResizeObserver(reposition).observe(mount);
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
    disclosure.addEventListener("toggle", () => { openGreet = false; syncGuide(); });
  }
  bind(document.querySelector("[data-booking-form]"));
  bindTouchCards();
  resume();
})();
