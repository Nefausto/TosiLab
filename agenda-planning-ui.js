const kinds = {
  completed: "Sesiones completadas", new_client: "Clientes nuevos (primera visita observada)",
  recurring: "Clientes recurrentes", collected: "Ingresos cobrados", earned: "Ingresos por servicios realizados",
  result: "Resultado econ\u00f3mico", occupancy: "Ocupaci\u00f3n", conversion: "Conversi\u00f3n", vouchers: "Vouchers vendidos"
};
const cadences = { week: "Semanal", month: "Mensual", quarter: "Trimestral", year: "Anual" };
const moneyKinds = new Set(["collected", "earned", "result"]);
const rateKinds = new Set(["occupancy", "conversion"]);
const evidence = { observed: "Observado", estimated: "Estimado", incomplete: "Incompleto", unknown: "Sin datos" };
const reasons = {
  not_started: "El per\u00edodo a\u00fan no empez\u00f3.", history_retention: "Parte del per\u00edodo supera el historial conservado.",
  price_coverage: "Hay sesiones sin importe conocido.", no_recorded_movements: "No hay movimientos suficientes registrados.",
  no_historical_capacity: "No hay una capacidad hist\u00f3rica documentada para calcular ocupaci\u00f3n.",
  no_local_funnel_sessions: "No hay sesiones observadas en el embudo local.", insufficient_data: "No hay datos suficientes."
};
const currency = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" });
const number = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });
const dateShort = new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeZone: "UTC" });
const today = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeZone: "America/Argentina/Buenos_Aires" });
const date = value => value ? dateShort.format(new Date(value + "T00:00:00Z")) : "Sin fecha";
const numeric = value => value == null ? "Sin datos" : number.format(value);
const percent = value => value == null ? "Sin datos" : numeric(value) + " %";
const money = cents => cents == null ? "Sin datos" : currency.format(cents / 100);
const hours = value => value == null ? "Sin datos" : numeric(value) + " h";
const valueFor = (kind, value) => moneyKinds.has(kind) ? money(value) : rateKinds.has(kind)
  ? percent(value === null ? null : value / 100) : numeric(value);

