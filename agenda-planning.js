const { randomUUID } = require("node:crypto");

const version = "planning-v14";
const kindList = ["completed", "new_client", "recurring", "collected", "earned", "result", "occupancy", "conversion", "vouchers"];
const cadenceList = ["week", "month", "quarter", "year"];
const actions = {
  simulate: ["inputs"], save_baseline: ["inputs", "revision"], save_goal: ["kind", "cadence", "day", "target", "revision"]
};
const moneyKinds = new Set(["collected", "earned", "result"]);
const rateKinds = new Set(["occupancy", "conversion"]);
const maxMinor = 99999999999;
const pageSize = 20;
const dayMs = 86400000;
const validId = value => typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const stamp = day => Date.parse(day + "T00:00:00Z");
const iso = date => new Date(date).toISOString().slice(0, 10);
const dayAdd = (day, amount) => iso(stamp(day) + amount * dayMs);
const span = (from, to) => Math.round((stamp(to) - stamp(from)) / dayMs) + 1;
const rounded = (value, denominator) => value < 0n
  ? -Number((-value + denominator / 2n) / denominator)
  : Number((value + denominator / 2n) / denominator);
const result = (status, body) => ({ status, body });
const invalid = result(400, { error: "planning_input" });
const conflict = result(409, { error: "planning_conflict" });
const missing = result(404, { error: "planning_not_found" });

