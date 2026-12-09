const knownDate = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
const cell = value => '"' + String(value ?? "").replaceAll('"', '""') + '"';
const decimal = scale => new Intl.NumberFormat("es-AR", { useGrouping: false, maximumFractionDigits: scale });
const number = decimal(6);
const cents = decimal(2);

export function aggregateCsv(report) {
  const result = [["Área", "Desde", "Hasta", "Indicador", "Valor", "Unidad", "Calidad", "Conocidos", "Elegibles"]];
  const range = [knownDate(report.range.from), knownDate(report.range.to)];
  function add(area, indicator, value, unit = "cantidad", quality = "observado", coverage = null, period = range) {
    const hasValue = Number.isFinite(value);
    const display = !hasValue ? "" : unit === "ARS" ? cents.format(value / 100) : number.format(value);
    result.push([area, ...period, indicator, display, unit, hasValue ? quality : "sin datos",
      Number.isFinite(coverage?.count) ? coverage.count : "", Number.isFinite(coverage?.eligible) ? coverage.eligible : ""]);
  }
  // Fixed labels and validated numeric/date fields only. Never serialize arbitrary labels, names, IDs or URLs.
  add("Operativa", "Reservas registradas", report.reservations);
  for (const [key, label] of Object.entries({ completed: "Completadas", confirmed: "Confirmadas", pending: "Pendientes",
    cancelled: "Cancelaciones", no_show: "Ausencias" })) add("Operativa", label, report.counts[key]);
  add("Operativa", "Minutos de sesión", report.worked.value, "minutos",
    report.worked.count < report.worked.eligible ? "incompleto" : "observado", report.worked);
  add("Operativa", "Tasa de realización", report.realization.value, "%", "observado", { eligible: report.realization.count });
  for (const row of report.monthly) {
    const month = typeof row.period === "string" && /^\d{4}-\d{2}$/.test(row.period) ? row.period : "";
    if (month) add("Evolución", "Completadas", row.sessions, "cantidad", "observado", null, [month, month]);
  }
  const finance = report.financial;
  if (finance) {
    const totals = finance.totals;
    add("Finanzas", "Cobros netos registrados", totals.received_minor - totals.refunds_minor, "ARS");
    add("Finanzas", "Caja neta registrada", totals.cash_minor, "ARS");
    const coverage = { count: totals.known_revenue_sessions, eligible: totals.completed_sessions };
    add("Finanzas", "Ingresos por servicios realizados",
      coverage.count || !coverage.eligible ? totals.revenue_minor : null, "ARS",
      coverage.count < coverage.eligible ? "incompleto" : "observado", coverage);
    add("Finanzas", "Resultado económico estimado", finance.estimated_minor, "ARS",
      coverage.count < coverage.eligible ? "estimado e incompleto" : "estimado", coverage);
    add("Vouchers", "Ventas registradas", finance.vouchers?.vouchers.sold);
    add("Vouchers", "Canjeados", finance.vouchers?.vouchers.used);
    add("Vouchers", "Señas netas registradas", finance.vouchers?.deposits.net_received_minor, "ARS");
  } else add("Finanzas", "Cobros netos registrados", null, "ARS");
  const clients = report.clients;
  if (clients) {
    add("Clientes", "Fichas nuevas", clients.registrations);
    add("Clientes", "Personas atendidas con ficha", clients.attended);
    add("Clientes", "Fichas recurrentes observadas", clients.recurring);
    add("Fidelización", "Primera vuelta observada", clients.firstReturns);
    add("Fidelización", "Mediana entre sesiones", clients.returnDays.median, "días", "observado", { count: clients.returnDays.count });
    for (const threshold of [30, 60, 90]) add("Fidelización", "Sin visita registrada desde " + threshold + " días",
      clients.inactivity?.["since_" + threshold], "cantidad", "observado", { eligible: clients.inactivity?.eligible });
  }
  if (report.acquisition) {
    const counts = report.acquisition.booking.reduce((sum, row) => sum + row.reservations, 0);
    add("Captación", "Reservas en el desglose de canales", counts);
  }
  if (report.followups) {
    add("Fidelización", "Tareas previstas", report.followups.scheduled.total);
    add("Fidelización", "Tareas vencidas sin resolver", report.followups.scheduled.overdue);
    add("Fidelización", "Tareas completadas", report.followups.resolved.completed);
    add("Fidelización", "Tareas canceladas", report.followups.resolved.cancelled);
  }
  if (report.funnel) {
    const exposure = report.funnel.sessions;
    const held = report.funnel.steps.find(row => row.kind === "hold_created")?.reached;
    add("Conversión local", "Sesiones observadas", exposure);
    add("Conversión local", "Solicitudes creadas", report.funnel.totals.hold_created);
    add("Conversión local", "Clics a WhatsApp por sesión", report.funnel.totals.whatsapp_click);
    add("Conversión local", "Reservas confirmadas por sesión", report.funnel.totals.confirmed);
    add("Conversión local", "Tasa de visita a solicitud", exposure ? 100 * held / exposure : null, "%", "observado", { count: held, eligible: exposure });
  }
  if (report.goals) for (const [key, name] of Object.entries({ week: "Semanales", month: "Mensuales", quarter: "Trimestrales", year: "Anuales" })) {
    add("Objetivos", "Metas " + name.toLowerCase(), report.goals[key]);
  }
  return "\uFEFF" + result.map(row => row.map(cell).join(";")).join("\r\n") + "\r\n";
}

export function statisticsFilename(report) {
  const from = knownDate(report.range.from), to = knownDate(report.range.to);
  return "tosilab-estadisticas" + (from && to ? "-" + from + "-" + to : "") + ".csv";
}
