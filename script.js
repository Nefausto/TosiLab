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
const bookingPrice = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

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

  const { service: bookingService, plan: bookingPlan, date: bookingDate, time: bookingTime } = bookingForm.elements;
  const bookingNote = bookingForm.querySelector("[data-booking-note]");
  const bookingSubmit = bookingForm.querySelector("button[type=submit]");
  const localPreview = location.protocol === "file:";
  let loadingSlots = 0;
  let submitting = false;
  let loadingCatalog = false;
  let catalogLoaded = false;
  let requestedServiceId = "";
  let applyingRequestedService = false;

  function syncBookingFields() {
    const isGift = bookingService.value === "Gift Card";
    const showPlan = Boolean(bookingService.value) && !isGift &&
      bookingService.value !== "Orientación" &&
      bookingService.selectedOptions[0]?.parentElement.label !== "Packs";

    bookingPlan.disabled = !showPlan;
    bookingPlan.closest("[data-booking-plan]").hidden = !showPlan;
    bookingDate.disabled = isGift || localPreview;
    bookingDate.required = !bookingDate.disabled;
    bookingTime.disabled = bookingDate.disabled || bookingTime.options.length < 2;
    bookingTime.required = !isGift && !localPreview;
    bookingDate.closest("[data-booking-schedule]").hidden = bookingDate.disabled;
    bookingSubmit.textContent = isGift || localPreview ? "Consultar por WhatsApp" : "Solicitar turno por WhatsApp";
    bookingNote.textContent = isGift
      ? "Consultá valores y opciones de entrega por WhatsApp."
      : localPreview
        ? "La agenda en vivo está disponible en el sitio servido en línea."
        : "El horario se guarda por 30 minutos mientras coordinás por WhatsApp.";
  }

  const today = new Date();
  const agendaDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });
  bookingDate.min = agendaDate.format(today);
  bookingDate.max = agendaDate.format(new Date(+today + 30 * 86400000));

  async function loadCatalog() {
    if (localPreview || loadingCatalog) return;
    loadingCatalog = true;
    try {
      const response = await fetch("/api/agenda/catalog", { cache: "no-store" });
      if (!response.ok) return;
      const { services } = await response.json();
      const selected = requestedServiceId || bookingService.value;
      for (const [kind, label] of [["massage", "Masajes"], ["pack", "Packs"]]) {
        const group = Array.from(bookingService.querySelectorAll("optgroup")).find(item => item.label === label);
        const entries = services.filter(item => item.kind === kind);
        group.replaceChildren(...entries.map(item => new Option(
          item.price == null ? item.name : `${item.name} · ${bookingPrice.format(item.price)}`, item.id
        )));
        group.hidden = !entries.length;
      }
      const hasSelection = Array.from(bookingService.options).some(option => option.value === selected);
      bookingService.value = hasSelection ? selected : "";
      if (selected !== bookingService.value) syncBookingFields();
      if (requestedServiceId && !hasSelection) {
        bookingNote.textContent = "Este servicio ya no está disponible para reservar. Elegí una opción activa.";
      }
      requestedServiceId = "";
      catalogLoaded = true;
    } catch {
      // Keep the last known catalog if the network is temporarily unavailable.
    } finally {
      loadingCatalog = false;
    }
  }

  async function loadBookingSlots(refresh = false) {
    const request = ++loadingSlots;
    const day = bookingDate.value;
    if (!refresh) {
      bookingTime.replaceChildren(new Option(day ? "Buscando horarios…" : "Elegí primero un día", ""));
      bookingTime.disabled = true;
    }
    if (!day || bookingDate.disabled) return;
    try {
      const response = await fetch("/api/agenda/availability?day=" + encodeURIComponent(day));
      if (!response.ok) throw new Error("Agenda unavailable");
      const { available } = await response.json();
      if (request !== loadingSlots || bookingDate.disabled) return;
      const selected = bookingTime.value;
      if (refresh && available.join(",") === Array.from(bookingTime.options).slice(1).map(option => option.value).join(",") &&
          bookingTime.options[0]?.text === (available.length ? "Elegí un horario" : "Sin horarios libres")) return;
      bookingTime.replaceChildren(new Option(available.length ? "Elegí un horario" : "Sin horarios libres", ""),
        ...available.map(time => new Option(time, time)));
      bookingTime.value = available.includes(selected) ? selected : "";
      bookingTime.disabled = !available.length;
      bookingNote.textContent = selected && !available.includes(selected)
        ? "Ese horario ya no está libre. Elegí otro."
        : available.length
        ? "El horario se guarda por 30 minutos mientras coordinás por WhatsApp."
        : "No quedan horarios libres para ese día. Probá otra fecha.";
    } catch {
      if (request !== loadingSlots || bookingDate.disabled) return;
      if (refresh) return;
      bookingTime.replaceChildren(new Option("Agenda no disponible", ""));
      bookingNote.textContent = "No pudimos consultar los horarios. También podés consultar directamente por WhatsApp.";
    }
  }

  bookingDate.addEventListener("change", () => loadBookingSlots());
  bookingTime.addEventListener("pointerdown", () => loadBookingSlots(true));
  bookingService.addEventListener("change", () => {
    if (!applyingRequestedService) requestedServiceId = "";
    syncBookingFields();
    if (bookingDate.value && !bookingDate.disabled) loadBookingSlots();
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
    const plan = formData.get("plan");
    const date = formData.get("date");
    const time = formData.get("time");
    const name = formData.get("name").trim();
    const notes = formData.get("notes").trim();
    const lines = [name ? `Hola, soy ${name}.` : "¡Hola!"];

    if (service === "Gift Card") {
      lines.push("Quisiera consultar las opciones y valores de las Gift Cards.");
    } else {
      lines.push(service === "Orientación"
        ? "Quisiera coordinar un turno. ¿Me pueden orientar sobre qué masaje elegir?"
        : `Quisiera consultar disponibilidad para: ${bookingService.selectedOptions[0]?.text || service}.`);
      if (plan) lines.push(`Plan: ${plan}`);
      if (date) lines.push(`Día preferido: ${formatDate(date)}`);
      if (time) lines.push(`Horario preferido: ${time}`);
    }

    if (notes) lines.push(`Observaciones: ${notes}`);
    return lines.join("\n");
  }

  bookingForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submitting) return;
    let message = buildWhatsAppMessage();
    if (bookingService.value !== "Gift Card" && !localPreview) {
      if (!bookingTime.value || bookingTime.disabled) {
        bookingNote.textContent = "Elegí un día y un horario disponible para solicitar el turno.";
        return;
      }
      submitting = true;
      bookingSubmit.disabled = true;
      try {
        const response = await fetch("/api/agenda/hold", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ day: bookingDate.value, time: bookingTime.value, service: bookingService.value })
        });
        if (!response.ok) {
          const error = await response.json().catch(() => ({}));
          if (response.status === 429) {
            bookingNote.textContent = "Realizaste varias solicitudes en poco tiempo. Esperá unos minutos antes de volver a intentar";
            return;
          }
          if (error.error === "service_unavailable") {
            await loadCatalog();
            bookingNote.textContent = "Esa opción ya no está disponible. Elegí otra.";
            return;
          }
          await loadBookingSlots();
          bookingNote.textContent = response.status === 409
            ? "Ese horario ya no está libre. Elegí otro."
            : "No pudimos guardar el horario. Probá de nuevo o consultá por WhatsApp.";
          return;
        }
        const { id } = await response.json();
        message += "\nCódigo de turno: " + id;
        bookingNote.textContent = "Horario guardado por 30 minutos. Enviá el mensaje para coordinar la confirmación.";
      } catch {
        bookingNote.textContent = "No pudimos conectar con la agenda. Probá de nuevo.";
        return;
      } finally {
        submitting = false;
        bookingSubmit.disabled = false;
      }
    }
    window.location.href = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;
  });

  document.querySelectorAll("[data-booking-service-id]").forEach((link) => {
    link.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const serviceId = link.dataset.bookingServiceId;
      const isAvailable = Array.from(bookingService.options).some(option => option.value === serviceId);
      requestedServiceId = serviceId;
      applyingRequestedService = true;
      bookingService.value = isAvailable ? serviceId : "";
      bookingService.dispatchEvent(new Event("change"));
      applyingRequestedService = false;
      if (!isAvailable && catalogLoaded) {
        requestedServiceId = "";
        bookingNote.textContent = "Este servicio ya no está disponible para reservar. Elegí una opción activa.";
      }
      bookingService.focus({ preventScroll: true });
    });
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
    if (form) {
      const date = form.elements.date;
      if (date.value && !date.disabled) date.dispatchEvent(new Event("change"));
      return;
    }
    if (loading) return;

    loading = true;
    status.textContent = "Cargando turnos\u2026";
    try {
      const response = await fetch(sourceLink.href);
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
