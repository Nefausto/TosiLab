const dayMs = 86400000;
const rowLimit = 20000;
const terminal = new Set(["completed", "cancelled", "no_show"]);
const statuses = ["pending", "confirmed", ...terminal];
const presets = new Set(["today", "week", "last_week", "month", "last_month", "30_days", "3_months", "6_months", "year", "all", "custom"]);
const stamp = day => Date.parse(day + "T00:00:00Z");
const iso = ms => new Date(ms).toISOString().slice(0, 10);
const add = (day, count) => iso(stamp(day) + count * dayMs);
const isDate = day => /^\d{4}-\d{2}-\d{2}$/.test(day || "") && Number.isFinite(stamp(day)) && iso(stamp(day)) === day && day >= "0001-01-01";
const days = (from, to) => (stamp(to) - stamp(from)) / dayMs + 1;
const weekday = day => (new Date(stamp(day)).getUTCDay() + 6) % 7;

function monthShift(day, offset) {
  const date = new Date(stamp(day.slice(0, 7) + "-01"));
  date.setUTCMonth(date.getUTCMonth() + offset);
  return iso(+date);
}

function parsePeriod(params, today) {
  const valid = new Set(["period", "from", "to"]);
  for (const key of params.keys()) if (!valid.has(key) || params.getAll(key).length !== 1) return null;
  const period = params.get("period") ?? "month";
  if (!presets.has(period) || (period !== "custom" && (params.has("from") || params.has("to")))) return null;
  if (period === "all") return { period, from: "0001-01-01", to: "9999-12-31", comparison: null };
  const monday = add(today, -weekday(today));
  const month = monthShift(today, 0);
  const ranges = {
    today: [today, today], week: [monday, add(monday, 6)], last_week: [add(monday, -7), add(monday, -1)],
    month: [month, add(monthShift(today, 1), -1)], last_month: [monthShift(today, -1), add(month, -1)],
    "30_days": [add(today, -29), today], "3_months": [monthShift(today, -2), today], "6_months": [monthShift(today, -5), today],
    year: [today.slice(0, 4) + "-01-01", today.slice(0, 4) + "-12-31"],
    custom: [params.get("from"), params.get("to")]
  };
  const [from, to] = ranges[period];
  if (!isDate(from) || !isDate(to) || from > to || days(from, to) > 731) return null;
  const through = to < today ? to : today;
  const elapsed = through >= from ? days(from, through) : 0;
  const comparisonFrom = elapsed ? add(from, -elapsed) : null;
  return { period, from, to, comparison: comparisonFrom && isDate(comparisonFrom)
    ? { from: comparisonFrom, to: add(from, -1), through } : null };
}

