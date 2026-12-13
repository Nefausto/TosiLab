const { randomUUID } = require("node:crypto");

const seed = [
  ["casa", "En mi casa", 30000],
  ["gabinete", "Gabinete o espacio de atención", null],
  ["domicilio", "A domicilio", 45000]
];
const goodId = value => typeof value === "string" && value.length >= 1 && value.length <= 100 &&
  !/[\p{Cc}\p{Cf}]/u.test(value);
const currency = value => value === null || (Number.isSafeInteger(value) && value >= 0 && value <= 999999999);
const minutes = (value, min, max) => Number.isInteger(value) && value >= min && value <= max && value % 5 === 0;
const invalid = { status: 400, body: { error: "modality_input" } };
const conflict = { status: 409, body: { error: "modality_conflict" } };
const missing = { status: 404, body: { error: "modality_not_found" } };
const ok = (status, body) => ({ status, body });
const only = (input, keys) => input && typeof input === "object" && !Array.isArray(input) &&
  Object.keys(input).every(key => keys.includes(key));

function migrateModalities(db, transact, now) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS agenda_modalities (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      name_key TEXT NOT NULL UNIQUE,
      default_price INTEGER CHECK (default_price BETWEEN 0 AND 999999999),
      travel_minutes INTEGER NOT NULL DEFAULT 0 CHECK (travel_minutes BETWEEN 0 AND 240 AND travel_minutes % 5 = 0),
      active INTEGER NOT NULL CHECK (active IN (0,1)),
      revision INTEGER NOT NULL CHECK (revision > 0),
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS agenda_service_modalities (
      service_id TEXT NOT NULL REFERENCES booking_catalog(id),
      modality_id TEXT NOT NULL REFERENCES agenda_modalities(id),
      active INTEGER NOT NULL CHECK (active IN (0,1)),
      price INTEGER CHECK (price BETWEEN 0 AND 999999999),
      duration_minutes INTEGER CHECK (duration_minutes BETWEEN 5 AND 720 AND duration_minutes % 5 = 0),
      direct_cost INTEGER CHECK (direct_cost BETWEEN 0 AND 999999999),
      space_cost INTEGER CHECK (space_cost BETWEEN 0 AND 999999999),
      commission_bps INTEGER CHECK (commission_bps BETWEEN 0 AND 10000),
      extra_minutes INTEGER NOT NULL CHECK (extra_minutes BETWEEN 0 AND 240 AND extra_minutes % 5 = 0),
      weekly_hours TEXT,
      revision INTEGER NOT NULL CHECK (revision > 0),
      updated_at INTEGER NOT NULL,
      PRIMARY KEY(service_id, modality_id)
    );
    CREATE TABLE IF NOT EXISTS agenda_booking_modalities (
      booking_id TEXT PRIMARY KEY NOT NULL,
      modality_id TEXT NOT NULL REFERENCES agenda_modalities(id),
      name_snapshot TEXT NOT NULL,
      suggested_price INTEGER NOT NULL,
      agreed_price INTEGER NOT NULL,
      duration_minutes INTEGER NOT NULL,
      direct_cost INTEGER,
      space_cost INTEGER,
      commission_bps INTEGER,
      extra_minutes INTEGER NOT NULL,
      travel_minutes INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS agenda_booking_modalities_by_mode ON agenda_booking_modalities(modality_id, booking_id);
  `);
  transact(() => {
    if (!db.prepare("PRAGMA table_info(agenda_modalities)").all().some(column => column.name === "travel_minutes")) {
      db.exec("ALTER TABLE agenda_modalities ADD COLUMN travel_minutes INTEGER NOT NULL DEFAULT 0 CHECK (travel_minutes BETWEEN 0 AND 240 AND travel_minutes % 5 = 0)");
    }
    const version = "agenda-modalities-v1";
    if (db.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").all(version).length) return;
    const insert = db.prepare(`INSERT OR IGNORE INTO agenda_modalities
      (id, name, name_key, default_price, active, revision, updated_at) VALUES (?, ?, ?, ?, 1, 1, ?)`);
    for (const [id, name, price] of seed) insert.run(id, name, name.toLocaleLowerCase("es-AR"), price, now);
    db.prepare("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)").run(version, now);
  });
}

function normalizeHours(value) {
  if (value === null) return null;
  if (!Array.isArray(value) || value.length > 7) return undefined;
  const days = new Set();
  const parsed = [];
  for (const entry of value) {
    if (!only(entry, ["weekday", "open_minute", "close_minute"]) ||
        !Number.isInteger(entry.weekday) || entry.weekday < 0 || entry.weekday > 6 || days.has(entry.weekday) ||
        !minutes(entry.open_minute, 0, 1435) || !minutes(entry.close_minute, 5, 1440) ||
        entry.close_minute <= entry.open_minute) return undefined;
    days.add(entry.weekday);
    parsed.push({ weekday: entry.weekday, open_minute: entry.open_minute, close_minute: entry.close_minute });
  }
  return parsed.sort((a, b) => a.weekday - b.weekday);
}

function createModalities(db, transact) {
  const row = db.prepare("SELECT id, name, default_price, active, revision, travel_minutes FROM agenda_modalities WHERE id = ?");
  const service = db.prepare("SELECT id, name, service_type, duration_minutes FROM booking_catalog WHERE id = ?");
  const listings = db.prepare(`SELECT s.*, m.name, m.active AS modality_active, m.default_price, m.travel_minutes, m.revision AS modality_revision
    FROM agenda_service_modalities s JOIN agenda_modalities m ON m.id = s.modality_id WHERE s.service_id = ? ORDER BY m.name`);

  function read(params) {
    if ([...params.keys()].some(key => key !== "service" || params.getAll(key).length !== 1)) return invalid;
    const id = params.get("service");
    const selected = id === null ? null : goodId(id) ? service.all(id)[0] : null;
    if (id !== null && !selected) return missing;
    return ok(200, {
      modalities: db.prepare("SELECT id, name, default_price, active, revision, travel_minutes FROM agenda_modalities ORDER BY rowid").all(),
      ...(selected ? { service: selected, assignments: listings.all(id).map(item => ({
        ...item, weekly_hours: item.weekly_hours === null ? null : JSON.parse(item.weekly_hours)
      })) } : {})
    });
  }

  function saveModality(input, now) {
    if (!only(input, ["action", "id", "name", "default_price", "active", "revision", "travel_minutes"]) ||
        (input.id !== undefined && !goodId(input.id)) || !Number.isSafeInteger(input.revision) || input.revision < 0 ||
        typeof input.name !== "string" || /[\p{Cc}\p{Cf}]/u.test(input.name) ||
        !currency(input.default_price) || typeof input.active !== "boolean" ||
        (input.travel_minutes !== undefined && !minutes(input.travel_minutes, 0, 240))) return invalid;
    const name = input.name.normalize("NFC").trim().replace(/\s+/gu, " ");
    if (!name || name.length > 65) return invalid;
    const key = name.toLocaleLowerCase("es-AR");
    return transact(() => {
      const current = input.id === undefined ? null : row.all(input.id)[0];
      if (input.id !== undefined && !current) return missing;
      if ((current?.revision ?? 0) !== input.revision) return conflict;
      const duplicate = db.prepare("SELECT id FROM agenda_modalities WHERE name_key = ?").all(key)[0];
      if (duplicate && duplicate.id !== input.id) return conflict;
      if (!current && db.prepare("SELECT COUNT(*) AS total FROM agenda_modalities").all()[0].total >= 50) return conflict;
      const id = current?.id ?? randomUUID();
      db.prepare(`INSERT INTO agenda_modalities (id, name, name_key, default_price, active, travel_minutes, revision, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, name_key = excluded.name_key,
        default_price = excluded.default_price, active = excluded.active, revision = agenda_modalities.revision + 1,
        travel_minutes = excluded.travel_minutes, updated_at = excluded.updated_at`)
        .run(id, name, key, input.default_price, Number(input.active), input.travel_minutes ?? current?.travel_minutes ?? 0, now);
      return ok(current ? 200 : 201, { modality: row.all(id)[0] });
    });
  }

  function saveRule(input, now) {
    if (!only(input, ["action", "service_id", "modality_id", "active", "price", "duration_minutes", "direct_cost", "space_cost",
      "commission_bps", "extra_minutes", "weekly_hours", "revision"]) || !goodId(input.service_id) ||
        !goodId(input.modality_id) || !Number.isSafeInteger(input.revision) || input.revision < 0 ||
        typeof input.active !== "boolean" || ![input.price, input.direct_cost, input.space_cost].every(currency) ||
        (input.duration_minutes !== null && !minutes(input.duration_minutes, 5, 720)) ||
        (input.commission_bps !== null && (!Number.isInteger(input.commission_bps) || input.commission_bps < 0 || input.commission_bps > 10000)) ||
        !minutes(input.extra_minutes, 0, 240)) return invalid;
    const hours = normalizeHours(input.weekly_hours);
    if (hours === undefined) return invalid;
    return transact(() => {
      if (!service.all(input.service_id)[0] || !row.all(input.modality_id)[0]) return missing;
      const current = listings.all(input.service_id).find(item => item.modality_id === input.modality_id);
      if ((current?.revision ?? 0) !== input.revision) return conflict;
      db.prepare(`INSERT INTO agenda_service_modalities
        (service_id, modality_id, active, price, duration_minutes, direct_cost, space_cost, commission_bps, extra_minutes, weekly_hours,
         revision, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
        ON CONFLICT(service_id, modality_id) DO UPDATE SET active = excluded.active, price = excluded.price,
        duration_minutes = excluded.duration_minutes, direct_cost = excluded.direct_cost, space_cost = excluded.space_cost,
        commission_bps = excluded.commission_bps, extra_minutes = excluded.extra_minutes, weekly_hours = excluded.weekly_hours,
        revision = agenda_service_modalities.revision + 1, updated_at = excluded.updated_at`)
        .run(input.service_id, input.modality_id, Number(input.active), input.price, input.duration_minutes, input.direct_cost,
          input.space_cost, input.commission_bps, input.extra_minutes, hours === null ? null : JSON.stringify(hours), now);
      return read(new URLSearchParams({ service: input.service_id }));
    });
  }

  function write(input, now) {
    if (input?.action === "save_modality") return saveModality(input, now);
    if (input?.action === "save_rule") return saveRule(input, now);
    return invalid;
  }
  const getSnapshot = db.prepare("SELECT * FROM agenda_booking_modalities WHERE booking_id = ?");
  const putSnapshot = db.prepare(`INSERT INTO agenda_booking_modalities
    (booking_id, modality_id, name_snapshot, suggested_price, agreed_price, duration_minutes, direct_cost, space_cost,
     commission_bps, extra_minutes, travel_minutes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(booking_id) DO UPDATE SET modality_id = excluded.modality_id, name_snapshot = excluded.name_snapshot,
      suggested_price = excluded.suggested_price, agreed_price = excluded.agreed_price, duration_minutes = excluded.duration_minutes,
      direct_cost = excluded.direct_cost, space_cost = excluded.space_cost, commission_bps = excluded.commission_bps,
      extra_minutes = excluded.extra_minutes, travel_minutes = excluded.travel_minutes`);
  function availability(serviceId, modeId) {
    const rule = listings.all(serviceId).find(item => item.modality_id === modeId && item.active && item.modality_active);
    return rule ? { ...rule, hours: rule.weekly_hours === null ? null : JSON.parse(rule.weekly_hours) } : null;
  }
  function resolve(serviceId, modeId, agreedPrice, duration) {
    if (!goodId(modeId) || (agreedPrice !== undefined && (agreedPrice === null || !currency(agreedPrice)))) {
      return { error: "modality_input" };
    }
    const rule = availability(serviceId, modeId);
    if (!rule) return { error: "modality_not_found" };
    const suggested = rule.price ?? rule.default_price;
    if (suggested === null) return { error: "modality_price" };
    return { ...rule, suggested, agreed: agreedPrice ?? suggested, duration: rule.duration_minutes ?? duration };
  }
  function record(id, mode) {
    putSnapshot.run(id, mode.modality_id, mode.name, mode.suggested, mode.agreed, mode.duration, mode.direct_cost,
      mode.space_cost, mode.commission_bps, mode.extra_minutes, mode.travel_minutes);
  }
  return { read, write, resolve, availability, record, snapshot: id => getSnapshot.all(id)[0],
    remove: id => db.prepare("DELETE FROM agenda_booking_modalities WHERE booking_id = ?").run(id) };
}

module.exports = { migrateModalities, createModalities };
