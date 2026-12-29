const { randomUUID } = require("node:crypto");

const clientVersion = "clients-v6";
const pageSize = 30;
const clientColumns = "id, first_name, last_name, phone, email, created_at, updated_at, archived_at, communication_consent_at, revision";
const isId = value => typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
const nameKey = value => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/\s+/g, " ");

function migrateClients(database, transact, now) {
  transact(() => {
    if (database.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").all(clientVersion).length) return;
    database.exec(`CREATE TABLE IF NOT EXISTS agenda_clients (
      id TEXT PRIMARY KEY NOT NULL, first_name TEXT NOT NULL, last_name TEXT NOT NULL,
      name_key TEXT NOT NULL, reverse_name_key TEXT NOT NULL, phone TEXT, phone_key TEXT,
      email TEXT, email_key TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
      archived_at INTEGER, communication_consent_at INTEGER, revision INTEGER NOT NULL DEFAULT 1
    )`);
    database.exec("CREATE INDEX IF NOT EXISTS clients_by_name ON agenda_clients(name_key, id)");
    database.exec("CREATE INDEX IF NOT EXISTS clients_by_phone ON agenda_clients(phone_key)");
    database.exec("CREATE INDEX IF NOT EXISTS clients_by_email ON agenda_clients(email_key)");
    database.exec("CREATE INDEX IF NOT EXISTS clients_by_reverse_name ON agenda_clients(reverse_name_key)");
    database.prepare("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)").run(clientVersion, now);
  });
  transact(() => {
    const version = "client-links-v7";
    if (database.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").all(version).length) return;
    for (const table of ["appointments", "appointment_history"]) {
      if (!database.prepare(`PRAGMA table_info(${table})`).all().some(column => column.name === "client_id")) {
        database.exec(`ALTER TABLE ${table} ADD COLUMN client_id TEXT REFERENCES agenda_clients(id)`);
      }
      database.exec(`CREATE INDEX IF NOT EXISTS ${table}_by_client ON ${table}(client_id, day, time, id) WHERE client_id IS NOT NULL`);
    }
    if (!database.prepare("PRAGMA table_info(agenda_clients)").all().some(column => column.name === "merged_into")) {
      database.exec("ALTER TABLE agenda_clients ADD COLUMN merged_into TEXT REFERENCES agenda_clients(id)");
    }
    database.exec(`CREATE TABLE IF NOT EXISTS agenda_client_merges (
      source_id TEXT PRIMARY KEY NOT NULL REFERENCES agenda_clients(id),
      target_id TEXT NOT NULL REFERENCES agenda_clients(id), merged_at INTEGER NOT NULL,
      active_count INTEGER NOT NULL, history_count INTEGER NOT NULL CHECK (history_count >= 0)
    )`);
    database.prepare("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)").run(version, now);
  });
}

function textValue(value, max, nullable = false) {
  if (value == null) return nullable ? null : undefined;
  if (typeof value !== "string" || /[\p{Cc}\p{Cf}]/u.test(value)) return;
  const result = value.trim().replace(/\s+/g, " ");
  if (result.length > max) return;
  return result || (nullable ? null : undefined);
}

function readFields(input) {
  const first = textValue(input.first_name, 80);
  const last = textValue(input.last_name, 80);
  const phone = textValue(input.phone, 32, true);
  const email = textValue(input.email, 180, true);
  if (!first || !last || !nameKey(first) || !nameKey(last) || phone === undefined || email === undefined ||
      typeof input.communication_consent !== "boolean") return;
  const phoneKey = phone?.replace(/\D/g, "") ?? null;
  if (phone && (!/^\+?[0-9 ().-]+$/.test(phone) || phoneKey.length < 6 || phoneKey.length > 18)) return;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
  return { values: [first, last, nameKey(first + " " + last), nameKey(last + " " + first),
    phone, phoneKey, email, email?.toLowerCase() ?? null], consent: input.communication_consent };
}

function createClients(database, transact, partsAt, validDay) {
  const read = database.prepare(`SELECT ${clientColumns}, merged_into FROM agenda_clients WHERE id = ?`);
  const duplicates = database.prepare(`SELECT c.id, c.first_name, c.last_name, c.archived_at,
    (c.name_key = s.name_key OR c.reverse_name_key = s.name_key) AS same_name,
    COALESCE(c.phone_key = s.phone_key, 0) AS same_phone,
    COALESCE(c.email_key = s.email_key, 0) AS same_email
    FROM agenda_clients s JOIN agenda_clients c ON c.id <> s.id AND
      (c.name_key = s.name_key OR c.reverse_name_key = s.name_key OR c.phone_key = s.phone_key OR c.email_key = s.email_key)
    WHERE s.id = ? AND c.merged_into IS NULL ORDER BY c.archived_at IS NOT NULL, c.name_key, c.id LIMIT 20`);
  const conflict = { status: 409, body: { error: "client_conflict" } };
  const missing = { status: 404, body: { error: "client_not_found" } };
  const invalid = { status: 400, body: { error: "input" } };
  const bookingId = value => typeof value === "string" && value.length > 0 && value.length <= 128 && /^[\w-]+$/.test(value);
  const appointmentTables = ["appointments", "appointment_history"];
  const sessionColumns = `id, day, time, status, client_name, start_at_ms, end_at_ms, service_id, service_name_snapshot,
    service_price_snapshot, service_price_mode_snapshot, service_duration_snapshot`;
  const sessions = `WITH sessions AS (
    SELECT ${sessionColumns} FROM appointments WHERE client_id = ? AND record_type = 'booking'
    UNION ALL
    SELECT ${sessionColumns} FROM appointment_history_visible h WHERE client_id = ? AND record_type = 'booking'
      AND NOT EXISTS (SELECT 1 FROM appointments a WHERE a.id = h.id)
  )`;
  function frequency(id, now, from = null, to = null) {
    const clock = partsAt(now);
    const [summary] = database.prepare(`WITH completed AS (
      SELECT day, time, id, start_at_ms FROM appointment_history_visible
      WHERE client_id = ? AND status = 'completed' AND record_type = 'booking'
      UNION ALL
      SELECT day, time, id, start_at_ms FROM appointments a
      WHERE client_id = ? AND status = 'completed' AND record_type = 'booking'
        AND NOT EXISTS (SELECT 1 FROM appointment_history h WHERE h.id = a.id)
    ), visits AS (
      SELECT day, time, id, julianday(day) AS stamp FROM completed
      WHERE (? IS NULL OR day >= ?) AND (? IS NULL OR day <= ?)
        AND strftime('%Y-%m-%d', day, '+0 days') = day AND time GLOB '[0-2][0-9]:[0-5][0-9]' AND time < '24:00'
        AND (CASE WHEN start_at_ms > 0 THEN start_at_ms <= ? ELSE day || time <= ? END)
    ), gaps AS (
      SELECT stamp - LAG(stamp) OVER (ORDER BY day, time, id) AS gap FROM visits
    ), ranked AS (
      SELECT gap, ROW_NUMBER() OVER (ORDER BY gap) AS ordinal, COUNT(*) OVER () AS size
      FROM gaps WHERE gap IS NOT NULL
    )
    SELECT (SELECT COUNT(*) FROM visits) AS completed, COUNT(*) AS intervals, AVG(gap) AS mean,
      AVG(CASE WHEN ordinal IN ((size + 1) / 2, (size + 2) / 2) THEN gap END) AS median FROM ranked`)
      .all(id, id, from, from, to, to, now, clock.day + clock.time);
    return { from, to, ...summary };
  }
  function profile(id, after, now) {
    const result = detail(id);
    if (result.status !== 200) return result;
    const anchor = after && database.prepare(`${sessions} SELECT day, time, id FROM sessions WHERE id = ?`).all(id, id, after)[0];
    if (after && !anchor) return invalid;
    const history = database.prepare(`${sessions} SELECT * FROM sessions
      WHERE (? IS NULL OR (day, time, id) < (?, ?, ?)) ORDER BY day DESC, time DESC, id DESC LIMIT ?`)
      .all(id, id, anchor?.id ?? null, anchor?.day ?? null, anchor?.time ?? null, anchor?.id ?? null, pageSize + 1);
    const [counts] = database.prepare(`${sessions} SELECT COUNT(*) AS total,
      COUNT(CASE WHEN status = 'completed' THEN 1 END) AS completed,
      COUNT(CASE WHEN status = 'cancelled' THEN 1 END) AS cancelled,
      COUNT(CASE WHEN status = 'no_show' THEN 1 END) AS no_show,
      COALESCE(SUM(CASE WHEN status = 'completed' AND service_price_mode_snapshot = 'fixed' AND service_price_snapshot >= 0
        THEN service_price_snapshot END), 0) AS known_historical_value,
      COUNT(CASE WHEN status = 'completed' AND (service_price_mode_snapshot = 'free' OR
        (service_price_mode_snapshot = 'fixed' AND service_price_snapshot >= 0)) THEN 1 END) AS known_price_count
      FROM sessions`).all(id, id);
    function boundary(direction) {
      return database.prepare(`${sessions} SELECT * FROM sessions WHERE status = 'completed'
        ORDER BY day ${direction}, time ${direction}, id ${direction} LIMIT 1`).all(id, id)[0] ?? null;
    }
    const nextAppointment = database.prepare(`${sessions} SELECT * FROM sessions
      WHERE status IN ('confirmed', 'pending') AND start_at_ms > ? ORDER BY start_at_ms, id LIMIT 1`).all(id, id, now)[0];
    const services = database.prepare(`${sessions} SELECT service_id, service_name_snapshot, COUNT(*) AS total
      FROM sessions WHERE status = 'completed' AND (service_id IS NOT NULL OR service_name_snapshot IS NOT NULL)
      GROUP BY service_id, service_name_snapshot ORDER BY total DESC, service_name_snapshot, service_id`).all(id, id);
    const next = history.length > pageSize ? (history.pop(), history.at(-1).id) : null;
    return { ...result, body: { ...result.body, history, next, counts, services, frequency: frequency(id, now),
      first_session: boundary("ASC"), last_session: boundary("DESC"), next_appointment: nextAppointment ?? null } };
  }

  function active(id) {
    return isId(id) && Boolean(database.prepare("SELECT 1 FROM agenda_clients WHERE id = ? AND archived_at IS NULL").all(id).length);
  }

  function merge(input, now) {
    const { id, revision, target_id, target_revision } = input;
    if (!isId(target_id) || id === target_id || !Number.isSafeInteger(target_revision) || target_revision < 1) return invalid;
    const source = read.all(id)[0];
    const target = read.all(target_id)[0];
    if (!source || !target) return missing;
    if (source.merged_into || target.archived_at !== null || source.revision !== revision || target.revision !== target_revision) return conflict;
    const [activeCount, historyCount] = appointmentTables.map(table =>
      database.prepare(`UPDATE ${table} SET client_id = ? WHERE client_id = ? RETURNING id`).all(target_id, id).length);
    database.prepare(`INSERT INTO agenda_client_merges(source_id, target_id, merged_at, active_count, history_count)
      VALUES (?, ?, ?, ?, ?)`).run(id, target_id, now, activeCount, historyCount);
    database.prepare(`UPDATE agenda_clients SET archived_at = COALESCE(archived_at, ?), updated_at = ?,
      merged_into = ?, communication_consent_at = NULL, revision = revision + 1 WHERE id = ?`).run(now, now, target_id, id);
    database.prepare("UPDATE agenda_clients SET updated_at = ?, revision = revision + 1 WHERE id = ?").run(now, target_id);
    const result = detail(target_id);
    return { ...result, body: { ...result.body, merge: { source_id: id, target_id, active_count: activeCount, history_count: historyCount } } };
  }

  function link(input) {
    const { id, client_id, expected_client_id } = input;
    if (!bookingId(id) || (client_id !== null && !isId(client_id)) ||
        (expected_client_id !== null && !isId(expected_client_id))) return invalid;
    if (client_id !== null && !active(client_id)) return conflict;
    for (const table of appointmentTables) {
      const source = table === "appointment_history" ? "appointment_history_visible" : table;
      const row = database.prepare(`SELECT client_id, record_type FROM ${source} WHERE id = ?`).all(id)[0];
      if (!row) continue;
      if (row.record_type !== "booking" || row.client_id !== expected_client_id) return conflict;
      database.prepare(`UPDATE ${table} SET client_id = ? WHERE id = ?`).run(client_id, id);
      return { status: 200, body: { ok: true, client_id } };
    }
    return missing;
  }
  function detail(id) {
    const client = read.all(id)[0];
    return client ? { status: 200, body: { client, possible_duplicates: duplicates.all(id) } } : missing;
  }

  function list({ q, state = "active", after: cursor }) {
    const query = textValue(q, 160, true);
    if (query === undefined || !["active", "archived", "all"].includes(state) || (cursor != null && !isId(cursor))) return invalid;
    const key = nameKey(query || "");
    const phone = query && /^\+?[0-9 ().-]+$/.test(query) ? query.replace(/\D/g, "") : "";
    const anchor = cursor ? database.prepare("SELECT name_key, id FROM agenda_clients WHERE id = ?").all(cursor)[0] : null;
    if (cursor && !anchor) return invalid;
    const clients = database.prepare(`SELECT ${clientColumns}, merged_into FROM agenda_clients
      WHERE (? = 'all' OR (archived_at IS NULL) = (? = 'active'))
        AND (? = '' OR instr(name_key, ?) > 0 OR instr(reverse_name_key, ?) > 0 OR (? <> '' AND instr(phone_key, ?) > 0))
        AND (? IS NULL OR (name_key, id) > (?, ?))
      ORDER BY name_key, id LIMIT ?`).all(state, state, key, key, key, phone, phone,
      anchor?.id ?? null, anchor?.name_key ?? null, anchor?.id ?? null, pageSize + 1);
    const hasMore = clients.length > pageSize;
    if (hasMore) clients.pop();
    return { status: 200, body: { clients, next: hasMore ? clients.at(-1).id : null } };
  }

  return {
    active,
    list(params, now) {
      const id = params.get("id");
      if ([...params.keys()].some(param => !["id", "state", "after", "profile", "frequency", "from", "to"].includes(param) || params.getAll(param).length !== 1)) return invalid;
      if (params.has("frequency") || params.has("from") || params.has("to")) {
        const from = params.get("from");
        const to = params.get("to");
        if (params.get("frequency") !== "1" || !isId(id) || params.has("profile") || params.has("state") || params.has("after") ||
            !validDay(from) || !validDay(to) || from > to) return invalid;
        if (!read.all(id).length) return missing;
        return { status: 200, body: { frequency: frequency(id, now, from, to) } };
      }
      if (id !== null) {
        if (!isId(id)) return invalid;
        if (params.get("profile") !== "1") return detail(id);
        const after = params.get("after");
        return after === null || bookingId(after) ? profile(id, after, now) : invalid;
      }
      return list({ state: params.get("state") ?? undefined, after: params.get("after") });
    },
    write(input, now) {
      if (!input || typeof input !== "object" || Array.isArray(input)) return invalid;
      const { action, id, revision } = input;
      if (typeof action !== "string") return invalid;
      // Search terms may contain personal data; keep them out of request URLs.
      if (action === "search") return Object.keys(input).every(key => ["action", "q", "state", "after"].includes(key)) ? list(input) : invalid;
      if (action === "link") return Object.keys(input).every(key => ["action", "id", "client_id", "expected_client_id"].includes(key))
        ? transact(() => link(input)) : invalid;
      const fields = ["first_name", "last_name", "phone", "email", "communication_consent"];
      const actions = { create: fields, update: ["id", "revision", ...fields], archive: ["id", "revision"],
        merge: ["id", "revision", "target_id", "target_revision"] };
      if (!Object.hasOwn(actions, action) || Object.keys(input).some(key => key !== "action" && !actions[action].includes(key))) return invalid;
      const needsFields = action === "create" || action === "update";
      const data = needsFields ? readFields(input) : null;
      if (needsFields && !data) return invalid;
      if (action !== "create" && (!isId(id) || !Number.isSafeInteger(revision) || revision < 1)) return invalid;
      return transact(() => {
        if (action === "merge") return merge(input, now);
        if (action === "create") {
          const clientId = randomUUID();
          database.prepare(`INSERT INTO agenda_clients
            (id, first_name, last_name, name_key, reverse_name_key, phone, phone_key, email, email_key,
             created_at, updated_at, communication_consent_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(clientId, ...data.values, now, now, data.consent ? now : null);
          return { ...detail(clientId), status: 201 };
        }
        const existing = read.all(id)[0];
        if (!existing) return missing;
        if (existing.revision !== revision || existing.archived_at !== null) return conflict;
        if (action === "archive") {
          database.prepare("UPDATE agenda_clients SET archived_at = ?, updated_at = ?, revision = revision + 1 WHERE id = ?")
            .run(now, now, id);
        } else {
          const sameContact = existing.phone === data.values[4] && existing.email === data.values[6];
          const consentAt = data.consent && sameContact ? (existing.communication_consent_at ?? now) : null;
          database.prepare(`UPDATE agenda_clients SET first_name = ?, last_name = ?, name_key = ?, reverse_name_key = ?,
            phone = ?, phone_key = ?, email = ?, email_key = ?, updated_at = ?, communication_consent_at = ?,
            revision = revision + 1 WHERE id = ?`).run(...data.values, now, consentAt, id);
        }
        return detail(id);
      });
    }
  };
}

module.exports = { createClients, migrateClients };
