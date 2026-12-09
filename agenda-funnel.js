const { createHash } = require("node:crypto");

const browserEvents = ["visit", "service_view", "book_click", "booking_open", "service_select",
  "date_select", "slot_select", "request_start", "whatsapp_click"];
const serverEvents = ["hold_created", "confirmed", "completed"];
const stages = ["visit", "booking_open", "request_start", ...serverEvents];
const allEvents = [...browserEvents, ...serverEvents];
const pages = new Set(["links", "massage"]);
const sessionFormat = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const tagFormat = /^[a-z][a-z0-9_-]{0,47}$/;
const maxSessions = 10000;
const sessionWindowMs = 30 * 60000;
const sessionMaxMs = 8 * 3600000;
const outcomeWindowMs = 90 * 86400000;
const invalid = { status: 400, body: { error: "input" } };
const response = (status, body) => ({ status, body });
const valid = (value, pattern) => typeof value === "string" && pattern.test(value);
const hash = (domain, value) => createHash("sha256").update("tosilab-local-funnel-v1:" + domain + ":" + value).digest("hex");
const isLoopback = hostname => ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
const active = (row, now) => row && now - row.last_seen_at < sessionWindowMs && now - row.started_at < sessionMaxMs;

function initFunnel(database, transact, now) {
  transact(() => {
    const version = "local-funnel-v13";
    if (database.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").all(version).length) return;
    database.exec(`CREATE TABLE agenda_funnel_sessions (
      session_key TEXT PRIMARY KEY NOT NULL, entry TEXT NOT NULL CHECK (entry IN ('links', 'massage')),
      day TEXT NOT NULL, started_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL,
      channel TEXT, campaign_id TEXT, campaign_name TEXT
    )`);
    database.exec("CREATE INDEX funnel_by_day ON agenda_funnel_sessions(day, session_key)");
    database.exec(`CREATE TABLE agenda_funnel_events (
      session_key TEXT NOT NULL REFERENCES agenda_funnel_sessions(session_key),
      kind TEXT NOT NULL CHECK (kind IN ('${allEvents.join("','")}')),
      occurred_at INTEGER NOT NULL, PRIMARY KEY (session_key, kind)
    )`);
    database.exec(`CREATE TABLE agenda_funnel_bookings (
      booking_key TEXT PRIMARY KEY NOT NULL, session_key TEXT NOT NULL REFERENCES agenda_funnel_sessions(session_key)
    )`);
    database.exec("CREATE INDEX funnel_booking_session ON agenda_funnel_bookings(session_key)");
    database.prepare("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)").run(version, now);
  });
}

function createFunnel(database, transact, daysAt) {
  const session = database.prepare("SELECT * FROM agenda_funnel_sessions WHERE session_key = ?");
  const campaign = database.prepare(`SELECT id, name, channel FROM agenda_campaigns
    WHERE utm_source = ? AND utm_medium = ? AND utm_campaign = ? AND archived_at IS NULL`);
  const event = database.prepare(`INSERT OR IGNORE INTO agenda_funnel_events(session_key, kind, occurred_at) VALUES (?, ?, ?)`);
  const lookup = database.prepare("SELECT session_key FROM agenda_funnel_bookings WHERE booking_key = ?");

  function ingest(input, now) {
    if (!input || Array.isArray(input) || !pages.has(input.page) || !valid(input.session, sessionFormat) ||
        !Array.isArray(input.events) || input.events.length === 0 || input.events.length > browserEvents.length ||
        new Set(input.events).size !== input.events.length || !input.events.every(kind => browserEvents.includes(kind)) ||
        Object.keys(input).some(key => !["page", "session", "events", "campaign"].includes(key))) return invalid;
    if (input.campaign !== undefined && (!Array.isArray(input.campaign) || input.campaign.length !== 3 ||
        !input.campaign.every(item => valid(item, tagFormat)))) return invalid;
    const key = hash("session", input.session);
    return transact(() => {
      const existing = session.all(key)[0];
      if (existing && !active(existing, now)) return response(409, { error: "session_expired" });
      if (!existing) {
        if (!input.events.includes("visit")) return invalid;
        const [size] = database.prepare("SELECT COUNT(*) AS count FROM agenda_funnel_sessions").all();
        if (size.count >= maxSessions) return response(429, { error: "local_capacity" });
        const match = input.campaign && campaign.all(...input.campaign)[0];
        database.prepare(`INSERT INTO agenda_funnel_sessions
          (session_key, entry, day, started_at, last_seen_at, channel, campaign_id, campaign_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(key, input.page, daysAt(now).day, now, now, match?.channel ?? null, match?.id ?? null, match?.name ?? null);
      } else {
        database.prepare("UPDATE agenda_funnel_sessions SET last_seen_at = MAX(last_seen_at, ?) WHERE session_key = ?").run(now, key);
      }
      for (const kind of input.events) event.run(key, kind, now);
      return response(200, { ok: true });
    });
  }

  function hold(id, sessionId, now) {
    if (!valid(sessionId, sessionFormat)) return;
    const key = hash("session", sessionId);
    transact(() => {
      const entry = session.all(key)[0];
      if (!active(entry, now)) return;
      const booking = hash("booking", id);
      const existing = lookup.all(booking)[0];
      if (existing && existing.session_key !== key) return;
      const [size] = database.prepare("SELECT COUNT(*) AS count FROM agenda_funnel_bookings WHERE session_key = ?").all(key);
      if (!existing && size.count >= 4) return;
      database.prepare("INSERT OR IGNORE INTO agenda_funnel_bookings(booking_key, session_key) VALUES (?, ?)").run(booking, key);
      event.run(key, "hold_created", now);
    });
  }

  function outcome(id, kind, now) {
    if (kind !== "confirmed" && kind !== "completed") return;
    transact(() => {
      const [entry] = database.prepare(`SELECT s.session_key, s.started_at FROM agenda_funnel_bookings b
        JOIN agenda_funnel_sessions s ON s.session_key = b.session_key WHERE b.booking_key = ?`).all(hash("booking", id));
      if (entry && now - entry.started_at <= outcomeWindowMs) event.run(entry.session_key, kind, now);
    });
  }

  function report(from, to) {
    const totals = Object.fromEntries(allEvents.map(kind => [kind, 0]));
    const core = stages.map(kind => ({ kind, reached: 0 }));
    const byEntry = new Map(), byDay = new Map(), byCampaign = new Map();
    const rows = database.prepare(`SELECT s.entry, s.day, s.channel, s.campaign_id, s.campaign_name,
        group_concat(e.kind, ',') AS events
      FROM agenda_funnel_sessions s JOIN agenda_funnel_events e ON e.session_key = s.session_key
      WHERE s.day BETWEEN ? AND ? GROUP BY s.session_key ORDER BY s.day, s.session_key`).all(from, to);
    for (const row of rows) {
      const reached = new Set(row.events.split(","));
      for (const kind of reached) totals[kind]++;
      for (const stage of core) {
        if (!reached.has(stage.kind)) break;
        stage.reached++;
      }
      for (const [target, key, dimensions] of [
        [byEntry, row.entry, { entry: row.entry }], [byDay, row.day, { day: row.day }],
        [byCampaign, row.campaign_id ?? "", { campaign: row.campaign_name, channel: row.channel }]
      ]) {
        const bucket = target.get(key) ?? { ...dimensions, visits: 0, created: 0, confirmed: 0, completed: 0 };
        bucket.visits++;
        if (reached.has("hold_created")) bucket.created++;
        if (reached.has("confirmed")) bucket.confirmed++;
        if (reached.has("completed")) bucket.completed++;
        target.set(key, bucket);
      }
    }
    const steps = core.map((step, i) => {
      const previous = i > 0 ? core[i - 1].reached : null;
      return { ...step, previous, conversion: previous ? step.reached / previous : null,
        notObserved: previous === null ? null : previous - step.reached };
    });
    return { from, to, sessions: rows.length, totals, steps,
      entry: [...byEntry.values()], days: [...byDay.values()], campaigns: [...byCampaign.values()] };
  }

  return { ingest, hold, outcome, report };
}

module.exports = { initFunnel, createFunnel, isLoopback };
