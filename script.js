const header = document.querySelector("[data-header]");
const nav = document.querySelector("[data-nav]");
const navToggle = document.querySelector("[data-nav-toggle]");
const blogStage = document.querySelector(".blog-stage");
const blogCards = document.querySelectorAll("[data-blog-topic]");
const blogExpanded = document.querySelector("[data-blog-expanded]");
const blogExpandedTitle = document.querySelector("[data-blog-expanded-title]");
const blogExpandedContent = document.querySelector("[data-blog-expanded-content]");
const blogClose = document.querySelector("[data-blog-close]");
const whatsappNumber = "5492216324432";
const campaignKeys = ["utm_source", "utm_medium", "utm_campaign"];
const campaignPages = new Set(["/", "/index.html", "/masajes", "/masajes.html", "/enlaces", "/enlaces.html"]);
function campaignTagsFrom(search) {
  const params = new URLSearchParams(search);
  return campaignKeys.every(key => params.getAll(key).length === 1 && /^[a-z][a-z0-9_-]{0,47}$/.test(params.get(key)))
    ? Object.fromEntries(campaignKeys.map(key => [key, params.get(key)])) : undefined;
}
const campaignTags = campaignTagsFrom(location.search);
if (campaignTags && /^https?:$/.test(location.protocol)) {
  for (const link of document.querySelectorAll("a[href]")) {
    const href = link.getAttribute("href");
    if (!href || href.startsWith("#") || link.hasAttribute("download")) continue;
    const destination = new URL(href, location.href);
    if (destination.origin !== location.origin || !campaignPages.has(destination.pathname)) continue;
    if (campaignKeys.some(key => destination.searchParams.has(key))) continue;
    for (const [key, value] of Object.entries(campaignTags)) destination.searchParams.set(key, value);
    link.href = destination.pathname + destination.search + destination.hash;
  }
}
let localFunnel;
let funnelBacklog = null;
if (location.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) {
  funnelBacklog = new Set();
  const page = document.querySelector("[data-service-cards]") ? "massage" : "links";
  void import("./agenda-funnel-web.js?v=1").then(module => module.startFunnel(page)).then(tracker => {
    localFunnel = tracker;
    for (const kind of funnelBacklog) tracker?.record(kind);
  }).catch(() => {}).finally(() => { funnelBacklog = null; });
}
function recordFunnel(kind, immediate = false) {
  try {
    if (localFunnel) localFunnel.record(kind, immediate);
    else funnelBacklog?.add(kind);
  } catch {}
}

function syncPublicHours(weeklyHours) {
  if (!Array.isArray(weeklyHours)) return;
  const days = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
  const shortDays = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
  const groups = [];
  for (let weekday = 0; weekday < 7; weekday++) {
    const item = weeklyHours.find(entry => entry.weekday === weekday);
    if (!item || item.closed) continue;
    const last = groups.at(-1);
    if (last && last.end === weekday && last.open === item.open_time && last.close === item.close_time) last.end = weekday + 1;
    else groups.push({ start: weekday, end: weekday + 1, open: item.open_time, close: item.close_time });
  }
  const text = groups.map(group => {
    const daysText = group.end - group.start > 1
      ? `${shortDays[group.start]} a ${shortDays[group.end - 1]}` : days[group.start];
    const open = group.open.replace(/^0/, "").replace(":00", "");
    const close = group.close.replace(/^0/, "").replace(":00", "");
    return `${daysText}: ${open} a ${close} h`;
  }).join(" · ") || "Sin horarios de atención configurados";
  document.querySelectorAll("[data-public-hours]").forEach(node => { node.textContent = text; });

  const structuredData = Array.from(document.querySelectorAll('script[type="application/ld+json"]'))
    .find(node => node.textContent.includes('"HealthAndBeautyBusiness"'));
  if (structuredData) {
    try {
      const schema = JSON.parse(structuredData.textContent);
      schema.openingHoursSpecification = weeklyHours.filter(item => !item.closed).map(item => ({
        "@type": "OpeningHoursSpecification", dayOfWeek: [
          "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"
        ][item.weekday], opens: item.open_time, closes: item.close_time
      }));
      structuredData.textContent = JSON.stringify(schema);
    } catch {}
  }
}

