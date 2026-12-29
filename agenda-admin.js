const login = document.querySelector("[data-agenda-form]");
const list = document.querySelector("[data-agenda-list]");
const weekOverview = document.querySelector("[data-week-overview]");
const weekMetrics = document.querySelector("[data-week-metrics]");
const miniWeek = document.querySelector("[data-mini-week]");
const weekBars = document.querySelector("[data-week-bars]");
const historyFilters = document.querySelector("[data-history-filters]");
const historyResults = document.querySelector("[data-history-results]");
const statistics = document.querySelector("#estadisticas");
const statsFilters = statistics.querySelector("[data-statistics-filters]");
const statsExport = statistics.querySelector("[data-statistics-export]");
let currentStatistics;
const planningPanel = statistics.querySelector("[data-planning]");
let planningView, planningModule, planningPeriod;
const catalogList = document.querySelector("[data-catalog-list]");
const catalogCreateForm = document.querySelector("[data-catalog-create]");
const catalogCategoryFilter = document.querySelector("[data-catalog-category]");
const catalogStateFilter = document.querySelector("[data-catalog-state]");
const statusLine = document.querySelector("[data-agenda-status]");
const statusPanel = document.querySelector("[data-panel-feedback]");
const dismissStatus = document.querySelector("[data-dismiss-status]");
const confirmDialog = document.querySelector("#confirm-admin-action");
const navigation = document.querySelector("nav");
const signOutButton = document.querySelector("[data-sign-out]");
const passwordInput = document.querySelector("#agenda-key");
const passwordToggle = document.querySelector("[data-password-toggle]");
const settingsForm = document.querySelector("[data-settings-form]");
const exceptionForm = document.querySelector("[data-exception-form]");
const exceptionsList = document.querySelector("[data-exceptions-list]");
const blockForm = document.querySelector("[data-block-form]");
const quickDuration = document.querySelector("[data-quick-block-duration]");
const calendarGrid = document.querySelector("[data-calendar-grid]");
const deliverySections = new Map([
  ["#ejercicios", "Biblioteca de ejercicios"],
  ["#pacientes", "Pacientes y Rutinas"],
  ["#anamnesis", "Ficha de anamnesis"],
  ["#planillas", "Planillas de ejercicios"]
]);
const panelTopline = document.querySelector("[data-panel-topline]");
const panelClock = panelTopline.querySelector("[data-panel-clock]");
const panelAccount = panelClock.closest(".panel-account");
const panelBrandRow = document.querySelector("[data-panel-brand-row]");
const mobilePanelHeader = matchMedia("(max-width: 760px)");
function positionPanelAccount() {
  const destination = mobilePanelHeader.matches ? panelBrandRow : panelTopline;
  if (panelAccount.parentElement === destination) return;
  const focused = panelAccount.contains(document.activeElement) ? document.activeElement : null;
  destination.append(panelAccount);
  focused?.focus({ preventScroll: true });
}
mobilePanelHeader.addEventListener("change", positionPanelAccount);
positionPanelAccount();
const openBlock = document.querySelector("[data-open-block]");
const openBooking = document.querySelector("[data-open-booking]");
const bookingForm = document.querySelector("[data-manual-booking]");
const agendaModality = document.querySelector("[data-agenda-modality]");
let bookingModalityChoices = [];
let bookingSelection = 0;
const bookingDialog = bookingForm.closest("dialog");
const clientEditor = document.querySelector("#client-editor");
const clientPicker = document.querySelector("#client-picker");
const openClient = document.querySelector("[data-open-client]");
const openCampaign = document.querySelector("[data-open-campaign]");
const campaignEditor = document.querySelector("#campaign-editor");
const attributionEditor = document.querySelector("#attribution-editor");
let attributionView, attributionModule;
const financeEditor = document.querySelector("#finance-editor");
let financeView, financeModule;
const voucherEditor = document.querySelector("#voucher-editor");
const openVoucher = document.querySelector("[data-open-voucher]");
let voucherView, voucherModule;
let clientsView, clientsModule, bookingClient;
const packsPreview = document.body.hasAttribute("data-review-packs");
const renameForm = document.querySelector("[data-rename-booking]");
const renameDialog = renameForm.closest("dialog");
let renameTarget = null;
const rescheduleForm = document.querySelector("[data-reschedule-booking]");
const rescheduleDialog = rescheduleForm.closest("dialog");
let rescheduleTarget = null;
let rescheduleModes = [];
let rescheduleClient;
const correctionForm = document.querySelector("[data-correct-session]");
const correctionDialog = correctionForm.closest("dialog");
let correctionTarget = null;
const rescheduleSubmit = rescheduleForm.querySelector('button[type="submit"]');
const reschedulePicker = rescheduleForm.querySelector("[data-reschedule-picker]");
const rescheduleProtected = rescheduleForm.querySelector("[data-reschedule-protected]");
const ordinaryProtection = rescheduleProtected.textContent;
const openCatalog = document.querySelector("[data-open-catalog]");
const catalogTabs = document.querySelector("[data-catalog-tabs]");
const blockDialog = blockForm.closest("dialog");
const catalogDialog = catalogCreateForm.closest("dialog");
const modalitiesDialog = document.querySelector("#catalog-modalities");
const modalityForm = modalitiesDialog.querySelector("[data-modality-form]");
const modalityRules = modalitiesDialog.querySelector("[data-modality-rules]");
const modalityModes = [...modalitiesDialog.querySelectorAll("[data-modality-mode]")];
const modalityHours = modalitiesDialog.querySelector("[data-modality-hours]");
const modalityDayTemplate = modalityHours.querySelector("template");
const modalityDays = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"]
  .map((day, weekday) => {
    const node = modalityDayTemplate.content.firstElementChild.cloneNode(true);
    node.querySelector("span").textContent = day;
    modalityHours.append(node);
    return { weekday, open: node.querySelector("[data-open]"), from: node.querySelector("[data-from]"), to: node.querySelector("[data-to]") };
  });
let modalityState = [];
let modalityAssignments = null;
const quickCatalogDialog = document.querySelector("#quick-catalog");
const editCatalogDialog = document.querySelector("#edit-catalog");
passwordToggle.addEventListener("click", () => {
  const showPassword = passwordInput.type === "password";
  passwordInput.type = showPassword ? "text" : "password";
  passwordToggle.setAttribute("aria-label", showPassword ? "Ocultar contraseña" : "Mostrar contraseña");
  passwordToggle.setAttribute("aria-pressed", String(showPassword));
  passwordToggle.querySelector("[data-eye-open]").toggleAttribute("hidden", !showPassword);
  passwordToggle.querySelector("[data-eye-closed]").toggleAttribute("hidden", showPassword);
});
const dayFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });
const weekdayFormat = new Intl.DateTimeFormat("es-AR", { weekday: "long", timeZone: "UTC" });
const weekdayShort = new Intl.DateTimeFormat("es-AR", { weekday: "short", timeZone: "UTC" });
const dateFormat = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short", timeZone: "UTC" });
const bookingPrice = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });
const labels = { pending: "Pendiente", confirmed: "Confirmado", blocked: "Bloqueado", completed: "Completado", cancelled: "Cancelado", undone: "Deshecho", no_show: "Ausente", expired: "Vencido", free: "Libre", elapsed: "Pasado" };
const timestampFormat = new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" });
const panelClockFormat = new Intl.DateTimeFormat("es-AR", {
  hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Argentina/Buenos_Aires"
});
let panelClockTimeout;
let authorization = "";
let busy = false;
let statusTimeout;
let feedbackFocus;
let week = currentMonday();
let weekDays = [];
let currentCatalog = [];
let selectedDay = "";
let catalogKind = "";

function refreshPanelClock() {
  clearTimeout(panelClockTimeout);
  if (panelTopline.hidden || document.hidden) return;
  const now = Date.now();
  const value = panelClockFormat.format(now);
  panelClock.textContent = value;
  panelClock.dateTime = value;
  panelClockTimeout = setTimeout(refreshPanelClock, 60000 - now % 60000);
}

document.addEventListener("visibilitychange", refreshPanelClock);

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
  let response;
  try {
    response = await fetch("/api/agenda/admin" + path, options);
  } catch {
    throw Object.assign(new Error("connection"), { connection: true });
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw Object.assign(new Error(data.error), { status: response.status });
  }
  return response.json();
}

function locked() {
  authorization = "";
  for (const dialog of document.querySelectorAll(".panel-dialog[open]")) dialog.close();
  login.hidden = false;
  login.reset();
  signOutButton.hidden = navigation.hidden = true;
  panelTopline.hidden = openBlock.hidden = openBooking.hidden = openCatalog.hidden = openClient.hidden = openCampaign.hidden = openVoucher.hidden = true;
  clearTimeout(panelClockTimeout);
  for (const section of ["#horarios", "#servicios", "#historial", "#configuracion", "#estadisticas", "#clientes", ...deliverySections.keys(), "#captacion", "#finanzas", "#vouchers"]) document.querySelector(section).hidden = true;
  document.querySelector("#ejercicios iframe").removeAttribute("src");
  clientsView?.clear();
  attributionView?.clear();
  financeView?.clear();
  voucherView?.clear();
  planningView?.clear();
  planningPanel.open = false;
  planningPeriod = null;
  setBookingClient(null);
  agendaModality.replaceChildren(new Option("Todas", ""), new Option("Sin especificar", "unspecified"));
  historyFilters.elements.modality.replaceChildren(new Option("Todas", ""), new Option("Sin especificar", "unspecified"));
  document.querySelector("[data-title]").textContent = "Agenda de masajes";
  list.replaceChildren();
  calendarGrid.replaceChildren();
  for (const section of [weekMetrics, miniWeek, weekBars]) section.replaceChildren();
  weekDays = [];
  selectedDay = "";
  currentCatalog = [];
  catalogKind = "";
  catalogTabs.querySelectorAll("button").forEach(button => button.setAttribute("aria-pressed", String(!button.dataset.kind)));
  for (const metrics of document.querySelectorAll(".panel-metrics")) metrics.replaceChildren();
  catalogList.replaceChildren();
  historyResults.replaceChildren();
  statistics.querySelector("[data-statistics-content]").replaceChildren();
  statistics.querySelector("[data-statistics-status]").textContent = "";
  currentStatistics = null;
  statsExport.hidden = true;
  statsFilters.reset();
  syncStatisticsDates();
  catalogCreateForm.reset();
  settingsForm.reset();
  exceptionForm.reset();
  blockForm.reset();
  exceptionForm.elements.closed.dispatchEvent(new Event("change"));
  blockForm.elements.full_day.dispatchEvent(new Event("change"));
}

function showStatus(message, kind = "info", inline = true) {
  clearTimeout(statusTimeout);
  const dialogStatus = document.querySelector(".panel-dialog[open] [data-dialog-status]");
  const useDialog = inline && dialogStatus;
  if (dialogStatus) {
    dialogStatus.textContent = useDialog ? message : "";
    dialogStatus.dataset.kind = kind;
    if (useDialog && kind === "error") dialogStatus.scrollIntoView({ block: "nearest" });
  }
  statusLine.textContent = useDialog ? "" : message;
  const visible = !!statusLine.textContent;
  if (visible) statusPanel.dataset.kind = kind;
  else delete statusPanel.dataset.kind;
  dismissStatus.hidden = !visible || kind === "loading";
  if (visible && kind === "success") statusTimeout = setTimeout(() => {
    if (document.activeElement !== dismissStatus) showStatus("");
  }, 5500);
}

dismissStatus.addEventListener("click", () => {
  showStatus("");
  (feedbackFocus?.isConnected && !feedbackFocus.hidden && feedbackFocus.getClientRects().length
    ? feedbackFocus : login.hidden ? document.querySelector("[data-title]") : passwordInput).focus();
});

function openDialog(dialog) {
  if (busy || dialog.open) return;
  dialog.querySelector("[data-dialog-status]").textContent = "";
  dialog.showModal();
  dialog.querySelector("form input")?.focus();
}

for (const dialog of document.querySelectorAll(".panel-dialog:not(#confirm-admin-action)")) {
  const close = element("button");
  close.type = "button";
  close.className = "dialog-close action-quiet";
  close.setAttribute("aria-label", "Cerrar diálogo");
  close.title = "Cerrar diálogo";
  close.innerHTML = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 6 12 12M18 6 6 18"/></svg>';
  close.addEventListener("click", () => { if (!busy) dialog.close(); });
  dialog.querySelector(".dialog-heading").append(close);
}

function confirmAction(title, message, confirmLabel) {
  if (busy || confirmDialog.open) return Promise.resolve(false);
  confirmDialog.querySelector("#confirm-admin-title").textContent = title;
  confirmDialog.querySelector("#confirm-admin-copy").textContent = message;
  confirmDialog.querySelector("[data-confirm-admin-button]").textContent = confirmLabel;
  confirmDialog.returnValue = "";
  confirmDialog.showModal();
  return new Promise(resolve => confirmDialog.addEventListener("close",
    () => resolve(confirmDialog.returnValue === "confirm"), { once: true }));
}

/** Reintenta fuera del horario de atención solo si la persona lo confirma. */
async function runWithHours(task, success) {
  let outside = false;
  const control = document.activeElement.closest("form")?.querySelector('button[type="submit"]');
  const attempt = confirmed => run(async () => {
    try { await task(confirmed ? { outside_hours: true } : {}); }
    catch (error) {
      outside = error.message === "outside_hours";
      throw error;
    }
  }, success, { control });
  if (await attempt(false)) return true;
  if (!outside || !await confirmAction("Fuera de horario", "Está fuera de tu horario de atención. ¿Guardar igual?", "Guardar igual")) {
    if (outside) showStatus("No se guardó: está fuera de tu horario de atención. Cambiá la hora o volvé a guardar y elegí «Guardar igual».", "error");
    return false;
  }
  return attempt(true);
}

