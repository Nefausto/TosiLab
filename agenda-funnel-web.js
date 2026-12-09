const key = "tosilab-local-funnel-v1";
const endpoint = "/api/agenda/funnel";
const idleMs = 30 * 60000;
const maximumMs = 8 * 3600000;
const campaignKeys = ["utm_source", "utm_medium", "utm_campaign"];
const bookingCards = ".service-card, .price-card, [data-catalog-gift] > div";

export async function startFunnel(page) {
  const reply = await fetch(endpoint, { cache: "no-store", signal: AbortSignal.timeout(1500) });
  if (!reply.ok || (await reply.json()).local !== true) return null;
  const search = new URLSearchParams(location.search);
  const campaign = campaignKeys.every(name => search.getAll(name).length === 1 && /^[a-z][a-z0-9_-]{0,47}$/.test(search.get(name)))
    ? campaignKeys.map(name => search.get(name)) : null;
  let current, timer, observer, serviceSeen = false;
  const queued = new Set();
  let sent = new Set();
  const format = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    if (saved && typeof saved.id === "string" && format.test(saved.id) && ["links", "massage"].includes(saved.entry) &&
        Number.isSafeInteger(saved.started) && Number.isSafeInteger(saved.last)) current = saved;
  } catch {}

  function touch() {
    const now = Date.now();
    if (!current || now - current.last >= idleMs || now - current.started >= maximumMs) {
      current = { id: crypto.randomUUID(), entry: page, started: now, last: now };
      sent = new Set();
      queued.clear();
    }
    return current;
  }

  function flush() {
    clearTimeout(timer);
    timer = undefined;
    if (!queued.size || !current) return;
    const batch = [...new Set(["visit", ...queued])];
    queued.clear();
    for (const kind of batch) sent.add(kind);
    const session = current.id;
    current.last = Date.now();
    try { sessionStorage.setItem(key, JSON.stringify(current)); } catch {}
    void fetch(endpoint, {
      method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", keepalive: true,
      body: JSON.stringify({ session, page: current.entry, events: batch, ...(campaign ? { campaign } : {}) })
    }).then(response => {
      if (!response.ok && current?.id === session) {
        if (response.status === 409) {
          current = undefined;
          sent.clear();
          try { sessionStorage.removeItem(key); } catch {}
        } else for (const kind of batch) sent.delete(kind);
      }
    }).catch(() => {
      if (current?.id === session) for (const kind of batch) sent.delete(kind);
    });
  }

  function record(kind, immediate = false) {
    touch();
    if (!sent.has(kind)) queued.add(kind);
    if (immediate) flush();
    else if (queued.size && timer === undefined) timer = setTimeout(flush, 80);
  }

  function observe() {
    if (serviceSeen || !("IntersectionObserver" in window)) return;
    if (!observer) observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= .2)) return;
      serviceSeen = true;
      observer.disconnect();
      record("service_view");
    }, { threshold: .2 });
    observer.disconnect();
    document.querySelectorAll(bookingCards).forEach(card => observer.observe(card));
  }

  const booking = document.querySelector("#turnos [data-booking-form]");
  if (booking && "IntersectionObserver" in window) {
    const reveal = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= .15)) {
        record("booking_open");
        reveal.disconnect();
      }
    }, { threshold: .15 });
    reveal.observe(booking);
  }
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); });
  document.addEventListener("click", event => {
    const link = event.target.closest?.("a[href]");
    if (!link) return;
    if (link.origin === location.origin && link.hash === "#turnos") record("book_click");
    else if (link.protocol === "https:" && ["wa.me", "api.whatsapp.com"].includes(link.hostname)) record("whatsapp_click", true);
  });
  record("visit", true);
  observe();
  return { record, observe, reservation() {
    record("booking_open");
    record("request_start", true);
    return current.id;
  } };
}
