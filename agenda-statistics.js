const { channels } = require("./agenda-attribution.js");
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
  if (row.status === "undone") return "undone";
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
  return { id: row.id, day: row.day, time: row.time, status: row.status, client_id: row.client_id,
    service_id: row.service_id, service_name_snapshot: row.service_name_snapshot, booking_channel: row.booking_channel,
    campaign_id: row.campaign_id, campaign_name: row.campaign_name,
    future, created, price: historicalPrice(row), minutes: historicalDuration(row),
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

function clientRegistrationRange(period, clock) {
  const until = period.to < clock.day ? period.to : clock.day;
  const fromMs = period.from < "1900-01-01" ? 0 : clock.dayStart(period.from);
  const toMs = until === clock.day ? clock.now + 1 : clock.dayStart(add(until, 1));
  return fromMs != null && toMs != null ? [fromMs, toMs, clock.now] : null;
}

function summarizeClients(database, rows, previous, period, clock, retentionMs, registrations) {
  const people = new Map(), byService = new Map(), pricedPeople = new Set();
  let completed = 0, linked = 0, knownPrice = 0, value = 0, serviceKnown = 0;
  for (const row of rows) {
    if (row.future || row.status !== "completed") continue;
    completed++;
    if (row.client_id == null) continue;
    linked++;
    const visits = people.get(row.client_id) || [];
    visits.push(row.day);
    people.set(row.client_id, visits);
    if (row.price !== null) { knownPrice++; value += row.price; pricedPeople.add(row.client_id); }
    if (row.service_id && row.service_name_snapshot) {
      serviceKnown++;
      const service = byService.get(row.service_id) || { name: "", latest: "", sessions: 0 };
      const when = row.day + row.time;
      if (when > service.latest || (when === service.latest && row.service_name_snapshot < service.name)) {
        service.name = row.service_name_snapshot;
        service.latest = when;
      }
      service.sessions++;
      byService.set(row.service_id, service);
    }
  }
  const recurringIds = new Set();
  const gaps = [];
  const upcomingClients = new Set();
  let upcomingVisits = 0;
  for (const row of rows) if (row.future && row.client_id != null && ["pending", "confirmed"].includes(row.status)) {
    upcomingClients.add(row.client_id);
    upcomingVisits++;
  }
  const priorCounts = new Map();
  const linkedIds = [...people.keys()];
  // Batch the bounded set of linked clients to avoid one storage call per person.
  if (period.period !== "all") for (let offset = 0; offset < linkedIds.length; offset += 40) {
    const ids = linkedIds.slice(offset, offset + 40);
    const slots = ids.map(() => "?").join(", ");
    const prior = database.prepare(`SELECT client_id, COUNT(*) AS visits FROM (
      SELECT client_id, day, time FROM appointment_history_visible WHERE client_id IN (${slots}) AND day < ? AND status = 'completed'
        AND record_type = 'booking' AND (updated_at IS NULL OR updated_at > ?)
      UNION ALL SELECT client_id, day, time FROM appointments a WHERE client_id IN (${slots}) AND day < ? AND status = 'completed'
        AND record_type = 'booking' AND NOT EXISTS (SELECT 1 FROM appointment_history h WHERE h.id = a.id)
      ) WHERE strftime('%Y-%m-%d', day, '+0 days') = day AND time GLOB '[0-2][0-9]:[0-5][0-9]' AND time < '24:00'
      GROUP BY client_id`).all(...ids, period.from, clock.now - retentionMs, ...ids, period.from);
    for (const row of prior) priorCounts.set(row.client_id, row.visits);
  }
  let firstVisits = 0, firstReturns = 0;
  for (const [id, visits] of people) {
    const prior = priorCounts.get(id) ?? 0;
    if (!prior) firstVisits++;
    if (prior < 2 && prior + visits.length >= 2) firstReturns++;
    if (prior + visits.length >= 2) recurringIds.add(id);
    visits.sort();
    for (let i = 1; i < visits.length; i++) gaps.push(days(visits[i - 1], visits[i]) - 1);
  }
  gaps.sort((a, b) => a - b);
  const middle = Math.floor(gaps.length / 2);
  const median = !gaps.length ? null : gaps.length % 2 ? gaps[middle] : (gaps[middle - 1] + gaps[middle]) / 2;
  const comparison = period.comparison && period.comparison.from >= add(clock.day, 1 - retentionMs / dayMs) ? period.comparison : null;
  const base = new Set(comparison ? previous.filter(row => row.client_id != null && row.status === "completed" && !row.future).map(row => row.client_id) : []);
  const retained = new Set(comparison ? rows.filter(row => base.has(row.client_id) && row.status === "completed" &&
    !row.future && row.day <= comparison.through).map(row => row.client_id) : []);
  const services = [...byService.values()].map(({ latest, ...service }) => service)
    .sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name, "es-AR"));
  return { recurringIds, attendedIds: people.keys(), metrics: { registrations, attended: people.size, recurring: recurringIds.size,
    linked, completed, linkCoverage: percent(linked, completed), sessionsPerClient: ratio(linked, people.size),
    firstVisits, firstReturns, upcoming: { clients: upcomingClients.size, visits: upcomingVisits },
    returnDays: { value: ratio(gaps.reduce((sum, gap) => sum + gap, 0), gaps.length), median, count: gaps.length },
    inactivity: clientInactivity(database, period, clock, retentionMs),
    retention: comparison ? { ...percent(retained.size, base.size), returned: retained.size, from: comparison.from, to: comparison.to } : null,
    historicalValue: total(value, knownPrice, linked),
    averageKnownValue: { value: ratio(value, pricedPeople.size), count: pricedPeople.size },
    serviceKnown, serviceCount: services.length, services: services.slice(0, 20) } };
}