async function run(task, success, options = {}) {
  if (busy) return false;
  busy = true;
  const duringLogin = !login.hidden;
  const focused = document.activeElement;
  const control = options.control || (focused.matches("button, nav a") ? focused
    : focused.closest("form")?.querySelector('button[type="submit"]'));
  feedbackFocus = control || focused;
  const previousDisabled = control?.getAttribute("aria-disabled");
  control?.setAttribute("aria-disabled", "true");
  control?.setAttribute("data-pending", "");
  if (!options.quiet) showStatus("Cargando…", "loading");
  try {
    await task();
    if (!options.quiet) showStatus(success || "", success ? "success" : "info");
    return true;
  } catch (error) {
    if (error.status === 401) {
      locked();
      passwordInput.focus();
    }
    showStatus(error.status === 401 ? (duringLogin ? "La clave no es correcta." : "Tu sesión ya no es válida. Volvé a ingresar.")
      : error.message === "contact_consent_required" ? "La ficha no tiene consentimiento vigente para preparar un mensaje."
      : error.status === 403 ? "No tenés autorización para realizar esta operación."
      : error.connection ? "No hay conexión con el servidor. Probá de nuevo cuando se restablezca."
      : error.status >= 500 ? "El servidor no pudo completar la solicitud. Revisá el estado antes de volver a intentar."
      : error.message === "duplicate" ? "Ya hay un servicio con ese nombre."
      : error.message === "catalog_full" ? "Llegaste al máximo de 100 opciones."
      : error.message === "modality_input" ? "Revisá importes y horarios. El cierre debe ser posterior a la apertura y los minutos, múltiplos de cinco."
      : error.message === "modality_conflict" ? "El nombre ya existe o la configuración cambió. Volvé a abrir el formulario."
      : error.message === "modality_not_found" ? "La modalidad o el servicio ya no está disponible."
      : error.message === "modality_price" ? "Definí la tarifa de esta modalidad en Agenda → Lugares y tarifas."
      : error.message === "modality_agreement_missing" ? "El turno no tiene un importe histórico acordado para conservar."
      : error.message === "price" ? "Ingresá un precio en pesos enteros o dejalo vacío."
      : error.message === "hours" || error.message === "settings" ? "Revisá intervalos y horarios. Usá múltiplos de 5 minutos y un cierre posterior a la apertura."
      : error.message === "exception" ? "Revisá la fecha y el rango de la excepción."
      : error.message === "not_archived" ? "El servicio no está archivado."
      : error.message === "client_name" ? "Ingresá el nombre del cliente (hasta 80 caracteres)."
      : error.message === "booking_not_editable" ? "Este turno ya no está pendiente ni confirmado. Volvé a cargar la agenda."
      : error.message === "booking_stale" ? "El turno cambió en otra edición. Cerrá el formulario y volvé a abrirlo."
      : error.message === "booking_ledger_link" ? "El turno tiene movimientos registrados. Conservá su servicio y ficha para guardar."
      : error.message === "history_has_financial_activity" ? "El turno tiene pagos o vouchers registrados. Borrá primero sus movimientos desde «Finanzas del turno»."
      : error.message === "history_not_found" ? "El turno ya no está en el historial. Actualizá los datos."
      : error.message === "undo_has_financial_activity" ? "El turno tiene pagos o vouchers registrados y no se puede deshacer. Usá Cancelar turno."
      : error.message === "admin_note" ? "Revisá la observación administrativa. El máximo es de 500 caracteres."
      : error.message === "client_conflict" ? "La ficha o el vínculo cambió. Volvé a abrir los datos antes de guardar."
      : error.message === "client_not_found" ? "No se encontró la ficha o el turno. Actualizá los datos."
      : error.message === "followup_conflict" ? "La tarea o plantilla cambió. Actualizá el seguimiento antes de volver a intentar."
      : error.message === "followup_not_found" ? "No se encontró la tarea o la ficha no está disponible."
      : error.message === "planning_conflict" ? "La meta o el escenario cambió. Actualizá el panel antes de guardar."
      : error.message === "planning_input" ? "Revisá los valores de planificación y volvé a intentar."
      : error.message === "attribution_conflict" ? "La revisión cambió o ya se usaron esos datos UTM. Recargá la sección y revisá los valores."
      : error.message === "attribution_target_not_found" ? "No se encontró el registro de captación."
      : error.message === "finance_balance_conflict" ? "El importe no coincide con el saldo disponible o el movimiento ya cambió. Revisá los datos."
      : error.message === "finance_movement_stale" ? "El movimiento cambió en otra edición. Volvé a abrirlo antes de corregirlo."
      : error.message === "finance_has_children" ? "Tiene movimientos asociados. Borrá primero sus reembolsos, pagos o reintegros."
      : error.message === "finance_date_conflict" ? "La fecha no puede quedar antes del movimiento original ni después de sus reembolsos, pagos o reintegros."
      : error.message === "finance_voucher_movement" ? "Los movimientos de vouchers se corrigen desde Vouchers."
      : error.message === "finance_agreement_conflict" ? "El acuerdo cambió, fue archivado o ya se aplicó a este registro."
      : error.message === "finance_agreement_base_unknown" ? "Falta el importe acordado del turno para calcular la comisión."
      : error.message === "finance_target_not_found" ? "No se encontró el turno, cliente o movimiento."
      : error.message === "finance_range_too_large" ? "Elegí un período más corto para consultar los movimientos."
      : error.message === "voucher_not_found" ? "No se encontró el voucher, turno o ficha. Revisá los datos."
      : error.message === "voucher_dates_stale" ? "Las fechas cambiaron en otra edición. Volvé a abrir el voucher antes de corregirlas."
      : error.message === "voucher_dates_prior_operation" ? "La emisión no puede quedar después de un cobro, canje u otra operación registrada."
      : error.message === "voucher_dates_existing_redemption" ? "El vencimiento no puede quedar antes de un canje vigente ya registrado."
      : error.message === "voucher_conflict" ? "El voucher o el turno no admite esta operación. Revisá el saldo, el estado y el beneficiario."
      : error.message === "voucher_expired" ? "El voucher venció. Para canjearlo, registrá una excepción explícita."
      : ["service_unavailable", "inquiry_only", "duration_missing"].includes(error.message) ? "Elegí un servicio activo, disponible para turnos y con duración configurada."
      : error.message === "slot" ? "Revisá el día y la hora. Elegí un horario futuro en múltiplos de 5 minutos."
      : error.message === "booking_time" ? "Ese horario no corresponde al estado. Si la sesión está en curso, elegí Confirmado; si ya terminó, Sesión ya realizada."
      : error.message === "outside_hours" ? "Está fuera de tu horario de atención."
      : error.message === "session_not_editable" ? "La sesión cambió o ya no figura como realizada. Actualizá el historial."
      : error.message === "unavailable" ? "Ese horario no está libre o queda fuera de la atención. Elegí otro."
      : error.status === 409 ? "El turno cambió. La agenda muestra su estado actual."
      : error.status === 429 ? "Realizaste varios intentos de acceso. Esperá unos minutos antes de volver a intentar."
      : error.status === 400 ? "Revisá los datos y volvé a intentar."
      : "No se pudo guardar o cargar el cambio. Probá de nuevo.", "error");
    return false;
  } finally {
    control?.removeAttribute("data-pending");
    if (previousDisabled == null) control?.removeAttribute("aria-disabled");
    else control.setAttribute("aria-disabled", previousDisabled);
    busy = false;
  }
}

function slotModality(slot) {
  const badge = element("span", slot.modality?.name_snapshot || "Sin especificar");
  badge.className = "slot-modality";
  if (slot.modality) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", ({ casa: "M3 10l9-7 9 7v10H3V10Zm7 10v-6h4v6",
      gabinete: "M4 21V4h16v17H4Zm4-13h2m4 0h2M8 12h2m4 0h2m-6 9v-5h4v5",
      domicilio: "M19 9c0 5-7 11-7 11S5 14 5 9a7 7 0 1 1 14 0Zm-7 2a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z" })[slot.modality.modality_id] ||
      "M4 5h16v14H4zM8 9h8m-8 4h8");
    svg.append(path);
    badge.prepend(svg);
  }
  return badge;
}

function matchesAgendaModality(slot) {
  return !agendaModality.value || slot.record_type !== "booking" ||
    (slot.modality?.modality_id ?? "unspecified") === agendaModality.value;
}

function setModalityOptions(select, rows) {
  const current = select.value;
  select.replaceChildren(new Option("Todas", ""), new Option("Sin especificar", "unspecified"),
    ...rows.map(row => new Option(row.name, row.id)));
  if ([...select.options].some(option => option.value === current)) select.value = current;
}

function renderSlot(day, slot) {
  const row = element("div");
  row.className = "slot";
  row.dataset.state = slot.status;
  row.dataset.appointment = slot.id;
  row.tabIndex = -1;
  const label = element("label");
  const checkbox = element("input");
  checkbox.type = "checkbox";
  checkbox.checked = slot.status === "blocked";
  checkbox.disabled = slot.status !== "blocked";
  checkbox.setAttribute("aria-label", `Bloqueo: ${weekdayFormat.format(asDate(day))} ${dateFormat.format(asDate(day))}, ${slot.start_time || slot.time}`);
  label.append(checkbox, element("strong", `${slot.start_time || slot.time}–${slot.end_time || ""}`));
  row.append(label, stateBadge(slot.status));
  if (slot.record_type === "booking") {
    const detail = element("span", `${slot.client_name || "Sin nombre registrado"} · ${slot.service_name_snapshot || "Servicio sin dato histórico"} · ${slot.duration_minutes == null ? "Sin duración registrada" : slot.duration_minutes + " min"}${slot.service_price_snapshot == null ? "" : " · " + bookingPrice.format(slot.service_price_snapshot)}`);
    detail.className = "slot-detail";
    detail.append(element("br"), slotModality(slot));
    if (slot.pack) detail.append(element("br"), element("strong", `Pack · cupo ${slot.pack.number}`));
    row.append(detail);
  } else if (slot.status === "blocked") row.append(element("span", slot.legacy_duration ? "Bloqueo histórico · duración no registrada" : "Bloqueo manual"));
  async function modify(action, control, returnCredit) {
    const success = {
      confirm: "Turno confirmado.", complete: "Sesión marcada como completada.",
      cancel: returnCredit === true ? "Turno cancelado. Cupo devuelto al pack." : returnCredit === false
        ? "Turno cancelado. El cupo queda consumido." : "Turno cancelado.",
      undo: "Turno deshecho.",
      no_show: "Ausencia registrada.", unblock: "Bloqueo liberado.", block: "Bloqueo guardado."
    }[action];
    await run(async () => {
      try {
        await request("", { day, time: slot.time, id: slot.id, action,
          ...(typeof returnCredit === "boolean" ? { return_credit: returnCredit } : {}) });
      } catch (error) {
        if (error.status === 409) await loadWeek(day + slot.time);
        throw error;
      }
      await loadWeek(day + slot.time, day);
    }, success, { control });
  }
  checkbox.dataset.slot = day + (slot.start_time || slot.time);
  checkbox.addEventListener("change", () => {
    const checked = checkbox.checked;
    checkbox.checked = !checked;
    modify(checked ? "block" : "unblock", checkbox);
  });
  if (["pending", "confirmed", "blocked"].includes(slot.status)) {
    const controls = element("div");
    controls.className = "actions";
    if (slot.record_type === "booking") {
      if (!slot.pack) {
        const rename = element("button", "Editar nombre");
        rename.type = "button";
        rename.className = "action-quiet";
        rename.setAttribute("aria-haspopup", "dialog");
        rename.setAttribute("aria-controls", renameDialog.id);
        rename.addEventListener("click", () => {
          if (busy || renameDialog.open) return;
          renameTarget = { day, id: slot.id };
          renameForm.elements.client_name.value = slot.client_name || "";
          openDialog(renameDialog);
        });
        controls.append(rename);
      }
      const reschedule = element("button", "Reprogramar");
      reschedule.type = "button";
      reschedule.className = "action-quiet";
      reschedule.setAttribute("aria-haspopup", "dialog");
      reschedule.setAttribute("aria-controls", rescheduleDialog.id);
      reschedule.addEventListener("click", () => openReschedule(day, slot));
      controls.append(reschedule);
      if (!slot.pack) controls.append(bookingClientButton(slot, () => loadWeek(null, day)));
      controls.append(attributionButton("Atribución del turno", "booking", slot.id));
      if (!slot.pack) {
        controls.append(financeButton("Finanzas del turno", "booking", slot.id, slot.status));
        if (["pending", "confirmed"].includes(slot.status)) controls.append(voucherButton("Canjear voucher", "booking", slot.id));
        if (slot.status === "pending" && !slot.client_id) {
          controls.append(bookingClientButton(slot, () => loadWeek(null, day), true));
        }
      }
    }
    const cancel = slot.pack ? [["cancel", "Cancelar y devolver cupo", true], ["cancel", "Cancelar sin devolver cupo", false]]
      : [["cancel", "Cancelar turno"], ["undo", "Deshacer turno"]];
    const actions = slot.status === "pending" ? [["confirm", "Confirmar"], ...cancel]
      : slot.status === "confirmed" ? [["complete", "Marcar completado"], ["no_show", "Registrar ausencia"], ...cancel]
      : [["unblock", "Liberar bloqueo"]];
    for (const [action, title, returnCredit] of actions) {
      const button = element("button", title);
      button.type = "button";
      const needsConfirm = action === "cancel" || action === "undo" || action === "unblock" || action === "no_show";
      button.className = action === "cancel" || action === "unblock" ? "action-danger"
        : needsConfirm ? "action-quiet" : "primary";
      button.addEventListener("click", async () => {
        if (busy) return;
        const date = weekdayFormat.format(asDate(day)) + " " + dateFormat.format(asDate(day));
        const hours = (slot.start_time || slot.time) + (slot.end_time ? "–" + slot.end_time : "");
        const details = [date, hours, slot.service_name_snapshot].filter(Boolean).join(" · ");
        const effect = action === "unblock" ? "El horario volverá a quedar disponible y el bloqueo seguirá en el historial."
          : action === "undo" ? "Usá esta opción solo para un turno cargado por error. El horario quedará libre, quedará registro en el historial, no sumará como cancelado en las estadísticas y, si ya tenía evento en Google Calendar, se quitará solo ese evento."
          : action === "no_show" ? (slot.pack ? "La ausencia consume el cupo del pack." : "El turno quedará registrado como ausencia.")
          : returnCredit === true ? "El turno quedará en el historial y el cupo volverá al pack."
          : returnCredit === false ? "El turno quedará en el historial y el cupo quedará consumido."
          : "El horario volverá a quedar disponible y el turno seguirá en el historial.";
        if (!needsConfirm || await confirmAction(title, details + ". " + effect, title)) modify(action, button, returnCredit);
      });
      controls.append(button);
    }
    row.append(controls);
    if (slot.status === "pending") {
      const code = element("button", "Copiar código");
      code.type = "button";
      code.className = "action-quiet";
      code.title = slot.id;
      code.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(slot.id);
          showStatus("Código copiado.", "success");
        } catch {
          const manual = element("input");
          manual.readOnly = true;
          manual.value = slot.id;
          manual.setAttribute("aria-label", "Código del turno para copiar manualmente");
          controls.querySelector("input")?.remove();
          controls.append(manual);
          manual.select();
          showStatus("No se pudo copiar automáticamente. El código está seleccionado.", "info");
        }
      });
      controls.append(code);
    }
  }
  return row;
}

