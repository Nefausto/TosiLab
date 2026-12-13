const integer = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });
const percentFormat = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
const svgNS = "http://www.w3.org/2000/svg";
const categories = { rental: "Alquiler", session_commission: "Comisión por sesión", referral_commission: "Comisión por derivación",
  advertising: "Publicidad / Marketing", supplies: "Insumos", oils_creams: "Aceites y cremas", laundry: "Lavado de toallas", cleaning: "Limpieza",
  equipment: "Equipamiento", maintenance: "Mantenimiento", transport: "Transporte", digital_services: "Dominio y servicios digitales",
  training: "Capacitación", other: "Otros" };

export function money(minor) {
  if (minor == null) return "Sin datos";
  const value = BigInt(minor);
  const abs = value < 0n ? -value : value;
  return (value < 0n ? "−" : "") + "$ " + integer.format(abs / 100n) + "," + String(abs % 100n).padStart(2, "0");
}

export function parseMinor(text) {
  const match = /^(\d{1,9})(?:[.,](\d{1,2}))?$/.exec(text.trim());
  return match ? Number(BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"))) : null;
}

function node(tag, text, style) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (style) el.className = style;
  return el;
}
function table(title, columns, rows) {
  const region = node("div", null, "statistics-table finance-report-table");
  region.tabIndex = 0;
  region.setAttribute("role", "region");
  region.setAttribute("aria-label", title);
  const data = node("table");
  data.append(node("caption", title));
  const head = data.createTHead().insertRow();
  for (const label of columns) {
    const th = node("th", label);
    th.scope = "col";
    head.append(th);
  }
  const body = data.createTBody();
  for (const [name, ...values] of rows) {
    const row = body.insertRow(), label = node("th", name);
    label.scope = "row";
    row.append(label);
    for (const value of values) row.append(node("td", value));
  }
  region.append(data);
  return region;
}
function svg(tag, attributes) {
  const item = document.createElementNS(svgNS, tag);
  for (const [name, value] of Object.entries(attributes)) item.setAttribute(name, value);
  return item;
}
function timeline(items) {
  const figure = node("figure", null, "statistics-chart finance-timeline");
  figure.append(node("figcaption", "Evolución mensual de caja y resultado"));
  const plot = svg("svg", { viewBox: "0 0 640 154", role: "img", "aria-label":
    "Barras de caja y resultado estimado por mes desde una línea de cero. Valores en la tabla siguiente." });
  const max = Math.max(1, ...items.flatMap(row => [Math.abs(row.net_cash_minor), Math.abs(row.estimated_minor ?? 0)]));
  plot.append(svg("line", { x1: 10, x2: 628, y1: 70, y2: 70 }));
  const step = 614 / items.length;
  items.forEach((row, i) => {
    [row.net_cash_minor, row.estimated_minor].forEach((amount, j) => {
      if (!amount) return;
      const h = 58 * Math.abs(amount) / max;
      plot.append(svg("rect", { x: 12 + step * i + step * (.16 + j * .36), width: step * .30,
        y: amount < 0 ? 70 : 70 - h, height: h, class: j ? "economic-bar" : "cash-bar" }));
    });
    if (i % Math.ceil(items.length / 6) === 0) {
      const legend = svg("text", { x: 12 + step * (i + .5), y: 146, "text-anchor": "middle" });
      legend.textContent = row.month;
      plot.append(legend);
    }
  });
  figure.append(plot, node("p", "Caja (turquesa) y resultado estimado (dorado). La línea horizontal marca cero."),
    table("Importes mensuales", ["Mes", "Caja", "Ingreso de sesiones", "Gastos registrados netos", "Resultado estimado"],
      items.map(row => [row.month, money(row.net_cash_minor), money(row.known_sessions ? row.revenue_minor : null),
        money(row.expense_minor), money(row.estimated_minor)])));
  return figure;
}
const percentage = value => value == null ? "Sin datos" : percentFormat.format(value) + " %";

export function voucherReportView(report, compact = false) {
  const section = node("section", null, "statistics-section voucher-report");
  section.append(node("h2", "Vouchers y señas"));
  const { vouchers, deposits } = report;
  const grid = node("dl", null, "statistics-grid");
  const cards = [
    ["Vouchers vendidos", integer.format(vouchers.sold), "Primer pago completo en el período."],
    ["Vouchers con canje", integer.format(vouchers.used), "Al menos un canje del período que sigue vigente al cierre."],
    ["Pendientes de pago", integer.format(vouchers.pending_payment), money(vouchers.due_minor) + " por cobrar en vouchers vigentes."],
    ["Vencidos con saldo", integer.format(vouchers.expired), "No se ofrece su saldo como disponible."],
    ["Valor pendiente de canje", money(vouchers.available_minor), integer.format(vouchers.available) + " vouchers pagados y vigentes."],
    ["Cobros netos de vouchers", money(vouchers.net_income_minor), `${money(vouchers.collected_minor)} cobrados menos ${money(vouchers.refunded_minor)} reembolsados.`],
    ["Señas netas recibidas", money(deposits.net_received_minor), `${deposits.entries} movimientos de seña; no incluye pagos de saldo.`],
    ["Saldo de turnos con seña vigente", money(deposits.remaining_minor), `${deposits.open_count} cuentas activas o completadas; ${deposits.review_count} fuera de ese grupo para revisar.`]
  ];
  section.append(node("p", `${compact ? "Mes en curso" : "Período seleccionado"} · Saldos al ${report.as_of.split("-").reverse().join("/")}.`));
  for (const [label, value, note] of cards) {
    const cell = node("div", null, "statistics-metric");
    cell.append(node("dt", label), node("dd", value), node("dd", note, "statistics-note"));
    grid.append(cell);
  }
  section.append(grid);
  return section;
}

