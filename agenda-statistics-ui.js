import { financeReportView } from "./agenda-finance-report-ui.js?v=3";

const number = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
const pesos = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });
const date = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeZone: "UTC" });
const month = new Intl.DateTimeFormat("es-AR", { month: "short", year: "numeric", timeZone: "UTC" });
const timestamp = new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" });
const labels = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const present = (value, format = n => number.format(n)) => value == null ? "Sin datos" : format(value);
const money = value => present(value, n => pesos.format(n));
const percent = value => present(value, n => number.format(n) + " %");
function duration(value) {
  return present(value, n => {
    const mins = Math.round(n);
    return mins < 60 ? mins + " min" : Math.floor(mins / 60) + " h " + (mins % 60) + " min";
  });
}
const displayDate = day => day ? date.format(new Date(day + "T00:00:00Z")) : "Sin datos";
const range = range => range.from ? displayDate(range.from) + " al " + displayDate(range.to) : "Sin fechas registradas";
const coverage = metric => metric.eligible ? metric.count + " de " + metric.eligible + " con datos" : "";

function node(tag, text, className) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (className) el.className = className;
  return el;
}

function metricGrid(entries, primary = false) {
  const grid = node("dl", "", primary ? "panel-metrics statistics-kpi" : "statistics-grid");
  for (const [label, value, definition, note] of entries) {
    const item = node("div", "", primary ? "week-metric" : "statistics-metric");
    const term = node("dt", label);
    const help = node("details", "", "statistics-help");
    const button = node("summary", "?");
    button.setAttribute("aria-label", "Cómo se calcula: " + label);
    button.title = definition;
    help.append(button, node("p", definition));
    term.append(help);
    item.append(term, node("dd", value));
    if (note) item.append(node("dd", note, "statistics-note"));
    grid.append(item);
  }
  return grid;
}

function table(headings, rows, caption) {
  const wrapper = node("div", "", "statistics-table");
  wrapper.tabIndex = 0;
  wrapper.setAttribute("role", "region");
  wrapper.setAttribute("aria-label", caption);
  const table = node("table");
  table.append(node("caption", caption));
  const tr = table.createTHead().insertRow();
  for (const name of headings) {
    const th = node("th", name); th.scope = "col"; tr.append(th);
  }
  const body = table.createTBody();
  for (const [label, ...cells] of rows) {
    const row = body.insertRow();
    const th = node("th", label); th.scope = "row"; row.append(th);
    for (const value of cells) row.insertCell().textContent = value;
  }
  wrapper.append(table);
  return wrapper;
}

function svgNode(tag, attrs, text) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  if (text) el.textContent = text;
  return el;
}

function chart(title, points, format = number.format, showCoverage = false) {
  const figure = node("figure", "", "statistics-chart");
  figure.append(node("figcaption", title));
  if (!points.length) {
    figure.append(node("p", "No hay datos para graficar."));
    return figure;
  }
  const svg = svgNode("svg", { viewBox: "0 0 320 154", role: "img", "aria-label": title + ". Valores exactos en la tabla siguiente." });
  const max = Math.max(1, ...points.map(([, value]) => value || 0));
  for (const fraction of [0, .5, 1]) {
    const y = 124 - 108 * fraction;
    svg.append(svgNode("line", { x1: 48, x2: 314, y1: y, y2: y }),
      svgNode("text", { x: 43, y: y + 3, "text-anchor": "end" }, new Intl.NumberFormat("es-AR", { notation: "compact", maximumFractionDigits: 1 }).format(max * fraction)));
  }
  const column = 266 / points.length;
  points.forEach(([label, value], index) => {
    const x = 48 + column * index;
    if (value > 0) {
      const h = 108 * value / max;
      svg.append(svgNode("rect", { x: x + column * .15, y: 124 - h, width: column * .7, height: h }));
    }
    if (index % Math.ceil(points.length / 7) === 0) {
      const short = label.includes("–") ? label.split(" ")[0] : label.slice(0, 3);
      svg.append(svgNode("text", { x: x + column / 2, y: 141, "text-anchor": "middle" }, short));
    }
  });
  const exact = node("details");
  exact.append(node("summary", "Ver datos del gráfico"),
    table(showCoverage ? ["Período", "Valor", "Con precio"] : ["Período o franja", "Valor"],
      points.map(([label, value, coverage]) => showCoverage ? [label, present(value, format), coverage] : [label, present(value, format)]), title));
  figure.append(svg, exact);
  return figure;
}