function renderMetrics(container, entries) {
  container.replaceChildren(...entries.map(([key, label, value, detail]) => {
    const item = element("div");
    item.className = "week-metric";
    const title = element("dt", label);
    title.className = "metric-key";
    title.dataset.summary = key;
    item.append(title, element("dd", String(value)));
    if (detail) item.append(element("dd", detail));
    return item;
  }));
}

function selectDay(day, appointment) {
  selectedDay = day;
  for (const item of miniWeek.querySelectorAll("[data-select-day]")) {
    item.setAttribute("aria-pressed", String(item.dataset.selectDay === day));
  }
  for (const column of calendarGrid.querySelectorAll("[data-calendar-day]")) {
    column.classList.toggle("is-selected", column.dataset.calendarDay === day);
  }
  for (const section of list.querySelectorAll("[data-detail-day]")) {
    section.hidden = section.dataset.detailDay !== day;
  }
  if (appointment) {
    const detail = [...list.querySelectorAll("[data-appointment]")].find(item => item.dataset.appointment === appointment);
    detail?.focus();
  }
}

function minutes(time) {
  if (!time) return null;
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
}

function openReschedule(day, slot) {
  if (busy || rescheduleDialog.open) return;
  const isPack = Boolean(slot.pack);
  rescheduleTarget = {
    day, id: slot.id, previous_time: slot.time, expected_updated_at: slot.updated_at, pack: isPack,
    expected_client_id: slot.client_id ?? null, originalName: slot.client_name ?? "", originalModality: slot.modality?.name_snapshot,
    originalService: slot.service_id
  };
  const fields = rescheduleForm.elements;
  rescheduleModes = [];
  fields.to_modality.replaceChildren(new Option(slot.modality?.name_snapshot || "Sin especificar", ""));
  fields.to_modality.disabled = true;
  rescheduleForm.querySelector("[data-reschedule-summary]").textContent =
    [slot.client_name || "Sin nombre registrado", dateFormat.format(asDate(day)), slot.time,
      isPack ? `Pack · cupo ${slot.pack.number}` : historyPrice(slot)].join(" · ");
  fields.to_day.value = day;
  fields.to_time.value = slot.time;
  const today = dayFormat.format(new Date());
  fields.to_day.min = day < today ? day : today;
  fields.client_name.value = slot.client_name || "";
  fields.client_name.disabled = isPack;
  fields.to_service.replaceChildren(new Option(slot.service_name_snapshot || "Conservar servicio actual", ""));
  rescheduleSubmit.disabled = reschedulePicker.disabled = fields.to_service.disabled = fields.admin_note.disabled = true;
  rescheduleForm.querySelector("[data-reschedule-client]").textContent = slot.client_id ? "Ficha vinculada" : "Sin ficha vinculada";
  rescheduleProtected.textContent = isPack ? "Este turno pertenece a un pack. Podés mover el horario sin cambiar el cupo, la ficha, el servicio ni la modalidad." : ordinaryProtection;
  rescheduleProtected.hidden = !isPack;
  const history = rescheduleForm.querySelector("[data-reschedule-history-list]");
  history.replaceChildren();
  history.closest("details").hidden = true;
  history.closest("details").open = false;
  openDialog(rescheduleDialog);
  run(async () => {
    const [detail, { services }] = await Promise.all([
      request("?day=" + encodeURIComponent(day) + "&booking_edits=" + encodeURIComponent(slot.id)),
      isPack ? { services: [] } : request("/catalog")
    ]);
    fields.admin_note.value = detail.note;
    fields.admin_note.disabled = false;
    if (!isPack && !detail.protected) {
      for (const service of services) {
        if (service.id === slot.service_id || !service.active || service.archived ||
            service.service_type === "gift_card" || service.booking_mode !== "appointment" ||
            !Number.isInteger(service.duration_minutes)) continue;
        fields.to_service.append(new Option(service.name + " · " + service.duration_minutes + " min", service.id));
      }
    }
    fields.to_service.disabled = isPack || detail.protected;
    if (!isPack) await loadRescheduleModes(slot.service_id, slot.modality?.name_snapshot);
    reschedulePicker.disabled = isPack || detail.protected;
    rescheduleProtected.hidden = !isPack && !detail.protected;
    for (const edit of detail.changes) {
      const labels = [];
      if (edit.previous_day !== edit.next_day || edit.previous_time !== edit.next_time) {
        labels.push(dateFormat.format(asDate(edit.previous_day)) + " " + edit.previous_time + " → " +
          dateFormat.format(asDate(edit.next_day)) + " " + edit.next_time);
      }
      if (edit.changes?.service) labels.push(edit.changes.service.from + " → " + edit.changes.service.to);
      if (edit.changes?.modality) labels.push((edit.changes.modality.from?.name_snapshot || "Sin especificar") + " → " +
        (edit.changes.modality.to || "Sin especificar"));
      if (edit.changes?.client) labels.push("Ficha actualizada");
      if (edit.changes?.name) labels.push("Nombre actualizado");
      if (edit.changes?.note) labels.push("Observación actualizada");
      history.append(element("li", timestampFormat.format(new Date(edit.changed_at)) + " · " + labels.join(" · ")));
    }
    history.closest("details").hidden = !history.childElementCount;
    rescheduleSubmit.disabled = false;
  }, "", { control: rescheduleSubmit });
}

function openCorrection(row) {
  if (busy || correctionDialog.open) return;
  correctionTarget = { day: row.day, id: row.id, previous_time: row.time, expected_updated_at: row.updated_at };
  correctionForm.querySelector("[data-correction-summary]").textContent =
    [row.client_name || "Sin nombre registrado", row.service_name_snapshot || "Servicio sin dato histórico",
      dateFormat.format(asDate(row.day)), row.time].join(" · ");
  correctionForm.elements.to_day.value = row.day;
  correctionForm.elements.to_day.max = dayFormat.format(new Date());
  correctionForm.elements.to_time.value = row.time;
  openDialog(correctionDialog);
}

async function loadRescheduleModes(serviceId, original) {
  const field = rescheduleForm.elements.to_modality;
  field.disabled = true;
  rescheduleModes = serviceId ? (await request("/modalities?service=" + encodeURIComponent(serviceId))).assignments
    .filter(mode => mode.active && mode.modality_active) : [];
  field.replaceChildren(new Option(original ? "Conservar: " + original : "Sin especificar", ""));
  if (original) field.add(new Option("Dejar sin especificar", "unspecified"));
  for (const mode of rescheduleModes) {
    const unpriced = mode.price == null && mode.default_price == null;
    const option = new Option(mode.name + (unpriced ? " · Sin tarifa" : ""), mode.modality_id);
    option.disabled = unpriced;
    field.add(option);
  }
  field.disabled = false;
}

