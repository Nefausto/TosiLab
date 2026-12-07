const login = document.querySelector("[data-agenda-form]");
const list = document.querySelector("[data-agenda-list]");
const historyFilters = document.querySelector("[data-history-filters]");
const historyResults = document.querySelector("[data-history-results]");
const catalogList = document.querySelector("[data-catalog-list]");
const catalogCreateForm = document.querySelector("[data-catalog-create]");
const catalogCategoryFilter = document.querySelector("[data-catalog-category]");
const catalogStateFilter = document.querySelector("[data-catalog-state]");
const statusLine = document.querySelector("[data-agenda-status]");
const navigation = document.querySelector("nav");
const signOutButton = document.querySelector("[data-sign-out]");
const passwordInput = document.querySelector("#agenda-key");
const passwordToggle = document.querySelector("[data-password-toggle]");
const settingsForm = document.querySelector("[data-settings-form]");
const exceptionForm = document.querySelector("[data-exception-form]");
const exceptionsList = document.querySelector("[data-exceptions-list]");
const blockForm = document.querySelector("[data-block-form]");
passwordToggle.addEventListener("click", () => {
  const showPassword = passwordInput.type === "password";
  passwordInput.type = showPassword ? "text" : "password";
  passwordToggle.setAttribute("aria-label", showPassword ? "Ocultar contraseña" : "Mostrar contraseña");
  passwordToggle.setAttribute("title", showPassword ? "Ocultar contraseña" : "Mostrar contraseña");
  passwordToggle.setAttribute("aria-pressed", String(showPassword));
  passwordToggle.querySelector("[data-eye-open]").hidden = showPassword;
  passwordToggle.querySelector("[data-eye-closed]").hidden = !showPassword;
});
const dayFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });
const weekdayFormat = new Intl.DateTimeFormat("es-AR", { weekday: "long", timeZone: "UTC" });
const dateFormat = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short", timeZone: "UTC" });
const bookingPrice = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });
const labels = { pending: "Pendiente", confirmed: "Confirmado", blocked: "Bloqueado", completed: "Completado", cancelled: "Cancelado", no_show: "Ausente", expired: "Vencido", free: "Libre", elapsed: "Pasado" };
const timestampFormat = new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" });
let authorization = "";
let busy = false;
let week = currentMonday();
let currentCatalog = [];

function asDate(day) {
  return new Date(day + "T00:00:00Z");
}

function shift(day, count) {
  return new Date(+asDate(day) + count * 86400000).toISOString().slice(0, 10);
}

function currentMonday() {
  const today = dayFormat.format(new Date());
  return shift(today, -((asDate(today).getUTCDay() + 6) % 7));
}

function element(tag, value) {
  const el = document.createElement(tag);
  if (value) el.textContent = value;
  return el;
}

function stateBadge(status, extraClass = "") {
  const badge = element("span");
  badge.className = `status-badge ${extraClass}`.trim();
  badge.dataset.state = status;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [name, value] of Object.entries({ viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) svg.setAttribute(name, value);
  const shapes = {
    pending: [["circle", { cx: "12", cy: "12", r: "9" }], ["path", { d: "M12 7v5l3 2" }]],
    confirmed: [["path", { d: "m5 12 4 4L19 6" }]],
    blocked: [["rect", { x: "4", y: "10", width: "16", height: "11", rx: "2" }], ["path", { d: "M8 10V7a4 4 0 0 1 8 0v3" }]],
    completed: [["circle", { cx: "12", cy: "12", r: "9" }], ["path", { d: "m8 12 3 3 5-6" }]],
    cancelled: [["circle", { cx: "12", cy: "12", r: "9" }], ["path", { d: "m9 9 6 6m0-6-6 6" }]],
    no_show: [["circle", { cx: "12", cy: "8", r: "3" }], ["path", { d: "M5 21a7 7 0 0 1 14 0" }]],
    expired: [["circle", { cx: "12", cy: "12", r: "9" }], ["path", { d: "M12 7v5l-3 2" }]]
  }[status] || [];
  for (const [tag, attributes] of shapes) {
    const shape = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [name, value] of Object.entries(attributes)) shape.setAttribute(name, value);
    svg.append(shape);
  }
  badge.append(svg, element("span", labels[status] || "Estado no reconocido"));
  return badge;
}

