const { randomUUID, createHash } = require("node:crypto");

const maxSessions = 8;
const limitError = retryAt => ({ status: 429, retryAt });
const failure = (status, error) => ({ status, body: { error } });
const success = (status, body) => ({ status, body });
const hash = (...values) => createHash("sha256").update(JSON.stringify(values)).digest("hex");
const opaque = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const validCount = value => Number.isInteger(value) && value >= 2 && value <= maxSessions;

function migratePacks(db, transact, now) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS agenda_pack_settings (
      service_id TEXT PRIMARY KEY NOT NULL REFERENCES booking_catalog(id),
      sessions INTEGER NOT NULL CHECK (sessions BETWEEN 2 AND 8)
    );
    CREATE TABLE IF NOT EXISTS agenda_pack_orders (
      id TEXT PRIMARY KEY NOT NULL,
      origin_key TEXT,
      selection_hash TEXT,
      state TEXT NOT NULL CHECK (state IN ('held','confirmed','expired')),
      service_id TEXT NOT NULL,
      service_name TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL,
      session_count INTEGER NOT NULL CHECK (session_count BETWEEN 2 AND 8),
      held_count INTEGER NOT NULL CHECK (held_count BETWEEN 1 AND session_count),
      total_minor INTEGER NOT NULL CHECK (total_minor >= 0),
      client_name TEXT,
      client_id TEXT REFERENCES agenda_clients(id),
      created_at INTEGER NOT NULL,
      expires INTEGER NOT NULL,
      confirmed_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS agenda_packs_active_origin ON agenda_pack_orders(origin_key, expires) WHERE state = 'held';
    CREATE INDEX IF NOT EXISTS agenda_packs_expiration ON agenda_pack_orders(state, expires);
    CREATE TABLE IF NOT EXISTS agenda_pack_sessions (
      pack_id TEXT NOT NULL REFERENCES agenda_pack_orders(id) ON DELETE CASCADE,
      number INTEGER NOT NULL CHECK (number BETWEEN 1 AND 8),
      appointment_id TEXT UNIQUE,
      PRIMARY KEY (pack_id, number)
    );
    CREATE INDEX IF NOT EXISTS agenda_pack_orders_recent ON agenda_pack_orders(created_at DESC, id DESC);
    CREATE TABLE IF NOT EXISTS agenda_pack_visits (
      appointment_id TEXT PRIMARY KEY NOT NULL,
      pack_id TEXT NOT NULL,
      number INTEGER NOT NULL,
      day TEXT NOT NULL, time TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending','confirmed','completed','cancelled','no_show','expired')),
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (pack_id, number) REFERENCES agenda_pack_sessions(pack_id, number) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS agenda_pack_visits_by_slot ON agenda_pack_visits(pack_id, number);
  `);
  const version = "pack-session-lifecycle-v1";
  transact(() => {
    if (db.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").all(version).length) return;
    db.exec(`
      INSERT OR IGNORE INTO agenda_pack_visits (appointment_id, pack_id, number, day, time, status, updated_at)
      SELECT s.appointment_id, s.pack_id, s.number, COALESCE(a.day, h.day), COALESCE(a.time, h.time),
        COALESCE(a.status, h.status), COALESCE(a.updated_at, h.updated_at, p.created_at)
      FROM agenda_pack_sessions s JOIN agenda_pack_orders p ON p.id = s.pack_id
      LEFT JOIN appointments a ON a.id = s.appointment_id
      LEFT JOIN appointment_history h ON h.id = s.appointment_id
      WHERE COALESCE(a.status, h.status) IN ('pending','confirmed','completed','cancelled','no_show','expired');
      UPDATE agenda_pack_sessions SET appointment_id = NULL WHERE EXISTS (
        SELECT 1 FROM agenda_pack_visits v WHERE v.appointment_id = agenda_pack_sessions.appointment_id
          AND v.status IN ('cancelled','no_show')
      );
    `);
    db.prepare("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)").run(version, now);
  });
}

function cleanPacks(db, now, retentionMs) {
  db.prepare(`UPDATE agenda_pack_visits SET status = 'expired', updated_at = (
      SELECT expires FROM agenda_pack_orders WHERE id = agenda_pack_visits.pack_id
    ) WHERE status = 'pending' AND pack_id IN (SELECT id FROM agenda_pack_orders WHERE state = 'held' AND expires <= ?)`).run(now);
  db.prepare(`UPDATE agenda_pack_orders SET state = 'expired', origin_key = NULL, selection_hash = NULL, client_name = NULL
    WHERE state = 'held' AND expires <= ?`).run(now);
  db.prepare("DELETE FROM agenda_pack_orders WHERE state = 'expired' AND expires <= ?").run(now - retentionMs);
}

function createPacks(db, { transact, resolveSlots, reserve, activeClient, attempts, singles, nextSingle, recordAttempt,
  normalizeClientName, validDay, timeToMinutes, limits, holdMinutes }) {
  const configuration = db.prepare("SELECT sessions FROM agenda_pack_settings WHERE service_id = ?");
  const getService = db.prepare(`SELECT c.id, c.name, c.price, c.price_mode, c.duration_minutes, s.sessions
    FROM booking_catalog c JOIN agenda_pack_settings s ON s.service_id = c.id
    WHERE c.id = ? AND c.active = 1 AND c.archived = 0 AND c.show_in_booking = 1
      AND c.service_type = 'pack' AND c.booking_mode = 'appointment'`);
  const getOrder = db.prepare("SELECT * FROM agenda_pack_orders WHERE id = ?");
  const active = db.prepare(`SELECT COUNT(*) AS count, COALESCE(SUM(held_count), 0) AS slots, MIN(expires) AS expiry
    FROM agenda_pack_orders WHERE origin_key = ? AND state = 'held' AND expires > ?`);
  const orderSessions = db.prepare(`SELECT s.number, s.appointment_id, COALESCE(a.status, v.status) AS status,
    COALESCE(a.day, v.day) AS day, COALESCE(a.time, v.time) AS time, a.expires
    FROM agenda_pack_sessions s LEFT JOIN appointments a ON a.id = s.appointment_id
    LEFT JOIN agenda_pack_visits v ON v.appointment_id = s.appointment_id WHERE s.pack_id = ? ORDER BY s.number`);
  const packForBooking = db.prepare(`SELECT p.id, p.state, v.number, v.status FROM agenda_pack_visits v
    JOIN agenda_pack_orders p ON p.id = v.pack_id WHERE v.appointment_id = ?`);
  const storeVisit = db.prepare(`INSERT INTO agenda_pack_visits (appointment_id, pack_id, number, day, time, status, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`);
  const replaceVisit = db.prepare(`UPDATE agenda_pack_visits SET day = ?, time = ?, status = ?, updated_at = ?
    WHERE appointment_id = ? RETURNING appointment_id`);
  const activeByOrigin = (origin, now) => active.all(origin, now)[0];
  const eligible = service => service && Number.isInteger(service.duration_minutes) && service.duration_minutes > 0 &&
    (service.price_mode === "free" || (service.price_mode === "fixed" && Number.isSafeInteger(service.price) && service.price >= 0));

  function configure(input) {
    if (!Object.keys(input).every(key => ["action", "service", "sessions"].includes(key)) ||
        typeof input.service !== "string" || (input.sessions !== null && !validCount(input.sessions))) return failure(400, "input");
    return transact(() => {
      const row = db.prepare("SELECT service_type FROM booking_catalog WHERE id = ?").all(input.service)[0];
      if (row?.service_type !== "pack") return failure(404, "service_unavailable");
      if (input.sessions === null) {
        db.prepare("DELETE FROM agenda_pack_settings WHERE service_id = ?").run(input.service);
      } else {
        db.prepare(`INSERT INTO agenda_pack_settings (service_id, sessions) VALUES (?, ?)
          ON CONFLICT(service_id) DO UPDATE SET sessions = excluded.sessions`).run(input.service, input.sessions);
      }
      return success(200, { service: input.service, sessions: input.sessions });
    });
  }

  function publicResult(order, rows) {
    return {
      id: order.id, expires: order.expires, session_count: order.session_count,
      sessions: rows.filter(row => row.appointment_id).map(({ number, day, time }) => ({ number, day, time }))
    };
  }

  function hold(input, origin, now, today, maxDay) {
    const { service: serviceId, mode, slots, client_name: name, attempt_id: attemptId } = input || {};
    if (!input || !Object.keys(input).every(key => ["service", "mode", "slots", "client_name", "attempt_id"].includes(key)) ||
        typeof serviceId !== "string" || !serviceId || serviceId.length > 100 ||
        !["first", "all"].includes(mode) || !Array.isArray(slots) || slots.length < 1 || slots.length > maxSessions ||
        typeof attemptId !== "string" || !/^[a-f0-9]{32}$/.test(attemptId) ||
        slots.some(slot => !slot || Object.keys(slot).length !== 2 || !validDay(slot.day) ||
          slot.day < today || slot.day > maxDay || timeToMinutes(slot.time) === null)) return failure(400, "input");
    const clientName = normalizeClientName(name);
    if (!clientName) return failure(400, "client_name");
    const selection = slots.map(({ day, time }) => ({ day, time }))
      .sort((a, b) => (a.day + a.time).localeCompare(b.day + b.time));
    const id = hash("pack-order-v1", origin, attemptId);
    const selectionHash = hash("pack-selection-v1", serviceId, mode, selection, clientName);
    return transact(() => {
      const existing = getOrder.all(id)[0];
      if (existing) {
        if (existing.state !== "held" || existing.expires <= now || existing.selection_hash !== selectionHash) {
          return failure(409, "pack_stale");
        }
        return success(200, publicResult(existing, orderSessions.all(id)));
      }
      const recent = attempts.all("hold", origin, now - limits.holdWindowMs);
      if (recent.length >= limits.holdAttempts) return limitError(recent[0].occurred_at + limits.holdWindowMs);
      const pack = activeByOrigin(origin, now);
      const individualCount = singles.all(now, origin)[0].count;
      if (pack.count) return limitError(pack.expiry);
      if (individualCount >= limits.activeHolds || individualCount + slots.length > maxSessions) {
        return limitError(nextSingle.all(now, origin)[0].expires);
      }
      recordAttempt.run("hold", origin, now);
      const service = getService.all(serviceId)[0];
      if (!eligible(service)) return failure(409, "service_unavailable");
      if (selection.length !== (mode === "first" ? 1 : service.sessions)) return failure(400, "pack_count");
      const resolved = resolveSlots(selection, service, now);
      if (!resolved) return failure(409, "unavailable");
      const expires = now + holdMinutes * 60000;
      db.prepare(`INSERT INTO agenda_pack_orders
        (id, origin_key, selection_hash, state, service_id, service_name, duration_minutes, session_count, held_count, total_minor,
         client_name, created_at, expires) VALUES (?, ?, ?, 'held', ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, origin, selectionHash, serviceId, service.name, service.duration_minutes, service.sessions, selection.length,
          service.price_mode === "free" ? 0 : service.price * 100, clientName, now, expires);
      const addSlot = db.prepare("INSERT INTO agenda_pack_sessions (pack_id, number, appointment_id) VALUES (?, ?, ?)");
      for (let index = 0; index < service.sessions; index++) {
        const interval = resolved[index];
        const appointment = interval ? randomUUID() : null;
        if (interval) reserve(appointment, interval, service, clientName, expires, now);
        addSlot.run(id, index + 1, appointment);
        if (interval) storeVisit.run(appointment, id, index + 1, interval.day, interval.time, "pending", now);
      }
      return success(201, publicResult(getOrder.all(id)[0], orderSessions.all(id)));
    });
  }

  function confirm(id, client, now) {
    if (!opaque(id) || typeof client !== "string" || !client || client.length > 100) return failure(400, "input");
    return transact(() => {
      const order = getOrder.all(id)[0];
      if (!order) return failure(404, "not_found");
      if (order.state === "confirmed" && order.client_id === client) return success(200, { id, state: order.state });
      if (order.state !== "held" || order.expires <= now) return failure(409, "pack_stale");
      if (!activeClient(client)) return failure(409, "client_conflict");
      const held = orderSessions.all(id).filter(row => row.appointment_id);
      if (held.length !== order.held_count || held.some(row => row.status !== "pending" || row.expires !== order.expires)) {
        return failure(409, "pack_stale");
      }
      const confirmSlot = db.prepare(`UPDATE appointments SET status = 'confirmed', client_id = ?, expires = NULL,
        updated_at = ? WHERE id = ? AND status = 'pending' AND expires = ? RETURNING id`);
      for (const row of held) {
        if (confirmSlot.all(client, now, row.appointment_id, order.expires).length !== 1) throw new Error("Pack confirmation lost a slot");
        updateVisit(row.appointment_id, row.day, row.time, "confirmed", now);
      }
      db.prepare(`UPDATE agenda_pack_orders SET state = 'confirmed', client_id = ?, confirmed_at = ?,
        origin_key = NULL, selection_hash = NULL WHERE id = ?`).run(client, now, id);
      return { ...success(200, { id, state: "confirmed" }), confirmed: held.map(row => row.appointment_id) };
    });
  }

  function updateVisit(id, day, time, status, now) {
    if (replaceVisit.all(day, time, status, now, id).length !== 1) throw new Error("Pack visit no longer exists");
    if (status === "cancelled" || status === "no_show") {
      if (db.prepare(`UPDATE agenda_pack_sessions SET appointment_id = NULL
        WHERE appointment_id = ? RETURNING number`).all(id).length !== 1) throw new Error("Pack cupo no longer exists");
    }
  }

  function schedule(input, now) {
    const { id, number, day, time } = input;
    if (!Object.keys(input).every(key => ["action", "id", "number", "day", "time"].includes(key)) ||
        !opaque(id) || !Number.isInteger(number) || number < 1 || number > maxSessions ||
        !validDay(day) || timeToMinutes(time) === null) return failure(400, "input");
    return transact(() => {
      const order = getOrder.all(id)[0];
      if (!order) return failure(404, "not_found");
      if (order.state !== "confirmed") return failure(409, "pack_stale");
      const slot = orderSessions.all(id).find(row => row.number === number);
      if (!slot) return failure(404, "not_found");
      if (slot.appointment_id) {
        if (slot.status === "confirmed" && slot.day === day && slot.time === time) {
          return success(200, { id, number, appointment_id: slot.appointment_id });
        }
        return failure(409, "pack_cupo_booked");
      }
      if (!activeClient(order.client_id)) return failure(409, "client_conflict");
      const [interval] = resolveSlots([{ day, time }], order, now, true) ?? [];
      if (!interval) return failure(409, "unavailable");
      const appointment = randomUUID();
      reserve(appointment, interval, { id: order.service_id, name: order.service_name, duration_minutes: order.duration_minutes },
        order.client_name, null, now, order.client_id);
      if (db.prepare(`UPDATE agenda_pack_sessions SET appointment_id = ? WHERE pack_id = ? AND number = ?
        AND appointment_id IS NULL RETURNING number`).all(appointment, id, number).length !== 1) {
        throw new Error("Pack could not attach the visit");
      }
      storeVisit.run(appointment, id, number, day, time, "confirmed", now);
      return { ...success(201, { id, number, appointment_id: appointment }), confirmed: [appointment] };
    });
  }

  function totals(rows) {
    return {
      held: rows.filter(row => row.status === "pending").length,
      reserved: rows.filter(row => row.status === "confirmed").length,
      completed: rows.filter(row => row.status === "completed").length,
      unplanned: rows.filter(row => !row.appointment_id).length
    };
  }

  function list(params) {
    const state = params.get("state");
    const after = params.get("after");
    const clientId = params.get("client_id");
    if ([...params.keys()].some(key => !["state", "after", "client_id"].includes(key) || params.getAll(key).length !== 1) ||
        (state !== null && !["held", "confirmed", "expired"].includes(state)) || (after !== null && !opaque(after)) ||
        (clientId !== null && !/^[0-9a-f-]{36}$/i.test(clientId))) return failure(400, "filter");
    const cursor = after ? getOrder.all(after)[0] : null;
    if (after && (!cursor || (state && cursor.state !== state) || (clientId && cursor.client_id !== clientId))) return failure(400, "filter");
    const filters = [], values = [];
    if (state) { filters.push("state = ?"); values.push(state); }
    if (clientId) { filters.push("client_id = ?"); values.push(clientId); }
    if (cursor) { filters.push("(created_at, id) < (?, ?)"); values.push(cursor.created_at, cursor.id); }
    const rows = db.prepare(`SELECT id, state, client_name, client_id, service_name, session_count, total_minor, expires
      FROM agenda_pack_orders ${filters.length ? "WHERE " + filters.join(" AND ") : ""}
      ORDER BY created_at DESC, id DESC LIMIT 31`).all(...values);
    const page = rows.slice(0, 30);
    return success(200, { packs: page.map(row => ({ ...row, totals: totals(orderSessions.all(row.id)) })),
      next: rows.length > 30 ? page.at(-1).id : null });
  }

  function read(id) {
    if (!opaque(id)) return failure(400, "input");
    const order = getOrder.all(id)[0];
    if (!order) return failure(404, "not_found");
    const { origin_key, selection_hash, ...publicFields } = order;
    const sessions = orderSessions.all(id);
    const recent_visits = db.prepare(`SELECT appointment_id, number, day, time, status, updated_at FROM agenda_pack_visits
      WHERE pack_id = ? AND status IN ('completed','cancelled','no_show') ORDER BY updated_at DESC, appointment_id DESC LIMIT 30`).all(id);
    return success(200, { ...publicFields, sessions, totals: totals(sessions), recent_visits });
  }

  return {
    configure, hold, confirm, read, list, schedule, updateVisit, activeByOrigin,
    configured: id => configuration.all(id)[0]?.sessions ?? null,
    booking: id => packForBooking.all(id)[0] ?? null,
    offeredCount: id => {
      const row = getService.all(id)[0];
      return eligible(row) ? row.sessions : null;
    }
  };
}

module.exports = { migratePacks, cleanPacks, createPacks, maxSessions };
