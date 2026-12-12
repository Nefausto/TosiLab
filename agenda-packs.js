const { randomUUID, createHash } = require("node:crypto");

const maxSessions = 8;
const limitError = retryAt => ({ status: 429, retryAt });
const failure = (status, error) => ({ status, body: { error } });
const success = (status, body) => ({ status, body });
const hash = (...values) => createHash("sha256").update(JSON.stringify(values)).digest("hex");
const opaque = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const validCount = value => Number.isInteger(value) && value >= 2 && value <= maxSessions;

function migratePacks(db) {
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
  `);
}

function cleanPacks(db, now, retentionMs) {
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
  const orderSessions = db.prepare(`SELECT s.number, s.appointment_id, COALESCE(a.status, h.status) AS status,
    COALESCE(a.day, h.day) AS day, COALESCE(a.time, h.time) AS time, a.expires
    FROM agenda_pack_sessions s LEFT JOIN appointments a ON a.id = s.appointment_id
    LEFT JOIN appointment_history h ON h.id = s.appointment_id WHERE s.pack_id = ? ORDER BY s.number`);
  const packForBooking = db.prepare(`SELECT p.id, p.state FROM agenda_pack_sessions s JOIN agenda_pack_orders p ON p.id = s.pack_id
    WHERE s.appointment_id = ?`);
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
      }
      db.prepare(`UPDATE agenda_pack_orders SET state = 'confirmed', client_id = ?, confirmed_at = ?,
        origin_key = NULL, selection_hash = NULL WHERE id = ?`).run(client, now, id);
      return { ...success(200, { id, state: "confirmed" }), confirmed: held.map(row => row.appointment_id) };
    });
  }

  function read(id) {
    if (!opaque(id)) return failure(400, "input");
    const order = getOrder.all(id)[0];
    if (!order) return failure(404, "not_found");
    const { origin_key, selection_hash, ...publicFields } = order;
    return success(200, { ...publicFields, sessions: orderSessions.all(id) });
  }

  return {
    configure, hold, confirm, read, activeByOrigin,
    configured: id => configuration.all(id)[0]?.sessions ?? null,
    booking: id => packForBooking.all(id)[0] ?? null,
    offeredCount: id => {
      const row = getService.all(id)[0];
      return eligible(row) ? row.sessions : null;
    }
  };
}

module.exports = { migratePacks, cleanPacks, createPacks, maxSessions };