async function request(path = "", change) {
  const headers = { Authorization: authorization };
  const options = { headers, cache: "no-store" };
  if (change) {
    headers["Content-Type"] = "application/json";
    options.method = "POST";
    options.body = JSON.stringify(change);
  }
  const response = await fetch("/api/agenda/admin" + path, options);
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error), { status: response.status });
  return data;
}

function locked() {
  authorization = "";
  login.hidden = false;
  login.reset();
  signOutButton.hidden = navigation.hidden = true;
  for (const section of ["#horarios", "#servicios", "#historial", "#configuracion"]) document.querySelector(section).hidden = true;
  document.querySelector("[data-title]").textContent = "Agenda de masajes";
  list.replaceChildren();
  catalogList.replaceChildren();
  historyResults.replaceChildren();
  catalogCreateForm.reset();
  settingsForm.reset();
  exceptionForm.reset();
  blockForm.reset();
  exceptionForm.elements.closed.dispatchEvent(new Event("change"));
  blockForm.elements.full_day.dispatchEvent(new Event("change"));
}

async function run(task, success) {
  if (busy) return false;
  busy = true;
  statusLine.textContent = "Cargando…";
  try {
    await task();
    statusLine.textContent = success || "";
    return true;
  } catch (error) {
    if (error.status === 401) locked();
    statusLine.textContent = error.status === 401 ? "La clave no es correcta."
      : error.message === "duplicate" ? "Ya hay un servicio con ese nombre."
      : error.message === "catalog_full" ? "Llegaste al máximo de 100 opciones."
      : error.message === "price" ? "Ingresá un precio en pesos enteros o dejalo vacío."
      : error.message === "hours" || error.message === "settings" ? "Revisá intervalos y horarios. Usá múltiplos de 5 minutos y un cierre posterior a la apertura."
      : error.message === "exception" ? "Revisá la fecha y el rango de la excepción."
      : error.message === "not_archived" ? "El servicio no está archivado."
      : error.status === 409 ? "El turno cambió. La agenda muestra su estado actual."
      : error.status === 429 ? "Realizaste varios intentos de acceso. Esperá unos minutos antes de volver a intentar."
      : "No se pudo guardar o cargar el cambio. Probá de nuevo.";
    return false;
  } finally {
    busy = false;
  }
}