export function financeReportView(report) {
  const section = node("section", null, "statistics-section finance-report");
  section.append(node("h2", "Resultado económico y caja"));
  if (!report) {
    section.append(node("p", "El período supera el límite del informe financiero. Elegí un rango más corto."));
    return section;
  }
  const { totals } = report;
  if (!report.monthly.length) {
    section.append(node("p", "No hay sesiones ni movimientos financieros en este período."));
    if (report.vouchers) section.append(voucherReportView(report.vouchers));
    return section;
  }
  const metrics = node("dl", null, "statistics-grid");
  const rows = [
    ["Ingreso estimado de sesiones", money(totals.known_revenue_sessions ? totals.revenue_minor : null),
      `${totals.known_revenue_sessions} de ${totals.completed_sessions} sesiones con importe, ${totals.agreed_sessions} con cuenta registrada.`],
    ["Saldo de sesiones registradas", money(totals.account_sessions ? totals.outstanding_minor : null),
      "No asigna deuda a sesiones que todavía no tienen cuenta."],
    ["Valor histórico sin cuenta", money(totals.unregistered_minor), "Referencia de sesiones sin registro financiero, no saldo confirmado."],
    ["Resultado de caja", money(totals.cash_minor), "Cobros menos reembolsos y pagos de gastos, más reintegros."],
    ["Resultado económico estimado", money(report.estimated_minor), "Ingreso de sesiones con importe conocido menos gastos registrados netos del período."],
    ["Ticket estimado", money(report.ticket_minor), "Importe medio entre sesiones con precio conocido."],
    ["Ingreso estimado por hora", money(report.hourly_minor), report.hourly_sessions + " sesiones con importe y duración conocidos."],
    ["Margen medio con costos asignados", money(report.average_margin_minor), report.margin_sessions + " sesiones con importe y gasto directo registrados."],
    ["Alquiler y comisiones", percentage(report.rental_commission_share), "Participación en el gasto registrado neto."],
    ["Gastos sin turno asignado", money(totals.unallocated_expense_minor), "No se distribuyen artificialmente entre servicios."]
  ];
  for (const [label, value, description] of rows) {
    const entry = node("div", null, "statistics-metric");
    entry.append(node("dt", label), node("dd", value), node("dd", description, "statistics-note"));
    metrics.append(entry);
  }
  section.append(node("p", "Las estimaciones usan sesiones conservadas con importe conocido. Los movimientos de caja registrados se mantienen aunque ya no esté disponible el turno."), metrics, timeline(report.monthly));
  if (report.months > report.monthly.length) section.append(node("p", "El gráfico muestra los últimos 24 meses con datos."));
  if (report.categories.length) section.append(table("Gastos por categoría", ["Categoría", "Registrados netos", "Pagados netos"],
    report.categories.map(row => [categories[row.category] ?? row.category, money(row.registered_minor), money(row.paid_minor)])));
  if (report.services.length) section.append(table("Margen estimado por servicio con costos asignados", ["Servicio", "Sesiones", "Ingreso estimado", "Gasto directo", "Margen parcial", "Con margen"],
    report.services.map(row => [row.name || "Servicio sin nombre guardado", row.sessions, money(row.known_sessions ? row.revenue_minor : null),
      money(row.cost_minor), money(row.margin_sessions ? row.margin_minor : null), row.margin_sessions + " de " + row.sessions])));
  if (report.campaigns.length) section.append(
    table("Conciliación por campaña", ["Campaña", "Cobros netos", "Publicidad pagada", "Primera sesión vinculada", "Costo por cliente", "Retorno de caja"],
      report.campaigns.map(row => [row.name, money(row.income_entries ? row.net_income_minor : null), money(row.ad_entries ? row.ad_paid_minor : null),
        row.first_attended, money(row.acquisition_cost_minor), percentage(row.cash_return_percent)])),
    node("p", "El costo requiere gasto pagado y fichas nuevas con primera sesión vinculada dentro del historial conservado. El retorno compara cobros netos atribuidos con publicidad pagada; no prueba causalidad ni incluye los demás costos."));
  if (report.vouchers) section.append(voucherReportView(report.vouchers));
  return section;
}