function timeLabel(minute) {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

function openManualBooking(day, time = "") {
  if (busy || bookingDialog.open) return;
  bookingForm.elements.day.value = day;
  bookingForm.elements.time.value = time;
  const service = bookingForm.elements.service;
  const submit = bookingForm.querySelector('button[type="submit"]');
  service.replaceChildren(new Option("Elegí un servicio", ""));
  submit.disabled = true;
  resetBookingModality();
  updateManualBookingAction();
  openDialog(bookingDialog);
  run(async () => {
    const { services } = await request("/catalog");
    if (!bookingDialog.open) return;
    const voucher = new Option("Voucher · emitir sin agendar", "voucher-issue");
    voucher.dataset.issueVoucher = "";
    service.append(voucher);
    const groups = new Map();
    for (const item of services) {
      if (item.archived || item.service_type === "gift_card") continue;
      const category = item.category || "Otros servicios";
      if (!groups.has(category)) {
        const group = element("optgroup");
        group.label = category;
        groups.set(category, group);
      }
      const note = !item.active ? "Inactivo" : item.booking_mode !== "appointment" ? "Solo consulta"
        : !Number.isInteger(item.duration_minutes) ? "Sin duración"
        : `${item.duration_minutes} min${item.show_in_booking ? "" : " · Solo agenda"}`;
      const option = new Option(`${item.name} · ${note}`, item.id);
      option.disabled = !item.active || item.booking_mode !== "appointment";
      option.dataset.duration = item.duration_minutes ?? "";
      groups.get(category).append(option);
    }
    service.append(...groups.values());
    updateManualBookingAction();
  });
}

function isVoucherSelection() {
  return bookingForm.elements.service.selectedOptions[0]?.hasAttribute("data-issue-voucher") ?? false;
}

function updateManualBookingAction() {
  const voucher = isVoucherSelection();
  const submit = bookingForm.querySelector('button[type="submit"]');
  submit.textContent = voucher ? "Continuar a voucher"
    : bookingForm.elements.status.value === "completed" ? "Registrar sesión" : "Guardar turno";
  submit.formNoValidate = voucher;
  bookingForm.querySelector("[data-manual-service-note]").textContent = voucher
    ? "Definí su vencimiento en el siguiente paso. No ocupa un horario."
    : bookingForm.elements.service.selectedOptions[0]?.dataset.duration ? ""
    : "Configurá la duración de los servicios sin duración en Servicios y packs.";
  if (bookingForm.elements.service.options.length > 1) submit.disabled = false;
}

function resetBookingModality() {
  bookingSelection++;
  bookingModalityChoices = [];
  const fields = bookingForm.elements;
  fields.modality_id.replaceChildren(new Option("Sin especificar", ""));
  fields.modality_id.disabled = fields.agreed_price.disabled = true;
  fields.agreed_price.value = "";
  for (const selector of ["[data-booking-modality]", "[data-booking-agreement]", "[data-modality-quote]"]) {
    bookingForm.querySelector(selector).hidden = true;
  }
  return bookingSelection;
}

function updateBookingQuote() {
  const fields = bookingForm.elements;
  const choice = bookingModalityChoices.find(item => item.modality_id === fields.modality_id.value);
  const quote = bookingForm.querySelector("[data-modality-quote]");
  const price = choice ? choice.price ?? choice.default_price : null;
  const duration = choice?.duration_minutes ?? fields.service.selectedOptions[0]?.dataset.duration;
  quote.hidden = !choice;
  const editable = choice && price !== null && Boolean(duration);
  bookingForm.querySelector("[data-booking-agreement]").hidden = !editable;
  fields.agreed_price.disabled = !editable;
  fields.agreed_price.value = editable ? price : "";
  if (choice) quote.textContent = price === null ? "Modalidad sin tarifa. Definila en Agenda → Lugares y tarifas."
    : duration ? bookingPrice.format(price) + " sugeridos · " + duration + " min" : "Configurá la duración del servicio.";
  bookingForm.querySelector('button[type="submit"]').disabled = choice ? !editable
    : Boolean(fields.service.value && !isVoucherSelection() && !duration);
}

async function loadBookingModalities() {
  const serial = resetBookingModality();
  updateManualBookingAction();
  const fields = bookingForm.elements;
  if (!fields.service.value || isVoucherSelection()) return;
  const submit = bookingForm.querySelector('button[type="submit"]');
  submit.disabled = true;
  try {
    const { assignments } = await request("/modalities?service=" + encodeURIComponent(fields.service.value));
    if (!bookingDialog.open || serial !== bookingSelection) return;
    bookingModalityChoices = assignments.filter(item => item.active && item.modality_active);
    for (const item of bookingModalityChoices) fields.modality_id.add(new Option(item.name, item.modality_id));
    fields.modality_id.disabled = !bookingModalityChoices.length;
    bookingForm.querySelector("[data-booking-modality]").hidden = fields.modality_id.disabled;
    updateBookingQuote();
  } catch {
    if (bookingDialog.open && serial === bookingSelection) showStatus("No se pudieron consultar las modalidades. Volvé a elegir el servicio.", "error");
  }
}

function renderCalendar() {
  const allDay = slot => slot.status === "blocked" && slot.duration_minutes === 1440;
  const ranges = weekDays.flatMap(day => [
    ...(day.closed ? [] : [[minutes(day.open_time), minutes(day.close_time)]]),
    ...day.rows.filter(slot => !allDay(slot)).map(slot => [
      minutes(slot.start_time || slot.time), minutes(slot.end_time) || 1440
    ])
  ]).filter(([start, end]) => start !== null && end !== null && end > start);
  const start = ranges.length ? Math.floor(Math.min(...ranges.map(range => range[0])) / 60) * 60 : 0;
  const end = ranges.length ? Math.ceil(Math.max(...ranges.map(range => range[1])) / 60) * 60 : 0;
  const span = end - start;
  const grid = element("div");
  grid.className = "calendar-grid";
  const strips = element("div");
  strips.className = "calendar-all-day";
  const labelsCol = element("div");
  labelsCol.className = "calendar-times";
  labelsCol.setAttribute("aria-hidden", "true");
  for (let minute = start; minute < end; minute += 60) {
    labelsCol.append(element("span", String(minute / 60).padStart(2, "0") + ":00"));
  }
  grid.append(labelsCol);
  let hasAllDay = false;
  strips.append(element("span"));
  for (const day of weekDays) {
    const column = element("div");
    column.className = "calendar-column";
    column.dataset.calendarDay = day.day;
    if (span && !day.closed) trackCalendarHover(column, span);
    if (span && !day.closed) column.addEventListener("dblclick", event => {
      if (event.target !== column || event.button !== 0) return;
      const box = column.getBoundingClientRect();
      const clicked = start + Math.floor(Math.min(span - 5, Math.max(0, (event.clientY - box.top) / box.height * span)) / 5) * 5;
      calendarGrid.focus({ preventScroll: true });
      openManualBooking(day.day, timeLabel(clicked));
    });
    const strip = element("div");
    strip.dataset.calendarDay = day.day;
    if (day.voucher_expirations > 0) {
      const count = day.voucher_expirations;
      const reminder = element("button", count === 1 ? "Vence 1 voucher" : `Vencen ${count} vouchers`, "calendar-event voucher-expiry");
      reminder.type = "button";
      reminder.addEventListener("click", () => withVoucherUI("expiring", day.day));
      strip.append(reminder);
      hasAllDay = true;
    }
    for (const slot of day.rows.filter(matchesAgendaModality)) {
      const fullDay = allDay(slot);
      const button = element("button");
      button.type = "button";
      button.className = "calendar-event";
      button.dataset.state = slot.status;
      const name = slot.service_name_snapshot || (slot.record_type === "booking" ? "Servicio sin dato histórico" : "Bloqueo");
      const client = slot.record_type === "booking" ? slot.client_name || "Sin nombre registrado" : "";
      const hours = fullDay ? "Todo el día" : `${slot.start_time || slot.time}–${slot.end_time}`;
      const mode = slot.record_type === "booking" ? ", " + (slot.modality?.name_snapshot || "Sin especificar") : "";
      button.setAttribute("aria-label", `${weekdayFormat.format(asDate(day.day))}, ${hours}, ${client ? client + ", " : ""}${name}${mode}, ${labels[slot.status]}`);
      button.title = button.getAttribute("aria-label");
      button.append(element("small", hours), element("strong", client || name), stateBadge(slot.status));
      button.addEventListener("click", () => selectDay(day.day, slot.id));
      if (fullDay) {
        hasAllDay = true;
        strip.append(button);
        continue;
      }
      const from = minutes(slot.start_time || slot.time);
      const to = minutes(slot.end_time) || 1440;
      if (!span || from === null || to <= from) continue;
      button.style.setProperty("--start", `${(from - start) / span * 100}%`);
      button.style.setProperty("--length", `${(to - from) / span * 100}%`);
      button.classList.toggle("is-short", to - from < 45);
      column.append(button);
    }
    column.toggleAttribute("data-closed", day.closed);
    if (!day.closed && span) {
      column.style.setProperty("--opens", `${(minutes(day.open_time) - start) / span * 100}%`);
      column.style.setProperty("--closes", `${(minutes(day.close_time) - start) / span * 100}%`);
    }
    strips.append(strip);
    grid.append(column);
  }
  calendarGrid.replaceChildren();
  if (hasAllDay) calendarGrid.append(strips);
  if (span) calendarGrid.append(grid);
  else if (!hasAllDay) calendarGrid.append(element("p", "No hay horarios de atención en esta semana."));
}

function trackCalendarHover(column, span) {
  let currentHour = -1;
  const clear = () => {
    currentHour = -1;
    column.classList.remove("has-cell-preview");
  };
  column.addEventListener("pointerleave", clear);
  column.addEventListener("pointermove", event => {
    if (event.pointerType !== "mouse" || event.target !== column) { clear(); return; }
    const box = column.getBoundingClientRect();
    const hour = Math.floor((event.clientY - box.top) / box.height * span / 60);
    if (hour < 0 || hour * 60 >= span) { clear(); return; }
    if (hour === currentHour) return;
    currentHour = hour;
    column.style.setProperty("--cell-top", `${hour * 60 / span * 100}%`);
    column.classList.add("has-cell-preview");
  });
}

function renderWeekOverview() {
  weekOverview.hidden = !weekDays.length || weekDays.some(item => !item.summary);
  if (weekOverview.hidden) return;
  const metrics = [["confirmed", "Confirmados"], ["pending", "Pendientes"], ["completed", "Completados"], ["blocked", "Bloqueos"]];
  const totals = { confirmed: 0, pending: 0, completed: 0, blocked: 0 };
  const days = weekDays.map(({ day, summary, closed, voucher_expirations }) => {
    for (const [key] of metrics) totals[key] += summary[key];
    return { day, summary, closed, voucher_expirations, bookings: summary.confirmed + summary.pending + summary.completed };
  });
  const max = Math.max(1, ...days.map(item => item.bookings));
  const today = dayFormat.format(new Date());
  renderMetrics(weekMetrics, [
    ["week", "Turnos de la semana", totals.confirmed + totals.pending + totals.completed],
    ...metrics.filter(([key]) => key !== "blocked").map(([key, title]) => [key, title, totals[key]])
  ]);
  document.querySelector("[data-block-count]").textContent = `Bloqueos: ${totals.blocked}`;

  miniWeek.replaceChildren(...days.map(({ day, summary, closed, bookings, voucher_expirations }) => {
    const date = asDate(day);
    const item = element("li");
    const button = element("button");
    button.type = "button";
    button.dataset.selectDay = day;
    const info = [`${weekdayFormat.format(date)} ${dateFormat.format(date)}`,
      bookings === 1 ? "1 turno" : `${bookings} turnos`];
    if (summary.blocked) info.push(summary.blocked === 1 ? "1 bloqueo" : `${summary.blocked} bloqueos`);
    if (voucher_expirations) info.push(voucher_expirations === 1 ? "Vence 1 voucher" : `Vencen ${voucher_expirations} vouchers`);
    if (closed) info.push("Cerrado");
    const description = element("span", info.join(", "));
    description.id = "mini-week-description-" + day;
    description.className = "visually-hidden";
    button.setAttribute("aria-describedby", description.id);
    button.title = info.join(" · ");
    button.toggleAttribute("data-booked", bookings > 0);
    button.toggleAttribute("data-blocked", summary.blocked > 0);
    button.toggleAttribute("data-voucher-expiry", voucher_expirations > 0);
    if (day === today) button.setAttribute("aria-current", "date");
    const count = element("span", bookings ? String(bookings) : summary.blocked ? "B" : voucher_expirations ? "V" : "–");
    count.className = "day-count";
    button.append(element("small", weekdayShort.format(date)), element("strong", String(date.getUTCDate())), count);
    if (closed) button.classList.add("is-closed");
    button.addEventListener("click", () => selectDay(day));
    item.append(button, description);
    return item;
  }));

  weekBars.replaceChildren(...days.map(({ day, summary, bookings }) => {
    const date = asDate(day);
    const item = element("li");
    const current = metrics.slice(0, 3);
    const detail = `${weekdayFormat.format(date)}: ${current.map(([key, title]) => `${title.toLowerCase()} ${summary[key]}`).join(", ")}`;
    item.title = detail;
    const chart = element("div");
    chart.setAttribute("aria-hidden", "true");
    const track = element("div");
    track.className = "week-bar-track";
    for (const [key] of current) {
      if (!summary[key]) continue;
      const bar = element("span");
      bar.className = "bar-" + key;
      bar.style.height = `${summary[key] / max * 100}%`;
      track.append(bar);
    }
    const number = element("small", String(bookings));
    number.className = "week-bar-number";
    chart.append(number, track, element("small", weekdayShort.format(date)));
    const accessible = element("span", detail);
    accessible.className = "visually-hidden";
    item.append(chart, accessible);
    return item;
  }));
}

function renderWeek(focusSlot, focusDay) {
  const duration = quickDuration.value;
  list.replaceChildren(...weekDays.map(({ day, rows, closed, open_time, close_time, quick_blocks }) => {
    const column = element("section");
    column.className = "day";
    column.dataset.detailDay = day;
    const heading = element("h3", dateFormat.format(asDate(day)));
    heading.tabIndex = -1;
    heading.dataset.dayHeading = day;
    const caption = element("small", weekdayFormat.format(asDate(day)));
    caption.className = "day-caption";
    column.append(caption, heading);
    column.append(element("p", closed ? "Cerrado" : `${open_time}–${close_time}`));
    const slots = rows.filter(matchesAgendaModality).sort((a, b) => a.time.localeCompare(b.time));
    column.append(...(slots.length ? slots.map(slot => renderSlot(day, slot)) : [element("p", "Sin turnos ni bloqueos.")]));
    if (closed) return column;
    const starts = quick_blocks?.[duration] || [];
    if (!starts.length) {
      column.append(element("p", `Sin franjas libres de ${duration} min.`));
      return column;
    }
    const title = element("h4", "Horarios libres");
    title.className = "quick-block-title";
    const actions = element("div");
    actions.className = "quick-blocks";
    for (const { time, end_time } of starts) {
      const button = element("button", time);
      button.type = "button";
      button.dataset.quickBlock = time;
      const label = `Bloquear ${weekdayFormat.format(asDate(day))} ${dateFormat.format(asDate(day))}, de ${time} a ${end_time}`;
      button.setAttribute("aria-label", label);
      button.title = label;
      button.addEventListener("click", async () => {
        if (busy) return;
        button.disabled = true;
        await run(async () => {
          try {
            await request("", { action: "block", day, start_time: time, end_time });
          } catch (error) {
            if (error.status === 409 || error.message === "slot") await loadWeek(day + time, day);
            throw error;
          }
          await loadWeek(day + time, day);
        }, `Bloqueado: ${dateFormat.format(asDate(day))}, ${time}–${end_time}.`);
        if (button.isConnected) {
          button.disabled = false;
          button.focus();
        }
      });
      actions.append(button);
    }
    column.append(title, actions);
    return column;
  }));
  const selected = focusSlot && Array.from(list.querySelectorAll("[data-slot]")).find(input => input.dataset.slot === focusSlot);
  const heading = focusDay && Array.from(list.querySelectorAll("[data-day-heading]")).find(item => item.dataset.dayHeading === focusDay);
  selectDay(focusDay || selectedDay);
  (selected && !selected.disabled ? selected : heading)?.focus();
}

async function loadWeek(focusSlot, focusDay) {
  const overview = await request("?week=" + encodeURIComponent(week));
  weekDays = overview.days;
  setModalityOptions(agendaModality, overview.modalities || []);
  const range = dateFormat.format(asDate(week)) + " al " + dateFormat.format(asDate(shift(week, 6)));
  document.querySelector("[data-week-label]").textContent = "Semana del " + range;
  const manualDate = blockForm.elements.day;
  if (!manualDate.value || manualDate.value < week || manualDate.value > shift(week, 6)) {
    manualDate.value = weekDays.find(day => day.upcoming.length)?.day || week;
  }
  const today = dayFormat.format(new Date());
  if (!weekDays.some(item => item.day === selectedDay)) selectedDay = weekDays.some(item => item.day === today)
    ? today : weekDays.find(item => item.upcoming.length)?.day || week;
  renderWeekOverview();
  renderCalendar();
  renderWeek(focusSlot, focusDay);
}

quickDuration.addEventListener("change", () => renderWeek());
agendaModality.addEventListener("change", () => { renderCalendar(); renderWeek(); });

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

const catalogCategories = [["Masajes", "Masajes"], ["Packs", "Packs"], ["other", "Otra categoría"]];

function bindCatalogCategory(select, custom) {
  const sync = () => {
    const other = select.value === "other";
    custom.closest("label").hidden = !other;
    custom.disabled = !other;
    custom.required = other;
  };
  select.addEventListener("change", sync);
  sync();
  return { sync, value: () => select.value === "other" ? custom.value.trim() : select.value };
}

function displayPrice(service) {
  if (service.price_mode === "free") return "Gratis";
  if (service.price_mode === "quote" || service.price == null) return "Precio a consultar";
  const value = bookingPrice.format(service.price);
  return service.price_mode === "from" ? "Desde " + value : value;
}

function catalogVisible(service) {
  return !service.archived && Boolean(service.active && (service.show_in_booking || service.show_on_services));
}

function makeQuickCatalogForm(type, name, category) {
  const form = element("form");
  form.className = "catalog-editor";
  const serviceName = catalogField(form, "Nombre del " + name, "name", "text", { attributes: { maxlength: "80", required: "" } });
  const price = catalogField(form, "Precio (ARS)", "price", "number", { attributes: { min: "0", max: "999999999", step: "1", inputmode: "numeric", placeholder: "Opcional" } });
  serviceName.label.className = price.label.className = "field";
  const add = element("button", "Agregar " + name);
  add.className = "primary";
  add.type = "submit";
  serviceName.label.classList.add("wide");
  const actions = element("div");
  actions.className = "wide dialog-actions";
  const cancel = element("button", "Cancelar");
  cancel.type = "button";
  cancel.dataset.closeDialog = "";
  actions.append(cancel, add);
  form.append(serviceName.label, price.label, actions);
  form.addEventListener("submit", event => {
    event.preventDefault();
    const value = serviceName.control.value.trim().replace(/\s+/g, " ");
    if (!value) {
      serviceName.control.value = "";
      serviceName.control.reportValidity();
      return;
    }
    const amount = price.control.value === "" ? null : Number(price.control.value);
    run(async () => {
      const result = await request("/catalog", {
        action: "create", name: value, service_type: type, category,
        price: amount, price_mode: amount === null ? "quote" : "fixed",
        duration_minutes: null, description_short: "", description_long: "", image_ref: null,
        sort_order: Math.min(9999, Math.max(0, ...currentCatalog.map(item => item.sort_order)) + 10),
        active: false, archived: false, booking_mode: "appointment",
        show_in_booking: false, show_on_services: false
      });
      const created = result.services.find(item => item.name === value);
      quickCatalogDialog.close();
      renderCatalog(result.services, created?.id);
    }, "Borrador creado. Podés publicarlo desde Editar.");
  });
  return form;
}

function makeQuickPrice(service) {
  if (!["fixed", "quote"].includes(service.price_mode)) return element("small", displayPrice(service));
  const form = element("form");
  form.className = "catalog-priceform";
  const price = element("input");
  Object.assign(price, { type: "number", min: "0", max: "999999999", step: "1", inputMode: "numeric", value: service.price ?? "", placeholder: "Consultar", className: "catalog-inline-price" });
  price.setAttribute("aria-label", "Precio en pesos de " + service.name);
  const save = element("button", "Guardar");
  save.type = "submit";
  save.dataset.catalogControl = "price";
  save.setAttribute("aria-label", "Guardar precio de " + service.name);
  form.append(price, save);
  form.addEventListener("submit", event => {
    event.preventDefault();
    const amount = price.value === "" ? null : Number(price.value);
    if (amount === (service.price ?? null)) return;
    run(async () => {
      const result = await request("/catalog", { action: "setPrice", id: service.id, price: amount });
      renderCatalog(result.services, service.id, "price");
    }, "Precio guardado.");
  });
  return form;
}

function makeCatalogRow(service) {
  const item = element("article");
  item.className = "catalog-item";
  item.dataset.serviceId = service.id;
  const row = element("div");
  row.className = "catalog-row";
  const cover = element("div");
  cover.className = "catalog-cover";
  cover.dataset.kind = service.service_type;
  const image = {
    "tosilab-masaje-portada": "/assets/tosilab-masaje-portada.webp",
    "tosilab-foto-portada": "/assets/tosilab-foto-portada.webp",
    "hero-masaje-terapeutico": "/assets/hero-masaje-terapeutico.webp"
  }[service.image_ref];
  if (image) {
    const photo = element("img");
    photo.src = image;
    photo.alt = "";
    photo.loading = "lazy";
    cover.append(photo);
  } else {
    const art = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    art.setAttribute("viewBox", "0 0 24 24");
    art.setAttribute("aria-hidden", "true");
    const shape = document.createElementNS(art.namespaceURI, "path");
    shape.setAttribute("d", service.service_type === "pack"
      ? "m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5"
      : "M12 2v20M2 12h20M5 5l14 14M19 5 5 19");
    art.append(shape);
    cover.append(art);
  }
  const heading = element("div");
  heading.className = "catalog-copy";
  const duration = element("span", service.duration_minutes ? service.duration_minutes + " min" : "Sin duración");
  duration.className = "catalog-duration";
  const details = element("div");
  details.className = "catalog-card-details";
  details.append(element("span", service.category), duration);
  heading.append(details, element("h3", service.name));
  if (service.description_short) heading.append(element("p", service.description_short));
  if (!service.archived && (service.booking_mode === "inquiry" || !service.duration_minutes)) {
    heading.append(element("small", "Solo consulta"));
  }
  const visible = catalogVisible(service);
  const badge = element(service.archived ? "small" : "label", service.archived ? "Archivado" : visible ? "Visible" : "Oculto");
  badge.className = "catalog-status";
  badge.dataset.visibility = service.archived ? "archived" : visible ? "visible" : "hidden";
  const meta = element("div");
  meta.className = "catalog-meta";
  const price = element("strong", displayPrice(service));
  price.className = "catalog-display-price";
  const priceLine = element("div");
  priceLine.className = "catalog-price-line";
  priceLine.append(price);
  if (service.price != null && ["fixed", "from"].includes(service.price_mode)) {
    priceLine.append(element("small", service.service_type === "pack" ? "ARS / pack"
      : service.service_type === "massage" ? "ARS / sesión" : "ARS"));
  }
  meta.append(priceLine);
  if (!service.archived && ["fixed", "quote"].includes(service.price_mode)) meta.append(makeQuickPrice(service));
  const edit = element("button", service.archived ? "Restaurar" : "Editar");
  edit.type = "button";
  edit.className = "catalog-card-action";
  edit.dataset.serviceId = service.id;
  edit.dataset.catalogControl = "edit";
  edit.setAttribute("aria-label", (service.archived ? "Restaurar " : "Editar ") + service.name);
  cover.append(badge, edit);
  row.append(heading, meta);
  item.append(cover, row);
  if (service.archived) {
    edit.addEventListener("click", () => run(async () => {
      const result = await request("/catalog", { action: "restore", id: service.id });
      catalogStateFilter.value = "";
      renderCatalog(result.services, service.id);
    }, "Servicio restaurado como oculto."));
    return item;
  }

  edit.setAttribute("aria-haspopup", "dialog");
  edit.setAttribute("aria-controls", editCatalogDialog.id);
  function showEditor(publication = false) {
    if (busy || editCatalogDialog.open) return;
    const editor = makeCatalogEditor(service, () => { if (!busy) editCatalogDialog.close(); });
    duplicate.className = "action-quiet";
    archive.className = "action-danger";
    const maintenance = element("div");
    maintenance.className = "wide catalog-maintenance";
    maintenance.append(duplicate, archive);
    editor.querySelector(".catalog-actions").before(maintenance);
    editCatalogDialog.querySelector("[data-edit-catalog-name]").textContent = service.name;
    editCatalogDialog.querySelector("[data-edit-catalog-body]").replaceChildren(editor);
    openDialog(editCatalogDialog);
    if (publication) {
      editor.elements.active.checked = true;
      editor.elements.show_in_booking.focus();
    }
  }
  edit.addEventListener("click", () => showEditor());
  const checkbox = element("input");
  checkbox.type = "checkbox";
  checkbox.checked = visible;
  checkbox.dataset.catalogControl = "visibility";
  checkbox.setAttribute("aria-label", "Mostrar " + service.name);
  badge.prepend(checkbox);
  checkbox.addEventListener("change", async () => {
    const checked = checkbox.checked;
    if (checked && !service.show_in_booking && !service.show_on_services) {
      checkbox.checked = visible;
      showEditor(true);
      return;
    }
    checkbox.disabled = true;
    try {
      const saved = await run(async () => {
        const result = await request("/catalog", { action: "setActive", id: service.id, active: checked });
        renderCatalog(result.services, service.id, "visibility");
      }, checked ? "Servicio visible." : "Servicio oculto.");
      if (!saved) {
        checkbox.checked = visible;
        checkbox.disabled = false;
        if (checkbox.isConnected) checkbox.focus();
      }
    } finally {
      checkbox.disabled = false;
    }
  });

  const duplicate = element("button", "Duplicar");
  duplicate.type = "button";
  duplicate.addEventListener("click", () => run(async () => {
    const result = await request("/catalog", { action: "duplicate", id: service.id });
    catalogCategoryFilter.value = catalogStateFilter.value = "";
    const existingIds = new Set(currentCatalog.map(entry => entry.id));
    const created = result.services.find(entry => !existingIds.has(entry.id));
    editCatalogDialog.close();
    renderCatalog(result.services, created?.id);
  }, "Se creó un borrador oculto."));
  const archive = element("button", "Archivar");
  archive.type = "button";
  archive.addEventListener("click", async () => {
    if (!await confirmAction("Archivar servicio", "«" + service.name + "» dejará de estar disponible para reservas. Se conservará su historial.", "Archivar")) return;
    run(async () => {
      const result = await request("/catalog", { action: "archive", id: service.id });
      editCatalogDialog.close();
      renderCatalog(result.services);
      catalogStateFilter.focus();
    }, "Servicio archivado; sus referencias históricas se conservaron.", { control: archive });
  });
  return item;
}

function renderCatalog(services, focusId, focusControl = "edit") {
  currentCatalog = services;
  const active = services.filter(item => !item.archived);
  renderMetrics(document.querySelector("[data-catalog-metrics]"), [
    ["catalog", "En catálogo", active.length],
    ["confirmed", "Visibles", active.filter(catalogVisible).length],
    ["pending", "Packs", active.filter(item => item.service_type === "pack").length],
    ["blocked", "Archivados", services.length - active.length]
  ]);
  const previousCategory = catalogCategoryFilter.value;
  const categories = [...new Set(services.map(item => item.category))].sort((a, b) => a.localeCompare(b, "es-AR"));
  catalogCategoryFilter.replaceChildren(new Option("Todas", ""), ...categories.map(value => new Option(value, value)));
  catalogCategoryFilter.value = categories.includes(previousCategory) ? previousCategory : "";
  const state = catalogStateFilter.value;
  const filtered = services.filter(item => {
    if (catalogCategoryFilter.value && item.category !== catalogCategoryFilter.value) return false;
    if (state === "archived") return Boolean(item.archived);
    return !item.archived && (state === "" || (state === "visible") === catalogVisible(item));
  });
  const showAdd = !catalogCategoryFilter.value && !state;
  catalogList.replaceChildren();
  for (const [type, title, singular] of [["massage", "Masajes", "masaje"], ["pack", "Packs", "pack"], ["other", "Otros servicios", ""]]) {
    if (catalogKind && type !== catalogKind) continue;
    const matches = filtered.filter(item => type === "other" ? !["massage", "pack"].includes(item.service_type) : item.service_type === type);
    if (!matches.length && (!showAdd || !singular)) continue;
    const section = element("section");
    section.className = type === "other" ? "catalog-section catalog-section-wide" : "catalog-section";
    const heading = element("h2", title);
    heading.className = "catalog-group";
    section.append(heading);
    if (showAdd && singular) {
      const add = element("button", "Agregar " + singular);
      add.type = "button";
      add.className = "catalog-add-trigger";
      add.setAttribute("aria-haspopup", "dialog");
      add.setAttribute("aria-controls", quickCatalogDialog.id);
      add.addEventListener("click", () => {
        if (busy) return;
        quickCatalogDialog.querySelector("h2").textContent = "Agregar " + singular;
        quickCatalogDialog.querySelector("[data-quick-catalog-body]").replaceChildren(makeQuickCatalogForm(type, singular, title));
        openDialog(quickCatalogDialog);
      });
      section.append(add);
    }
    const cards = element("div");
    cards.className = "catalog-cards";
    cards.append(...matches.map(makeCatalogRow));
    section.append(cards);
    if (!matches.length) section.append(element("p", "Todavía no hay opciones."));
    catalogList.append(section);
  }
  if (!catalogList.children.length) catalogList.append(element("p", "No hay opciones con estos filtros."));
  if (focusId) {
    const item = [...catalogList.querySelectorAll(".catalog-item")].find(row => row.dataset.serviceId === focusId);
    (item?.querySelector('[data-catalog-control="' + focusControl + '"]') || catalogStateFilter).focus();
  }
}

function makeCatalogEditor(service, close) {
  const form = element("form");
  form.className = "catalog-editor";
  const fields = {};
  fields.name = catalogField(form, "Nombre", "name", "text", { attributes: { maxlength: "80", required: "" } });
  fields.category = catalogField(form, "Categoría", "category", "select", { choices: catalogCategories, attributes: { required: "" } });
  const customCategory = catalogField(form, "Nombre de la categoría", "custom_category", "text", { attributes: { maxlength: "40", pattern: ".*\\S.*" } });
  fields.service_type = catalogField(form, "Tipo", "service_type", "select", { choices: [["massage", "Masaje individual"], ["pack", "Pack"], ["gift_card", "Voucher"], ["consultation", "Consulta u orientación"], ["other", "Otro"]] });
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
  fields.category.label.after(customCategory.label);
  const buttons = element("div");
  buttons.className = "wide catalog-actions";
  const save = element("button", "Guardar cambios");
  save.type = "submit";
  save.className = "primary";
  const cancel = element("button", "Cancelar");
  cancel.type = "button";
  cancel.addEventListener("click", close);
  buttons.append(save, cancel);
  form.append(buttons);
  for (const [name, field] of Object.entries(fields)) {
    const value = service[name];
    field.control.value = value == null ? "" : String(value);
  }
  const presetCategory = catalogCategories.slice(0, 2).some(([value]) => value === service.category);
  fields.category.control.value = presetCategory ? service.category : "other";
  customCategory.control.value = presetCategory ? "" : service.category ?? "";
  const category = bindCatalogCategory(fields.category.control, customCategory.control);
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
    value.category = category.value();
    value.id = service.id;
    value.price = ["fixed", "from"].includes(value.price_mode) ? Number(value.price) : null;
    value.duration_minutes = value.duration_minutes === "" ? null : Number(value.duration_minutes);
    value.sort_order = Number(value.sort_order);
    value.image_ref = value.image_ref || null;
    value.archived = false;
    for (const name of ["active", "show_in_booking", "show_on_services"]) value[name] = booleans[name].checked;
    run(async () => {
      const result = await request("/catalog", { action: "update", ...value });
      editCatalogDialog.close();
      renderCatalog(result.services, service.id);
    }, "Catálogo actualizado en las páginas públicas.");
  });
  return form;
}