function classify(row, clock, retentionMs) {
  if (row.record_type === "block" || row.status === "blocked") return "blocks";
  if (row.archived === 1 && Number.isSafeInteger(row.updated_at) &&
      row.updated_at <= clock.now - retentionMs) return "retention";
  if (row.status === "expired" || (row.status === "pending" && row.expires != null && row.expires <= clock.now)) return "expired";
  if (!statuses.includes(row.status) || !isDate(row.day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(row.time)) return "invalid";
  return null;
}

function historicalPrice(row) {
  if (row.service_price_mode_snapshot === "free") return 0;
  return row.service_price_mode_snapshot === "fixed" && Number.isInteger(row.service_price_snapshot) &&
    row.service_price_snapshot >= 0 && row.service_price_snapshot <= 999999999 ? row.service_price_snapshot : null;
}

function historicalDuration(row) {
  const valid = n => Number.isInteger(n) && n > 0 && n <= 1440;
  const snapshot = row.service_duration_snapshot;
  if (valid(snapshot)) return snapshot;
  if (!Number.isSafeInteger(row.start_at_ms) || !Number.isSafeInteger(row.end_at_ms) || row.start_at_ms <= 0) return null;
  const minutes = (row.end_at_ms - row.start_at_ms) / 60000;
  return valid(minutes) ? minutes : null;
}

function normalize(row, clock) {
  const start = Number.isSafeInteger(row.start_at_ms) && row.start_at_ms > 0 ? row.start_at_ms : null;
  const future = start === null ? row.day + row.time > clock.day + clock.time : start > clock.now;
  const created = Number.isSafeInteger(row.created_at) && row.created_at > 0 && row.created_at <= clock.now;
  return { ...row, future, created, price: historicalPrice(row), minutes: historicalDuration(row),
    lead: created && start !== null && start >= row.created_at ? (start - row.created_at) / 60000 : null };
}

const ratio = (num, denom) => denom ? num / denom : null;
const total = (sum, count, eligible) => ({ value: count ? sum : null, count, eligible });
const percent = (num, denom) => ({ value: ratio(num * 100, denom), count: denom });
const timeBands = ["00–05", "06–08", "09–11", "12–14", "15–17", "18–20", "21–23"];

function summarize(rows, breakdowns) {
  const counts = Object.fromEntries(statuses.map(status => [status, 0]));
  const money = Object.fromEntries(["completed", "confirmed", "pending", "unrealized", "projected", "futureConfirmed", "futurePending"]
    .map(key => [key, { sum: 0, count: 0, eligible: 0 }]));
  const weekdays = Array(7).fill(0), hours = Array(7).fill(0);
  const monthly = new Map(), services = new Map(), leads = [];
  let resolved = 0, attended = 0, strict = 0, past = 0, cancellations = 0, absent = 0;
  let duration = 0, durationCount = 0, pairedSum = 0, pairedMinutes = 0, pairedCount = 0;
  let pricesKnown = 0, durationKnown = 0, createdKnown = 0, first = null, last = null, serviceKnown = 0;
  let futureActive = 0;
  function include(key, price) {
    money[key].eligible++;
    if (price !== null) { money[key].sum += price; money[key].count++; }
  }
  for (const row of rows) {
    counts[row.status]++;
    if (first === null || row.day < first) first = row.day;
    if (last === null || row.day > last) last = row.day;
    if (row.price !== null) pricesKnown++;
    if (row.minutes !== null) durationKnown++;
    if (row.created) createdKnown++;
    if (row.lead !== null && breakdowns) leads.push(row.lead);
    if (!row.future) {
      past++;
      if (terminal.has(row.status)) resolved++;
      if (row.status === "completed") attended++;
      if (row.status === "cancelled") cancellations++;
      if (row.status === "no_show") absent++;
      if (row.status === "completed" || row.status === "no_show") strict++;
    }
    if (row.status === "completed") {
      include("completed", row.price);
      if (row.minutes !== null) { duration += row.minutes; durationCount++; }
      if (row.minutes !== null && row.price !== null) {
        pairedMinutes += row.minutes; pairedSum += row.price; pairedCount++;
      }
      if (breakdowns) {
        const key = row.day.slice(0, 7);
        const bucket = monthly.get(key) || { period: key, sessions: 0, value: 0, priced: 0 };
        bucket.sessions++;
        if (row.price !== null) { bucket.value += row.price; bucket.priced++; }
        monthly.set(key, bucket);
      }
    }
    if (row.status === "cancelled" || row.status === "no_show") include("unrealized", row.price);
    if (row.status === "confirmed" || row.status === "pending") {
      include(row.status, row.price);
      if (row.future) {
        include("projected", row.price);
        include(row.status === "confirmed" ? "futureConfirmed" : "futurePending", row.price);
        futureActive++;
      }
    }
    if (!breakdowns) continue;
    weekdays[weekday(row.day)]++;
    hours[Math.max(0, Math.floor(Number(row.time.slice(0, 2)) / 3) - 1)]++;
    if (row.service_id && row.service_name_snapshot) {
      serviceKnown++;
      const item = services.get(row.service_id) || { name: row.service_name_snapshot, latest: "", requests: 0, sessions: 0, priced: 0, value: 0 };
      const when = row.day + row.time;
      if (when > item.latest || (when === item.latest && row.service_name_snapshot < item.name)) {
        item.latest = when; item.name = row.service_name_snapshot;
      }
      item.requests++;
      if (row.status === "completed") {
        item.sessions++;
        if (row.price !== null) { item.value += row.price; item.priced++; }
      }
      services.set(row.service_id, item);
    }
  }
  const economy = Object.fromEntries(Object.entries(money).map(([key, { sum, count, eligible }]) => [key, total(sum, count, eligible)]));
  const result = { counts, reservations: rows.length, futureActive, money: economy,
    worked: total(duration, durationCount, counts.completed),
    averageDuration: { value: ratio(duration, durationCount), count: durationCount, eligible: counts.completed },
    ticket: { value: ratio(money.completed.sum, money.completed.count), count: money.completed.count, eligible: counts.completed },
    valuePerHour: { value: ratio(pairedSum * 60, pairedMinutes), count: pairedCount, eligible: counts.completed },
    realization: percent(attended, resolved), attendance: percent(attended, strict),
    cancellation: percent(cancellations, resolved), absence: percent(absent, resolved),
    quality: { first, last, price: percent(pricesKnown, rows.length), duration: percent(durationKnown, rows.length),
      creation: percent(createdKnown, rows.length), priceKnown: pricesKnown, durationKnown, createdKnown, past } };
  if (!breakdowns) return result;
  const ranked = [...services.values()].map(({ latest, ...item }) => ({ ...item, value: item.priced ? item.value : null }))
    .sort((a, b) => b.requests - a.requests || a.name.localeCompare(b.name, "es-AR"));
  const byValue = ranked.filter(item => item.priced)
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, "es-AR"));
  leads.sort((a, b) => a - b);
  const mid = Math.floor(leads.length / 2);
  return { ...result, serviceKnown, serviceCount: ranked.length, services: ranked.slice(0, 20),
    mostRequested: ranked[0] ?? null, highestValue: byValue[0] ?? null,
    monthCount: monthly.size,
    monthly: [...monthly.values()].sort((a, b) => a.period.localeCompare(b.period)).slice(-24)
      .map(item => ({ ...item, value: item.priced ? item.value : null })),
    weekdays, hours: timeBands.map((label, index) => ({ label, count: hours[index] })),
    lead: { mean: ratio(leads.reduce((sum, value) => sum + value, 0), leads.length), count: leads.length,
      median: leads.length ? (leads[mid] + leads[Math.floor((leads.length - 1) / 2)]) / 2 : null } };
}