if (location.protocol !== "file:") {
  fetch("/api/agenda/catalog", { cache: "no-store" })
    .then(response => response.ok ? response.json() : null)
    .then(data => { if (data) syncPublicHours(data.weekly_hours); })
    .catch(() => {});
}
const bookingPrice = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });
const catalogImages = Object.freeze({
  "tosilab-masaje-portada": { webp: "/assets/tosilab-masaje-portada.webp", fallback: "/assets/tosilab-masaje-portada.png" },
  "tosilab-foto-portada": { webp: "/assets/tosilab-foto-portada.webp", fallback: "/assets/tosilab-foto-portada.png" },
  "hero-masaje-terapeutico": { webp: "/assets/hero-masaje-terapeutico.webp", fallback: "/assets/hero-masaje-terapeutico.png" }
});

function catalogPriceLabel(service) {
  if (service.price_mode === "free") return "Gratis";
  if (service.price_mode === "quote" || service.price == null) return "Consultar precio";
  const amount = bookingPrice.format(service.price);
  return service.price_mode === "from" ? `Desde ${amount}` : amount;
}

function serviceNameIncludesDuration(service) {
  return service.duration_minutes && new RegExp(`\\(?${service.duration_minutes}\\s*min\\)?`, "i").test(service.name);
}

function renderServiceCard(service, pack = false) {
  const article = document.createElement("article");
  article.className = pack ? "price-card reveal is-visible" : "service-card reveal is-visible";
  if (pack && service.id === "Pack Estrés Off") article.classList.add("featured");
  if (!pack && ["Masaje descontracturante", "Masaje deportivo"].includes(service.id)) article.classList.add("feature");
  if (service.image_ref && Object.hasOwn(catalogImages, service.image_ref)) {
    const picture = document.createElement("picture");
    picture.className = "catalog-card-picture";
    const source = document.createElement("source");
    source.type = "image/webp";
    source.srcset = catalogImages[service.image_ref].webp;
    const image = document.createElement("img");
    image.className = "catalog-card-image";
    image.src = catalogImages[service.image_ref].fallback;
    image.alt = "";
    image.loading = "lazy";
    image.width = 560;
    image.height = 320;
    picture.append(source, image);
    article.append(picture);
  }
  const heading = document.createElement("h3");
  heading.textContent = service.name;
  if (service.category) {
    const category = document.createElement("span");
    category.className = "catalog-card-category";
    category.textContent = service.category;
    article.append(category);
  }
  const description = document.createElement("p");
  description.textContent = service.description_short || "Escribime para conocer los detalles de esta opción.";
  article.append(heading, description);
  if (service.description_long) {
    const more = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "Más información";
    const longDescription = document.createElement("p");
    longDescription.textContent = service.description_long;
    more.append(summary, longDescription);
    article.append(more);
  }
  const meta = [];
  if (service.duration_minutes && !serviceNameIncludesDuration(service)) meta.push(`${service.duration_minutes} min`);
  meta.push(catalogPriceLabel(service));
  const price = document.createElement("p");
  price.className = "catalog-card-meta";
  price.textContent = meta.join(" · ");
  article.append(price);
  const link = document.createElement("a");
  link.href = "#turnos";
  link.dataset.bookingServiceId = service.id;
  link.textContent = service.booking_mode === "inquiry" ? "Consultar por WhatsApp" : pack ? "Consultar pack" : "Consultar turno";
  article.append(link);
  return article;
}