function group(title, ...elements) {
  const section = node("section", "", "statistics-section");
  section.append(node("h2", title), ...elements);
  return section;
}

function signed(value, suffix) {
  return value == null ? "Sin comparación" : (value > 0 ? "+" : "") + number.format(value) + suffix;
}

function clientsGroup(clients) {
  const retention = clients.retention;
  const view = group("Clientes", node("p", "Solo se mide actividad asociada explícitamente a una ficha. El historial retenido y los turnos sin ficha limitan la comparación."),
    metricGrid([
      ["Fichas nuevas", present(clients.registrations), "Altas en el período, incluidas las fichas archivadas, sin contar fichas absorbidas por una fusión."],
      ["Clientes únicos atendidos", present(clients.attended), "Fichas distintas con al menos una sesión completada no futura en el período."],
      ["Clientes recurrentes observados", present(clients.recurring), "Clientes atendidos con dos sesiones completadas en el período o con otra sesión anterior conservada."],
      ["Primera visita observada", present(clients.firstVisits), "Fichas cuya primera sesión completada conservada cae dentro del período."],
      ["Primera vuelta observada", present(clients.firstReturns), "Fichas cuya segunda sesión completada conservada cae dentro del período."],
      ["Próximas visitas vinculadas", present(clients.upcoming.visits), "Turnos futuros pendientes o confirmados con ficha en el período.", clients.upcoming.clients + " fichas"],
      ["Sesiones por cliente", present(clients.sessionsPerClient), "Sesiones completadas vinculadas divididas por las fichas distintas atendidas."],
      ["Tiempo medio entre sesiones", present(clients.returnDays.value, n => number.format(n) + " días"), "Promedio de días entre sesiones consecutivas de la misma ficha dentro del período.",
        clients.returnDays.count + " intervalos registrados"],
      ["Mediana entre sesiones", present(clients.returnDays.median, n => number.format(n) + " días"), "Valor central de esos intervalos."],
      ["Retención observada", percent(retention?.value), "Clientes atendidos en el período anterior equivalente que volvieron en los mismos días transcurridos del período actual.",
        retention ? retention.returned + " de " + retention.count + " · " + range(retention) : "Sin período comparable dentro de la retención"],
      ["Valor histórico vinculado", money(clients.historicalValue.value), "Suma de los precios conocidos de sesiones completadas vinculadas. No representa cobros.", coverage(clients.historicalValue)],
      ["Valor histórico por cliente", money(clients.averageKnownValue.value), "Importe histórico conocido dividido por clientes con alguna sesión a precio conocido. No representa cobros.",
        clients.averageKnownValue.count + " de " + clients.attended + " fichas atendidas"],
      ["Sesiones con ficha", percent(clients.linkCoverage.value), "Sesiones completadas no futuras con ficha vinculada divididas por todas las completadas no futuras.",
        clients.linked + " de " + clients.completed]
    ]));
  const inactivity = clients.inactivity;
  if (inactivity) view.append(table(["Días desde la última visita observada", "Clientes"],
    [[30, inactivity.since_30], [60, inactivity.since_60], [90, inactivity.since_90]]
      .map(([threshold, count]) => [threshold + " días o más", present(count)]),
    "Sin nueva visita registrada al " + displayDate(inactivity.through) +
    " · " + inactivity.eligible + " fichas con al menos una visita observada. Los tramos son acumulativos."));
  if (clients.services.length) view.append(table(["Servicio", "Sesiones con ficha", "% de sesiones con servicio identificado"],
    clients.services.map(service => [service.name, present(service.sessions), percent(100 * service.sessions / clients.serviceKnown)]),
    (clients.serviceCount > clients.services.length ? "20 servicios principales · " : "") + "Servicios utilizados por clientes vinculados"));
  return view;
}

function acquisitionGroup(data) {
  const view = group("Captación");
  if (data.origins.length) view.append(table(["Canal de descubrimiento", "Fichas nuevas", "Atendidos", "Recurrentes observados"],
    data.origins.map(row => [row.name, present(row.registrations), present(row.attended), present(row.recurring)]), "Origen de clientes"));
  const columns = ["Origen registrado", "Reservas", "Completadas", "Con precio", "Valor histórico"];
  const cells = row => [row.name, present(row.reservations), present(row.completed), present(row.priced), money(row.value)];
  if (data.booking.length) view.append(table(columns, data.booking.map(cells), "Canales de reserva"));
  if (data.campaigns.length) view.append(table(columns, data.campaigns.map(cells),
    data.campaignRows > data.campaigns.length ? "30 principales campañas y grupos" : "Campañas registradas en reservas"));
  if (!data.origins.length && !data.booking.length) view.append(node("p", "No hay datos de captación en este período."));
  return view;
}