function clientInactivity(database, period, clock, retentionMs) {
  const through = period.to < clock.day ? period.to : clock.day;
  if (through < period.from) return null;
  const nextDay = through < clock.day ? clock.dayStart(add(through, 1)) : clock.now + 1;
  const [counts] = database.prepare(`WITH completed AS (
    SELECT h.client_id, h.day, h.time, h.start_at_ms FROM appointment_history_visible h
      WHERE h.status = 'completed' AND h.record_type = 'booking' AND h.client_id IS NOT NULL AND h.day <= ?
        AND (h.updated_at IS NULL OR h.updated_at > ?)
    UNION ALL
    SELECT a.client_id, a.day, a.time, a.start_at_ms FROM appointments a
      WHERE a.status = 'completed' AND a.record_type = 'booking' AND a.client_id IS NOT NULL AND a.day <= ?
        AND NOT EXISTS (SELECT 1 FROM appointment_history h WHERE h.id = a.id)
  ), latest AS (
    SELECT MAX(v.day) AS day FROM completed v JOIN agenda_clients c ON c.id = v.client_id
    WHERE strftime('%Y-%m-%d', v.day, '+0 days') = v.day AND v.time GLOB '[0-2][0-9]:[0-5][0-9]' AND v.time < '24:00'
      AND c.merged_into IS NULL AND (c.archived_at IS NULL OR c.archived_at >= ?)
      AND (CASE WHEN v.start_at_ms > 0 THEN v.start_at_ms < ? ELSE v.day || v.time <= ? END)
    GROUP BY v.client_id
  )
  SELECT COUNT(*) AS eligible,
    COUNT(CASE WHEN day <= ? THEN 1 END) AS since_30,
    COUNT(CASE WHEN day <= ? THEN 1 END) AS since_60,
    COUNT(CASE WHEN day <= ? THEN 1 END) AS since_90 FROM latest`).all(
    through, clock.now - retentionMs, through, nextDay, nextDay, through + (through === clock.day ? clock.time : "23:59"),
    add(through, -30), add(through, -60), add(through, -90));
  return { through, ...counts };
}