function renderPublicCatalog(services) {
  const serviceContainer = document.querySelector('[data-service-cards="services"]');
  const packContainer = document.querySelector('[data-service-cards="packs"]');
  const giftContainer = document.querySelector("[data-catalog-gift]");
  const visible = services.filter(service => service.active && !service.archived && service.show_on_services);
  if (serviceContainer) {
    const entries = visible.filter(service => !["pack", "gift_card"].includes(service.service_type));
    serviceContainer.replaceChildren(...(entries.length ? entries.map(item => renderServiceCard(item)) : [document.createTextNode("No hay servicios publicados en este momento.")]));
  }
  if (packContainer) {
    const entries = visible.filter(service => service.service_type === "pack");
    packContainer.replaceChildren(...(entries.length ? entries.map(item => renderServiceCard(item, true)) : [document.createTextNode("No hay packs publicados en este momento.")]));
  }
  if (giftContainer) {
    const entries = visible.filter(service => service.service_type === "gift_card");
    giftContainer.replaceChildren(...entries.map(item => {
      const wrapper = document.createElement("div");
      const heading = document.createElement("h3");
      heading.textContent = item.name;
      const description = document.createElement("p");
      description.textContent = item.description_short || "Consultá por WhatsApp.";
      const link = document.createElement("a");
      link.href = "#turnos";
      link.dataset.bookingServiceId = item.id;
      link.className = "btn btn-secondary dark reveal is-visible";
      link.textContent = "Consultar voucher";
      wrapper.append(heading, description, link);
      return wrapper;
    }));
  }
  try { localFunnel?.observe(); } catch {}
}

const blogArticles = {
  cuello: {
    text: "El cuello suele contracturarse por una mezcla de postura sostenida, estrés, poca movilidad y tensión acumulada en hombros. En una sesión se evalúa dónde está la sobrecarga para trabajar la zona sin aplicar presión genérica.",
    bullets: ["Postura de computadora o celular", "Hombros elevados por estrés", "Rigidez al girar la cabeza", "Dolor que baja hacia trapecios"]
  },
  cervical: {
    text: "El dolor cervical mejora cuando se combina descarga muscular, respiración, movilidad suave y cambios simples en la rutina. El masaje puede ayudar a bajar la tensión y recuperar movimiento.",
    bullets: ["Trabajo progresivo de cuello y hombros", "Presión adaptada a tu tolerancia", "Recomendaciones para la rutina", "Ideal para oficina y estrés"]
  },
  lumbar: {
    text: "La zona lumbar se carga mucho cuando pasás horas sentado, entrenás con fatiga o compensás con mala postura. La clave es identificar si predomina rigidez, tensión muscular o sobrecarga.",
    bullets: ["Molestia al estar sentado", "Rigidez al levantarte", "Sobrecarga por gimnasio", "Trabajo localizado y cuidadoso"]
  },
  deportivo: {
    text: "El masaje deportivo ayuda a descargar musculatura exigida, mejorar sensación de recuperación y preparar el cuerpo para sostener entrenamientos sin acumular tanta tensión.",
    bullets: ["Piernas pesadas", "Espalda u hombros cargados", "Recuperación post entrenamiento", "Prevención de sobrecargas"]
  },
  estres: {
    text: "El estrés suele aparecer en el cuerpo como mandíbula apretada, cuello tenso, hombros elevados y espalda rígida. El masaje relajante o descontracturante puede bajar esa carga física.",
    bullets: ["Tensión en cuello y trapecios", "Respiración más corta", "Sensación de cuerpo pesado", "Mejor descanso"]
  }
};

if (header) {
  function updateHeader() {
    header.classList.toggle("is-scrolled", window.scrollY > 18);
  }

  updateHeader();
  window.addEventListener("scroll", updateHeader, { passive: true });

  navToggle.addEventListener("click", () => {
    const isOpen = nav.classList.toggle("is-open");
    document.body.classList.toggle("nav-open", isOpen);
    header.classList.toggle("nav-active", isOpen);
    navToggle.setAttribute("aria-expanded", String(isOpen));
  });

  nav.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      nav.classList.remove("is-open");
      document.body.classList.remove("nav-open");
      header.classList.remove("nav-active");
      navToggle.setAttribute("aria-expanded", "false");
    });
  });
}