function renderSlot(day, slot) {
  const row = element("div");
  row.className = "slot";
  row.dataset.state = slot.status;
  const label = element("label");
  const checkbox = element("input");
  checkbox.type = "checkbox";
  checkbox.checked = slot.status === "blocked";
  checkbox.disabled = slot.status !== "blocked";
  checkbox.setAttribute("aria-label", `Bloqueo: ${weekdayFormat.format(asDate(day))} ${dateFormat.format(asDate(day))}, ${slot.start_time || slot.time}`);
  label.append(checkbox, element("strong", `${slot.start_time || slot.time}–${slot.end_time || ""}`));
  row.append(label, stateBadge(slot.status));
  if (slot.service_name_snapshot) {
    const detail = element("span", `${slot.service_name_snapshot} · ${slot.duration_minutes} min${slot.service_price_snapshot == null ? "" : " · " + bookingPrice.format(slot.service_price_snapshot)}`);
    detail.className = "slot-detail";
    row.append(detail);
  } else if (slot.status === "blocked") row.append(element("span", slot.legacy_duration ? "Bloqueo histórico · duración no registrada" : "Bloqueo manual"));
  async function modify(action) {
    await run(async () => {
      try {
        await request("", { day, time: slot.time, id: slot.id, action });
      } catch (error) {
        if (error.status === 409) await loadWeek(day + slot.time);
        throw error;
      }
      await loadWeek(day + slot.time);
    }, "Agenda actualizada.");
  }
  checkbox.dataset.slot = day + (slot.start_time || slot.time);
  checkbox.addEventListener("change", () => {
    const checked = checkbox.checked;
    checkbox.checked = !checked;
    modify(checked ? "block" : "unblock");
  });
  if (["pending", "confirmed", "blocked"].includes(slot.status)) {
    const controls = element("div");
    controls.className = "actions";
    const actions = slot.status === "pending" ? [["confirm", "Confirmar"], ["cancel", "Cancelar turno"]]
      : slot.status === "confirmed" ? [["complete", "Marcar completado"], ["no_show", "Registrar ausencia"], ["cancel", "Cancelar turno"]]
      : [["unblock", "Liberar bloqueo"]];
    for (const [action, title] of actions) {
      const button = element("button", title);
      button.type = "button";
      button.addEventListener("click", () => {
        const needsConfirm = action === "cancel" || action === "unblock" || action === "no_show";
        const message = action === "unblock" ? "¿Liberar este bloqueo? Se conservará en el historial."
          : action === "no_show" ? "¿Registrar que la persona estuvo ausente?"
          : "¿Cancelar este turno? Se conservará en el historial y se liberará el horario.";
        if (!needsConfirm || window.confirm(message)) modify(action);
      });
      controls.append(button);
    }
    row.append(controls);
    if (slot.status === "pending") {
      const code = element("button", "Copiar código");
      code.type = "button";
      code.title = slot.id;
      code.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(slot.id);
          statusLine.textContent = "Código copiado.";
        } catch {
          statusLine.textContent = "Código de turno: " + slot.id;
        }
      });
      controls.append(code);
    }
  }
  return row;
}

async function loadWeek(focusSlot, jumpToUpcoming = false) {
  let { days } = await request("?week=" + encodeURIComponent(week));
  if (jumpToUpcoming && !days.some(day => day.rows.some(row => row.status === "pending" || row.status === "confirmed"))) {
    const next = shift(week, 7);
    ({ days } = await request("?week=" + encodeURIComponent(next)));
    week = next;
  }
  const range = dateFormat.format(asDate(week)) + " al " + dateFormat.format(asDate(shift(week, 6)));
  document.querySelector("[data-week-label]").textContent = "Semana del " + range;
  list.replaceChildren(...days.map(({ day, rows, closed, open_time, close_time }) => {
    const column = element("section");
    column.className = "day";
    column.append(element("small", weekdayFormat.format(asDate(day))), element("h3", dateFormat.format(asDate(day))));
    column.append(element("p", closed ? "Cerrado" : `${open_time}–${close_time}`));
    const slots = [...rows];
    slots.sort((a, b) => a.time.localeCompare(b.time));
    column.append(...(slots.length ? slots.map(slot => renderSlot(day, slot)) : [element("p", "Sin turnos ni bloqueos." )]));
    return column;
  }));
  if (focusSlot) Array.from(list.querySelectorAll("[data-slot]")).find(input => input.dataset.slot === focusSlot)?.focus();
}

function catalogField(form, labelText, name, type = "text", options = {}) {
  const label = element("label", labelText);
  const control = type === "select" ? element("select") : type === "textarea" ? element("textarea") : element("input");
  control.name = name;
  if (type !== "select" && type !== "textarea") control.type = type;
  if (type === "select") {
    for (const [value, labelText] of options.choices) control.add(new Option(labelText, value));
  }
  for (const [attribute, value] of Object.entries(options.attributes || {})) control.setAttribute(attribute, value);
  label.append(control);
  return { label, control };
}

function displayPrice(service) {
  if (service.price_mode === "free") return "Gratis";
  if (service.price_mode === "quote" || service.price == null) return "Precio a consultar";
  const value = bookingPrice.format(service.price);
  return service.price_mode === "from" ? "Desde " + value : value;
}