function funnelGroup(report) {
  const view = group("Embudo de reservas (local)");
  if (report == null) {
    view.append(node("p", "No se pudo cargar el embudo. Las demás estadísticas siguen disponibles."));
    return view;
  }
  if (!report.sessions) {
    view.append(node("p", "No hay sesiones observadas en el período."));
    return view;
  }
  const stageLabels = { visit: "Visita", service_view: "Servicio a la vista", book_click: "Clic para reservar",
    booking_open: "Turnera abierta", service_select: "Servicio elegido", date_select: "Fecha elegida",
    slot_select: "Horario elegido", request_start: "Solicitud iniciada", hold_created: "Solicitud creada",
    whatsapp_click: "Clic para continuar a WhatsApp", confirmed: "Reserva confirmada", completed: "Sesión completada" };
  const sourceLabels = { links: "Enlaces", massage: "Masajes" };
  view.append(node("p", report.sessions + " sesiones de navegación observadas. No equivale a personas únicas. El clic de WhatsApp no demuestra una conversación ni una venta."),
    table(["Paso", "Sesiones", "Desde el paso anterior", "No llegaron a este paso"],
      report.steps.map(row => [stageLabels[row.kind], present(row.reached),
        row.conversion === null ? "—" : percent(row.conversion * 100), row.notObserved === null ? "—" : present(row.notObserved)]),
      "Conversión por sesión de navegación"),
    table(["Señal técnica", "Sesiones donde se observó"], Object.entries(report.totals)
      .filter(([kind]) => !["hold_created", "confirmed", "completed"].includes(kind))
      .map(([kind, total]) => [stageLabels[kind], present(total)]), "Señales de navegación sin requisito de secuencia"));
  const metrics = row => [row.visits, row.created, row.confirmed, row.completed].map(value => present(value));
  const columns = ["Sesiones", "Con solicitud", "Con confirmación", "Con sesión completada"];
  view.append(table(["Entrada", ...columns], report.entry.map(row => [sourceLabels[row.entry], ...metrics(row)]), "Página inicial"),
    table(["Campaña", "Canal registrado", ...columns], report.campaigns.map(row =>
      [row.campaign ?? "Sin campaña registrada", row.channel ?? "Sin canal registrado", ...metrics(row)]), "Campañas reconocidas"),
    table(["Fecha de entrada", ...columns], report.days.map(row => [displayDate(row.day), ...metrics(row)]), "Evolución diaria por fecha de entrada"));
  return view;
}

function followupsGroup(report) {
  const { scheduled, resolved } = report;
  return group("Fidelizaci\u00f3n",
    metricGrid([
      ["Tareas previstas", present(scheduled.total), "Tareas con fecha prevista vigente dentro del per\u00edodo seleccionado."],
      ["Pendientes o postergadas", present(scheduled.pending + scheduled.postponed), "Tareas previstas a\u00fan abiertas."],
      ["Vencidas sin resolver", present(scheduled.overdue), "Tareas abiertas del per\u00edodo con fecha prevista anterior a hoy."],
      ["Tareas completadas", present(resolved.completed), "Tareas completadas seg\u00fan su fecha de resoluci\u00f3n, aunque la fecha prevista fuera otra."],
      ["Tareas canceladas", present(resolved.cancelled), "Tareas canceladas seg\u00fan su fecha de resoluci\u00f3n."]
    ]),
    node("p", "El seguimiento se registra manualmente. Una tarea completada no confirma que se haya enviado un mensaje."));
}

