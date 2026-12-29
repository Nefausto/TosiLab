const { readVoucherReport } = require("./agenda-voucher-report.js");
const limit = 20000;
const cashIn = new Set(["payment", "partial_payment", "deposit", "balance_payment", "other_income", "voucher_sale"]);
const rentAndCommissions = new Set(["rental", "session_commission", "referral_commission"]);
const ratio = (n, d) => d > 0 ? n / d : null;
const rounded = (n, d) => d > 0 ? Number((BigInt(n) + BigInt(d) / 2n) / BigInt(d)) : null;
const historicalMinor = row => row.service_price_mode_snapshot === "free" ? 0 :
  row.service_price_mode_snapshot === "fixed" && Number.isSafeInteger(row.service_price_snapshot) &&
  row.service_price_snapshot >= 0 && row.service_price_snapshot <= 999999999 ? row.service_price_snapshot * 100 : null;
const duration = row => Number.isInteger(row.duration_minutes) && row.duration_minutes > 0 && row.duration_minutes <= 1440 ? row.duration_minutes : null;

function readFinanceReport(database, from, to, clock, retentionMs) {
  const through = to < clock.day ? to : clock.day;
  const coverageStart = clock.now - retentionMs;
  const fromEpoch = from < "1900-01-01" ? 0 : clock.dayStart(from);
  const throughEpoch = through >= clock.day ? clock.now + 1 : clock.dayStartAfter(through);
  const movements = database.prepare(`SELECT day, kind, amount_minor, category, campaign_id FROM agenda_finance_movements
    WHERE day BETWEEN ? AND ? LIMIT ?`).all(from, through, limit + 1);
  const sessions = database.prepare(`WITH completed AS (
    SELECT id, day, time, client_id, service_id, service_name_snapshot, service_duration_snapshot,
      service_price_snapshot, service_price_mode_snapshot
    FROM appointment_history_visible WHERE status = 'completed' AND record_type = 'booking' AND day BETWEEN ? AND ?
      AND (updated_at IS NULL OR updated_at > ?) AND (start_at_ms IS NULL OR start_at_ms <= ?)
      AND (day < ? OR time <= ?)
    LIMIT ?
  )
  SELECT s.*, COALESCE(a.duration_minutes, s.service_duration_snapshot) AS duration_minutes, a.amount_minor AS agreed_minor,
    COALESCE(SUM(CASE WHEN m.kind IN ('discount','voucher_adjustment') THEN m.amount_minor WHEN m.kind = 'voucher_adjustment_reverse' THEN -m.amount_minor END), 0) AS discount_minor,
    COALESCE(SUM(CASE WHEN m.kind IN ('payment','partial_payment','deposit','balance_payment') THEN m.amount_minor
      WHEN m.kind = 'refund' THEN -m.amount_minor END), 0) AS paid_minor,
    COALESCE(SUM(CASE WHEN m.kind = 'voucher_redeem' THEN m.amount_minor WHEN m.kind = 'voucher_reverse' THEN -m.amount_minor END), 0) AS voucher_minor,
    COALESCE(SUM(CASE WHEN m.kind = 'expense' THEN m.amount_minor WHEN m.kind = 'expense_void' THEN -m.amount_minor END), 0) AS cost_minor,
    COUNT(CASE WHEN m.kind = 'expense' THEN 1 END) AS cost_count,
    (SELECT campaign_id FROM agenda_attributions WHERE subject_type = 'booking' AND subject_id = s.id AND dimension = 'campaign'
      ORDER BY revision DESC LIMIT 1) AS campaign_id,
    (c.created_at >= ? AND c.created_at < ? AND c.merged_into IS NULL AND NOT EXISTS (
      SELECT 1 FROM appointment_history_visible old WHERE old.client_id = s.client_id AND old.status = 'completed' AND old.record_type = 'booking'
        AND (old.updated_at IS NULL OR old.updated_at > ?) AND (old.day, old.time, old.id) < (s.day, s.time, s.id)
    )) AS first_linked
  FROM completed s LEFT JOIN agenda_finance_accounts a ON a.booking_id = s.id AND a.recorded_at < ?
    LEFT JOIN agenda_finance_movements m ON m.booking_id = s.id AND m.day <= ?
    LEFT JOIN agenda_clients c ON c.id = s.client_id
  GROUP BY s.id`).all(from, through, coverageStart, clock.now, clock.day, clock.time, limit + 1,
    fromEpoch == null ? null : Math.max(fromEpoch, coverageStart), throughEpoch, coverageStart, throughEpoch, through);
  if (movements.length > limit || sessions.length > limit) return null;

  const months = new Map(), categories = new Map(), campaigns = new Map(), services = new Map();
  const totals = { cash_minor: 0, received_minor: 0, refunds_minor: 0, paid_minor: 0, expense_refunds_minor: 0,
    registered_minor: 0, voided_minor: 0, revenue_minor: 0, known_revenue_sessions: 0, agreed_sessions: 0,
    completed_sessions: sessions.length, outstanding_minor: 0, account_sessions: 0, unregistered_minor: 0,
    unallocated_expense_minor: 0, rental_commission_minor: 0 };
  function month(day) {
    const key = day.slice(0, 7);
    if (!months.has(key)) months.set(key, { month: key, net_cash_minor: 0, revenue_minor: 0, expense_minor: 0, known_sessions: 0,
      completed_sessions: 0, movements: 0 });
    return months.get(key);
  }
  const campaignNames = new Map(database.prepare("SELECT id, name FROM agenda_campaigns").all().map(row => [row.id, row.name]));
  function campaign(id) {
    if (!campaigns.has(id)) campaigns.set(id, { name: campaignNames.get(id) ?? "Sin campaña registrada", net_income_minor: 0,
      ad_paid_minor: 0, ad_registered_minor: 0, income_entries: 0, ad_entries: 0, first_attended: 0 });
    return campaigns.get(id);
  }
  for (const row of movements) {
    const byMonth = month(row.day);
    byMonth.movements++;
    const amount = row.amount_minor;
    let netCash = 0;
    if (cashIn.has(row.kind) || row.kind === "refund" || row.kind === "voucher_refund") {
      if (row.kind === "refund" || row.kind === "voucher_refund") { totals.refunds_minor += amount; netCash = -amount; }
      else { totals.received_minor += amount; netCash = amount; }
      const group = campaign(row.campaign_id);
      group.net_income_minor += netCash;
      group.income_entries++;
    } else if (row.category) {
      const category = categories.get(row.category) || { category: row.category, registered_minor: 0, paid_minor: 0 };
      if (row.kind === "expense" || row.kind === "expense_void") {
        const delta = row.kind === "expense" ? amount : -amount;
        if (row.kind === "expense") totals.registered_minor += amount;
        else totals.voided_minor += amount;
        category.registered_minor += delta;
        byMonth.expense_minor += delta;
        if (rentAndCommissions.has(row.category)) totals.rental_commission_minor += delta;
        if (row.category === "advertising") campaign(row.campaign_id).ad_registered_minor += delta;
      } else if (row.kind === "expense_payment" || row.kind === "expense_refund") {
        if (row.kind === "expense_payment") { totals.paid_minor += amount; netCash = -amount; }
        else { totals.expense_refunds_minor += amount; netCash = amount; }
        category.paid_minor -= netCash;
        if (row.category === "advertising") {
          const group = campaign(row.campaign_id);
          group.ad_paid_minor -= netCash;
          group.ad_entries++;
        }
      }
      categories.set(row.category, category);
    }
    totals.cash_minor += netCash;
    byMonth.net_cash_minor += netCash;
  }
  const [unallocated] = database.prepare(`SELECT COALESCE(SUM(CASE WHEN kind = 'expense' THEN amount_minor ELSE -amount_minor END),0) AS value
    FROM agenda_finance_movements WHERE day BETWEEN ? AND ? AND booking_id IS NULL AND kind IN ('expense','expense_void')`).all(from, through);
  totals.unallocated_expense_minor = unallocated.value;
  let pairedValue = 0, pairedMinutes = 0, pairedSessions = 0;
  let marginSum = 0, marginSessions = 0;
  for (const row of sessions) {
    const historical = historicalMinor(row);
    const recognized = row.agreed_minor == null ? historical : row.agreed_minor - row.discount_minor;
    if (row.agreed_minor != null) {
      totals.account_sessions++;
      totals.agreed_sessions++;
      totals.outstanding_minor += Math.max(0, recognized - row.paid_minor - row.voucher_minor);
    } else if (historical != null) totals.unregistered_minor += historical;
    if (row.first_linked && row.campaign_id) campaign(row.campaign_id).first_attended++;
    const byMonth = month(row.day);
    byMonth.completed_sessions++;
    if (recognized != null) {
      totals.revenue_minor += recognized;
      totals.known_revenue_sessions++;
      byMonth.revenue_minor += recognized;
      byMonth.known_sessions++;
    }
    const mins = duration(row);
    if (recognized != null && mins != null) {
      pairedValue += recognized;
      pairedMinutes += mins;
      pairedSessions++;
    }
    const margin = recognized != null && row.cost_count > 0 ? recognized - row.cost_minor : null;
    if (margin !== null) { marginSum += margin; marginSessions++; }
    if (row.service_id) {
      const item = services.get(row.service_id) || { name: "", latest: "", sessions: 0, known_sessions: 0,
        revenue_minor: 0, cost_minor: 0, margin_minor: 0, margin_sessions: 0 };
      if (row.service_name_snapshot && row.day + row.time > item.latest) {
        item.name = row.service_name_snapshot;
        item.latest = row.day + row.time;
      }
      item.sessions++;
      if (recognized != null) { item.revenue_minor += recognized; item.known_sessions++; }
      item.cost_minor += row.cost_minor;
      if (margin !== null) { item.margin_minor += margin; item.margin_sessions++; }
      services.set(row.service_id, item);
    }
  }
  const netRegistered = totals.registered_minor - totals.voided_minor;
  const evidence = (known, all) => known > 0 || all === 0;
  const monthRows = [...months.values()].sort((a, b) => a.month.localeCompare(b.month)).map(item => ({
    ...item, estimated_minor: evidence(item.known_sessions, item.completed_sessions) ? item.revenue_minor - item.expense_minor : null
  }));
  const campaignRows = [...campaigns.entries()].map(([id, row]) => ({
    ...row, acquisition_cost_minor: id && row.ad_paid_minor > 0 ? rounded(row.ad_paid_minor, row.first_attended) : null,
    cash_return_percent: id && row.income_entries > 0 && row.ad_paid_minor > 0 ? ratio((row.net_income_minor - row.ad_paid_minor) * 100, row.ad_paid_minor) : null
  })).sort((a, b) => b.ad_paid_minor - a.ad_paid_minor || b.net_income_minor - a.net_income_minor || a.name.localeCompare(b.name, "es-AR"));
  return { from, to: through, totals, vouchers: readVoucherReport(database, from, through, clock.day),
    estimated_minor: evidence(totals.known_revenue_sessions, totals.completed_sessions) ? totals.revenue_minor - netRegistered : null,
    ticket_minor: rounded(totals.revenue_minor, totals.known_revenue_sessions),
    hourly_minor: rounded(BigInt(pairedValue) * 60n, pairedMinutes), hourly_sessions: pairedSessions,
    average_margin_minor: marginSessions ? Math.sign(marginSum) * rounded(Math.abs(marginSum), marginSessions) : null,
    margin_sessions: marginSessions, rental_commission_share: ratio(totals.rental_commission_minor * 100, netRegistered),
    monthly: monthRows.slice(-24), months: monthRows.length,
    categories: [...categories.values()].sort((a, b) => b.registered_minor - a.registered_minor),
    services: [...services.values()].sort((a, b) => b.sessions - a.sessions).slice(0, 30).map(({ latest, ...row }) => row),
    campaigns: campaignRows.slice(0, 30), campaign_count: campaignRows.length };
}

module.exports = { readFinanceReport };