function renderCatalog(services, focusId) {
  currentCatalog = services;
  const previousCategory = catalogCategoryFilter.value;
  const categories = [...new Set(services.map(item => item.category))].sort((a, b) => a.localeCompare(b, "es-AR"));
  catalogCategoryFilter.replaceChildren(new Option("Todas", ""), ...categories.map(value => new Option(value, value)));
  catalogCategoryFilter.value = categories.includes(previousCategory) ? previousCategory : "";
  const filtered = services.filter(item => {
    if (catalogCategoryFilter.value && item.category !== catalogCategoryFilter.value) return false;
    if (catalogStateFilter.value === "active") return Boolean(item.active) && !item.archived;
    if (catalogStateFilter.value === "inactive") return !item.active && !item.archived;
    if (catalogStateFilter.value === "archived") return Boolean(item.archived);
    return true;
  });
  catalogList.replaceChildren();
  if (!filtered.length) {
    catalogList.append(element("p", "No hay opciones con estos filtros."));
    return;
  }
  for (const category of [...new Set(filtered.map(item => item.category))]) {
    const groupHeading = element("h3", category);
    groupHeading.className = "catalog-group";
    catalogList.append(groupHeading);
    for (const service of filtered.filter(item => item.category === category)) {
      const card = element("article");
      card.className = "catalog-item";
      card.dataset.serviceId = service.id;
      const heading = element("header");
      heading.append(element("h3", service.name));
      const badge = element("small", service.archived ? "Archivado" : service.active ? "Activo" : "Inactivo");
      badge.className = "catalog-status";
      heading.append(badge);
      const details = [service.category, displayPrice(service), service.duration_minutes ? `${service.duration_minutes} min` : "Duración pendiente · solo consulta hasta configurarla"];
      card.append(heading, element("p", details.join(" · ")));
      if (service.description_short) card.append(element("p", service.description_short));
      const actions = element("div");
      actions.className = "catalog-actions";
      if (service.archived) {
        const restore = element("button", "Restaurar");
        restore.type = "button";
        restore.dataset.serviceId = service.id;
        restore.addEventListener("click", () => run(async () => {
          const result = await request("/catalog", { action: "restore", id: service.id });
          renderCatalog(result.services, service.id);
        }, "Servicio restaurado como inactivo."));
        actions.append(restore);
      } else {
        const editButton = element("button", "Editar");
        editButton.type = "button";
        editButton.dataset.serviceId = service.id;
        editButton.setAttribute("aria-expanded", "false");
        const editor = makeCatalogEditor(service);
        editor.hidden = true;
        editButton.addEventListener("click", () => {
          editor.hidden = !editor.hidden;
          editButton.setAttribute("aria-expanded", String(!editor.hidden));
          if (!editor.hidden) editor.querySelector("input, select, textarea")?.focus();
        });
        actions.append(editButton);
        const duplicate = element("button", "Duplicar");
        duplicate.type = "button";
        duplicate.dataset.serviceId = service.id;
        duplicate.addEventListener("click", () => run(async () => {
          const result = await request("/catalog", { action: "duplicate", id: service.id });
          renderCatalog(result.services, service.id);
        }, "Se creó un borrador inactivo."));
        actions.append(duplicate);
        const archive = element("button", "Archivar");
        archive.type = "button";
        archive.dataset.serviceId = service.id;
        archive.addEventListener("click", () => {
          if (!window.confirm(`¿Archivar «${service.name}»? Se conservará el historial y no se podrá reservar.`)) return;
          run(async () => {
            const result = await request("/catalog", { action: "archive", id: service.id });
            renderCatalog(result.services);
          }, "Servicio archivado; sus referencias históricas se conservaron.");
        });
        actions.append(archive, editor);
      }
      card.append(actions);
      catalogList.append(card);
    }
  }
  if (focusId) Array.from(catalogList.querySelectorAll("button")).find(button => button.closest("[data-service-id]")?.dataset.serviceId === focusId)?.focus();
}

