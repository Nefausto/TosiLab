(() => {
  const flags = new URL(document.currentScript.src).searchParams;
  document.addEventListener("click", event => {
    if (event.target.closest("main a")) event.preventDefault();
  }, true);
  if (!flags.has("debug")) return;

  const panel = document.createElement("details");
  panel.style.cssText = "position:fixed;z-index:20;bottom:env(safe-area-inset-bottom,0px);right:4px;max-width:min(92%,370px);background:#081724;color:white;border:1px solid #35c7ba;padding:6px;font:12px system-ui";
  panel.innerHTML = '<summary>Depuración Mini Tosi · solo local</summary><div></div><output></output>';
  document.body.append(panel);
  const viewport = panel.querySelector("div");
  const frames = panel.querySelector("output");
  const marks = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  marks.style.cssText = "position:fixed;z-index:19;inset:0;width:100%;height:100%;pointer-events:none";
  marks.setAttribute("aria-hidden", "true");
  document.body.append(marks);
  const captures = new Map();
  const track = [];
  let current, tick = 0;

  function element(tag, attrs) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    marks.append(node);
  }
  function outline(rect, stroke) {
    element("rect", { x: rect.left, y: rect.top, width: rect.width, height: rect.height,
      fill: "none", stroke, "stroke-width": 1, "stroke-dasharray": "4 2" });
  }
  function dot(x, y, fill) { element("circle", { cx: x, cy: y, r: 3, fill }); }
  function viewportStats() {
    const v = window.visualViewport;
    viewport.textContent = "Layout " + innerWidth + "×" + innerHeight + "; visible " +
      Math.round(v?.width ?? innerWidth) + "×" + Math.round(v?.height ?? innerHeight) +
      "; escala " + (v?.scale ?? 1) + "; DPR " + devicePixelRatio + ". " +
      (flags.has("publicado") ? "Publicado: 3c5e21d." : "Candidato local.") +
      " Turquesa: sprite. Dorado: botón. Rosa: mano. Blanco: destino.";
  }
  function capture(canvas, anchor, name, phase) {
    const c = canvas.getBoundingClientRect(), a = anchor.getBoundingClientRect();
    const delta = [c.left + 90 * c.width / 128 - a.left, c.top + 44 * c.height / 112 - a.top - a.height / 2];
    const entry = document.createElement("div");
    const thumb = document.createElement("img");
    thumb.alt = "";
    thumb.width = 36;
    thumb.src = canvas.toDataURL();
    const measure = phase === "contact" ? delta : [c.left - a.left, c.top - a.top];
    entry.append(thumb, name + " · " + ({ approach: "inicio", contact: "mano", retreat: "final" })[phase] +
      " · Δ " + measure.map(n => n.toFixed(1)).join(", ") + " px");
    captures.set(name + phase, entry);
    frames.replaceChildren(...captures.values());
  }
  function render() {
    tick = 0;
    marks.replaceChildren();
    if (!current?.canvas.classList.contains("mini-tosi-contact-sprite")) return;
    const { canvas, target, anchor, flip, phase } = current;
    const bounds = canvas.getBoundingClientRect();
    const edge = anchor.getBoundingClientRect();
    outline((target.querySelector(".visit") || target).getBoundingClientRect(), "#ffd47b");
    if (anchor.classList.contains("icon")) outline(edge, "#ffd47b");
    outline(bounds, "#35c7ba");
    const x = bounds.left + (flip ? 38 : 90) * bounds.width / 128;
    const y = bounds.top + 44 * bounds.height / 112;
    const tx = edge.left, ty = edge.top + edge.height / 2;
    dot(tx, ty, "white");
    if (phase === "contact") dot(x, y, "#ff75ab");
    const pathDot = [bounds.left - edge.left, bounds.top - edge.top];
    if (!track.length || Math.abs(track.at(-1)[0] - pathDot[0]) > .5) track.push(pathDot);
    if (track.length > 90) track.shift();
    element("polyline", { points: track.map(([dx, dy]) => [dx + edge.left, dy + edge.top].join(",")).join(" "),
      fill: "none", stroke: "#99d5ff", "stroke-width": 1 });
    if (track.length) {
      dot(track[0][0] + edge.left, track[0][1] + edge.top, "#99d5ff");
      dot(pathDot[0] + edge.left, pathDot[1] + edge.top, "#35c7ba");
    }
    tick = requestAnimationFrame(render);
  }
  viewportStats();
  window.visualViewport?.addEventListener("resize", viewportStats);
  window.addEventListener("resize", viewportStats);
  window.tosiFrame = (canvas, animation, index, flip) => {
    if (!canvas.classList.contains("mini-tosi-contact-sprite")) return;
    const anchor = canvas.parentElement, target = anchor.closest("a");
    const name = target.classList.contains("website") ? "Visitar" : "WhatsApp";
    const phase = animation === "push" ? "contact" : flip ? "retreat" : "approach";
    if (current?.anchor !== anchor || (phase === "approach" && index === 0)) track.length = 0;
    current = { canvas, anchor, target, name, phase, flip };
    if (!tick) tick = requestAnimationFrame(render);
    if ((phase === "contact" && index === 7) || (phase === "approach" && index === 0)) {
      capture(canvas, anchor, name, phase);
    }
  };
  window.tosiEnd = canvas => {
    if (!canvas.classList.contains("mini-tosi-contact-sprite") || current?.phase !== "retreat") return;
    capture(canvas, current.anchor, current.name, "retreat");
  };
})();