function syncStatisticsDates() {
  const custom = statsFilters.elements.period.value === "custom";
  for (const name of ["from", "to"]) {
    const field = statsFilters.elements[name];
    field.disabled = !custom;
    field.required = custom;
    field.parentElement.hidden = !custom;
  }
}

async function loadStatistics() {
  const status = statistics.querySelector("[data-statistics-status]");
  const view = statistics.querySelector("[data-statistics-content]");
  const submit = statsFilters.querySelector('[type="submit"]');
  submit.disabled = true;
  statsExport.disabled = true;
  view.setAttribute("aria-busy", "true");
  status.textContent = "Cargando estadísticas…";
  try {
    const query = new URLSearchParams(new FormData(statsFilters));
    const [data, ui, finance] = await Promise.all([
      request("/statistics?" + query), import("/agenda-statistics-ui.js?v=9"), import("/agenda-finance-report-ui.js?v=4")
    ]);
    ui.renderStatistics(view, data, finance.financeReportView);
    currentStatistics = data;
    statsExport.hidden = false;
    status.textContent = data.reservations ? "Estadísticas actualizadas." : "No hay reservas para el período.";
    planningPeriod = query.toString();
    if (planningPanel.open && planningView) await planningView.load(planningPeriod);
  } catch (error) {
    if (error.status === 401 || !login.hidden) throw error;
    const previous = view.childElementCount ? " Se mantienen visibles los resultados del período anterior seleccionado." : "";
    status.textContent = (error.connection ? "No hay conexión con el servidor. Volvé a seleccionar Aplicar."
      : error.status === 403 ? "No tenés autorización para consultar estadísticas."
      : error.message === "filter" ? "Revisá las fechas: el rango máximo es de 731 días."
      : error.message === "statistics_range_too_large" ? "Hay demasiados registros. Elegí un período más corto."
      : "No se pudieron cargar las estadísticas. Volvé a seleccionar Aplicar.") + previous;
  } finally {
    submit.disabled = false;
    statsExport.disabled = false;
    view.removeAttribute("aria-busy");
  }
}