export function mountPlanning({ panel, request, run, element, openDialog, confirmAction }) {
  const content = panel.querySelector("[data-planning-content]");
  const status = panel.querySelector("[data-planning-status]");
  const dialog = document.querySelector("#planning-goal");
  const form = dialog.querySelector("form");
  const fields = form.elements;
  let editor, currentQuery, cursor, baseline, generation = 0, loaded = false;
  const goals = element("div"), list = element("ul"), simulator = element("details");
  goals.className = "statistics-section";
  list.className = "planning-goals";
  simulator.className = "statistics-section planning-simulator";
  const heading = element("h2", "Metas");
  const blank = element("p", "Todav\u00eda no hay metas en el per\u00edodo.");
  const addGoal = button("Nueva meta", () => editGoal(), "primary");
  const retry = button("Actualizar", control => run(() => load(currentQuery), "", { control, quiet: true }));
  const more = button("Ver m\u00e1s metas", control => run(() => load(currentQuery, cursor), "", { control, quiet: true }));
  const top = element("div");
  top.className = "client-profile-actions";
  top.append(addGoal, retry);
  goals.append(heading, top, blank, list, more);
  content.append(goals, simulator);
  more.hidden = true;
  content.hidden = true;

  function button(label, handler, className = "") {
    const control = element("button", label);
    control.type = "button";
    control.className = className;
    control.addEventListener("click", () => handler(control));
    return control;
  }
  function options(control, values) {
    Object.entries(values).forEach(([id, label]) => {
      const option = element("option", label);
      option.value = id;
      control.append(option);
    });
  }
  function table(name, columns, rows) {
    const region = element("div");
    region.className = "statistics-table";
    region.setAttribute("role", "region");
    region.setAttribute("aria-label", name);
    region.tabIndex = 0;
    const output = element("table"), head = output.createTHead().insertRow(), body = output.createTBody();
    output.createCaption().textContent = name;
    columns.forEach(label => { const item = element("th", label); item.scope = "col"; head.append(item); });
    for (const [label, ...values] of rows) {
      const row = body.insertRow();
      const item = element("th", label);
      item.scope = "row";
      row.append(item);
      for (const value of values) row.append(element("td", value));
    }
    region.append(output);
    return region;
  }

  options(fields.kind, kinds);
  options(fields.cadence, cadences);
  function targetProperties() {
    const kind = fields.kind.value;
    fields.target.min = moneyKinds.has(kind) || rateKinds.has(kind) ? ".01" : "1";
    fields.target.max = moneyKinds.has(kind) ? "999999999.99" : rateKinds.has(kind) ? "100" : "1000000";
    fields.target.step = moneyKinds.has(kind) || rateKinds.has(kind) ? ".01" : "1";
    dialog.querySelector("[data-planning-target-label]").textContent =
      moneyKinds.has(kind) ? "Objetivo (ARS)" : rateKinds.has(kind) ? "Objetivo (%)" : "Objetivo";
  }
  fields.kind.addEventListener("change", targetProperties);
  function editGoal(goal = null) {
    editor = goal;
    form.reset();
    dialog.querySelector("h2").textContent = goal ? "Editar meta" : "Nueva meta";
    for (const name of ["kind", "cadence", "day"]) fields[name].disabled = Boolean(goal);
    fields.kind.value = goal?.kind ?? "completed";
    fields.cadence.value = goal?.cadence ?? "month";
    fields.day.value = goal?.starts_on ?? today.format(new Date());
    targetProperties();
    fields.target.value = goal ? String(goal.target / (moneyKinds.has(goal.kind) || rateKinds.has(goal.kind) ? 100 : 1)) : "";
    openDialog(dialog);
  }
  form.addEventListener("submit", event => {
    event.preventDefault();
    const kind = fields.kind.value;
    const target = Math.round(fields.target.valueAsNumber * (moneyKinds.has(kind) || rateKinds.has(kind) ? 100 : 1));
    void run(async () => {
      const feedback = dialog.querySelector("[data-dialog-status]");
      feedback.textContent = "";
      try {
        await request("/planning", { action: "save_goal", kind, cadence: fields.cadence.value,
          day: fields.day.value, target, revision: editor?.revision ?? 0 });
      } catch (error) {
        feedback.textContent = error.status === 409 ? "Ya existe una meta para ese per\u00edodo o cambi\u00f3 desde que la abriste."
          : "No se pudo guardar. Revis\u00e1 los datos y volv\u00e9 a intentar.";
        throw error;
      }
      await load(currentQuery);
      dialog.close();
      addGoal.focus();
    }, "Meta guardada.");
  });
  dialog.addEventListener("close", () => { if (!dialog.open) { form.reset(); editor = null; } });

  function addTrend(holder, rows, kind) {
    const points = rows.map((row, index) => [index, row.achieved_percent]).filter(([, value]) => Number.isFinite(value));
    if (points.length < 2) return;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 320 96");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Avance acumulado de " + kinds[kind] + ". Valores en la tabla siguiente.");
    const low = Math.min(0, ...points.map(([, value]) => value));
    const high = Math.max(100, ...points.map(([, value]) => value));
    const y = value => 88 - (value - low) / (high - low) * 80;
    const guide = document.createElementNS(svg.namespaceURI, "line");
    for (const [key, value] of Object.entries({ x1: 8, x2: 312, y1: y(100), y2: y(100) })) guide.setAttribute(key, value);
    const trend = document.createElementNS(svg.namespaceURI, "polyline");
    trend.setAttribute("points", points.map(([index, value]) => (8 + index * 304 / (rows.length - 1)) + "," + y(value)).join(" "));
    svg.append(guide, trend);
    const figure = element("figure");
    figure.className = "statistics-chart planning-trend";
    figure.append(element("figcaption", "Avance acumulado"), svg);
    holder.prepend(figure);
  }

  function goalRow(goal) {
    const item = element("li"), progress = goal.progress;
    item.append(element("h3", kinds[goal.kind]), element("p", cadences[goal.cadence] + " \u00b7 " +
      date(goal.starts_on) + " al " + date(goal.ends_on)));
    const grid = element("dl");
    grid.className = "statistics-grid";
    const coverage = progress.coverage?.eligible > 0 ? " \u00b7 " + progress.coverage.known + " / " + progress.coverage.eligible : "";
    for (const [label, value] of [
      ["Objetivo", valueFor(goal.kind, goal.target)], ["Resultado actual", valueFor(goal.kind, progress.value)],
      ["Avance", percent(progress.achieved_percent)], ["Faltante", valueFor(goal.kind, progress.remaining)],
      ["D\u00edas restantes", numeric(progress.days_left)],
      ["Ritmo diario necesario", rateKinds.has(goal.kind) ? "No aplica a tasas" :
        progress.pace == null ? "Sin datos" : valueFor(goal.kind, progress.pace) + " / d\u00eda"]
    ]) {
      const cell = element("div");
      cell.className = "statistics-metric";
      cell.append(element("dt", label), element("dd", value));
      grid.append(cell);
    }
    if (progress.achieved_percent != null) {
      const bar = element("progress");
      bar.max = 100;
      bar.value = Math.max(0, Math.min(100, progress.achieved_percent));
      bar.setAttribute("aria-label", "Avance de " + kinds[goal.kind]);
      item.append(bar);
    }
    item.append(grid, element("p", evidence[progress.quality] + coverage +
      (reasons[progress.reason] ? " \u00b7 " + reasons[progress.reason] : "")));
    const actions = element("div");
    actions.className = "client-profile-actions";
    actions.append(button("Editar meta", () => editGoal(goal)));
    const timeline = element("div");
    timeline.hidden = true;
    let expanded = false;
    const show = button("Ver evoluci\u00f3n", control => {
      if (expanded) {
        timeline.hidden = !timeline.hidden;
        control.textContent = timeline.hidden ? "Ver evoluci\u00f3n" : "Ocultar evoluci\u00f3n";
        control.setAttribute("aria-expanded", String(!timeline.hidden));
        return;
      }
      void run(async () => {
        const response = await request("/planning?goal=" + encodeURIComponent(goal.id));
        const rows = response.goal.evolution;
        timeline.replaceChildren(rows.length ? table("Evoluci\u00f3n acumulada", ["Al cierre", "Valor", "Avance", "Cobertura"],
          rows.map(row => [date(row.day), valueFor(goal.kind, row.value), percent(row.achieved_percent), evidence[row.quality]])) :
          element("p", "No hay cortes de progreso para esta meta."));
        addTrend(timeline, rows, goal.kind);
        timeline.hidden = false;
        expanded = true;
        control.textContent = "Ocultar evoluci\u00f3n";
        control.setAttribute("aria-expanded", "true");
      }, "", { control, quiet: true });
    });
    show.setAttribute("aria-expanded", "false");
    actions.append(show);
    item.append(actions, timeline);
    return item;
  }

  const simulationForm = element("form");
  simulationForm.className = "catalog-editor planning-scenario-form";
  const mixRows = element("div"), simulationResult = element("div"), inputsByName = {};
  mixRows.className = "wide planning-mix";
  function input(container, label, name, min, max, step, value = "") {
    const wrapper = element("label", label);
    const control = element("input");
    control.type = "number";
    control.name = name;
    control.min = min;
    control.max = max;
    control.step = step;
    control.value = value;
    control.required = true;
    wrapper.append(control);
    container.append(wrapper);
    return control;
  }
  const monthlyInputs = [["sessions_week", "Sesiones por semana", 200, 1],
    ["rent_minor", "Alquiler mensual (ARS)", 999999999.99, .01], ["fixed_minor", "Otros gastos fijos mensuales (ARS)", 999999999.99, .01],
    ["ads_minor", "Publicidad mensual (ARS)", 999999999.99, .01]];
  for (const [key, name, limit, step] of monthlyInputs) inputsByName[key] = input(simulationForm, name, key, 0, limit, step);
  const addMix = button("Agregar tipo de sesi\u00f3n", () => {
    const row = appendMix();
    row.querySelector("input").focus();
  });
  function relabelMix() {
    for (const [i, row] of [...mixRows.children].entries()) {
      row.querySelector("legend").textContent = "Tipo de sesi\u00f3n " + (i + 1);
      const remove = row.querySelector("button");
      remove.hidden = mixRows.children.length === 1;
      remove.setAttribute("aria-label", "Quitar tipo de sesi\u00f3n " + (i + 1));
    }
    addMix.disabled = mixRows.children.length >= 8;
  }
  function appendMix(values = {}) {
    const row = element("fieldset");
    row.append(element("legend"));
    input(row, "Precio por sesi\u00f3n (ARS)", "price_minor", 0, 999999999.99, .01, values.price_minor == null ? "" : values.price_minor / 100);
    input(row, "Costo variable (ARS)", "variable_minor", 0, 999999999.99, .01, values.variable_minor == null ? "" : values.variable_minor / 100);
    input(row, "Comisi\u00f3n (%)", "commission_bps", 0, 100, .01, values.commission_bps == null ? "" : values.commission_bps / 100);
    input(row, "Duraci\u00f3n (min)", "minutes", 1, 720, 1, values.minutes ?? "");
    input(row, "Peso en la mezcla", "weight", 1, 10000, 1, values.weight ?? 1);
    row.append(button("Quitar tipo", () => {
      row.remove();
      relabelMix();
      addMix.focus();
    }));
    mixRows.append(row);
    relabelMix();
    return row;
  }
  function populate(value) {
    for (const [key] of monthlyInputs) inputsByName[key].value =
      value ? value[key] / (key.endsWith("_minor") ? 100 : 1) : "";
    mixRows.replaceChildren();
    for (const entry of value?.mix ?? [{}]) appendMix(entry);
  }
  function scenario() {
    const fromInput = input => Math.round(input.valueAsNumber * (input.name.endsWith("_minor") || input.name.endsWith("_bps") ? 100 : 1));
    return { ...Object.fromEntries(Object.entries(inputsByName).map(([key, input]) => [key, fromInput(input)])),
      mix: [...mixRows.children].map(row => Object.fromEntries([...row.querySelectorAll("input")].map(input => [input.name, fromInput(input)]))) };
  }
  function renderSimulation({ model, reference, difference, projection }) {
    const rows = [["Facturaci\u00f3n mensual", "billing_minor", money], ["Gastos mensuales", "costs_minor", money],
      ["Fijos y publicidad", "fixed_minor", money], ["Variables por volumen", "variable_minor", money],
      ["Comisiones por volumen", "commission_minor", money], ["Precio medio por sesi\u00f3n", "price_per_session_minor", money],
      ["Resultado mensual", "result_minor", money], ["Margen medio por sesi\u00f3n", "contribution_minor", money],
      ["Sesiones mensuales para cubrir costos", "break_even_sessions", numeric], ["Horas de sesi\u00f3n para cubrir costos", "break_even_hours", hours],
      ["Horas de sesi\u00f3n al mes", "hours_month", hours]];
    const value = (entry, key, format) => key === "break_even_sessions" && entry?.break_even_status === "not_reachable"
      ? "No alcanzable" : format(entry?.[key] ?? null);
    simulationResult.replaceChildren(table("Escenario hipot\u00e9tico", ["Indicador", "Simulaci\u00f3n", "Referencia guardada", "Diferencia"],
      rows.map(([label, key, format]) => [label, value(model, key, format), value(reference, key, format), format(difference?.[key] ?? null)])),
      element("p", projection.sessions_month === null ? "No hay muestra suficiente para una proyecci\u00f3n hist\u00f3rica." :
        "Proyecci\u00f3n orientativa: " + numeric(projection.sessions_week) + " sesiones por semana y " + numeric(projection.sessions_month) +
        " por mes, seg\u00fan las cuatro semanas completas anteriores."),
      table("Muestra de la proyecci\u00f3n", ["Semana", "Sesiones observadas"], projection.weeks.map(row =>
        [date(row.from) + " al " + date(row.to), numeric(row.completed)])));
  }
  const simulate = element("button", "Calcular escenario");
  simulate.type = "submit";
  simulate.className = "primary";
  const save = button("Guardar como referencia", async control => {
    if (!simulationForm.reportValidity()) return;
    const values = scenario();
    if (baseline && !await confirmAction("Reemplazar escenario de referencia",
      "Solo se actualizar\u00e1 la referencia de planificaci\u00f3n. No se cambian precios, turnos ni movimientos.", "Guardar referencia")) return;
    await run(async () => {
      const saved = await request("/planning", { action: "save_baseline", inputs: values, revision: baseline?.revision ?? 0 });
      baseline = saved.baseline;
      renderSimulation(await request("/planning", { action: "simulate", inputs: values }));
    }, "Referencia guardada.", { control });
  });
  const loadReference = button("Cargar referencia", () => {
    if (baseline) {
      populate(baseline.inputs);
      simulationResult.replaceChildren();
    }
  });
  const controls = element("div");
  controls.className = "wide client-profile-actions";
  controls.append(addMix, loadReference, simulate, save);
  simulationForm.append(mixRows, controls);
  simulationForm.addEventListener("submit", event => {
    event.preventDefault();
    const values = scenario();
    void run(async () => renderSimulation(await request("/planning", { action: "simulate", inputs: values })), "", { quiet: true, control: simulate });
  });
  simulator.append(element("summary", "Simulador comercial"), element("p", "Estimaciones en ARS. Ning\u00fan escenario cambia la agenda, los precios ni la caja."),
    simulationForm, simulationResult);
  populate();
  loadReference.disabled = true;

  async function load(query, after = null) {
    if (!query) return;
    const operation = ++generation;
    currentQuery = query;
    const params = new URLSearchParams(query);
    if (after) params.set("after", after);
    status.textContent = "Cargando objetivos\u2026";
    try {
      const data = await request("/planning?" + params);
      if (operation !== generation) return;
      baseline = data.baseline;
      if (!loaded && baseline) populate(baseline.inputs);
      loadReference.disabled = !baseline;
      loaded = true;
      content.hidden = false;
      if (!after) list.replaceChildren();
      list.append(...data.goals.map(goalRow));
      blank.hidden = list.children.length > 0;
      cursor = data.after;
      more.hidden = !cursor;
      status.textContent = "";
    } catch (error) {
      if (operation !== generation) return;
      if (error.status === 401) throw error;
      content.hidden = false;
      if (!after) { list.replaceChildren(); blank.hidden = true; more.hidden = true; }
      status.textContent = "No se pudieron cargar las metas. Prob\u00e1 actualizar.";
    }
  }
  return { load, clear() {
    generation++;
    editor = currentQuery = cursor = baseline = null;
    loaded = false;
    populate();
    simulator.open = false;
    loadReference.disabled = true;
    simulationResult.replaceChildren();
    list.replaceChildren();
    status.textContent = "";
    content.hidden = true;
  } };
}