function initBookingForm(bookingForm) {
  function formatDate(dateValue) {
    const [year, month, day] = dateValue.split("-");
    return `${day}/${month}/${year}`;
  }

  const { service: bookingService, date: bookingDate, time: bookingTime } = bookingForm.elements;
  const categorySummary = bookingForm.querySelector("[data-booking-categories]");
  const bookingSearch = bookingForm.querySelector("[data-booking-search]");
  const searchField = bookingForm.querySelector("[data-booking-search-field]");
  const searchText = value => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es-AR");
  const bookingNote = bookingForm.querySelector("[data-booking-note]");
  const bookingSubmit = bookingForm.querySelector("button[type=submit]");
  const signalHold = phase => bookingForm.dispatchEvent(new CustomEvent("tosilab:hold", {
    detail: phase, cancelable: phase === "success"
  }));
  const localPreview = location.protocol === "file:";
  let loadingSlots = 0;
  let submitting = false;
  let loadingCatalog = false;
  let catalogLoaded = false;
  let offeredFor = "";
  let servicesById = new Map();
  let servicesByCategory = new Map();
  let requestedServiceId = "";
  let applyingRequestedService = false;

  function syncBookingFields() {
    const service = servicesById.get(bookingService.value);
    const isInquiry = Boolean(service && (service.booking_mode === "inquiry" || !Number.isInteger(service.duration_minutes)));
    const durationNote = bookingForm.querySelector("[data-booking-duration]");

    if (durationNote) {
      durationNote.hidden = !service;
      durationNote.textContent = service?.booking_mode === "inquiry"
        ? "Esta opción se coordina por WhatsApp y no ocupa un horario."
        : Number.isInteger(service?.duration_minutes)
          ? `Duración de la sesión: ${service.duration_minutes} min`
          : "Duración pendiente de configurar. Consultá por WhatsApp; no se retendrá un horario.";
    }
    bookingDate.disabled = !service || isInquiry || localPreview;
    bookingDate.required = !bookingDate.disabled;
    bookingTime.disabled = bookingDate.disabled || bookingTime.options.length < 2;
    bookingTime.required = !bookingDate.disabled;
    bookingDate.closest("[data-booking-schedule]").hidden = bookingDate.disabled;
    bookingSubmit.textContent = !service || isInquiry || localPreview ? "Consultar por WhatsApp" : "Solicitar turno por WhatsApp";
    bookingNote.textContent = !service
      ? "Elegí una opción para ver disponibilidad."
      : isInquiry
        ? (service.description_short || "Consultá por WhatsApp.")
      : localPreview
        ? "El catálogo y los horarios actuales se consultan desde el sitio en línea."
        : "El horario se guarda por 30 minutos mientras coordinás por WhatsApp.";
  }

  const today = new Date();
  const agendaDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });
  bookingDate.min = agendaDate.format(today);
  bookingDate.max = agendaDate.format(new Date(+today + 30 * 86400000));

  function serviceCategory(item) {
    switch (item.service_type) {
      case "massage": return "Masajes";
      case "pack": return "Packs";
      case "consultation": return "Consultas";
      case "gift_card": return "Vouchers";
      default: return item.category || "Otras opciones";
    }
  }

  function showServiceChoices(selected = "") {
    const terms = searchText(bookingSearch.value).trim().split(/\s+/u).filter(Boolean);
    const groups = [];
    const ids = new Set();
    for (const [category, items] of servicesByCategory) {
      const options = items.filter(item => {
        const label = searchText(item.name + " " + category);
        return terms.every(term => label.includes(term));
      }).map(item => {
        const labels = [item.name];
        if (item.duration_minutes && !serviceNameIncludesDuration(item)) labels.push(`${item.duration_minutes} min`);
        labels.push(catalogPriceLabel(item));
        ids.add(item.id);
        return new Option(labels.join(" · "), item.id);
      });
      if (!options.length) continue;
      const group = document.createElement("optgroup");
      group.label = category;
      group.append(...options);
      groups.push(group);
    }
    const placeholder = new Option(ids.size ? "Elegí una opción" : terms.length ? "No encontramos servicios" : "No hay servicios disponibles", "", true, true);
    placeholder.disabled = true;
    // Polling should not close an unchanged native menu.
    const next = [placeholder, ...groups.flatMap(group => [...group.children])];
    const current = [...bookingService.options];
    const optionGroup = option => option.parentElement?.tagName === "OPTGROUP" ? option.parentElement.label : "";
    if (current.length !== next.length || current.some((option, index) =>
      option.value !== next[index].value || option.text !== next[index].text || optionGroup(option) !== optionGroup(next[index]))) {
      bookingService.replaceChildren(placeholder, ...groups);
    }
    const value = ids.has(selected) ? selected : "";
    if (bookingService.value !== value) bookingService.value = value;
    bookingService.disabled = !ids.size;
    return ids.size;
  }

  async function loadCatalog() {
    if (loadingCatalog) return;
    loadingCatalog = true;
    try {
      if (localPreview) throw new Error("Catalog unavailable in file preview");
      const response = await fetch("/api/agenda/catalog", { cache: "no-store" });
      if (!response.ok) throw new Error("Catalog unavailable");
      const { services, weekly_hours } = await response.json();
      syncPublicHours(weekly_hours);
      const selected = requestedServiceId || bookingService.value;
      servicesById = new Map(services.filter(item => item.active && !item.archived && item.show_in_booking).map(item => [item.id, item]));
      servicesByCategory = new Map();
      for (const item of [...servicesById.values()].sort((a, b) => a.sort_order - b.sort_order)) {
        const category = serviceCategory(item);
        if (!servicesByCategory.has(category)) servicesByCategory.set(category, []);
        servicesByCategory.get(category).push(item);
      }
      const categories = [...servicesByCategory.keys()];
      categorySummary.textContent = "Opciones: " + categories.join(" · ");
      categorySummary.hidden = searchField.hidden = !categories.length;
      const matches = showServiceChoices(selected);
      const service = servicesById.get(bookingService.value);
      renderPublicCatalog(services);
      catalogLoaded = true;
      syncBookingFields();
      if (!matches && bookingSearch.value.trim()) bookingNote.textContent = "No encontramos servicios con esa búsqueda.";
      if (requestedServiceId && !service) {
        bookingNote.textContent = "Este servicio ya no está disponible para reservar. Elegí una opción activa.";
      }
      if (service && requestedServiceId && bookingDate.value) loadBookingSlots();
      requestedServiceId = "";
    } catch {
      servicesById.clear();
      servicesByCategory.clear();
      categorySummary.hidden = searchField.hidden = true;
      bookingService.replaceChildren(new Option("Catálogo no disponible", "", true, true));
      bookingService.disabled = true;
      bookingDate.disabled = true;
      bookingTime.disabled = true;
      bookingNote.textContent = "No pudimos cargar el catálogo actualizado. Podés consultar directamente por WhatsApp.";
      renderPublicCatalog([]);
    } finally {
      loadingCatalog = false;
    }
  }

  async function loadBookingSlots(refresh = false) {
    const request = ++loadingSlots;
    const day = bookingDate.value;
    const serviceId = bookingService.value;
    const selection = serviceId + ":" + day;
    refresh = refresh && offeredFor === selection;
    if (!refresh) {
      offeredFor = "";
      bookingTime.replaceChildren(new Option(day ? "Buscando horarios…" : "Elegí primero un día", ""));
      bookingTime.disabled = true;
    }
    if (!day || bookingDate.disabled) return;
    try {
      if (!serviceId) return;
      const response = await fetch("/api/agenda/availability?day=" + encodeURIComponent(day) + "&service=" + encodeURIComponent(serviceId));
      if (!response.ok) throw new Error("Agenda unavailable");
      const { slots, available, reason } = await response.json();
      if (request !== loadingSlots || bookingDate.disabled) return;
      offeredFor = selection;
      const selected = bookingTime.value;
      if (refresh && available.join(",") === Array.from(bookingTime.options).slice(1).map(option => option.value).join(",") &&
          bookingTime.options[0]?.text === (available.length ? "Elegí un horario" : "Sin horarios libres")) return;
      bookingTime.replaceChildren(new Option(available.length ? "Elegí un horario" : "Sin horarios libres", ""),
        ...slots.map(slot => new Option(`${slot.time}–${slot.end_time}`, slot.time)));
      bookingTime.value = available.includes(selected) ? selected : "";
      bookingTime.disabled = !available.length;
      bookingNote.textContent = selected && !available.includes(selected)
        ? "Ese horario ya no está libre. Elegí otro."
        : available.length
        ? "El horario se guarda por 30 minutos mientras coordinás por WhatsApp."
        : reason === "duration_missing" ? "Este servicio todavía no tiene duración configurada. Consultá por WhatsApp; no se retendrá un horario."
        : "No quedan horarios libres para ese día. Probá otra fecha.";
    } catch {
      if (request !== loadingSlots || bookingDate.disabled) return;
      if (refresh) return;
      bookingTime.replaceChildren(new Option("Agenda no disponible", ""));
      bookingNote.textContent = "No pudimos consultar los horarios. También podés consultar directamente por WhatsApp.";
    }
  }

  bookingDate.addEventListener("change", () => {
    if (bookingDate.value && !bookingDate.disabled) recordFunnel("date_select");
    // Some native date controls dispatch change again on blur after the same date was loaded.
    if (offeredFor !== bookingService.value + ":" + bookingDate.value) loadBookingSlots();
  });
  bookingTime.addEventListener("pointerdown", () => loadBookingSlots(true));
  if (localFunnel || funnelBacklog) {
    bookingTime.addEventListener("change", () => { if (bookingTime.value && !bookingTime.disabled) recordFunnel("slot_select"); });
    bookingForm.addEventListener("focusin", () => recordFunnel("booking_open"), { once: true });
  }
  bookingSearch.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      if (!bookingService.disabled) bookingService.focus();
    }
  });
  bookingSearch.addEventListener("input", () => {
    const previous = bookingService.value;
    const matches = showServiceChoices(previous);
    if (previous !== bookingService.value) bookingService.dispatchEvent(new Event("change", { bubbles: true }));
    else syncBookingFields();
    if (!matches) bookingNote.textContent = "No encontramos servicios con esa búsqueda.";
  });
  bookingService.addEventListener("change", () => {
    if (bookingService.value) recordFunnel("service_select");
    if (!applyingRequestedService) requestedServiceId = "";
    syncBookingFields();
    loadBookingSlots();
  });
  function refreshBooking() {
    const disclosure = bookingForm.closest("details");
    if (document.hidden || (disclosure && !disclosure.open) || submitting) return;
    loadCatalog();
    if (bookingDate.value && !bookingDate.disabled) loadBookingSlots(true);
  }
  window.addEventListener("pageshow", refreshBooking);
  document.addEventListener("visibilitychange", refreshBooking);
  bookingForm.closest("details")?.addEventListener("toggle", refreshBooking);
  if (!localPreview) window.setInterval(refreshBooking, 15000);
  syncBookingFields();
  loadCatalog();

  function buildWhatsAppMessage() {
    const formData = new FormData(bookingForm);
    const service = formData.get("service");
    const date = formData.get("date");
    const time = formData.get("time");
    const name = formData.get("name").trim();
    const notes = new Map([
      ["confirm_time", "Quiero coordinar el horario"],
      ["arrival", "Quiero consultar cómo llegar"],
      ["reschedule", "Quiero consultar cómo reprogramar"]
    ]).get(formData.get("notes"));
    const lines = [name ? `Hola, soy ${name}.` : "¡Hola!"];
    const selectedService = servicesById.get(service);

    if (selectedService?.service_type === "gift_card") {
      lines.push("Quisiera consultar las opciones y valores de los vouchers.");
    } else if (selectedService?.service_type === "consultation") {
      lines.push("Quisiera coordinar un turno. ¿Me pueden orientar sobre qué masaje elegir?");
    } else {
      lines.push(`Quisiera consultar disponibilidad para: ${selectedService?.name || service}.`);
      if (date) lines.push(`Día preferido: ${formatDate(date)}`);
      if (time) lines.push(`Horario preferido: ${time}`);
    }

    if (notes) lines.push(`Observaciones: ${notes}`);
    return lines.join("\n");
  }

  async function requestHold(service) {
    const attempt = Array.from(crypto.getRandomValues(new Uint8Array(16)), value => value.toString(16).padStart(2, "0")).join("");
    let funnelSession;
    try { funnelSession = localFunnel?.reservation(); } catch {}
    const body = JSON.stringify({ day: bookingDate.value, time: bookingTime.value, service, attempt_id: attempt,
      client_name: bookingForm.elements.name.value.trim(),
      campaign_tags: campaignTags, ...(funnelSession ? { funnel_session: funnelSession } : {}) });
    for (let retry = 0; retry < 2; retry++) {
      try {
        const response = await fetch("/api/agenda/hold", {
          method: "POST", headers: { "Content-Type": "application/json" }, body
        });
        if (!response.ok) return { response };
        const { id } = await response.json();
        if (typeof id !== "string" || !id) throw new Error("Missing hold ID");
        return { response, id };
      } catch (error) {
        if (retry) throw error;
      }
    }
  }

  bookingForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submitting) return;
    const nameField = bookingForm.elements.name;
    const clientName = nameField.value.trim().replace(/\s+/gu, " ");
    if (!clientName || clientName.length > 80 || /[\p{Cc}\p{Cf}]/u.test(nameField.value)) {
      bookingNote.textContent = "Ingresá tu nombre (hasta 80 caracteres).";
      nameField.focus();
      signalHold("error");
      return;
    }
    const selectedService = servicesById.get(bookingService.value);
    if (!selectedService) {
      bookingNote.textContent = "Elegí una opción del catálogo para continuar.";
      signalHold("error");
      return;
    }
    let message = buildWhatsAppMessage();
    if (selectedService.booking_mode !== "inquiry" && Number.isInteger(selectedService.duration_minutes) && !localPreview) {
      if (!bookingTime.value || bookingTime.disabled) {
        bookingNote.textContent = "Elegí un día y un horario disponible para solicitar el turno.";
        signalHold("error");
        return;
      }
      submitting = true;
      bookingSubmit.disabled = true;
      let held = false;
      signalHold("sending");
      try {
        const { response, id } = await requestHold(bookingService.value);
        if (!response.ok) {
          const error = await response.json().catch(() => ({}));
          if (error.error === "client_name") {
            bookingNote.textContent = "Ingresá tu nombre (hasta 80 caracteres).";
            nameField.focus();
            return;
          }
          if (response.status === 429) {
            bookingNote.textContent = "Realizaste varias solicitudes en poco tiempo. Esperá unos minutos antes de volver a intentar";
            return;
          }
          if (error.error === "service_unavailable") {
            await loadCatalog();
            bookingNote.textContent = "Esa opción ya no está disponible. Elegí otra.";
            return;
          }
          if (error.error === "duration_missing" || error.error === "inquiry_only") {
            bookingNote.textContent = error.error === "inquiry_only"
              ? "Esta opción se consulta por WhatsApp y no retiene un horario."
              : "Este servicio todavía no tiene duración configurada. Consultá por WhatsApp; no se retuvo un horario.";
            return;
          }
          await loadBookingSlots();
          bookingNote.textContent = response.status === 409
            ? "Ese horario ya no está libre. Elegí otro."
            : "No pudimos guardar el horario. Probá de nuevo o consultá por WhatsApp.";
          return;
        }
        message += "\nCódigo de turno: " + id;
        bookingNote.textContent = "Horario guardado por 30 minutos. Enviá el mensaje para coordinar la confirmación.";
        held = true;
        // A visible assistive animation can request a brief pause, not cancel the handoff.
        if (!signalHold("success")) await new Promise(resolve => setTimeout(resolve, 950));
      } catch {
        bookingNote.textContent = "No pudimos comprobar si el horario se guardó. Si aparece ocupado, consultá por WhatsApp antes de pedir otro.";
        return;
      } finally {
        submitting = false;
        bookingSubmit.disabled = false;
        if (!held) signalHold("error");
      }
    }
    recordFunnel("whatsapp_click", true);
    window.location.href = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;
  });

  document.addEventListener("click", (event) => {
    const link = event.target.closest?.("[data-booking-service-id]");
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const serviceId = link.dataset.bookingServiceId;
    const selected = servicesById.get(serviceId);
    const isAvailable = Boolean(selected);
    requestedServiceId = serviceId;
    applyingRequestedService = true;
    bookingSearch.value = "";
    showServiceChoices(isAvailable ? serviceId : "");
    bookingService.dispatchEvent(new Event("change", { bubbles: true }));
    applyingRequestedService = false;
    if (!isAvailable && catalogLoaded) {
      requestedServiceId = "";
      bookingNote.textContent = "Este servicio ya no está disponible para reservar. Elegí una opción activa.";
    }
    if (!bookingService.disabled) bookingService.focus({ preventScroll: true });
  });
}