function makeCatalogEditor(service) {
  const form = element("form");
  form.className = "catalog-editor";
  const fields = {};
  fields.name = catalogField(form, "Nombre", "name", "text", { attributes: { maxlength: "80", required: "" } });
  fields.category = catalogField(form, "Categoría", "category", "text", { attributes: { maxlength: "40", required: "" } });
  fields.service_type = catalogField(form, "Tipo", "service_type", "select", { choices: [["massage", "Masaje individual"], ["pack", "Pack"], ["gift_card", "Gift Card"], ["consultation", "Consulta u orientación"], ["other", "Otro"]] });
  fields.price_mode = catalogField(form, "Modalidad de precio", "price_mode", "select", { choices: [["quote", "A consultar"], ["fixed", "Precio fijo"], ["from", "Desde"], ["free", "Gratis"]] });
  fields.price = catalogField(form, "Importe (ARS)", "price", "number", { attributes: { min: "0", max: "999999999", step: "1", inputmode: "numeric" } });
  fields.duration_minutes = catalogField(form, "Duración de sesión (min)", "duration_minutes", "number", { attributes: { min: "5", max: "480", step: "5" } });
  fields.description_short = catalogField(form, "Descripción breve", "description_short", "textarea", { attributes: { maxlength: "220", rows: "2" } });
  fields.description_short.label.className = "wide";
  fields.description_long = catalogField(form, "Descripción ampliada", "description_long", "textarea", { attributes: { maxlength: "1200", rows: "3" } });
  fields.description_long.label.className = "wide";
  fields.image_ref = catalogField(form, "Imagen permitida", "image_ref", "select", { choices: [["", "Sin imagen"], ["tosilab-masaje-portada", "Foto de masaje"], ["tosilab-foto-portada", "Foto de TosiLab"], ["hero-masaje-terapeutico", "Imagen de portada"]] });
  fields.sort_order = catalogField(form, "Orden", "sort_order", "number", { attributes: { min: "0", max: "9999", step: "1", required: "" } });
  fields.booking_mode = catalogField(form, "Comportamiento", "booking_mode", "select", { choices: [["appointment", "Solicita turno"], ["inquiry", "Solo consulta"]] });
  const checks = element("div");
  checks.className = "checks";
  const booleans = {};
  for (const [name, labelText, checked] of [["active", "Activo", service.active], ["show_in_booking", "Mostrar en turneras", service.show_in_booking], ["show_on_services", "Mostrar en página de servicios", service.show_on_services]]) {
    const label = element("label", labelText);
    const input = element("input");
    input.type = "checkbox";
    input.name = name;
    input.checked = Boolean(checked);
    booleans[name] = input;
    label.prepend(input);
    checks.append(label);
  }
  form.append(...Object.values(fields).map(field => field.label), checks);
  const buttons = element("div");
  buttons.className = "wide catalog-actions";
  const save = element("button", "Guardar cambios");
  save.type = "submit";
  const cancel = element("button", "Cancelar");
  cancel.type = "button";
  cancel.addEventListener("click", () => { form.hidden = true; });
  buttons.append(save, cancel);
  form.append(buttons);
  for (const [name, field] of Object.entries(fields)) {
    const value = service[name];
    field.control.value = value == null ? "" : String(value);
  }
  const syncPrice = () => {
    const priced = ["fixed", "from"].includes(fields.price_mode.control.value);
    fields.price.control.disabled = !priced;
    fields.price.control.required = priced;
    if (!priced) fields.price.control.value = "";
  };
  fields.price_mode.control.addEventListener("change", syncPrice);
  syncPrice();
  form.addEventListener("submit", event => {
    event.preventDefault();
    const value = Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, field.control.value]));
    value.id = service.id;
    value.price = ["fixed", "from"].includes(value.price_mode) ? Number(value.price) : null;
    value.duration_minutes = value.duration_minutes === "" ? null : Number(value.duration_minutes);
    value.sort_order = Number(value.sort_order);
    value.image_ref = value.image_ref || null;
    value.archived = false;
    for (const name of ["active", "show_in_booking", "show_on_services"]) value[name] = booleans[name].checked;
    run(async () => {
      const result = await request("/catalog", { action: "update", ...value });
      renderCatalog(result.services, service.id);
    }, "Catálogo actualizado en las páginas públicas.");
  });
  return form;
}