export function renderStatistics(view, data) {
  const { counts, quality, comparison, money: amounts } = data;
  const rangeLine = node("p", "Período: " + range(data.range) + " · Actualizado: " + timestamp.format(data.generatedAt), "statistics-range");
  const primary = metricGrid([
    ["Valor de sesiones realizadas", money(amounts.completed.value), "Suma de precios históricos conocidos de sesiones completadas. No representa dinero cobrado.", coverage(amounts.completed)],
    ["Valor de reservas futuras", money(amounts.projected.value), "Precio histórico conocido de reservas futuras confirmadas o pendientes activas. No es un cobro garantizado.", data.futureActive ? coverage(amounts.projected) + " · " + data.futureActive + " reservas" : ""],
    ["Horas de sesión registradas", duration(data.worked.value), "Suma de duraciones históricas conocidas de las sesiones completadas.", coverage(data.worked)],
    ["Tasa de realización", percent(data.realization.value), "Completadas / (completadas + canceladas + ausencias). Solo horarios no futuros.", data.realization.count ? "Sobre " + data.realization.count + " turnos resueltos" : ""]
  ], true);
  const economy = group("Valor histórico",
    node("p", "Importes nominales en ARS, sin ajuste por inflación. No representan cobros, pérdidas ni ganancias."),
    metricGrid([
      ["Reservas confirmadas", money(amounts.confirmed.value), "Suma de precios históricos conocidos de reservas con estado confirmado.", coverage(amounts.confirmed)],
      ["Reservas pendientes", money(amounts.pending.value), "Suma de precios con estado pendiente mientras la retención no haya vencido.", coverage(amounts.pending)],
      ["Confirmadas futuras", money(amounts.futureConfirmed.value), "Parte del valor futuro que corresponde a confirmadas.", coverage(amounts.futureConfirmed)],
      ["Pendientes futuras", money(amounts.futurePending.value), "Parte del valor futuro que corresponde a pendientes activas.", coverage(amounts.futurePending)],
      ["Reservas no realizadas", money(amounts.unrealized.value), "Valor histórico conocido de cancelaciones y ausencias, incluidas las cancelaciones anticipadas.", coverage(amounts.unrealized)],
      ["Ticket promedio histórico", money(data.ticket.value), "Valor realizado dividido por las sesiones completadas que tienen precio histórico conocido.", coverage(data.ticket)],
      ["Valor registrado por hora", money(data.valuePerHour.value), "Suma de precios por hora de sesión, solo entre completadas que tienen a la vez precio y duración conocidos.", coverage(data.valuePerHour)],
      ["Mayor valor por servicio", data.highestValue?.name ?? "Sin datos", "Servicio con mayor valor histórico acumulado en sesiones completadas.", data.highestValue ? money(data.highestValue.value) + " · " + data.highestValue.priced + " de " + data.highestValue.sessions + " con precio" : ""]
    ]));
  const activity = group("Turnos y asistencia", metricGrid([
    ["Reservas registradas", present(data.reservations), "Registros únicos analizados cuya fecha de turno cae en el período, sin bloqueos ni retenciones vencidas."],
    ...[["Sesiones completadas", "completed"], ["Cancelaciones", "cancelled"], ["Ausencias", "no_show"]]
      .map(([label, key]) => [label, present(counts[key]), "Cantidad de turnos en este estado para el período seleccionado. Incluye cancelaciones anticipadas."]),
    ["Duración media", duration(data.averageDuration.value), "Promedio de duración de sesiones completadas con duración registrada.", coverage(data.averageDuration)],
    ...[["Tasa de cancelación", data.cancellation, "Canceladas"], ["Tasa de ausencias", data.absence, "Ausencias"]]
      .map(([label, item, numerator]) => [label, percent(item.value), numerator + " / (completadas + canceladas + ausencias). Solo horarios no futuros.", item.count ? "Sobre " + item.count + " turnos resueltos" : ""]),
    ["Asistencia estricta", percent(data.attendance.value), "Completadas / (completadas + ausencias). Excluye cancelaciones y horarios futuros.", data.attendance.count ? "Sobre " + data.attendance.count + " turnos" : ""],
    ["Servicio más solicitado", data.mostRequested?.name ?? "Sin datos", "Mayor cantidad de reservas identificadas por servicio, incluida una opción ya retirada.", data.mostRequested ? data.mostRequested.requests + " reservas · " + data.serviceKnown + " con servicio identificado" : ""],
    ["Anticipación promedio", duration(data.lead.mean), "Tiempo entre la creación válida y el inicio registrado, con inicio igual o posterior a la creación.", data.reservations ? data.lead.count + " de " + data.reservations + " con ambos datos válidos" : ""],
    ["Anticipación mediana", duration(data.lead.median), "Valor central de las anticipaciones válidas; si hay dos valores centrales, su promedio.", data.reservations ? data.lead.count + " de " + data.reservations + " con ambos datos válidos" : ""]
  ]));
  const graphs = node("div", "", "statistics-graphs");
  const periods = data.monthly.map(entry => month.format(new Date(entry.period + "-01T00:00:00Z")));
  graphs.append(chart("Sesiones completadas por mes", data.monthly.map((entry, i) => [periods[i], entry.sessions])),
    chart("Valor realizado por mes", data.monthly.map((entry, i) => [periods[i], entry.value, entry.priced + " de " + entry.sessions]), pesos.format, true),
    chart("Reservas por día de la semana", data.reservations ? data.weekdays.map((count, i) => [labels[i], count]) : []),
    chart("Reservas por franja horaria", data.reservations ? data.hours.map(({ label, count }) => [label + " h", count]) : []));
  const trends = group("Demanda y evolución", graphs);
  if (data.monthCount > data.monthly.length) trends.insertBefore(node("p", "La evolución muestra los últimos 24 meses con sesiones. Los totales incluyen todo el período seleccionado."), graphs);
  if (data.services.length) {
    trends.append(table(["Servicio", "Reservas", "Sesiones", "Con precio", "Valor"], data.services.map(service =>
      [service.name, present(service.requests), present(service.sessions), present(service.priced), money(service.value)]),
    data.serviceCount > data.services.length ? "20 servicios más solicitados de " + data.serviceCount : "Reservas por servicio"));
  }
  const previous = group("Comparación", node("p", comparison
    ? "Período anterior: " + range(comparison) + ". Se comparan los mismos días transcurridos; no se comparan proyecciones futuras."
    : "No hay un período anterior equivalente dentro de la ventana de retención."));
  if (comparison) {
    previous.append(table(["Indicador", "Actual comparable", "Anterior", "Variación", "Variación %"],
      [["Valor realizado", "completed", money, " ARS"], ["Minutos de sesión", "worked", duration, " min"], ["Realización", "realization", percent, " pp"]]
        .map(([label, key, format, unit]) => {
          const entry = comparison.metrics[key];
          return [label, format(entry.current), format(entry.previous), signed(entry.delta, unit), signed(entry.percent, " %")];
        }), "Indicadores comparables"));
  }
  const qualityView = group("Calidad de los datos", metricGrid([
    ["Registros analizados", present(data.reservations), "Turnos válidos luego de exclusiones y deduplicación."],
    ["Primer registro válido", displayDate(quality.first), "Fecha del turno válido más antiguo dentro del período."],
    ["Último registro válido", displayDate(quality.last), "Fecha del turno válido más reciente dentro del período."],
    ["Precio histórico conocido", percent(quality.price.value), "Precio fijo válido o gratuito explícito. No incluye «Desde», «A consultar» ni modalidad desconocida.", quality.priceKnown + " de " + data.reservations],
    ["Duración conocida", percent(quality.duration.value), "Duración histórica o intervalo real guardado, sin suponer una duración.", quality.durationKnown + " de " + data.reservations],
    ["Fecha de creación válida", percent(quality.creation.value), "Fecha registrada y no futura. La anticipación además necesita hora de inicio válida.", quality.createdKnown + " de " + data.reservations],
    ["Registros excluidos", present(quality.excludedCount), "Filas inspeccionadas pero no usadas para los indicadores del período."]
  ]), node("p", "Exclusiones: " + Object.entries({ duplicates: "duplicados", blocks: "bloqueos", expired: "vencidos", retention: "fuera de retención", invalid: "inválidos" })
    .map(([key, label]) => quality.excluded[key] + " " + label).join(" · ") + "."),
  node("p", "Los registros finalizados se conservan " + quality.retentionDays + " días desde su última modificación si esa fecha existe. No se pueden reconstruir los registros ya depurados; el histórico no equivale a toda la actividad del negocio."));
  view.replaceChildren(rangeLine, group("Resumen general", primary), economy, activity, ...(data.clients ? [clientsGroup(data.clients)] : []),
    ...(data.acquisition ? [acquisitionGroup(data.acquisition)] : []),
    ...(data.followups ? [followupsGroup(data.followups)] : []),
    ...(Object.hasOwn(data, "funnel") ? [funnelGroup(data.funnel)] : []),
    ...(Object.hasOwn(data, "financial") ? [financeReportView(data.financial)] : []), trends, previous, qualityView);
}