function openBlogArticle(card) {
  const article = blogArticles[card.dataset.blogTopic];
  if (!article) return;

  blogExpandedTitle.textContent = card.dataset.blogTitle;
  blogExpandedContent.innerHTML = `
    <div>
      <p>${article.text}</p>
      <p>Si esta molestia se repite, conviene hacer una evaluación breve para adaptar la sesión a tu caso y evitar trabajar a ciegas.</p>
    </div>
    <ul>
      ${article.bullets.map((bullet) => `<li>${bullet}</li>`).join("")}
    </ul>
  `;
  blogExpanded.hidden = false;
  blogStage.classList.add("is-expanded");
  blogStage.scrollIntoView({ behavior: "smooth", block: "center" });
  blogExpanded.focus();
}

if (blogClose) {
  blogCards.forEach((card) => {
    card.addEventListener("click", () => openBlogArticle(card));
    card.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openBlogArticle(card);
      }
    });
  });

  blogClose.addEventListener("click", () => {
    blogExpanded.hidden = true;
    blogStage.classList.remove("is-expanded");
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      blogExpanded.hidden = true;
      blogStage.classList.remove("is-expanded");
    }
  });
}

const revealItems = document.querySelectorAll(".reveal");

if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.14 });

  revealItems.forEach((item) => observer.observe(item));
} else {
  revealItems.forEach((item) => item.classList.add("is-visible"));
}