function summarizeAcquisition(database, rows, registrationRange, clients) {
  const registrations = registrationRange ? database.prepare(`SELECT
    (SELECT channel FROM agenda_attributions WHERE subject_type = 'client' AND dimension = 'discovery'
      AND subject_id = c.id ORDER BY revision DESC LIMIT 1) AS channel, COUNT(*) AS count
    FROM agenda_clients c WHERE merged_into IS NULL AND created_at >= ? AND created_at < ? AND created_at <= ?
    GROUP BY 1`).all(...registrationRange) : [];
  const origins = new Map(), booking = new Map(), campaigns = new Map();
  const channelLabel = code => Object.hasOwn(channels, code) ? channels[code] : "Sin registro";
  const origin = code => {
    const key = code ?? "";
    if (!origins.has(key)) origins.set(key, { name: channelLabel(code), registrations: 0, attended: 0, recurring: 0 });
    return origins.get(key);
  };
  for (const row of registrations) origin(row.channel).registrations += row.count;
  const ids = [...clients.attendedIds];
  for (let start = 0; start < ids.length; start += 80) {
    const batch = ids.slice(start, start + 80);
    const sources = database.prepare(`SELECT c.id,
      (SELECT channel FROM agenda_attributions WHERE subject_type = 'client' AND dimension = 'discovery'
        AND subject_id = c.id ORDER BY revision DESC LIMIT 1) AS channel
      FROM agenda_clients c WHERE c.id IN (${batch.map(() => "?").join(",")})`).all(...batch);
    for (const row of sources) {
      const entry = origin(row.channel);
      entry.attended++;
      if (clients.recurringIds.has(row.id)) entry.recurring++;
    }
  }
  function addRow(map, key, name, row) {
    const entry = map.get(key) || { name, reservations: 0, completed: 0, priced: 0, value: 0 };
    entry.reservations++;
    if (row.status === "completed" && !row.future) {
      entry.completed++;
      if (row.price !== null) { entry.priced++; entry.value += row.price; }
    }
    map.set(key, entry);
  }
  for (const row of rows) {
    addRow(booking, row.booking_channel ?? "", channelLabel(row.booking_channel), row);
    const campaignKey = row.campaign_id ?? "";
    addRow(campaigns, campaignKey, row.campaign_name ?? "Sin campaña", row);
    const campaign = campaigns.get(campaignKey);
    const when = row.day + row.time;
    if (!campaign.latest || when > campaign.latest || (when === campaign.latest && row.campaign_name && row.campaign_name < campaign.name)) {
      campaign.latest = when;
      campaign.name = row.campaign_name ?? "Sin campaña";
    }
  }
  const breakdown = map => [...map.values()].sort((a, b) => b.reservations - a.reservations || a.name.localeCompare(b.name, "es-AR"))
    .map(({ latest, ...item }) => ({ ...item, value: item.priced ? item.value : null }));
  const campaignRows = breakdown(campaigns);
  return { origins: [...origins.values()].sort((a, b) => b.registrations - a.registrations || b.attended - a.attended || a.name.localeCompare(b.name, "es-AR")),
    booking: breakdown(booking), campaigns: campaignRows.slice(0, 30), campaignRows: campaignRows.length };
}

function readStatistics(database, period, clock, retentionMs) {
  const earliest = period.comparison?.from ?? period.from;
  const scope = [earliest, period.to, earliest, period.to, rowLimit + 1];
  // Preserve the same raw row limit before materializing snapshots and attribution.
  const [size] = database.prepare(`SELECT COUNT(*) AS count FROM (
    SELECT 1 FROM appointments WHERE day BETWEEN ? AND ?
    UNION ALL SELECT 1 FROM appointment_history_visible WHERE day BETWEEN ? AND ? LIMIT ?)`).all(...scope);
  if (size.count > rowLimit) return null;
  const fields = `id, day, time, status, record_type, expires, created_at, updated_at, service_id,
    service_name_snapshot, service_price_snapshot, service_price_mode_snapshot, service_duration_snapshot, start_at_ms, end_at_ms, client_id`;
  // Prefer the terminal record even if its counterpart is outside the requested dates.
  const raw = database.prepare(`WITH scoped AS (SELECT ${fields}, 0 AS archived,
      EXISTS (SELECT 1 FROM appointment_history h WHERE h.id = a.id) AS duplicate
      FROM appointments a WHERE day BETWEEN ? AND ?
    UNION ALL SELECT ${fields}, 1 AS archived, 0 AS duplicate
      FROM appointment_history_visible WHERE day BETWEEN ? AND ? LIMIT ?)
    SELECT scoped.*,
      (SELECT channel FROM agenda_attributions WHERE subject_type = 'booking' AND subject_id = scoped.id
       AND dimension = 'booking_channel' ORDER BY revision DESC LIMIT 1) AS booking_channel,
      campaign.campaign_id, campaign.campaign_name
    FROM scoped LEFT JOIN agenda_attributions campaign ON campaign.subject_type = 'booking' AND campaign.subject_id = scoped.id
      AND campaign.dimension = 'campaign' AND campaign.revision = (SELECT MAX(revision) FROM agenda_attributions
        WHERE subject_type = 'booking' AND subject_id = scoped.id AND dimension = 'campaign')`)
    .all(...scope);
  if (raw.length > rowLimit) return null;
  const excluded = { duplicates: 0, blocks: 0, expired: 0, undone: 0, retention: 0, invalid: 0 };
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
  const registrationRange = clientRegistrationRange(period, clock);
  const [registration] = registrationRange ? database.prepare(`SELECT COUNT(*) AS count FROM agenda_clients
    WHERE merged_into IS NULL AND created_at >= ? AND created_at < ? AND created_at <= ?`).all(...registrationRange) : [];
  const clients = summarizeClients(database, current, previous, period, clock, retentionMs, registration?.count ?? null);
  return { version: 1, period: period.period, range, generatedAt: clock.now, ...summary,
    clients: clients.metrics, acquisition: summarizeAcquisition(database, current, registrationRange, clients),
    quality: { ...summary.quality, excluded, excludedCount: Object.values(excluded).reduce((a, b) => a + b, 0), retentionDays },
    comparison: compared || null };
}

module.exports = { parsePeriod, readStatistics };