async function showSection(hash) {
  const catalog = hash === "#servicios";
  const configuration = hash === "#configuracion";
  const history = hash === "#historial";
  if (catalog) renderCatalog((await request("/catalog")).services);
  else if (history) await loadHistory();
  else if (configuration) await loadSettings();
  else await loadWeek(undefined, !list.children.length);
  document.querySelector("#horarios").hidden = catalog || configuration;
  document.querySelector("#servicios").hidden = !catalog;
  document.querySelector("#historial").hidden = !history;
  document.querySelector("#configuracion").hidden = !configuration;
  document.querySelector("[data-title]").textContent = catalog ? "Catálogo de servicios" : history ? "Historial de turnos" : configuration ? "Horarios y disponibilidad" : "Agenda de masajes";
  for (const link of navigation.querySelectorAll("a")) {
    if (link.hash === (catalog ? "#servicios" : history ? "#historial" : configuration ? "#configuracion" : "#horarios")) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}

function historyDate(value) {
  return value ? timestampFormat.format(new Date(Number(value))) : "No disponible";
}

function historyPrice(row) {
  if (row.service_price_mode_snapshot === "free") return "Gratis";
  if (row.service_price_mode_snapshot === "quote") return "A consultar";
  return row.service_price_snapshot == null ? "Sin dato histórico" : bookingPrice.format(row.service_price_snapshot);
}

async function loadHistory() {
  const selected = historyFilters.elements.service.value;
  const services = historyFilters.elements.service;
  const params = new URLSearchParams(new FormData(historyFilters));
  const result = await request("/history?" + params.toString());
  const unique = new Map(result.services.map(item => [item.id, item.name || "Servicio sin nombre guardado"]));
  services.replaceChildren(new Option("Todos", ""), ...[...unique].map(([id, name]) => new Option(name, id)));
  services.value = unique.has(selected) ? selected : "";
  if (!result.rows.length) {
    historyResults.replaceChildren(element("p", "No hay registros para esos filtros."));
    historyResults.firstChild.className = "history-empty";
    return;
  }
  const table = element("table");
  table.className = "history-table";
  const head = element("thead");
  const headingRow = element("tr");
  for (const title of ["Fecha", "Horario", "Servicio", "Duración", "Precio histórico", "Estado", "Creado", "Último cambio"]) {
    const cell = element("th", title);
    cell.scope = "col";
    headingRow.append(cell);
  }
  head.append(headingRow);
  const body = element("tbody");
  for (const row of result.rows) {
    const tr = element("tr");
    const values = [dateFormat.format(asDate(row.day)), `${row.start_time || row.time}–${row.end_time || "No disponible"}`,
      row.record_type === "block" ? "Bloqueo administrativo" : row.service_name_snapshot || "Servicio sin dato histórico",
      row.duration_minutes == null ? "No disponible" : `${row.duration_minutes} min`, historyPrice(row)];
    for (const value of values) tr.append(element("td", value));
    const stateCell = element("td");
    stateCell.append(stateBadge(row.status, "history-state"));
    tr.append(stateCell, element("td", historyDate(row.created_at)), element("td", historyDate(row.updated_at)));
    body.append(tr);
  }
  table.append(head, body);
  const scroll = element("div");
  scroll.className = "history-scroll";
  scroll.append(table);
  historyResults.replaceChildren(scroll, element("p", `Mostrando ${result.rows.length} registros (máximo 200).`));
}

function inputField(labelText, name, type, value, attributes = {}) {
  const label = element("label", labelText);
  const input = element("input");
  input.name = name;
  input.type = type;
  if (value != null) input.value = value;
  for (const [key, val] of Object.entries(attributes)) input.setAttribute(key, val);
  label.append(input);
  return { label, input };
}

async function loadSettings() {
  const data = await request("/settings");
  const fields = [
    inputField("Intervalo público (min)", "public_interval_minutes", "number", data.settings.public_interval_minutes, { min: "5", max: "120", step: "5", required: "" }),
    inputField("Preparación entre sesiones (min)", "preparation_minutes", "number", data.settings.preparation_minutes, { min: "0", max: "120", step: "5", required: "" })
  ];
  settingsForm.replaceChildren(element("h2", "Grilla de turnos"), ...fields.map(field => field.label));
  const heading = element("h2", "Horarios semanales");
  heading.className = "wide";
  settingsForm.append(heading);
  const weekly = data.weekly_hours.map(item => {
    const fieldset = element("fieldset");
    fieldset.className = "hours-day";
    const legend = element("legend", weekdayFormat.format(asDate(week)).replace(/^./, char => char.toUpperCase()));
    const date = asDate(week);
    date.setUTCDate(date.getUTCDate() + item.weekday - ((date.getUTCDay() + 6) % 7));
    legend.textContent = new Intl.DateTimeFormat("es-AR", { weekday: "long", timeZone: "UTC" }).format(date);
    const closed = inputField("Cerrado", `closed-${item.weekday}`, "checkbox", null);
    closed.input.checked = item.closed;
    const open = inputField("Abre", `open-${item.weekday}`, "time", item.open_time, { step: "300" });
    const close = inputField("Cierra", `close-${item.weekday}`, "time", item.close_time, { step: "300" });
    for (const input of [open.input, close.input]) input.disabled = item.closed;
    closed.input.addEventListener("change", () => { open.input.disabled = close.input.disabled = closed.input.checked; });
    fieldset.append(legend, closed.label, open.label, close.label);
    return { fieldset, closed: closed.input, open: open.input, close: close.input };
  });
  settingsForm.append(...weekly.map(item => item.fieldset));
  const save = element("button", "Guardar horarios");
  save.className = "primary wide";
  save.type = "submit";
  settingsForm.append(save);
  settingsForm.onsubmit = event => {
    event.preventDefault();
    run(async () => {
      const response = await request("/settings", { action: "save", settings: {
        public_interval_minutes: Number(fields[0].input.value), preparation_minutes: Number(fields[1].input.value)
      }, weekly_hours: weekly.map((item, weekday) => ({ weekday, closed: item.closed.checked,
        open_time: item.open.value, close_time: item.close.value })) });
      renderExceptions(response.exceptions);
    }, "Configuración guardada. Los turnos existentes conservaron sus datos.");
  };
  renderExceptions(data.exceptions);
}

function renderExceptions(items) {
  exceptionsList.replaceChildren();
  for (const item of items) {
    const row = element("div");
    row.className = "slot";
    row.append(element("strong", item.day), element("span", item.closed ? "Cerrado" : `${item.open_time}–${item.close_time}`));
    const removeButton = element("button", "Quitar");
    removeButton.type = "button";
    removeButton.addEventListener("click", () => run(async () => {
      const result = await request("/settings", { action: "exceptionDelete", id: item.id });
      renderExceptions(result.exceptions);
    }, "Excepción eliminada."));
    row.append(removeButton);
    exceptionsList.append(row);
  }
}

exceptionForm.addEventListener("submit", event => {
  event.preventDefault();
  run(async () => {
    const data = await request("/settings", { action: "exceptionSave", day: exceptionForm.elements.day.value,
      closed: exceptionForm.elements.closed.checked, open_time: exceptionForm.elements.open_time.value,
      close_time: exceptionForm.elements.close_time.value });
    renderExceptions(data.exceptions);
    exceptionForm.reset();
    exceptionForm.elements.closed.dispatchEvent(new Event("change"));
  }, "Excepción guardada.");
});

exceptionForm.elements.closed.addEventListener("change", () => {
  for (const field of [exceptionForm.elements.open_time, exceptionForm.elements.close_time]) field.disabled = exceptionForm.elements.closed.checked;
});

blockForm.addEventListener("submit", event => {
  event.preventDefault();
  run(async () => {
    const fullDay = blockForm.elements.full_day.checked;
    await request("", { action: "block", day: blockForm.elements.day.value, start_time: fullDay ? "00:00" : blockForm.elements.start_time.value,
      end_time: fullDay ? "24:00" : blockForm.elements.end_time.value, full_day: fullDay });
    await loadWeek();
    blockForm.reset();
    blockForm.elements.full_day.dispatchEvent(new Event("change"));
  }, "Bloqueo agregado.");
});
blockForm.elements.full_day.addEventListener("change", () => {
  blockForm.elements.start_time.disabled = blockForm.elements.end_time.disabled = blockForm.elements.full_day.checked;
});

login.addEventListener("submit", event => {
  event.preventDefault();
  if (busy) return;
  authorization = "Bearer " + login.elements.key.value;
  run(async () => {
    await showSection(location.hash);
    login.reset();
    login.hidden = true;
    signOutButton.hidden = navigation.hidden = false;
    document.querySelector("[data-title]").focus();
  });
});

signOutButton.addEventListener("click", () => {
  if (busy) return;
  locked();
  statusLine.textContent = "";
  login.elements.key.focus();
});

navigation.addEventListener("click", event => {
  const link = event.target.closest("a");
  if (!link) return;
  event.preventDefault();
  if (busy) return;
  run(async () => {
    await showSection(link.hash);
    history.replaceState(null, "", link.hash);
  });
});

historyFilters.addEventListener("submit", event => {
  event.preventDefault();
  run(loadHistory, "Historial actualizado.");
});

document.querySelectorAll("[data-week]").forEach(button => button.addEventListener("click", () => {
  run(async () => {
    const old = week;
    const offset = Number(button.dataset.week);
    week = offset ? shift(week, offset * 7) : currentMonday();
    try {
      await loadWeek(undefined, !offset);
    } catch (error) {
      week = old;
      throw error;
    }
  });
}));

catalogCreateForm.addEventListener("submit", event => {
  event.preventDefault();
  run(async () => {
    const formData = new FormData(catalogCreateForm);
    const priceMode = formData.get("price_mode");
    const priceValue = formData.get("price");
    const result = await request("/catalog", {
      action: "create",
      name: String(formData.get("name")).trim(),
      category: String(formData.get("category")).trim(),
      service_type: formData.get("service_type"),
      price_mode: priceMode,
      price: ["fixed", "from"].includes(priceMode) ? Number(priceValue) : null,
      duration_minutes: formData.get("duration_minutes") === "" ? null : Number(formData.get("duration_minutes")),
      description_short: formData.get("description_short"),
      description_long: formData.get("description_long"),
      image_ref: formData.get("image_ref") || null,
      sort_order: Number(formData.get("sort_order")),
      active: false,
      archived: false,
      booking_mode: formData.get("service_type") === "gift_card" ? "inquiry" : "appointment",
      show_in_booking: false,
      show_on_services: false
    });
    renderCatalog(result.services);
    catalogCreateForm.reset();
    catalogCreateForm.elements.price_mode.dispatchEvent(new Event("change"));
    catalogCreateForm.elements.name.focus();
  }, "Borrador creado. Revisalo y activalo cuando esté listo.");
});

catalogCreateForm.elements.price_mode.addEventListener("change", () => {
  const price = catalogCreateForm.elements.price;
  const requiresPrice = ["fixed", "from"].includes(catalogCreateForm.elements.price_mode.value);
  price.disabled = !requiresPrice;
  price.required = requiresPrice;
  if (!requiresPrice) price.value = "";
});
catalogCreateForm.elements.price_mode.dispatchEvent(new Event("change"));

for (const filter of [catalogCategoryFilter, catalogStateFilter]) {
  filter.addEventListener("change", () => renderCatalog(currentCatalog));
}