function compare(current, previous, period, coverageStart) {
  if (period.from < coverageStart) return null;
  const value = a => [a.money.completed.value, a.worked.value, a.realization.value];
  const before = value(previous);
  const metrics = ["completed", "worked", "realization"].map((key, i) => {
    const currentValue = value(current)[i], previousValue = before[i];
    const delta = currentValue === null || previousValue === null ? null : currentValue - previousValue;
    return [key, { current: currentValue, previous: previousValue, delta,
      percent: delta === null || previousValue === 0 ? null : delta / previousValue * 100 }];
  });
  return { ...period, metrics: Object.fromEntries(metrics) };
}

function readStatistics(database, period, clock, retentionMs) {
  const earliest = period.comparison?.from ?? period.from;
  const fields = `day, time, status, record_type, expires, created_at, updated_at, service_id,
    service_name_snapshot, service_price_snapshot, service_price_mode_snapshot, service_duration_snapshot, start_at_ms, end_at_ms`;
  // Prefer the terminal record even if its counterpart is outside the requested dates.
  const raw = database.prepare(`SELECT ${fields}, 0 AS archived,
      EXISTS (SELECT 1 FROM appointment_history h WHERE h.id = a.id) AS duplicate
      FROM appointments a WHERE day BETWEEN ? AND ?
    UNION ALL SELECT ${fields}, 1 AS archived, 0 AS duplicate
      FROM appointment_history WHERE day BETWEEN ? AND ? LIMIT ?`).all(earliest, period.to, earliest, period.to, rowLimit + 1);
  if (raw.length > rowLimit) return null;
  const excluded = { duplicates: 0, blocks: 0, expired: 0, retention: 0, invalid: 0 };
  const current = [], previous = [];
  for (const row of raw) {
    const inPeriod = row.day >= period.from;
    const reason = row.duplicate ? "duplicates" : classify(row, clock, retentionMs);
    if (reason) {
      if (inPeriod) excluded[reason]++;
      continue;
    }
    (inPeriod ? current : previous).push(normalize(row, clock));
  }
  const summary = summarize(current, true);
  const { first, last } = summary.quality;
  const range = period.period === "all" ? { from: first, to: last && last > clock.day ? last : clock.day } : { from: period.from, to: period.to };
  const retentionDays = retentionMs / dayMs;
  // Retention is measured from last modification, not the date of the session.
  const compared = period.comparison && compare(summarize(current.filter(row => row.day <= period.comparison.through), false),
    summarize(previous, false), period.comparison, add(clock.day, -retentionDays + 1));
  return { version: 1, period: period.period, range, generatedAt: clock.now, ...summary,
    quality: { ...summary.quality, excluded, excludedCount: Object.values(excluded).reduce((a, b) => a + b, 0), retentionDays },
    comparison: compared || null };
}

module.exports = { parsePeriod, readStatistics };