function migratePlanning(database, transact, now) {
  transact(() => {
    if (database.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").all(version).length) return;
    database.exec(`CREATE TABLE agenda_goals (
      id TEXT PRIMARY KEY NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('${kindList.join("','")}')),
      cadence TEXT NOT NULL CHECK(cadence IN ('${cadenceList.join("','")}')),
      starts_on TEXT NOT NULL, ends_on TEXT NOT NULL, target INTEGER NOT NULL CHECK(target > 0),
      revision INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
      UNIQUE(kind, cadence, starts_on)
    )`);
    database.exec("CREATE INDEX goals_by_range ON agenda_goals(starts_on, id)");
    database.exec(`CREATE TABLE agenda_planning_baseline (
      id INTEGER PRIMARY KEY CHECK(id = 1), inputs TEXT NOT NULL, revision INTEGER NOT NULL, updated_at INTEGER NOT NULL
    )`);
    database.prepare("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)").run(version, now);
  });
}

function goalPeriod(cadence, day) {
  const parsed = new Date(stamp(day));
  const year = parsed.getUTCFullYear(), month = parsed.getUTCMonth();
  if (cadence === "week") {
    const start = dayAdd(day, -((parsed.getUTCDay() + 6) % 7));
    return [start, dayAdd(start, 6)];
  }
  const startMonth = cadence === "year" ? 0 : cadence === "quarter" ? Math.floor(month / 3) * 3 : month;
  const length = cadence === "year" ? 12 : cadence === "quarter" ? 3 : 1;
  return [iso(Date.UTC(year, startMonth, 1)), iso(Date.UTC(year, startMonth + length, 0))];
}

function readScenario(input) {
  const fields = ["sessions_week", "rent_minor", "fixed_minor", "ads_minor", "mix"];
  if (!input || Array.isArray(input) || Object.keys(input).length !== fields.length ||
      fields.some(key => !Object.hasOwn(input, key)) || !integer(input.sessions_week, 0, 200) ||
      !["rent_minor", "fixed_minor", "ads_minor"].every(key => integer(input[key], 0, maxMinor)) ||
      !Array.isArray(input.mix) || !input.mix.length || input.mix.length > 8) return null;
  const mix = [];
  for (const row of input.mix) {
    if (!row || Array.isArray(row) || Object.keys(row).length !== 5 ||
        !integer(row.weight, 1, 10000) || !integer(row.minutes, 1, 720) ||
        !integer(row.price_minor, 0, maxMinor) || !integer(row.variable_minor, 0, maxMinor) ||
        !integer(row.commission_bps, 0, 10000)) return null;
    const { weight, minutes, price_minor, variable_minor, commission_bps } = row;
    mix.push({ weight, minutes, price_minor, variable_minor, commission_bps });
  }
  return { sessions_week: input.sessions_week, rent_minor: input.rent_minor, fixed_minor: input.fixed_minor, ads_minor: input.ads_minor, mix };
}

function calculateScenario(input) {
  let weight = 0n, revenue = 0n, variable = 0n, commission = 0n, minutes = 0n;
  for (const row of input.mix) {
    const w = BigInt(row.weight);
    weight += w;
    revenue += w * BigInt(row.price_minor) * 10000n;
    variable += w * BigInt(row.variable_minor) * 10000n;
    commission += w * BigInt(row.price_minor) * BigInt(row.commission_bps);
    minutes += w * BigInt(row.minutes);
  }
  const fixed = input.rent_minor + input.fixed_minor + input.ads_minor;
  const unit = weight * 10000n;
  const margin = revenue - variable - commission;
  const volume = BigInt(input.sessions_week) * 52n;
  const monthly = amount => rounded(amount * volume, unit * 12n);
  const variableExpense = monthly(variable);
  const commissionExpense = monthly(commission);
  const billing = monthly(revenue);
  const costs = fixed + variableExpense + commissionExpense;
  const exactBreakEven = margin > 0n ? (BigInt(fixed) * unit + margin - 1n) / margin : null;
  const representable = exactBreakEven !== null && exactBreakEven <= BigInt(Number.MAX_SAFE_INTEGER);
  const breakEven = representable ? Number(exactBreakEven) : null;
  return {
    sessions_month: Number(volume) / 12, billing_minor: billing, costs_minor: costs, result_minor: billing - costs,
    fixed_minor: fixed, variable_minor: variableExpense, commission_minor: commissionExpense,
    price_per_session_minor: rounded(revenue, unit), variable_per_session_minor: rounded(variable, unit),
    commission_per_session_minor: rounded(commission, unit), contribution_minor: rounded(margin, unit),
    hours_month: Number(minutes * volume) / Number(weight * 720n),
    break_even_sessions: breakEven, break_even_hours: breakEven === null ? null : breakEven * Number(minutes) / Number(weight * 60n),
    break_even_status: margin <= 0n ? "not_reachable" : representable ? "calculated" : "outside_range"
  };
}

function observedGoals(stats, finance, funnel, historyComplete) {
  const unknown = reason => ({ value: null, quality: "unknown", reason });
  const observed = (value, coverage = null) => ({ value, quality: "observed", coverage });
  const partial = (value, reason, coverage = null) => ({ value, quality: "incomplete", reason, coverage });
  const sessions = value => value === null || value === undefined ? unknown("insufficient_data") :
    historyComplete ? observed(value) : partial(value, "history_retention");
  const entries = finance?.totals;
  const amountCoverage = entries && { known: entries.known_revenue_sessions, eligible: entries.completed_sessions };
  const financialEntries = finance?.monthly.some(row => row.movements > 0);
  const cash = entries && financialEntries ? observed(entries.received_minor - entries.refunds_minor) : unknown("no_recorded_movements");
  const recognized = !entries ? unknown("insufficient_data") : !historyComplete ? partial(entries.revenue_minor, "history_retention", amountCoverage) :
    entries.known_revenue_sessions < entries.completed_sessions
      ? partial(entries.known_revenue_sessions ? entries.revenue_minor : null, "price_coverage", amountCoverage)
      : observed(entries.revenue_minor, amountCoverage);
  const earned = recognized.quality === "observed" && !entries.completed_sessions && !financialEntries
    ? unknown("no_recorded_movements") : recognized;
  const resultMetric = earned.quality !== "observed" ? earned.quality === "incomplete"
    ? partial(finance?.estimated_minor ?? null, earned.reason, amountCoverage) : earned
    : financialEntries ? { value: finance.estimated_minor, quality: "estimated", coverage: amountCoverage }
      : unknown("no_recorded_movements");
  const conversions = funnel?.steps.find(step => step.kind === "hold_created")?.reached ?? 0;
  return {
    completed: sessions(entries?.completed_sessions), new_client: sessions(stats?.clients?.firstVisits), recurring: sessions(stats?.clients?.recurring),
    collected: cash, earned, result: resultMetric, vouchers: finance?.vouchers ? observed(finance.vouchers.vouchers.sold) : unknown("insufficient_data"),
    occupancy: unknown("no_historical_capacity"),
    conversion: funnel?.sessions ? observed(Math.round(conversions * 10000 / funnel.sessions), { known: conversions, eligible: funnel.sessions })
      : unknown("no_local_funnel_sessions")
  };
}

function createPlanning(database, transact, validDay, observe) {
  const goal = database.prepare("SELECT * FROM agenda_goals WHERE id = ?");
  const baseline = database.prepare("SELECT inputs, revision, updated_at FROM agenda_planning_baseline WHERE id = 1");
  function readBaseline() {
    const row = baseline.all()[0];
    return row ? { ...row, inputs: JSON.parse(row.inputs) } : null;
  }
  function tracker(clock) {
    const cache = new Map();
    return (entry, asOf = clock.day) => {
      const through = asOf < entry.ends_on ? asOf : entry.ends_on;
      const remainingDays = Math.max(0, span(dayAdd(asOf, 1) < entry.starts_on ? entry.starts_on : dayAdd(asOf, 1), entry.ends_on));
      const key = entry.starts_on + ":" + through;
      let metric = { value: null, quality: "unknown", reason: "not_started" };
      if (through >= entry.starts_on) {
        if (!cache.has(key)) cache.set(key, observe(entry.starts_on, through, clock));
        metric = cache.get(key)?.[entry.kind] ?? { value: null, quality: "unknown", reason: "insufficient_data" };
      }
      const usable = metric.value !== null && metric.quality !== "incomplete";
      const remaining = usable ? Math.max(0, entry.target - metric.value) : null;
      return { ...metric, through: through >= entry.starts_on ? through : null, days_left: remainingDays,
        achieved_percent: usable ? metric.value * 100 / entry.target : null, remaining,
        pace: remaining === null || rateKinds.has(entry.kind) ? null : remaining === 0 ? 0 : remainingDays ? remaining / remainingDays : null };
    };
  }

  function listing(period, cursor, clock) {
    const anchor = cursor && goal.all(cursor)[0];
    if (cursor && (!anchor || anchor.starts_on > period.to || anchor.ends_on < period.from)) return invalid;
    const rows = database.prepare(`SELECT * FROM agenda_goals WHERE starts_on <= ? AND ends_on >= ?
      AND (? IS NULL OR (starts_on, id) < (?, ?)) ORDER BY starts_on DESC, id DESC LIMIT ?`)
      .all(period.to, period.from, anchor?.id ?? null, anchor?.starts_on ?? null, anchor?.id ?? null, pageSize + 1);
    const summarize = tracker(clock);
    const page = rows.slice(0, pageSize);
    return result(200, { goals: page.map(row => ({ ...row, progress: summarize(row) })),
      after: rows.length > pageSize ? page.at(-1).id : null, baseline: readBaseline() });
  }
  function detail(id, clock) {
    if (!validId(id)) return invalid;
    const row = goal.all(id)[0];
    if (!row) return missing;
    const summarize = tracker(clock);
    const through = clock.day < row.ends_on ? clock.day : row.ends_on;
    const elapsed = span(row.starts_on, through);
    const points = [...new Set(elapsed > 0 ? [1, 2, 3, 4].map(part => dayAdd(row.starts_on, Math.ceil(elapsed * part / 4) - 1)) : [])];
    return result(200, { goal: { ...row, progress: summarize(row), evolution: points.map(day => ({ day, ...summarize(row, day) })) } });
  }
  function projection(clock) {
    const monday = goalPeriod("week", clock.day)[0];
    const weeks = [4, 3, 2, 1].map(offset => {
      const from = dayAdd(monday, -offset * 7), to = dayAdd(from, 6);
      const metric = observe(from, to, clock)?.completed;
      return { from, to, completed: metric?.quality === "observed" ? metric.value : null };
    });
    const total = weeks.reduce((sum, week) => sum + (week.completed ?? 0), 0);
    const sufficient = total >= 12 && weeks.every(week => week.completed > 0);
    return { weeks, sessions_week: sufficient ? total / weeks.length : null,
      sessions_month: sufficient ? total / weeks.length * 52 / 12 : null };
  }
  function report(from, to) {
    const items = Object.fromEntries(cadenceList.map(cadence => [cadence, 0]));
    for (const row of database.prepare(`SELECT cadence, COUNT(*) AS count
      FROM agenda_goals WHERE starts_on <= ? AND ends_on >= ? GROUP BY cadence`).all(to, from)) items[row.cadence] = row.count;
    return items;
  }
  return { listing, detail, report,
    write(input, clock) {
      if (!input || typeof input !== "object" || Array.isArray(input) || !Object.hasOwn(actions, input.action) ||
          Object.keys(input).some(key => key !== "action" && !actions[input.action].includes(key))) return invalid;
      if (input.action === "simulate" || input.action === "save_baseline") {
        const scenario = readScenario(input.inputs);
        if (!scenario) return invalid;
        const model = calculateScenario(scenario);
        if (input.action === "simulate") {
          const saved = readBaseline();
          const reference = saved ? calculateScenario(saved.inputs) : null;
          const keys = ["billing_minor", "costs_minor", "result_minor", "fixed_minor", "variable_minor", "commission_minor",
            "price_per_session_minor", "contribution_minor", "hours_month", "break_even_sessions", "break_even_hours"];
          return result(200, { model, reference,
            difference: reference ? Object.fromEntries(keys.map(key => [key,
              model[key] === null || reference[key] === null ? null : model[key] - reference[key]])) : null,
            projection: projection(clock) });
        }
        if (!integer(input.revision, 0, Number.MAX_SAFE_INTEGER - 1)) return invalid;
        return transact(() => {
          const saved = readBaseline();
          if ((saved?.revision ?? 0) !== input.revision) return conflict;
          database.prepare(`INSERT INTO agenda_planning_baseline(id, inputs, revision, updated_at) VALUES (1, ?, 1, ?)
            ON CONFLICT(id) DO UPDATE SET inputs = excluded.inputs, revision = revision + 1, updated_at = excluded.updated_at`)
            .run(JSON.stringify(scenario), clock.now);
          return result(200, { baseline: readBaseline(), model });
        });
      }
      if (input.action !== "save_goal" || !kindList.includes(input.kind) || !cadenceList.includes(input.cadence) ||
          !validDay(input.day) || input.day < "2000-01-01" || input.day > "2099-12-31" ||
          !integer(input.target, 1, rateKinds.has(input.kind) ? 10000 : moneyKinds.has(input.kind) ? maxMinor : 1000000) ||
          !integer(input.revision, 0, Number.MAX_SAFE_INTEGER - 1)) return invalid;
      const [start, end] = goalPeriod(input.cadence, input.day);
      return transact(() => {
        const current = database.prepare("SELECT * FROM agenda_goals WHERE kind = ? AND cadence = ? AND starts_on = ?")
          .all(input.kind, input.cadence, start)[0];
        if ((current?.revision ?? 0) !== input.revision) return conflict;
        const id = current?.id ?? randomUUID();
        database.prepare(`INSERT INTO agenda_goals(id, kind, cadence, starts_on, ends_on, target, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(kind, cadence, starts_on)
          DO UPDATE SET target = excluded.target, revision = agenda_goals.revision + 1, updated_at = excluded.updated_at`)
          .run(id, input.kind, input.cadence, start, end, input.target, clock.now, clock.now);
        return result(current ? 200 : 201, { goal: goal.all(id)[0] });
      });
    }
  };
}

module.exports = { migratePlanning, createPlanning, calculateScenario, goalPeriod, observedGoals, validId };