statsExport.addEventListener("click", () => {
  const report = currentStatistics;
  if (!report || !authorization) return;
  void run(async () => {
    const { aggregateCsv, statisticsFilename } = await import("/agenda-statistics-export.mjs?v=1");
    if (!authorization || currentStatistics !== report) return;
    const link = element("a");
    const url = URL.createObjectURL(new Blob([aggregateCsv(report)], { type: "text/csv;charset=utf-8" }));
    link.href = url;
    link.download = statisticsFilename(report);
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, "", { control: statsExport, quiet: true });
});

planningPanel.addEventListener("toggle", () => {
  if (!planningPanel.open || !planningPeriod || !authorization) return;
  void run(async () => {
    planningModule ??= import("/agenda-planning-ui.js?v=1").then(module =>
      planningView = module.mountPlanning({ panel: planningPanel, request, run, element, openDialog, confirmAction }))
      .catch(error => { planningModule = null; throw error; });
    const ui = await planningModule;
    if (planningPanel.open && planningPeriod && authorization) await ui.load(planningPeriod);
  }, "", { quiet: true });
});

function clientUI() {
  if (clientsView) return Promise.resolve(clientsView);
  clientsModule ??= import("/agenda-clients-ui.js?v=modalidades-1").then(module =>
    clientsView = module.mountClients({ request, run, element, confirmAction, openDialog, historyPrice, stateBadge, attributionButton, financeButton, voucherButton,
      packsEnabled: packsPreview, newOperationId, refreshAgenda: () => loadWeek() })
  ).catch(error => { clientsModule = null; throw error; });
  return clientsModule;
}

function newOperationId() {
  // randomUUID is unavailable on HTTP LAN previews; getRandomValues still provides secure randomness.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

function financeUI() {
  if (financeView) return Promise.resolve(financeView);
  financeModule ??= import("/agenda-finance-ui.js?v=7").then(module =>
    financeView = module.mountFinance({ request, run, element, openDialog, confirmAction, showStatus, newOperationId })
  ).catch(error => { financeModule = null; throw error; });
  return financeModule;
}

function voucherUI() {
  if (voucherView) return Promise.resolve(voucherView);
  voucherModule ??= import("/agenda-vouchers-ui.js?v=9").then(module =>
    voucherView = module.mountVouchers({ request, run, element, openDialog, showStatus, newOperationId,
      onIssued: () => document.querySelector("#horarios").hidden ? undefined : loadWeek(),
      pickClient: options => withClientUI(ui => ui.pick(options)) })
  ).catch(error => { voucherModule = null; throw error; });
  return voucherModule;
}

async function withVoucherUI(action, target) {
  if (busy || !authorization) return;
  try {
    const ui = await voucherUI();
    if (!busy && authorization) return await ui[action](target);
  } catch {
    showStatus("No se pudo abrir Vouchers. Volvé a intentar.", "error");
  }
}

function voucherButton(label, action, target) {
  const control = element("button", label);
  control.type = "button";
  control.className = "action-quiet";
  control.setAttribute("aria-haspopup", "dialog");
  control.setAttribute("aria-controls", voucherEditor.id);
  control.addEventListener("click", () => withVoucherUI(action, target));
  return control;
}

function financeButton(label, action, id, status, onClose) {
  const control = element("button", label);
  control.type = "button";
  control.className = "action-quiet";
  control.setAttribute("aria-haspopup", "dialog");
  control.setAttribute("aria-controls", financeEditor.id);
  control.addEventListener("click", async () => {
    if (busy || !authorization) return;
    try {
      const ui = await financeUI();
      if (!busy && authorization) {
        await ui[action](id, status);
        if (onClose && financeEditor.open) financeEditor.addEventListener("close", () => {
          if (authorization) void onClose().catch(() => showStatus("No se pudo actualizar el resumen de pagos.", "error"));
        }, { once: true });
      }
    } catch {
      showStatus("No se pudo abrir Finanzas. Volvé a intentar.", "error");
    }
  });
  return control;
}

function attributionUI() {
  if (attributionView) return Promise.resolve(attributionView);
  attributionModule ??= import("/agenda-attribution-ui.js?v=2").then(module =>
    attributionView = module.mountAttribution({ request, run, element, openDialog, confirmAction })
  ).catch(error => { attributionModule = null; throw error; });
  return attributionModule;
}

function attributionButton(label, type, id) {
  const control = element("button", label);
  control.type = "button";
  control.className = "action-quiet";
  control.setAttribute("aria-haspopup", "dialog");
  control.setAttribute("aria-controls", attributionEditor.id);
  control.addEventListener("click", async () => {
    if (busy || !authorization) return;
    try {
      const ui = await attributionUI();
      if (!busy && authorization) await ui.editSource({ type, id });
    } catch {
      showStatus("No se pudo abrir la atribución. Volvé a intentar.", "error");
    }
  });
  return control;
}

function setBookingClient(client) {
  bookingClient = client;
  const name = client ? client.first_name + " " + client.last_name : "";
  bookingForm.querySelector("[data-booking-client-label]").textContent = name;
  bookingForm.querySelector("[data-clear-booking-client]").hidden = !client;
  if (client && !bookingForm.elements.client_name.value.trim() && name.length <= 80) {
    bookingForm.elements.client_name.value = name;
  }
}

function bookingClientButton(row, reload, confirm = false) {
  const control = element("button", confirm ? "Confirmar con ficha" : row.client_id ? "Cambiar ficha" : "Vincular ficha");
  control.type = "button";
  control.className = "action-quiet";
  control.setAttribute("aria-haspopup", "dialog");
  control.setAttribute("aria-controls", clientPicker.id);
  control.addEventListener("click", () => withClientUI(ui => ui.pick({
    title: confirm ? "Confirmar con una ficha" : "Vincular turno a una ficha",
    unlinkAllowed: !confirm && Boolean(row.client_id),
    success: confirm ? "Turno confirmado." : "Vínculo actualizado.",
    async apply(client) {
      if (confirm) await request("", { day: row.day, id: row.id, action: "confirm", client_id: client.id });
      else await request("/clients", { action: "link", id: row.id, client_id: client?.id ?? null, expected_client_id: row.client_id ?? null });
      await reload();
    }
  })));
  return control;
}

async function withClientUI(action) {
  if (busy || !authorization) return;
  try {
    const ui = await clientUI();
    if (!busy && authorization) action(ui);
  } catch {
    showStatus("No se pudo abrir Clientes. Probá recargar el panel.", "error");
  }
}

async function showSection(hash) {
  const catalog = hash === "#servicios";
  const configuration = hash === "#configuracion";
  const history = hash === "#historial";
  const stats = hash === "#estadisticas";
  const clients = hash === "#clientes";
  const exercises = hash === "#ejercicios";
  const deliveryTitle = deliverySections.get(hash);
  const acquisition = hash === "#captacion";
  const finance = hash === "#finanzas";
  const vouchers = hash === "#vouchers";
  if (catalog) renderCatalog((await request("/catalog")).services);
  else if (history) await loadHistory();
  else if (configuration) await loadSettings();
  else if (clients) await (await clientUI()).load();
  else if (acquisition) await (await attributionUI()).load();
  else if (finance) await (await financeUI()).load();
  else if (vouchers) await (await voucherUI()).load();
  else if (deliveryTitle && !login.hidden) await loadWeek();
  else if (stats && !login.hidden) await loadStatistics();
  else if (!stats && !deliveryTitle) await loadWeek();
  const outsideAgenda = catalog || configuration || history || stats || clients || Boolean(deliveryTitle) || acquisition || finance || vouchers;
  document.querySelector("#horarios").hidden = outsideAgenda;
  document.querySelector("#servicios").hidden = !catalog;
  document.querySelector("#historial").hidden = !history;
  document.querySelector("#configuracion").hidden = !configuration;
  statistics.hidden = !stats;
  document.querySelector("#clientes").hidden = !clients;
  const exercisePanel = document.querySelector("#ejercicios");
  for (const section of deliverySections.keys()) document.querySelector(section).hidden = section !== hash;
  if (exercises) {
    const frame = exercisePanel.querySelector("iframe");
    if (!frame.hasAttribute("src")) {
      frame.src = "/biblioteca-ejercicios.html";
    }
  }
  document.querySelector("#captacion").hidden = !acquisition;
  document.querySelector("#finanzas").hidden = !finance;
  document.querySelector("#vouchers").hidden = !vouchers;
  document.querySelector("[data-title]").textContent = deliveryTitle || (vouchers ? "Vouchers" : finance ? "Finanzas" : acquisition ? "Captación" : clients ? "Clientes" : catalog ? "Servicios y packs" : history ? "Historial de turnos" : stats ? "Estadísticas" : configuration ? "Horarios y disponibilidad" : "Agenda de masajes");
  document.querySelector("[data-panel-crumb]").hidden = exercises;
  document.querySelector("[data-panel-subtitle]").hidden = exercises;
  document.querySelector("[data-panel-location]").textContent = deliveryTitle || (vouchers ? "Vouchers" : finance ? "Finanzas" : acquisition ? "Captación" : clients ? "Clientes" : catalog ? "Servicios y packs" : history ? "Historial" : stats ? "Estadísticas" : configuration ? "Disponibilidad" : "Agenda");
  panelTopline.hidden = false;
  refreshPanelClock();
  openBlock.hidden = outsideAgenda;
  openBooking.hidden = openBlock.hidden;
  openCatalog.hidden = !catalog;
  openClient.hidden = !clients;
  openCampaign.hidden = !acquisition;
  openVoucher.hidden = !vouchers;
  for (const link of navigation.querySelectorAll("a")) {
    if (link.hash === (outsideAgenda ? hash : "#horarios")) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  if (stats && login.hidden) await loadStatistics();
}

async function deleteHistory(row) {
  if (!await confirmAction("Eliminar turno", `${row.client_name || "Sin nombre registrado"}, ${dateFormat.format(asDate(row.day))}, ${row.start_time || row.time}. Dejará de aparecer en el historial, la ficha del cliente y las estadísticas. No se puede recuperar desde el panel.`, "Eliminar")) return;
  await run(async () => {
    await request("", { action: "deleteHistory", id: row.id, day: row.day, expected_updated_at: row.updated_at });
    await loadHistory();
  }, "Turno eliminado.");
}

function historyDate(value) {
  return value ? timestampFormat.format(new Date(Number(value))) : "No disponible";
}

function historyPrice(row) {
  if (row.service_price_mode_snapshot === "free") return "Gratis";
  if (row.service_price_mode_snapshot === "quote") return "A consultar";
  return row.service_price_snapshot == null ? "Sin dato histórico" : bookingPrice.format(row.service_price_snapshot);
}

let historyPage = 1;

function historyActions(row) {
  const actions = element("div");
  actions.className = "client-association history-actions";
  actions.append(bookingClientButton(row, loadHistory), attributionButton("Atribución del turno", "booking", row.id),
    financeButton("Finanzas del turno", "booking", row.id, row.status));
  if (["pending", "confirmed", "completed"].includes(row.status)) actions.append(voucherButton("Canjear voucher", "booking", row.id));
  if (row.status === "completed") {
    const correct = element("button", "Corregir fecha y hora");
    correct.type = "button";
    correct.setAttribute("aria-haspopup", "dialog");
    correct.addEventListener("click", () => openCorrection(row));
    actions.append(correct);
  }
  for (const control of actions.children) control.className = "";
  if (["completed", "cancelled", "no_show", "expired", "undone"].includes(row.status)) {
    const remove = element("button", "Eliminar");
    remove.type = "button";
    remove.className = "action-danger";
    remove.setAttribute("aria-label", `Eliminar turno de ${row.client_name || "cliente sin nombre"} del ${dateFormat.format(asDate(row.day))}, ${row.start_time || row.time}`);
    remove.addEventListener("click", () => deleteHistory(row));
    actions.append(remove);
  }
  return actions;
}

/** Abre las acciones en una fila propia, una por vez, para que la tabla quede compacta. */
function historyActionsToggle(row, tr) {
  const toggle = element("button", "Acciones");
  toggle.type = "button";
  toggle.className = "history-toggle";
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-label", `Acciones del turno de ${row.client_name || "cliente sin nombre"}, ${dateFormat.format(asDate(row.day))}, ${row.start_time || row.time}`);
  toggle.addEventListener("click", () => {
    const opening = toggle.getAttribute("aria-expanded") === "false";
    const open = tr.parentElement.querySelector(".history-actions-row");
    open?.previousElementSibling.querySelector(".history-toggle").setAttribute("aria-expanded", "false");
    open?.remove();
    if (!opening) return;
    const extra = element("tr");
    extra.className = "history-actions-row";
    const cell = element("td");
    cell.colSpan = tr.children.length;
    cell.append(historyActions(row));
    extra.append(cell);
    tr.after(extra);
    toggle.setAttribute("aria-expanded", "true");
  });
  return toggle;
}

function historyPager({ page, pages, limit, total, rows }) {
  const pager = element("div");
  pager.className = "history-pager";
  const first = (page - 1) * limit + 1;
  pager.append(element("p", `${first}–${first + rows.length - 1} de ${total} ${total === 1 ? "turno" : "turnos"}`));
  if (pages === 1) return pager;
  const go = (label, target) => {
    const control = element("button", label);
    control.type = "button";
    control.disabled = target < 1 || target > pages;
    control.addEventListener("click", async () => {
      const previous = historyPage;
      historyPage = target;
      if (!await run(loadHistory, "", { quiet: true })) { historyPage = previous; return; }
      historyResults.scrollIntoView({ block: "start" });
      historyResults.querySelector(".history-scroll")?.focus({ preventScroll: true });
    });
    return control;
  };
  const steps = element("div");
  steps.append(go("Anterior", page - 1), element("span", `Página ${page} de ${pages}`), go("Siguiente", page + 1));
  pager.append(steps);
  return pager;
}

async function loadHistory() {
  const selected = historyFilters.elements.service.value;
  const services = historyFilters.elements.service;
  const params = new URLSearchParams(new FormData(historyFilters));
  const hasFilters = [...params.values()].some(Boolean);
  params.set("page", historyPage);
  const result = await request("/history?" + params.toString());
  historyPage = result.page;
  setModalityOptions(historyFilters.elements.modality, result.modalities || []);
  const formatValue = ({ total }) => total == null ? "Sin importe" : bookingPrice.format(total);
  const withoutPrice = ({ unpriced }) => unpriced === 1 ? "1 turno sin precio fijo"
    : unpriced > 1 ? `${unpriced} turnos sin precio fijo` : "";
  const values = document.querySelector("[data-history-values]");
  values.parentElement.hidden = !result.summary;
  if (result.summary) {
    const { completed, potential } = result.summary;
    renderMetrics(values, [
      ["confirmed", "Valor de sesiones completadas", formatValue(completed), withoutPrice(completed)],
      ["pending", "Valor potencial", formatValue(potential), withoutPrice(potential)]
    ]);
  }
  renderMetrics(document.querySelector("[data-history-metrics]"), [
    ["history", "Resultados", result.total],
    ["confirmed", "Completados", result.counts.completed ?? 0],
    ["pending", "Pendientes", result.counts.pending ?? 0],
    ["blocked", "Cancelados", result.counts.cancelled ?? 0]
  ]);
  const unique = new Map(result.services.map(item => [item.id, item.name || "Servicio sin nombre guardado"]));
  services.replaceChildren(new Option("Todos", ""), ...[...unique].map(([id, name]) => new Option(name, id)));
  services.value = unique.has(selected) ? selected : "";
  if (!result.rows.length) {
    historyResults.replaceChildren(element("p", hasFilters
      ? "No encontramos turnos con esos filtros. Probá restablecerlos."
      : "Todavía no hay turnos registrados."));
    historyResults.firstChild.className = "history-empty";
    return;
  }
  const table = element("table");
  table.className = "history-table";
  const head = element("thead");
  const headingRow = element("tr");
  for (const title of ["Fecha", "Horario", "Cliente", "Servicio", "Modalidad", "Duración", "Importe acordado", "Estado", "Creado", "Último cambio"]) {
    const cell = element("th", title);
    cell.scope = "col";
    headingRow.append(cell);
  }
  head.append(headingRow);
  const body = element("tbody");
  for (const row of result.rows) {
    const tr = element("tr");
    const values = [dateFormat.format(asDate(row.day)), `${row.start_time || row.time}–${row.end_time || "No disponible"}`,
      row.record_type === "booking" ? row.client_name || "Sin nombre registrado" : "—",
      row.record_type === "block" ? "Bloqueo administrativo" : row.service_name_snapshot || "Servicio sin dato histórico",
      row.record_type === "booking" ? row.modality?.name_snapshot || "Sin especificar" : "—",
      row.duration_minutes == null ? "No disponible" : `${row.duration_minutes} min`, historyPrice(row)];
    values.forEach((value, index) => {
      const cell = element("td", value);
      if (index === 0) {
        const reference = element("small", row.start_time || row.time);
        reference.className = "history-reference-time";
        reference.setAttribute("aria-hidden", "true");
        cell.append(reference);
      }
      if (index === 2 && row.record_type === "booking") {
        cell.append(historyActionsToggle(row, tr));
      }
      tr.append(cell);
    });
    const stateCell = element("td");
    stateCell.append(stateBadge(row.status, "history-state"));
    tr.append(stateCell, element("td", historyDate(row.created_at)), element("td", historyDate(row.updated_at)));
    body.append(tr);
  }
  table.append(head, body);
  const scroll = element("div");
  scroll.className = "history-scroll";
  scroll.tabIndex = 0;
  scroll.setAttribute("aria-label", "Resultados de turnos");
  scroll.setAttribute("role", "region");
  scroll.append(table);
  const hint = element("p", "Deslizá la tabla para ver todas las columnas.");
  hint.className = "history-scroll-hint";
  historyResults.replaceChildren(hint, scroll, historyPager(result));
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
  const grid = element("section");
  grid.className = "hours-settings wide";
  const parameters = element("div");
  parameters.className = "hours-parameters";
  for (const field of fields) field.label.className = "field";
  parameters.append(...fields.map(field => field.label));
  grid.append(element("h2", "Grilla de turnos"), parameters);
  const schedule = element("section");
  schedule.className = "hours-week wide";
  const days = element("div");
  days.className = "hours-list";
  schedule.append(element("h2", "Horarios semanales"), days);
  const weekly = [...data.weekly_hours].sort((a, b) => (a.weekday + 6) % 7 - (b.weekday + 6) % 7).map(item => {
    const day = element("div");
    day.className = "hours-day";
    day.setAttribute("role", "group");
    const date = asDate(week);
    date.setUTCDate(date.getUTCDate() - date.getUTCDay() + item.weekday);
    const dayName = weekdayFormat.format(date);
    const title = element("span", dayName);
    title.id = `hours-day-${item.weekday}`;
    title.className = "hours-day-name";
    day.setAttribute("aria-labelledby", title.id);
    const closed = inputField("", `closed-${item.weekday}`, "checkbox", null);
    const state = element("span");
    closed.label.className = "hours-toggle";
    closed.label.append(state);
    closed.input.setAttribute("aria-label", `Cerrar el ${dayName}`);
    closed.input.checked = item.closed;
    const open = inputField("Abre", `open-${item.weekday}`, "time", item.open_time, { step: "300" });
    const close = inputField("Cierra", `close-${item.weekday}`, "time", item.close_time, { step: "300" });
    open.label.className = close.label.className = "field";
    const sync = () => {
      open.input.disabled = close.input.disabled = closed.input.checked;
      day.dataset.closed = String(closed.input.checked);
      state.textContent = closed.input.checked ? "Cerrado" : "Abierto";
    };
    closed.input.addEventListener("change", sync);
    sync();
    day.append(title, closed.label, open.label, close.label);
    days.append(day);
    return { weekday: item.weekday, closed: closed.input, open: open.input, close: close.input };
  });
  const save = element("button", "Guardar horarios");
  save.className = "primary wide hours-submit";
  save.type = "submit";
  settingsForm.replaceChildren(grid, schedule, save);
  settingsForm.onsubmit = event => {
    event.preventDefault();
    run(async () => {
      const response = await request("/settings", { action: "save", settings: {
        public_interval_minutes: Number(fields[0].input.value), preparation_minutes: Number(fields[1].input.value)
      }, weekly_hours: weekly.map(item => ({ weekday: item.weekday, closed: item.closed.checked,
        open_time: item.open.value, close_time: item.close.value })).sort((a, b) => a.weekday - b.weekday) });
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
    removeButton.className = "action-danger";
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
    blockDialog.close();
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
  showStatus("");
  login.elements.key.focus();
});

navigation.addEventListener("click", event => {
  const link = event.target.closest("a");
  if (!link) return;
  event.preventDefault();
  if (busy) return;
  if (link.getAttribute("aria-current") === "page") return;
  run(async () => {
    await showSection(link.hash);
    history.replaceState(null, "", link.hash);
  });
});

document.querySelector("#pacientes").addEventListener("click", event => {
  const link = event.target.closest('a[href^="#"]');
  if (!link) return;
  const item = [...navigation.querySelectorAll("a")].find(entry => entry.hash === link.hash);
  if (!item) return;
  event.preventDefault();
  item.click();
});

historyFilters.addEventListener("submit", event => {
  event.preventDefault();
  historyPage = 1;
  run(loadHistory, "Historial actualizado.");
});

statsFilters.elements.period.addEventListener("change", syncStatisticsDates);
statsFilters.addEventListener("submit", event => {
  event.preventDefault();
  run(loadStatistics, "", { quiet: true });
});
statsFilters.addEventListener("reset", event => {
  if (!login.hidden) return;
  event.preventDefault();
  if (busy) return;
  statsFilters.elements.period.value = "month";
  statsFilters.elements.from.value = statsFilters.elements.to.value = "";
  syncStatisticsDates();
  run(loadStatistics, "", { quiet: true });
});
historyFilters.addEventListener("reset", event => {
  event.preventDefault();
  if (busy) return;
  for (const field of ["from", "to", "service", "status", "client", "modality"]) historyFilters.elements[field].value = "";
  historyPage = 1;
  run(loadHistory, "Filtros limpiados.");
});

openBlock.addEventListener("click", () => {
  if (selectedDay && !blockDialog.open) blockForm.elements.day.value = selectedDay;
  openDialog(blockDialog);
});
function updateModalityFields() {
  const fields = modalityForm.elements;
  const row = modalityState.find(item => item.id === fields.id.value);
  fields.name.value = row?.name ?? "";
  fields.default_price.value = row?.default_price ?? "";
  fields.travel_minutes.value = row?.travel_minutes ?? 0;
  fields.active.checked = row ? Boolean(row.active) : true;
}

function fillModalityChoices(selected) {
  const choices = modalityState.map(item => new Option(item.name + (item.active ? "" : " · Inactiva"), item.id));
  modalityForm.elements.id.replaceChildren(...choices, new Option("Nueva modalidad", ""));
  modalityForm.elements.id.value = selected ?? choices[0]?.value ?? "";
  updateModalityFields();
  modalityRules.elements.modality_id.replaceChildren(...choices.map(option => option.cloneNode(true)));
}

function updateModalityDays() {
  modalityHours.disabled = !modalityRules.elements.custom_hours.checked;
  for (const day of modalityDays) {
    day.from.disabled = day.to.disabled = !day.open.checked;
    day.from.required = day.to.required = day.open.checked;
  }
}

function updateModalityRule() {
  const fields = modalityRules.elements;
  const rule = modalityAssignments?.assignments.find(item => item.modality_id === fields.modality_id.value);
  const row = modalityState.find(item => item.id === fields.modality_id.value);
  for (const name of ["price", "duration_minutes", "direct_cost", "space_cost"]) fields[name].value = rule?.[name] ?? "";
  fields.price.placeholder = row?.default_price == null ? "Sin definir" : bookingPrice.format(row.default_price);
  fields.commission.value = rule?.commission_bps == null ? "" : rule.commission_bps / 100;
  fields.extra_minutes.value = rule?.extra_minutes ?? 0;
  fields.active.checked = Boolean(rule?.active);
  fields.custom_hours.checked = Array.isArray(rule?.weekly_hours);
  for (const day of modalityDays) {
    const hours = rule?.weekly_hours?.find(item => item.weekday === day.weekday);
    day.open.checked = Boolean(hours);
    day.from.value = hours ? timeLabel(hours.open_minute) : "";
    day.to.value = hours ? timeLabel(hours.close_minute) : "";
  }
  updateModalityDays();
}

function loadModalityRules() {
  const selected = modalityRules.elements.service_id.value;
  const submit = modalityRules.querySelector('button[type="submit"]');
  submit.disabled = true;
  modalityAssignments = null;
  if (!selected) return;
  run(async () => {
    const service = modalityRules.elements.service_id;
    service.disabled = true;
    try {
      modalityAssignments = await request("/modalities?service=" + encodeURIComponent(selected));
      updateModalityRule();
      submit.disabled = false;
    } finally { service.disabled = false; }
  });
}

function showModalityMode(mode) {
  modalityForm.hidden = mode !== "modalities";
  modalityRules.hidden = mode !== "rules";
  for (const button of modalityModes) button.setAttribute("aria-pressed", String(button.dataset.modalityMode === mode));
}

function openModalities() {
  if (busy || modalitiesDialog.open) return;
  showModalityMode("modalities");
  const submit = modalityForm.querySelector('button[type="submit"]');
  submit.disabled = true;
  for (const button of modalityModes) button.disabled = true;
  openDialog(modalitiesDialog);
  run(async () => {
    const [{ modalities }, { services }] = await Promise.all([request("/modalities"), request("/catalog")]);
    modalityState = modalities;
    fillModalityChoices();
    modalityRules.elements.service_id.replaceChildren(...services
      .filter(service => !service.archived && service.service_type !== "gift_card")
      .map(service => new Option(service.name, service.id)));
    submit.disabled = false;
    for (const button of modalityModes) button.disabled = false;
  });
}
document.querySelector("[data-open-modalities]").addEventListener("click", openModalities);
for (const button of modalityModes) button.addEventListener("click", () => {
  if (busy || button.getAttribute("aria-pressed") === "true") return;
  const mode = button.dataset.modalityMode;
  showModalityMode(mode);
  if (mode === "rules") loadModalityRules();
});
modalityForm.elements.id.addEventListener("change", updateModalityFields);
modalityRules.elements.service_id.addEventListener("change", loadModalityRules);
modalityRules.elements.modality_id.addEventListener("change", updateModalityRule);
modalityRules.elements.custom_hours.addEventListener("change", updateModalityDays);
for (const day of modalityDays) day.open.addEventListener("change", updateModalityDays);
const optionalNumber = value => value === "" ? null : Number(value);
modalityForm.addEventListener("submit", event => {
  event.preventDefault();
  const fields = modalityForm.elements;
  const id = fields.id.value;
  const existing = modalityState.find(item => item.id === id);
  run(async () => {
    const { modality } = await request("/modalities", { action: "save_modality", ...(id ? { id } : {}),
      revision: existing?.revision ?? 0, name: fields.name.value, default_price: optionalNumber(fields.default_price.value),
      active: fields.active.checked, travel_minutes: Number(fields.travel_minutes.value) });
    modalityState = existing ? modalityState.map(item => item.id === modality.id ? modality : item) : [...modalityState, modality];
    fillModalityChoices(modality.id);
    setModalityOptions(agendaModality, modalityState);
  }, "Modalidad guardada.");
});
modalityRules.addEventListener("submit", event => {
  event.preventDefault();
  const fields = modalityRules.elements;
  if (modalityAssignments?.service.id !== fields.service_id.value) return;
  const value = name => optionalNumber(fields[name].value);
  const prior = modalityAssignments.assignments.find(item => item.modality_id === fields.modality_id.value);
  const weekly_hours = fields.custom_hours.checked ? modalityDays.filter(day => day.open.checked).map(day => ({
    weekday: day.weekday, open_minute: minutes(day.from.value), close_minute: minutes(day.to.value)
  })) : null;
  run(async () => {
    modalityAssignments = await request("/modalities", { action: "save_rule", service_id: fields.service_id.value,
      modality_id: fields.modality_id.value, revision: prior?.revision ?? 0, active: fields.active.checked,
      price: value("price"), duration_minutes: value("duration_minutes"), direct_cost: value("direct_cost"), space_cost: value("space_cost"),
      commission_bps: fields.commission.value === "" ? null : Math.round(Number(fields.commission.value) * 100),
      extra_minutes: value("extra_minutes"), weekly_hours });
    updateModalityRule();
  }, "Configuración guardada.");
});

openCatalog.addEventListener("click", () => openDialog(catalogDialog));
openClient.addEventListener("click", () => withClientUI(ui => ui.edit()));
openCampaign.addEventListener("click", () => { if (!busy) attributionView?.openCampaign(); });
openVoucher.addEventListener("click", () => withVoucherUI("issue"));
bookingForm.querySelector("[data-choose-booking-client]").addEventListener("click", () =>
  withClientUI(ui => ui.pick({ title: "Elegir ficha para el turno", apply: setBookingClient })));
bookingForm.querySelector("[data-clear-booking-client]").addEventListener("click", () => setBookingClient(null));
openBooking.addEventListener("click", () => {
  const day = weekDays.find(item => item.day === selectedDay);
  openManualBooking(selectedDay || dayFormat.format(new Date()), day?.upcoming[0]);
});
bookingDialog.addEventListener("close", () => { bookingForm.reset(); resetBookingModality(); setBookingClient(null); });
bookingForm.elements.service.addEventListener("change", loadBookingModalities);
bookingForm.elements.modality_id.addEventListener("change", updateBookingQuote);
bookingForm.elements.status.addEventListener("change", () => {
  updateManualBookingAction();
  updateBookingQuote();
});
bookingForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (bookingForm.querySelector('button[type="submit"]').disabled) return;
  const { day, time, service, status, client_name, modality_id, agreed_price } = Object.fromEntries(new FormData(bookingForm));
  const rule = bookingModalityChoices.find(item => item.modality_id === modality_id);
  if (isVoucherSelection()) {
    if (await withVoucherUI("issue", { buyer: bookingClient, buyerName: client_name.trim() })) bookingDialog.close();
    return;
  }
  runWithHours(async hours => {
    const historical = status === "completed";
    const saved = await request("", { action: historical ? "logSession" : "createBooking", day, time, service, status, client_name, ...hours,
      ...(rule ? { modality_id, modality_revision: rule.modality_revision, rule_revision: rule.revision,
        ...(agreed_price === "" ? {} : { agreed_price: Number(agreed_price) }) } : {}),
      ...(bookingClient ? { client_id: bookingClient.id } : {}) });
    if (historical) {
      for (const field of ["service", "client", "modality"]) historyFilters.elements[field].value = "";
      historyFilters.elements.from.value = historyFilters.elements.to.value = day;
      historyFilters.elements.status.value = "completed";
      historyPage = 1;
      bookingDialog.close();
      await showSection("#historial");
      history.replaceState(null, "", "#historial");
      return;
    }
    selectedDay = day;
    week = shift(day, -((asDate(day).getUTCDay() + 6) % 7));
    bookingDialog.close();
    await loadWeek(null, day);
    selectDay(day, saved.id);
  }, status === "completed" ? "Sesión registrada en Historial." : "Turno guardado.");
});
renameDialog.addEventListener("close", () => {
  renameTarget = null;
  renameForm.reset();
});
renameForm.addEventListener("submit", event => {
  event.preventDefault();
  if (!renameTarget) return;
  const { day, id } = renameTarget;
  const client_name = renameForm.elements.client_name.value;
  run(async () => {
    await request("", { action: "renameBooking", day, id, client_name });
    renameDialog.close();
    await loadWeek(null, day);
    selectDay(day, id);
  }, "Nombre actualizado.");
});
rescheduleDialog.addEventListener("close", () => {
  rescheduleTarget = null;
  rescheduleClient = undefined;
  rescheduleModes = [];
  rescheduleForm.reset();
});
reschedulePicker.addEventListener("click", () => withClientUI(ui => ui.pick({
  title: "Elegir ficha para este turno",
  unlinkAllowed: Boolean(rescheduleClient === undefined ? rescheduleTarget?.expected_client_id : rescheduleClient?.id),
  apply(client) {
    rescheduleClient = client;
    const name = client ? [client.first_name, client.last_name].filter(Boolean).join(" ") : "";
    rescheduleForm.querySelector("[data-reschedule-client]").textContent = name || "Sin ficha vinculada";
    if (name && name.length <= 80) rescheduleForm.elements.client_name.value = name;
  }
})));
rescheduleForm.elements.to_service.addEventListener("change", () => {
  if (busy || !rescheduleTarget) return;
  const fields = rescheduleForm.elements;
  rescheduleSubmit.disabled = true;
  run(async () => {
    fields.to_service.disabled = true;
    try {
      await loadRescheduleModes(fields.to_service.value || rescheduleTarget.originalService, rescheduleTarget.originalModality);
      rescheduleSubmit.disabled = false;
    } finally { fields.to_service.disabled = false; }
  });
});
rescheduleForm.addEventListener("submit", event => {
  event.preventDefault();
  if (!rescheduleTarget || rescheduleSubmit.disabled) return;
  const { to_day, to_time, to_service, to_modality, client_name, admin_note } = Object.fromEntries(new FormData(rescheduleForm));
  const { originalName, originalModality, originalService, pack: isPack, ...target } = rescheduleTarget;
  const mode = rescheduleModes.find(item => item.modality_id === to_modality);
  runWithHours(async hours => {
    await request("", { action: "rescheduleBooking", ...target, to_day, to_time, admin_note, ...hours,
      ...(!isPack ? {
        ...(client_name !== originalName ? { client_name } : {}),
        ...(to_service ? { to_service } : {}),
        ...(to_modality === "unspecified" ? { to_modality: null } : {}),
        ...(mode ? { to_modality, modality_revision: mode.modality_revision, rule_revision: mode.revision } : {}),
        ...(rescheduleClient !== undefined ? { to_client_id: rescheduleClient?.id ?? null } : {})
      } : {}) });
    selectedDay = to_day;
    week = shift(to_day, -((asDate(to_day).getUTCDay() + 6) % 7));
    rescheduleDialog.close();
    await loadWeek(null, to_day);
    selectDay(to_day, target.id);
  }, "Turno reprogramado.");
});
correctionDialog.addEventListener("close", () => {
  correctionTarget = null;
  correctionForm.reset();
});
correctionForm.addEventListener("submit", event => {
  event.preventDefault();
  if (!correctionTarget) return;
  const target = correctionTarget;
  const { to_day, to_time } = Object.fromEntries(new FormData(correctionForm));
  runWithHours(async hours => {
    await request("", { action: "correctSession", ...target, to_day, to_time, ...hours });
    const { from, to } = historyFilters.elements;
    if (from.value && to_day < from.value) from.value = to_day;
    if (to.value && to_day > to.value) to.value = to_day;
    correctionDialog.close();
    await loadHistory();
  }, "Fecha y hora corregidas.");
});
for (const dialog of [correctionDialog, blockDialog, catalogDialog, modalitiesDialog, quickCatalogDialog, bookingDialog, editCatalogDialog, renameDialog, rescheduleDialog, clientEditor, clientPicker, campaignEditor, attributionEditor, financeEditor, voucherEditor]) {
  dialog.addEventListener("click", event => {
    if (!busy && event.target.closest("[data-close-dialog]")) dialog.close();
  });
  dialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
}
blockDialog.addEventListener("close", () => {
  blockForm.reset();
  blockForm.elements.full_day.dispatchEvent(new Event("change"));
});
const createCategory = bindCatalogCategory(catalogCreateForm.elements.category, catalogCreateForm.elements.custom_category);
catalogDialog.addEventListener("close", () => {
  catalogCreateForm.reset();
  createCategory.sync();
  catalogCreateForm.elements.price_mode.dispatchEvent(new Event("change"));
});

catalogTabs.addEventListener("click", event => {
  const button = event.target.closest("button[data-kind]");
  if (!button || busy) return;
  catalogKind = button.dataset.kind;
  catalogTabs.querySelectorAll("button").forEach(tab => tab.setAttribute("aria-pressed", String(tab === button)));
  renderCatalog(currentCatalog);
});

document.querySelectorAll("[data-week]").forEach(button => button.addEventListener("click", () => {
  run(async () => {
    const old = week;
    const offset = Number(button.dataset.week);
    week = offset ? shift(week, offset * 7) : currentMonday();
    try {
      await loadWeek();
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
      category: createCategory.value(),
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
    catalogDialog.close();
    renderCatalog(result.services, result.services.find(item => item.name === String(formData.get("name")).trim().replace(/\s+/g, " "))?.id);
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