const pageBookingForm = document.querySelector("[data-booking-form]");
if (pageBookingForm) initBookingForm(pageBookingForm);

const bookingDisclosure = document.querySelector("[data-booking-disclosure]");
if (bookingDisclosure) {
  const sourceLink = bookingDisclosure.querySelector("[data-booking-source]");
  const body = bookingDisclosure.querySelector("[data-booking-body]");
  const status = bookingDisclosure.querySelector("[role=status]");
  let loading = false;
  let form;

  bookingDisclosure.addEventListener("toggle", async () => {
    if (!bookingDisclosure.open) return;
    recordFunnel("book_click");
    recordFunnel("booking_open");
    if (form) {
      const date = form.elements.date;
      if (date.value && !date.disabled) date.dispatchEvent(new Event("change"));
      return;
    }
    if (loading) return;

    loading = true;
    status.textContent = "Cargando turnos\u2026";
    try {
      const response = await fetch(sourceLink.href, { cache: "no-cache" });
      if (!response.ok) throw new Error("Could not load booking");
      const page = new DOMParser().parseFromString(await response.text(), "text/html");
      const source = page.querySelector("[data-booking-form]");
      if (!source) throw new Error("Booking form missing");
      form = document.importNode(source, true);
      initBookingForm(form);
      body.append(form);
      status.textContent = "";
    } catch {
      form = undefined;
      status.textContent = "No pudimos cargar el formulario.";
    } finally {
      loading = false;
    }
  });
}
