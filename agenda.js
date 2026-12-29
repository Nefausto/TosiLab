const { randomUUID, createHash, timingSafeEqual } = require("node:crypto");
const { parsePeriod, readStatistics } = require("./agenda-statistics.js");
const { createCalendarSync } = require("./agenda-calendar.js");
const { createClients, migrateClients } = require("./agenda-clients.js");
const { createAttribution, migrateAttribution } = require("./agenda-attribution.js");
const { createFinance, migrateFinance } = require("./agenda-finance.js");
const { createFollowups, migrateFollowups } = require("./agenda-followups.js");
const { initFunnel, createFunnel, isLoopback } = require("./agenda-funnel.js");
const { migratePlanning, createPlanning, observedGoals, validId: validGoalId } = require("./agenda-planning.js");
const { migrateModalities, createModalities } = require("./agenda-modalities.js");
const { migratePacks, createPack, scheduleVisit, finishVisit, packBalance, packQueries } = require("./agenda-packs.js");

const holdMinutes = 60;
const historyRetentionMs = 365 * 24 * 60 * 60 * 1000;
const maxPrice = 999999999;
const defaultRateLimits = Object.freeze({
  holdAttempts: 4,
  holdWindowMs: 10 * 60 * 1000,
  activeHolds: 2,
  adminFailures: 5,
  adminWindowMs: 15 * 60 * 1000
});
const rateLimitMessage = "Realizaste varias solicitudes en poco tiempo. Esperá unos minutos antes de volver a intentar";
const defaultCatalog = [
  { id: "cuerpo-completo", name: "Masaje de cuerpo completo (60 min)", kind: "massage", price: 45000, service_type: "massage", category: "Masajes", duration_minutes: 60, description_short: "Una sesión de cuerpo completo para trabajar las zonas que necesiten atención, adaptando la presión a cómo te sentís.", sort_order: 10, show_on_services: 1 },
  { id: "localizado", name: "Masaje localizado", kind: "massage", price: 35000, service_type: "massage", category: "Masajes", description_short: "Un masaje enfocado en una zona puntual, con presión y ritmo adaptados a tus preferencias.", sort_order: 20, show_on_services: 1 },
  { id: "Masaje descontracturante", name: "Masaje descontracturante", kind: "massage", service_type: "massage", category: "Masajes", description_short: "Para la tensión que se acumula en cuello, hombros y espalda durante el día. La presión se adapta a lo que te resulte cómodo.", sort_order: 30, show_on_services: 1 },
  { id: "Masaje deportivo", name: "Masaje deportivo", kind: "massage", service_type: "massage", category: "Masajes", description_short: "Una descarga enfocada en los músculos que más usás al correr, entrenar o practicar tu deporte.", sort_order: 40, show_on_services: 1 },
  { id: "Masaje relajante", name: "Masaje relajante", kind: "massage", service_type: "massage", category: "Masajes", description_short: "Una sesión de presión suave y ritmo pausado para bajar un cambio y darte un momento de descanso.", sort_order: 50, show_on_services: 1 },
  { id: "Postural / cervical y lumbar", name: "Cervical y lumbar", kind: "massage", service_type: "massage", category: "Masajes", description_short: "Si preferís dedicar la sesión a una zona puntual, podés elegir un masaje enfocado en el cuello o la parte baja de la espalda.", sort_order: 60, show_on_services: 1 },
  { id: "Descarga muscular", name: "Descarga muscular", kind: "massage", service_type: "massage", category: "Masajes", description_short: "Para cuando sentís las piernas, los brazos o la espalda cargados después de un día de esfuerzo físico o de muchas horas de pie.", sort_order: 70, show_on_services: 1 },
  { id: "Masaje para personas mayores", name: "Masaje para personas mayores", kind: "massage", service_type: "massage", category: "Masajes", description_short: "Una sesión a tu ritmo, con presión suave y ajustes de posición para que estés cómodo durante el masaje.", sort_order: 80, show_on_services: 1 },
  { id: "Pack Recuperación", name: "Pack Recuperación", kind: "pack", service_type: "pack", category: "Packs", description_short: "4 sesiones para sostener evolución cuando hay molestias repetidas o mucha carga semanal.", sort_order: 90, show_on_services: 1 },
  { id: "Pack Gym Recovery", name: "Pack Gym Recovery", kind: "pack", service_type: "pack", category: "Packs", description_short: "Descarga deportiva para piernas, espalda y zonas exigidas por gimnasio o deporte.", sort_order: 100, show_on_services: 1 },
  { id: "Pack Estrés Off", name: "Pack Estrés Off", kind: "pack", service_type: "pack", category: "Packs", description_short: "Relajante + cervical para bajar tensión laboral acumulada y recuperar descanso.", sort_order: 110, show_on_services: 1 },
  { id: "Pack Adultos Mayores", name: "Pack Adultos Mayores", kind: "pack", service_type: "pack", category: "Packs", description_short: "Sesiones adaptadas, suaves y con seguimiento personalizado.", sort_order: 120, show_on_services: 1 },
  { id: "orientacion", name: "No sé qué masaje elegir", kind: "massage", service_type: "consultation", category: "Consultas", price_mode: "quote", booking_mode: "inquiry", show_in_booking: 1, show_on_services: 0, sort_order: 130, description_short: "Escribime y te ayudo a elegir la opción que mejor se adapte a vos." },
  { id: "gift-card", name: "Voucher", kind: "massage", service_type: "gift_card", category: "Vouchers", price_mode: "quote", booking_mode: "inquiry", show_in_booking: 1, show_on_services: 1, sort_order: 140, description_short: "Tarjetas regalo digitales para compartir un momento de descanso." }
];
const serviceTypes = ["massage", "pack", "gift_card", "consultation", "other"];

function catalogDisplayLabels(service) {
  if (service.service_type !== "gift_card") return service;
  return {
    ...service,
    name: /^gift card$/i.test(service.name.trim()) ? "Voucher" : service.name,
    category: /^gift cards?$/i.test(service.category?.trim()) ? "Vouchers" : service.category
  };
}
const priceModes = ["fixed", "from", "quote", "free"];
const bookingModes = ["appointment", "inquiry"];
const imageReferences = new Set(["", "tosilab-masaje-portada", "tosilab-foto-portada", "hero-masaje-terapeutico"]);
const catalogFields = ["name", "service_type", "category", "price", "price_mode", "duration_minutes", "description_short", "description_long", "image_ref", "sort_order", "active", "archived", "booking_mode", "show_in_booking", "show_on_services"];
const agendaTimezone = "America/Argentina/Buenos_Aires";
const localPartsFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: agendaTimezone, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23"
});
const timeZoneFormatters = new Map([[agendaTimezone, localPartsFormatter]]);
const defaultWeeklyHours = [
  { weekday: 0, open_minute: null, close_minute: null },
  ...[1, 2, 3, 4, 5].map(weekday => ({ weekday, open_minute: 9 * 60, close_minute: 15 * 60 })),
  { weekday: 6, open_minute: 9 * 60, close_minute: 17 * 60 }
];

function normalizeClientName(value) {
  if (typeof value !== "string" || /[\p{Cc}\p{Cf}]/u.test(value)) return null;
  const name = value.trim().replace(/\s+/gu, " ");
  return name && name.length <= 80 ? name : null;
}

function validDay(day) {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day + "T00:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === day;
}

function timeToMinutes(value, allowEndOfDay = false) {
  if (allowEndOfDay && value === "24:00") return 1440;
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

function minutesToTime(minutes) {
  if (minutes === 1440) return "24:00";
  return String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0");
}

function formatterFor(timezone) {
  if (!timeZoneFormatters.has(timezone)) timeZoneFormatters.set(timezone, new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }));
  return timeZoneFormatters.get(timezone);
}

function partsAt(epoch, timezone = agendaTimezone) {
  const parts = Object.fromEntries(formatterFor(timezone).formatToParts(epoch).map(part => [part.type, part.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

function localTimeToEpoch(day, minutes, timezone = agendaTimezone) {
  if (minutes === 1440) {
    const next = new Date(Date.parse(day + "T00:00:00Z") + 86400000).toISOString().slice(0, 10);
    return localTimeToEpoch(next, 0, timezone);
  }
  const [year, month, date] = day.split("-").map(Number);
  const target = Date.UTC(year, month - 1, date, Math.floor(minutes / 60), minutes % 60);
  const offsets = new Set();
  for (let hours = -36; hours <= 36; hours += 6) {
    const sample = target + hours * 3600000;
    const parts = Object.fromEntries(formatterFor(timezone).formatToParts(sample).map(part => [part.type, part.value]));
    const localAsUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute));
    offsets.add(localAsUtc - Math.floor(sample / 60000) * 60000);
  }
  const matches = [...offsets].map(offset => target - offset).filter(epoch => {
    const local = partsAt(epoch, timezone);
    return local.day === day && timeToMinutes(local.time) === minutes;
  }).sort((a, b) => a - b);
  if (!matches.length) return null;
  return matches[0];
}

function validIntervalSetting(minutes, min, max) {
  return Number.isInteger(minutes) && minutes >= min && minutes <= max && minutes % 5 === 0;
}

function validTimeRange(openTime, closeTime) {
  const open = timeToMinutes(openTime);
  const close = timeToMinutes(closeTime, true);
  return open !== null && close !== null && open % 5 === 0 && close % 5 === 0 && close > open;
}

function addDays(day, count) {
  return new Date(Date.parse(day + "T00:00:00Z") + count * 86400000).toISOString().slice(0, 10);
}

function intervalFromRow(row) {
  if (row.start_at_ms != null && row.end_at_ms != null && Number.isFinite(Number(row.start_at_ms)) && Number.isFinite(Number(row.end_at_ms))) {
    return { start: Number(row.start_at_ms), end: Number(row.end_at_ms), prep: Number(row.prep_minutes_snapshot) || 0,
      before: Number(row.travel_before_minutes) || 0 };
  }
  const startMinute = timeToMinutes(row.time);
  const start = localTimeToEpoch(row.day, startMinute);
  return { start, end: start + 60 * 60000, prep: 0 };
}

function intervalsConflict(candidate, existing) {
  if (candidate.start >= existing.start) return candidate.start - (candidate.before ?? 0) * 60000 < existing.end + existing.prep * 60000;
  return candidate.end + candidate.prep * 60000 > existing.start - (existing.before ?? 0) * 60000;
}

function overlapsAny(candidate, rows) {
  return rows.some(row => intervalsConflict(candidate, intervalFromRow(row)));
}

function validPrice(price) {
  return price === null || (Number.isInteger(price) && price >= 0 && price <= maxPrice);
}

function validCatalogRecord(item) {
  return typeof item.name === "string" && item.name.trim().length > 0 && item.name.trim().length <= 80 &&
    serviceTypes.includes(item.service_type) && typeof item.category === "string" && item.category.trim().length > 0 && item.category.trim().length <= 40 &&
    validPrice(item.price) && priceModes.includes(item.price_mode) &&
    ((["fixed", "from"].includes(item.price_mode) && item.price !== null) || (["quote", "free"].includes(item.price_mode) && item.price === null)) &&
    (item.duration_minutes === null || (Number.isInteger(item.duration_minutes) && item.duration_minutes >= 5 && item.duration_minutes <= 480 && item.duration_minutes % 5 === 0)) &&
    typeof item.description_short === "string" && item.description_short.length <= 220 &&
    typeof item.description_long === "string" && item.description_long.length <= 1200 &&
    (item.image_ref === null || imageReferences.has(item.image_ref)) &&
    Number.isInteger(item.sort_order) && item.sort_order >= 0 && item.sort_order <= 9999 &&
    [0, 1, false, true].includes(item.active) && [0, 1, false, true].includes(item.archived) &&
    bookingModes.includes(item.booking_mode) &&
    [0, 1, false, true].includes(item.show_in_booking) && [0, 1, false, true].includes(item.show_on_services);
}

function json(response, status, body, headers = {}) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...headers
  });
  response.end(JSON.stringify(body));
}

async function readBody(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 4096) throw new Error("Body too large");
  }
  return JSON.parse(body);
}

function digest(value) {
  return createHash("sha256").update(value).digest();
}

function rateLimitsFromEnv(env = {}) {
  function integer(name, fallback, min = 1, max = 100) {
    const parsed = Number(env[name]);
    return Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
  }
  return {
    holdAttempts: integer("TOSILAB_HOLD_MAX_ATTEMPTS", defaultRateLimits.holdAttempts),
    holdWindowMs: integer("TOSILAB_HOLD_WINDOW_SECONDS", defaultRateLimits.holdWindowMs / 1000, 60, 86400) * 1000,
    activeHolds: integer("TOSILAB_ACTIVE_HOLDS_PER_ORIGIN", defaultRateLimits.activeHolds),
    adminFailures: integer("TOSILAB_ADMIN_MAX_FAILURES", defaultRateLimits.adminFailures),
    adminWindowMs: integer("TOSILAB_ADMIN_WINDOW_SECONDS", defaultRateLimits.adminWindowMs / 1000, 60, 86400) * 1000
  };
}

function cleanExpiredState(database, now, limits = defaultRateLimits, retentionMs = historyRetentionMs) {
  transactionSync(database, () => {
    database.prepare(`INSERT OR IGNORE INTO appointment_history
      (id, day, time, status, expires, origin_key, record_type, created_at, updated_at,
       service_id, service_name_snapshot, service_price_snapshot, service_price_mode_snapshot,
       service_duration_snapshot, start_at_ms, end_at_ms, prep_minutes_snapshot, client_name, google_calendar_event_id, client_id)
      SELECT id, day, time, 'expired', expires, origin_key, record_type, created_at, expires,
       service_id, service_name_snapshot, service_price_snapshot, service_price_mode_snapshot,
       service_duration_snapshot, start_at_ms, end_at_ms, prep_minutes_snapshot, client_name, google_calendar_event_id, client_id
      FROM appointments WHERE status = 'pending' AND expires IS NOT NULL AND expires <= ?`).run(now);
    database.prepare("DELETE FROM appointments WHERE status = 'pending' AND expires IS NOT NULL AND expires <= ?").run(now);
    database.prepare(`DELETE FROM agenda_attributions WHERE subject_type = 'booking' AND subject_id IN (
      SELECT h.id FROM appointment_history h WHERE h.status IN ('completed', 'cancelled', 'no_show', 'expired', 'undone')
        AND h.updated_at IS NOT NULL AND h.updated_at <= ?
        AND NOT EXISTS (SELECT 1 FROM appointments a WHERE a.id = h.id)
    )`).run(now - retentionMs);
    database.prepare(`DELETE FROM agenda_booking_modalities WHERE booking_id IN (
      SELECT h.id FROM appointment_history h WHERE h.updated_at IS NOT NULL AND h.updated_at <= ?
        AND NOT EXISTS (SELECT 1 FROM appointments a WHERE a.id = h.id)
    )`).run(now - retentionMs);
    database.prepare(`DELETE FROM appointment_schedule_history WHERE appointment_id IN (
      SELECT h.id FROM appointment_history h WHERE h.updated_at IS NOT NULL AND h.updated_at <= ?
        AND NOT EXISTS (SELECT 1 FROM appointments a WHERE a.id = h.id)
    )`).run(now - retentionMs);
    database.prepare(`DELETE FROM appointment_admin_notes WHERE appointment_id IN (
      SELECT h.id FROM appointment_history h WHERE h.updated_at IS NOT NULL AND h.updated_at <= ?
        AND NOT EXISTS (SELECT 1 FROM appointments a WHERE a.id = h.id)
    )`).run(now - retentionMs);
    database.prepare(`DELETE FROM appointment_history WHERE status IN ('completed', 'cancelled', 'no_show', 'expired', 'undone')
      AND updated_at IS NOT NULL AND updated_at <= ?`).run(now - retentionMs);
    database.prepare(`DELETE FROM security_attempts
      WHERE (category = 'hold' AND occurred_at <= ?)
         OR (category = 'admin' AND occurred_at <= ?)`)
      .run(now - limits.holdWindowMs, now - limits.adminWindowMs);
  });
}

function nextCleanupAt(database, limits = defaultRateLimits, retentionMs = historyRetentionMs) {
  const [row] = database.prepare(`SELECT MIN(expires_at) AS next_at FROM (
    SELECT occurred_at + ? AS expires_at FROM security_attempts WHERE category = 'hold'
    UNION ALL
    SELECT occurred_at + ? AS expires_at FROM security_attempts WHERE category = 'admin'
    UNION ALL
    SELECT expires AS expires_at FROM appointments WHERE status = 'pending' AND expires IS NOT NULL
    UNION ALL
    SELECT updated_at + ? AS expires_at FROM appointment_history
      WHERE status IN ('completed', 'cancelled', 'no_show', 'expired', 'undone') AND updated_at IS NOT NULL
  )`).all(limits.holdWindowMs, limits.adminWindowMs, retentionMs);
  return row?.next_at == null ? null : Number(row.next_at);
}

function transactionSync(database, callback) {
  if (typeof database.transactionSync === "function") return database.transactionSync(callback);
  database.exec("BEGIN IMMEDIATE");
  try {
    const result = callback();
    database.exec("COMMIT");
    return result;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

function retryAfter(retryAt, now) {
  return String(Math.max(1, Math.ceil((retryAt - now) / 1000)));
}

function rateLimited(response, retryAt, now) {
  return json(response, 429, { error: "rate_limited", message: rateLimitMessage }, {
    "Retry-After": retryAfter(retryAt, now)
  });
}

function createAgenda(database, adminKey, options = {}) {
  const localPacks = options.localPacks === true;
  if (!localPacks && database.prepare("PRAGMA table_info(schema_migrations)").all().length &&
      database.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").all("agenda-packs-v1").length) {
    throw new Error("Pack databases cannot be opened without the local Packs option");
  }
  const limits = { ...defaultRateLimits, ...options.limits };
  const now = options.now || Date.now;
  database.exec(`
    CREATE TABLE IF NOT EXISTS appointments (
      id TEXT PRIMARY KEY,
      day TEXT NOT NULL,
      time TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'blocked')),
      expires INTEGER,
      origin_key TEXT,
      record_type TEXT NOT NULL DEFAULT 'booking' CHECK (record_type IN ('booking', 'block')),
      created_at INTEGER,
      updated_at INTEGER,
      start_at_ms INTEGER,
      end_at_ms INTEGER,
      prep_minutes_snapshot INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS booking_catalog (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('massage', 'pack')),
      active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
      price INTEGER CHECK (price BETWEEN 0 AND 999999999)
    );
    CREATE TABLE IF NOT EXISTS security_attempts (
      id INTEGER PRIMARY KEY,
      category TEXT NOT NULL CHECK (category IN ('hold', 'admin')),
      origin_key TEXT NOT NULL,
      occurred_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS security_attempts_lookup
      ON security_attempts (category, origin_key, occurred_at);
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS agenda_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS agenda_weekly_hours (
      weekday INTEGER PRIMARY KEY CHECK (weekday BETWEEN 0 AND 6),
      open_minute INTEGER,
      close_minute INTEGER
    );
    CREATE TABLE IF NOT EXISTS agenda_exceptions (
      id TEXT PRIMARY KEY,
      day TEXT NOT NULL UNIQUE,
      closed INTEGER NOT NULL CHECK (closed IN (0, 1)),
      open_minute INTEGER,
      close_minute INTEGER
    );
    CREATE TABLE IF NOT EXISTS appointment_history (
      id TEXT PRIMARY KEY, day TEXT NOT NULL, time TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('completed', 'cancelled', 'no_show', 'expired', 'undone')),
      expires INTEGER, origin_key TEXT, record_type TEXT NOT NULL CHECK (record_type IN ('booking', 'block')),
      created_at INTEGER, updated_at INTEGER, service_id TEXT, service_name_snapshot TEXT,
      service_price_snapshot INTEGER, service_price_mode_snapshot TEXT, service_duration_snapshot INTEGER,
      start_at_ms INTEGER, end_at_ms INTEGER, prep_minutes_snapshot INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS appointment_schedule_history (
      sequence INTEGER PRIMARY KEY,
      appointment_id TEXT NOT NULL,
      previous_day TEXT NOT NULL, previous_time TEXT NOT NULL,
      next_day TEXT NOT NULL, next_time TEXT NOT NULL,
      changed_at INTEGER NOT NULL,
      changes TEXT
    );
    CREATE INDEX IF NOT EXISTS schedule_history_by_appointment ON appointment_schedule_history (appointment_id);
    CREATE TABLE IF NOT EXISTS appointment_admin_notes (
      appointment_id TEXT PRIMARY KEY NOT NULL,
      note TEXT NOT NULL
    );
  `);
  if (!database.prepare("PRAGMA table_info(appointment_schedule_history)").all().some(column => column.name === "changes")) {
    database.exec("ALTER TABLE appointment_schedule_history ADD COLUMN changes TEXT");
  }
  if (!database.prepare("PRAGMA table_info(appointments)").all().some(column => column.name === "origin_key")) {
    database.exec("ALTER TABLE appointments ADD COLUMN origin_key TEXT");
  }
  if (!database.prepare("PRAGMA table_info(booking_catalog)").all().some(column => column.name === "price")) {
    database.exec("ALTER TABLE booking_catalog ADD COLUMN price INTEGER CHECK (price BETWEEN 0 AND 999999999)");
  }
  const addCatalogColumns = {
    service_type: "TEXT NOT NULL DEFAULT 'massage'",
    category: "TEXT NOT NULL DEFAULT 'Masajes'",
    price_mode: "TEXT NOT NULL DEFAULT 'quote'",
    duration_minutes: "INTEGER",
    description_short: "TEXT NOT NULL DEFAULT ''",
    description_long: "TEXT NOT NULL DEFAULT ''",
    image_ref: "TEXT",
    sort_order: "INTEGER NOT NULL DEFAULT 0",
    archived: "INTEGER NOT NULL DEFAULT 0",
    booking_mode: "TEXT NOT NULL DEFAULT 'appointment'",
    show_in_booking: "INTEGER NOT NULL DEFAULT 1",
    show_on_services: "INTEGER NOT NULL DEFAULT 0"
  };
  let catalogColumns = new Set(database.prepare("PRAGMA table_info(booking_catalog)").all().map(column => column.name));
  for (const [name, definition] of Object.entries(addCatalogColumns)) {
    if (!catalogColumns.has(name)) database.exec(`ALTER TABLE booking_catalog ADD COLUMN ${name} ${definition}`);
  }
  const addAppointmentColumns = {
    service_id: "TEXT",
    service_name_snapshot: "TEXT",
    service_price_snapshot: "INTEGER",
    service_price_mode_snapshot: "TEXT",
    service_duration_snapshot: "INTEGER",
    client_name: "TEXT",
    start_at_ms: "INTEGER",
    end_at_ms: "INTEGER",
    prep_minutes_snapshot: "INTEGER NOT NULL DEFAULT 0",
    record_type: "TEXT NOT NULL DEFAULT 'booking'",
    created_at: "INTEGER",
    updated_at: "INTEGER"
  };
  const appointmentColumns = new Set(database.prepare("PRAGMA table_info(appointments)").all().map(column => column.name));
  for (const [name, definition] of Object.entries(addAppointmentColumns)) {
    if (!appointmentColumns.has(name)) database.exec(`ALTER TABLE appointments ADD COLUMN ${name} ${definition}`);
  }
  if (!database.prepare("PRAGMA table_info(appointment_history)").all().some(column => column.name === "client_name")) {
    database.exec("ALTER TABLE appointment_history ADD COLUMN client_name TEXT");
  }
  transactionSync(database, () => {
    const version = "calendar-event-v5";
    if (database.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").all(version).length) return;
    for (const table of ["appointments", "appointment_history"]) {
      if (!database.prepare(`PRAGMA table_info(${table})`).all().some(column => column.name === "google_calendar_event_id")) {
        database.exec(`ALTER TABLE ${table} ADD COLUMN google_calendar_event_id TEXT DEFAULT NULL`);
      }
    }
    database.prepare("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)").run(version, now());
  });
  transactionSync(database, () => {
    const addService = database.prepare(`INSERT OR IGNORE INTO booking_catalog
      (id, name, kind, price, service_type, category, price_mode, duration_minutes,
       description_short, description_long, image_ref, sort_order, active, archived,
       booking_mode, show_in_booking, show_on_services) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', NULL, ?, 1, 0, ?, ?, ?)`);
    for (const item of defaultCatalog) {
      const price = item.price ?? null;
      addService.run(item.id, item.name, item.kind, price, item.service_type, item.category,
        item.price_mode || (price === null ? "quote" : "fixed"), item.duration_minutes ?? null,
        item.description_short || "", item.sort_order, item.booking_mode || "appointment",
        item.show_in_booking ?? 1, item.show_on_services ?? 0);
    }
    const seeded = database.prepare("SELECT 1 FROM schema_migrations WHERE version = 'catalog-v2' ").all().length > 0;
    if (!seeded) {
      const updateMetadata = database.prepare(`UPDATE booking_catalog SET
        service_type = ?, category = ?, price_mode = ?, duration_minutes = ?,
        description_short = ?, sort_order = ?, booking_mode = ?, show_in_booking = ?, show_on_services = ?
        WHERE id = ?`);
      for (const item of defaultCatalog) {
        const currentPrice = database.prepare("SELECT price FROM booking_catalog WHERE id = ?").all(item.id)[0]?.price ?? null;
        updateMetadata.run(item.service_type, item.category, currentPrice === null ? (item.price_mode || "quote") : (item.price_mode || "fixed"),
          item.duration_minutes ?? null, item.description_short || "", item.sort_order, item.booking_mode || "appointment",
          item.show_in_booking ?? 1, item.show_on_services ?? 0, item.id);
      }
      database.exec("UPDATE booking_catalog SET sort_order = rowid * 10 WHERE sort_order = 0");
      database.prepare("INSERT INTO schema_migrations (version, applied_at) VALUES ('catalog-v2', ?)").run(now());
    }
    const intervalMigration = database.prepare("SELECT 1 FROM schema_migrations WHERE version = 'interval-v3'").all().length > 0;
    if (!intervalMigration) {
      database.prepare("INSERT OR IGNORE INTO agenda_settings (key, value) VALUES (?, ?)").run("timezone", agendaTimezone);
      database.prepare("INSERT OR IGNORE INTO agenda_settings (key, value) VALUES (?, ?)").run("granularity_minutes", "5");
      database.prepare("INSERT OR IGNORE INTO agenda_settings (key, value) VALUES (?, ?)").run("public_interval_minutes", "15");
      database.prepare("INSERT OR IGNORE INTO agenda_settings (key, value) VALUES (?, ?)").run("preparation_minutes", "0");
      const insertHours = database.prepare("INSERT OR IGNORE INTO agenda_weekly_hours (weekday, open_minute, close_minute) VALUES (?, ?, ?)");
      for (const item of defaultWeeklyHours) insertHours.run(item.weekday, item.open_minute, item.close_minute);
      database.prepare("UPDATE booking_catalog SET booking_mode = 'inquiry' WHERE service_type = 'consultation'").run();
      database.prepare("INSERT INTO schema_migrations (version, applied_at) VALUES ('interval-v3', ?)").run(now());
    }
  });
  transactionSync(database, () => {
    const migrated = database.prepare("SELECT 1 FROM schema_migrations WHERE version = 'states-v4'").all().length > 0;
    if (migrated) return;
    database.prepare("UPDATE appointments SET record_type = 'block' WHERE status = 'blocked'").run();
    database.prepare(`INSERT OR IGNORE INTO appointment_history
      (id, day, time, status, expires, origin_key, record_type, created_at, updated_at,
       service_id, service_name_snapshot, service_price_snapshot, service_price_mode_snapshot,
       service_duration_snapshot, start_at_ms, end_at_ms, prep_minutes_snapshot, google_calendar_event_id)
      SELECT id, day, time, 'expired', expires, origin_key, record_type, created_at, expires,
       service_id, service_name_snapshot, service_price_snapshot, service_price_mode_snapshot,
       service_duration_snapshot, start_at_ms, end_at_ms, prep_minutes_snapshot, google_calendar_event_id
      FROM appointments WHERE status = 'pending' AND expires IS NOT NULL AND expires <= ?`).run(now());
    database.prepare("DELETE FROM appointments WHERE status = 'pending' AND expires IS NOT NULL AND expires <= ?").run(now());
    database.prepare("INSERT INTO schema_migrations (version, applied_at) VALUES ('states-v4', ?)").run(now());
  });
  const transact = callback => transactionSync(database, callback);
  migrateClients(database, transact, now());
  transact(() => {
    const version = "history-undone-v16";
    if (database.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").all(version).length) return;
    const cols = `id, day, time, status, expires, origin_key, record_type, created_at, updated_at,
      service_id, service_name_snapshot, service_price_snapshot, service_price_mode_snapshot,
      service_duration_snapshot, start_at_ms, end_at_ms, prep_minutes_snapshot, client_name,
      google_calendar_event_id, client_id`;
    database.exec(`CREATE TABLE appointment_history_v16 (
      id TEXT PRIMARY KEY, day TEXT NOT NULL, time TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('completed', 'cancelled', 'no_show', 'expired', 'undone')),
      expires INTEGER, origin_key TEXT, record_type TEXT NOT NULL CHECK (record_type IN ('booking', 'block')),
      created_at INTEGER, updated_at INTEGER, service_id TEXT, service_name_snapshot TEXT,
      service_price_snapshot INTEGER, service_price_mode_snapshot TEXT, service_duration_snapshot INTEGER,
      start_at_ms INTEGER, end_at_ms INTEGER, prep_minutes_snapshot INTEGER NOT NULL DEFAULT 0,
      client_name TEXT, google_calendar_event_id TEXT DEFAULT NULL, client_id TEXT REFERENCES agenda_clients(id)
    )`);
    database.exec(`INSERT INTO appointment_history_v16 (${cols}) SELECT ${cols} FROM appointment_history`);
    database.exec("DROP TABLE appointment_history");
    database.exec("ALTER TABLE appointment_history_v16 RENAME TO appointment_history");
    database.exec("CREATE INDEX IF NOT EXISTS appointment_history_by_client ON appointment_history(client_id, day, time, id) WHERE client_id IS NOT NULL");
    database.prepare("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)").run(version, now());
  });
  transact(() => {
    const version = "history-deleted-v18";
    if (database.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").all(version).length) return;
    database.exec("ALTER TABLE appointment_history ADD COLUMN deleted_at INTEGER DEFAULT NULL");
    // Every listing, report and lookup reads this view, so deleted sessions stay out of all of them.
    database.exec("CREATE VIEW appointment_history_visible AS SELECT * FROM appointment_history WHERE deleted_at IS NULL");
    database.prepare("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)").run(version, now());
  });
  migrateAttribution(database, transact, now());
  migrateFinance(database, transact, now());
  migrateFollowups(database, transact, now());
  const followups = createFollowups(database, transact, validDay);
  let funnel;
  if (options.localFunnel === true) try {
    initFunnel(database, transact, now());
    funnel = createFunnel(database, transact, partsAt);
  } catch {
    // Analytics must not prevent Agenda from starting.
  }
  migratePlanning(database, transact, now());
  migrateModalities(database, transact, now());
  const modalities = createModalities(database, transact);
  const planning = createPlanning(database, transact, validDay, (from, to, clock) => {
    const period = parsePeriod(new URLSearchParams({ period: "custom", from, to }), clock.day);
    let funnelData;
    if (clock.localFunnel) try { funnelData = clock.localFunnel.report(from, to); } catch {}
    return observedGoals(period && readStatistics(database, period, clock, historyRetentionMs),
      finance.report(from, to, clock, historyRetentionMs), funnelData, from > partsAt(clock.now - historyRetentionMs).day);
  });
  const attribution = createAttribution(database, transact);
  const finance = createFinance(database, transact);
  const clients = createClients(database, transact, partsAt, validDay);
  if (localPacks) migratePacks(database, transact, now());
  const packs = localPacks ? packQueries(database) : null;
  const packModality = packs && database.prepare(`SELECT 1 FROM agenda_service_modalities s
    JOIN agenda_modalities m ON m.id = s.modality_id WHERE s.service_id = ? AND s.active = 1 AND m.active = 1 LIMIT 1`);
  const packClient = packs && database.prepare("SELECT first_name, last_name FROM agenda_clients WHERE id = ?");
  const syncCalendar = createCalendarSync(database, options.calendar);
  const calendarName = syncCalendar && database.prepare("SELECT client_name FROM appointments WHERE id = ? AND day = ? AND status = 'confirmed'");
  catalogColumns = new Set(database.prepare("PRAGMA table_info(booking_catalog)").all().map(column => column.name));
  const catalogSelect = `SELECT id, name, kind, active, price, service_type, category, price_mode,
    duration_minutes, description_short, description_long, image_ref, sort_order, archived,
    booking_mode, show_in_booking, show_on_services FROM booking_catalog`;
  const catalog = database.prepare(`${catalogSelect} ORDER BY sort_order, rowid`);
  const activeCatalog = database.prepare(`${catalogSelect} WHERE active = 1 AND archived = 0 AND (show_in_booking = 1 OR show_on_services = 1) ORDER BY sort_order, rowid`);
  const setActive = database.prepare("UPDATE booking_catalog SET active = ? WHERE id = ? AND archived = 0");
  const setPrice = database.prepare("UPDATE booking_catalog SET price = ?, price_mode = ? WHERE id = ?");
  const requestedService = database.prepare(`SELECT id, name, price, price_mode, duration_minutes, service_type, booking_mode FROM booking_catalog
    WHERE id = ? AND active = 1 AND archived = 0 AND (show_in_booking = 1 OR ? = 1)`);
  const adminNote = database.prepare("SELECT note FROM appointment_admin_notes WHERE appointment_id = ?");
  const bookingEdits = database.prepare(`SELECT sequence, previous_day, previous_time, next_day, next_time, changed_at, changes
    FROM appointment_schedule_history WHERE appointment_id = ? ORDER BY sequence DESC LIMIT 20`);
  const bookingHasLedger = database.prepare(`SELECT 1 FROM agenda_finance_accounts WHERE booking_id = ?
    UNION ALL SELECT 1 FROM agenda_finance_movements WHERE booking_id = ?
    UNION ALL SELECT 1 FROM agenda_voucher_events WHERE booking_id = ? LIMIT 1`);
  const dayRows = database.prepare(`SELECT id, day, time, status, expires, record_type, created_at, updated_at, service_id, service_name_snapshot,
    service_price_snapshot, service_price_mode_snapshot, service_duration_snapshot,
    start_at_ms, end_at_ms, prep_minutes_snapshot, client_name, client_id,
    (SELECT travel_minutes FROM agenda_booking_modalities WHERE booking_id = appointments.id) AS travel_before_minutes
    FROM appointments WHERE day = ? ORDER BY time`);
  const completedSessions = database.prepare(`SELECT id, day, time, start_at_ms, end_at_ms, prep_minutes_snapshot,
    (SELECT travel_minutes FROM agenda_booking_modalities WHERE booking_id = appointment_history_visible.id) AS travel_before_minutes
    FROM appointment_history_visible WHERE day = ? AND record_type = 'booking' AND status = 'completed'`);
  const insert = database.prepare(`INSERT OR IGNORE INTO appointments
    (id, day, time, status, expires, origin_key, record_type, created_at, updated_at, service_id, service_name_snapshot,
     service_price_snapshot, service_price_mode_snapshot, service_duration_snapshot,
     start_at_ms, end_at_ms, prep_minutes_snapshot, client_name, client_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const attemptRows = database.prepare(`SELECT occurred_at FROM security_attempts
    WHERE category = ? AND origin_key = ? AND occurred_at > ? ORDER BY occurred_at`);
  const recordAttempt = database.prepare("INSERT INTO security_attempts (category, origin_key, occurred_at) VALUES (?, ?, ?)");
  const clearAdminAttempts = database.prepare("DELETE FROM security_attempts WHERE category = 'admin' AND origin_key = ?");
  const activeHoldCount = database.prepare(`SELECT COUNT(*) AS count FROM appointments
    WHERE status = 'pending' AND expires > ? AND origin_key = ?`);
  const earliestActiveHold = database.prepare(`SELECT MIN(expires) AS expires FROM appointments
    WHERE status = 'pending' AND expires > ? AND origin_key = ?`);
  const keyHash = digest(adminKey);
  const historyRows = database.prepare(`SELECT id, day, time, status, record_type, created_at, updated_at,
    service_id, service_name_snapshot, service_price_snapshot, service_price_mode_snapshot,
    service_duration_snapshot, start_at_ms, end_at_ms FROM appointments`);
  const completedByDay = database.prepare(`SELECT day, COUNT(*) AS total FROM (
    SELECT day FROM appointment_history_visible WHERE day BETWEEN ? AND ? AND status = 'completed' AND record_type = 'booking'
    UNION ALL
    SELECT day FROM appointments WHERE day BETWEEN ? AND ? AND status = 'completed' AND record_type = 'booking'
  ) GROUP BY day`);

  function readSetting(name, fallback) {
    return database.prepare("SELECT value FROM agenda_settings WHERE key = ?").all(name)[0]?.value ?? fallback;
  }
  function agendaSettings() {
    return {
      timezone: readSetting("timezone", agendaTimezone),
      granularity_minutes: Number(readSetting("granularity_minutes", "5")),
      public_interval_minutes: Number(readSetting("public_interval_minutes", "15")),
      preparation_minutes: Number(readSetting("preparation_minutes", "0"))
    };
  }
  function weeklyHours() {
    const saved = database.prepare("SELECT weekday, open_minute, close_minute FROM agenda_weekly_hours ORDER BY weekday").all();
    return Array.from({ length: 7 }, (_, weekday) => {
      const row = saved.find(item => item.weekday === weekday) || defaultWeeklyHours[weekday];
      return { weekday, closed: row.open_minute == null || row.close_minute == null,
        open_time: row.open_minute == null ? "" : minutesToTime(row.open_minute),
        close_time: row.close_minute == null ? "" : minutesToTime(row.close_minute) };
    });
  }
  function exceptions() {
    return database.prepare("SELECT id, day, closed, open_minute, close_minute FROM agenda_exceptions ORDER BY day").all()
      .map(row => ({ id: row.id, day: row.day, closed: Boolean(row.closed),
        open_time: row.open_minute == null ? "" : minutesToTime(row.open_minute),
        close_time: row.close_minute == null ? "" : minutesToTime(row.close_minute) }));
  }
  function hoursFor(day) {
    const exception = database.prepare("SELECT closed, open_minute, close_minute FROM agenda_exceptions WHERE day = ?").all(day)[0];
    const weekday = new Date(day + "T00:00:00Z").getUTCDay();
    const fallback = defaultWeeklyHours[weekday];
    const row = exception || database.prepare("SELECT open_minute, close_minute FROM agenda_weekly_hours WHERE weekday = ?").all(weekday)[0] || fallback;
    const closed = Boolean(exception?.closed) || row.open_minute == null || row.close_minute == null;
    return { closed, open_minute: row.open_minute, close_minute: row.close_minute };
  }
  function activeRows(day, at) {
    return dayRows.all(day).filter(row => row.status === "confirmed" || row.status === "blocked" ||
      (row.status === "pending" && (row.expires == null || Number(row.expires) > at)));
  }
  function bookingFits(day, minute, duration, prep, before, mode, hours = hoursFor(day)) {
    if (hours.closed || minute - before < hours.open_minute || minute + duration + prep > hours.close_minute) return false;
    if (!mode?.hours) return true;
    const weekday = new Date(day + "T00:00:00Z").getUTCDay();
    const range = mode.hours.find(item => item.weekday === weekday);
    return Boolean(range && minute - before >= range.open_minute && minute + duration + prep <= range.close_minute);
  }
  /** Con confirmación explícita, el panel puede agendar fuera de hora si todo el intervalo cabe en el día. */
  function adminFit(day, minute, duration, prep, before, mode, outsideHours) {
    if (bookingFits(day, minute, duration, prep, before, mode)) return null;
    if (minute - before < 0 || minute + duration + prep > 1440) return "unavailable";
    return outsideHours === true ? null : "outside_hours";
  }
  function publicSlots(day, service, at, settings = agendaSettings()) {
    if (!service || service.booking_mode !== "appointment" || !Number.isInteger(service.duration_minutes)) {
      return { slots: [], reason: service?.booking_mode === "inquiry" ? "inquiry" : "duration_missing" };
    }
    const hours = hoursFor(day);
    if (hours.closed) return { slots: [], reason: "closed" };
    const close = Number(hours.close_minute);
    const duration = Number(service.duration_minutes);
    const prep = settings.preparation_minutes;
    const rows = activeRows(day, at);
    const slots = [];
    for (let startMinute = Number(hours.open_minute); startMinute + duration + prep <= close; startMinute += settings.public_interval_minutes) {
      const start = localTimeToEpoch(day, startMinute, settings.timezone);
      const end = localTimeToEpoch(day, startMinute + duration, settings.timezone);
      if (start == null || end == null || start <= at || partsAt(end - 1, settings.timezone).day !== day) continue;
      const candidate = { start, end, prep };
      if (!overlapsAny(candidate, rows)) slots.push({ time: minutesToTime(startMinute), end_time: minutesToTime(startMinute + duration), duration_minutes: duration });
    }
    return { slots, reason: slots.length ? null : "unavailable" };
  }

  /** Valida el contrato privado y fija un hash que no depende del orden del JSON. */
  function packCommand(input) {
    if (!input || typeof input !== "object" || Array.isArray(input) ||
        typeof input.request_id !== "string" || !/^[a-zA-Z0-9_-]{16,100}$/.test(input.request_id)) return null;
    const { action, client_id, service_id, quantity, total_cents, pack_id, number, day, time } = input;
    let fields;
    if (action === "create" && typeof client_id === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(client_id) &&
        typeof service_id === "string" && service_id.length <= 100 && service_id.trim() &&
        Number.isInteger(quantity) && quantity >= 2 && quantity <= 8 && Number.isInteger(total_cents) && validPrice(total_cents)) {
      fields = ["client_id", "service_id", "quantity", "total_cents"];
    } else if (action === "schedule" && typeof pack_id === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(pack_id) &&
        Number.isInteger(number) && number >= 1 && number <= 8 && validDay(day) && timeToMinutes(time) !== null) {
      fields = ["pack_id", "number", "day", "time"];
    } else return null;
    if (Object.keys(input).length !== fields.length + 2) return null;
    return { ...input, hash: digest(JSON.stringify([action, ...fields.map(field => input[field])])).toString("hex") };
  }

  /** Responde a un reintento sin repetir sus efectos sobre el turno. */
  function replayPack(command) {
    const previous = packs.replay.get(command.request_id);
    if (!previous) return null;
    return previous.payload_hash === command.hash
      ? { status: 200, body: { id: previous.result_id } }
      : { status: 409, body: { error: "request_conflict" } };
  }

  /** Solo acepta servicios que se puedan programar sin una modalidad aparte. */
  function packService(id) {
    const service = requestedService.all(id, 1)[0];
    return service?.service_type === "pack" && service.booking_mode === "appointment" &&
      Number.isInteger(service.duration_minutes) && service.duration_minutes > 0 && !packModality.get(id) ? service : null;
  }

  return async function handleAgenda(request, response, url, originKey) {
    const adminPacks = url.pathname === "/api/agenda/admin/packs";
    if (adminPacks && !packs) return json(response, 404, { error: "not_found" });
    const admin = url.pathname === "/api/agenda/admin" || adminPacks;
    const availability = url.pathname === "/api/agenda/availability";
    const hold = url.pathname === "/api/agenda/hold";
    const publicCatalog = url.pathname === "/api/agenda/catalog";
    const adminCatalog = url.pathname === "/api/agenda/admin/catalog";
    const adminModalities = url.pathname === "/api/agenda/admin/modalities";
    const adminSettings = url.pathname === "/api/agenda/admin/settings";
    const adminHistory = url.pathname === "/api/agenda/admin/history";
    const adminStatistics = url.pathname === "/api/agenda/admin/statistics";
    const adminClients = url.pathname === "/api/agenda/admin/clients";
    const adminAttribution = url.pathname === "/api/agenda/admin/attribution";
    const adminFinance = url.pathname === "/api/agenda/admin/finance";
    const adminVouchers = url.pathname === "/api/agenda/admin/vouchers";
    const adminFollowups = url.pathname === "/api/agenda/admin/followups";
    const adminPlanning = url.pathname === "/api/agenda/admin/planning";
    const adminFunnel = url.pathname === "/api/agenda/admin/funnel";
    const browserFunnel = url.pathname === "/api/agenda/funnel";
    const localFunnel = isLoopback(url.hostname) ? funnel : null;
    if ((adminFunnel || browserFunnel) && !localFunnel) return json(response, 404, { error: "not_found" });
    if (browserFunnel) {
      if (request.method === "GET") return json(response, 200, { local: true });
      if (request.method !== "POST") return json(response, 405, { error: "method" });
      let payload;
      try { payload = await readBody(request); }
      catch { return json(response, 400, { error: "input" }); }
      try {
        const result = localFunnel.ingest(payload, now());
        return json(response, result.status, result.body);
      } catch { return json(response, 503, { error: "funnel_unavailable" }); }
    }
    const adminOperation = admin || adminCatalog || adminModalities || adminSettings || adminHistory || adminStatistics || adminClients || adminAttribution || adminFinance || adminVouchers || adminFollowups || adminFunnel || adminPlanning;
    if (!adminOperation && !availability && !hold && !publicCatalog) {
      return json(response, 404, { error: "not_found" });
    }
    const get = request.method === "GET";
    if ((get && hold) || (!get && (request.method !== "POST" || availability || publicCatalog || adminStatistics || adminFunnel))) {
      return json(response, 405, { error: "method" });
    }
    const protectedOrigin = hold || adminOperation;
    if (protectedOrigin && (!options.originHmacConfigured || typeof originKey !== "string" || !/^[a-f0-9]{64}$/.test(originKey))) {
      return json(response, 503, { error: "rate_limit_unavailable" });
    }
    const requestNow = now();
    if (!adminStatistics && !adminFunnel) cleanExpiredState(database, requestNow, limits);
    if (adminOperation) {
      const authState = transactionSync(database, () => {
        const recent = attemptRows.all("admin", originKey, requestNow - limits.adminWindowMs);
        if (timingSafeEqual(keyHash, digest(request.headers.authorization || ""))) {
          clearAdminAttempts.run(originKey);
          return { authorized: true };
        }
        if (recent.length >= limits.adminFailures) {
          return { lockedUntil: recent[0].occurred_at + limits.adminWindowMs };
        }
        recordAttempt.run("admin", originKey, requestNow);
        return { unauthorized: true };
      });
      if (authState.lockedUntil) return rateLimited(response, authState.lockedUntil, requestNow);
      if (authState.unauthorized) return json(response, 401, { error: "unauthorized" });
    }
    if (adminStatistics) {
      const clock = { ...partsAt(requestNow), now: requestNow, dayStart: day => localTimeToEpoch(day, 0),
        dayStartAfter: day => localTimeToEpoch(day, 1440) };
      const period = parsePeriod(url.searchParams, clock.day);
      if (!period) return json(response, 400, { error: "filter" });
      const result = readStatistics(database, period, clock, historyRetentionMs);
      if (!result) return json(response, 422, { error: "statistics_range_too_large" });
      let funnelReport;
      if (localFunnel) {
        try { funnelReport = localFunnel.report(period.from, period.to); }
        catch { funnelReport = null; }
      }
      return json(response, 200, { ...result, financial: finance.report(period.from, period.to, clock, historyRetentionMs),
        followups: followups.report(period.from, period.to, clock), goals: planning.report(period.from, period.to),
        ...(funnelReport !== undefined ? { funnel: funnelReport } : {}) });
    }
    if (adminFunnel) {
      const period = parsePeriod(url.searchParams, partsAt(requestNow).day);
      if (!period) return json(response, 400, { error: "filter" });
      try { return json(response, 200, localFunnel.report(period.from, period.to)); }
      catch { return json(response, 503, { error: "funnel_unavailable" }); }
    }
    let input;
    try {
      input = get ? { day: url.searchParams.get("day"), week: url.searchParams.get("week") } : await readBody(request);
    } catch {
      return json(response, 400, { error: "input" });
    }
    let packSchedule;
    if (adminPacks) {
      if (get) {
        const params = url.searchParams;
        const id = params.get("id");
        const clientId = params.get("client_id");
        const after = params.get("after");
        if ([...params].some(([key, value]) => !["id", "client_id", "after"].includes(key) ||
            params.getAll(key).length !== 1 || !/^[a-zA-Z0-9_-]{1,100}$/.test(value)) ||
            (id ? params.size !== 1 : !clientId)) return json(response, 400, { error: "filter" });
        if (id) {
          const row = packs.read.get(id);
          if (!row) return json(response, 404, { error: "not_found" });
          const visits = new Map(packs.slots.all(id).map(visit => [visit.number, visit]));
          const slots = Array.from({ length: row.quantity }, (_, index) => visits.get(index + 1) ?? { number: index + 1, status: "free" });
          return json(response, 200, { pack: { ...row, balance: packBalance(database, id), slots } });
        }
        const rows = packs.list.all(clientId, after ?? "");
        const more = rows.length > 20;
        if (more) rows.pop();
        return json(response, 200, { packs: rows.map(({ free, scheduled, consumed, ...row }) =>
          ({ ...row, balance: { free, scheduled, consumed } })), next: more ? rows.at(-1).id : null });
      }
      const command = packCommand(input);
      if (!command) return json(response, 400, { error: "input" });
      if (command.action === "create") {
        const result = transact(() => {
          const replay = replayPack(command);
          if (replay) return replay;
          if (!clients.active(command.client_id)) return { status: 409, body: { error: "client_conflict" } };
          if (!packService(command.service_id)) return { status: 409, body: { error: "service_unavailable" } };
          const id = randomUUID();
          createPack(database, { id, clientId: command.client_id, serviceId: command.service_id,
            quantity: command.quantity, totalCents: command.total_cents });
          if (packs.record.run(command.request_id, command.hash, id).changes !== 1) throw new Error("Pack request was not stored");
          return { status: 201, body: { id } };
        });
        return json(response, result.status, result.body);
      }
      const replay = replayPack(command);
      if (replay) return json(response, replay.status, replay.body);
      const pack = packs.read.get(command.pack_id);
      if (!pack || command.number > pack.quantity) return json(response, 404, { error: "not_found" });
      const client = packClient.get(pack.client_id);
      if (!client) return json(response, 409, { error: "client_conflict" });
      packSchedule = command;
      input = { action: "createBooking", status: "confirmed", day: command.day, time: command.time,
        service: pack.service_id, client_id: pack.client_id, client_name: `${client.first_name} ${client.last_name}`.slice(0, 80) };
    }
    if (adminModalities) {
      const result = get ? modalities.read(url.searchParams) : modalities.write(input, requestNow);
      return json(response, result.status, result.body);
    }
    if (adminClients) {
      if (!get && packs && typeof input?.id === "string" &&
          (input.action === "link" && packs.visit.get(input.id) || input.action === "merge" && packs.owner.get(input.id))) {
        return json(response, 409, { error: "pack_session" });
      }
      const result = get ? clients.list(url.searchParams, requestNow) : clients.write(input, requestNow);
      if (get && result.status === 200 && result.body.history && !url.searchParams.has("after")) {
        result.body.finance = finance.clientSummary(result.body.client.id);
      }
      if (get && result.status === 200 && result.body.history) {
        for (const item of result.body.history) {
          const mode = modalities.snapshot(item.id);
          if (mode) item.modality = mode;
        }
      }
      return json(response, result.status, result.body);
    }
    if (adminAttribution) {
      const result = get ? attribution.read(url.searchParams, Boolean(localFunnel)) : attribution.write(input, requestNow);
      return json(response, result.status, result.body);
    }
    if (adminFinance) {
      if (!get && packs && typeof input?.booking_id === "string" && packs.visit.get(input.booking_id)) {
        return json(response, 409, { error: "pack_session" });
      }
      const clock = { ...partsAt(requestNow), now: requestNow, dayStart: day => localTimeToEpoch(day, 0),
        dayStartAfter: day => localTimeToEpoch(day, 1440) };
      const result = get ? finance.read(url.searchParams, clock, historyRetentionMs) : finance.write(input, requestNow, clock.day);
      return json(response, result.status, result.body);
    }
    if (adminVouchers) {
      if (!get && packs && typeof input?.booking_id === "string" && packs.visit.get(input.booking_id)) {
        return json(response, 409, { error: "pack_session" });
      }
      const today = partsAt(requestNow).day;
      const result = get ? finance.vouchers.read(url.searchParams, today) : finance.vouchers.write(input, requestNow, today);
      return json(response, result.status, result.body);
    }
    if (publicCatalog) return json(response, 200, { services: activeCatalog.all().map(catalogDisplayLabels), weekly_hours: weeklyHours(), settings: agendaSettings() });
    if (adminFollowups) {
      const result = get ? followups.read(url.searchParams) : followups.write(input, requestNow, partsAt(requestNow).day);
      return json(response, result.status, result.body);
    }
    if (adminPlanning) {
      const clock = { ...partsAt(requestNow), now: requestNow, localFunnel, dayStart: day => localTimeToEpoch(day, 0),
        dayStartAfter: day => localTimeToEpoch(day, 1440) };
      let result;
      if (!get) result = planning.write(input, clock);
      else if (url.searchParams.size === 1 && url.searchParams.has("goal")) result = planning.detail(url.searchParams.get("goal"), clock);
      else {
        const params = new URLSearchParams(url.searchParams);
        const cursor = params.get("after");
        if (params.getAll("after").length > 1 || (cursor !== null && !validGoalId(cursor))) return json(response, 400, { error: "filter" });
        params.delete("after");
        const period = parsePeriod(params, clock.day);
        if (!period) return json(response, 400, { error: "filter" });
        result = planning.listing(period, cursor, clock);
      }
      return json(response, result.status, result.body);
    }
    if (adminHistory) {
      if (!get) return json(response, 405, { error: "method" });
      const from = url.searchParams.get("from") || "";
      const to = url.searchParams.get("to") || "";
      const service = url.searchParams.get("service") || "";
      const status = url.searchParams.get("status") || "";
      const mode = url.searchParams.get("modality") || "";
      const clientQuery = url.searchParams.get("client")?.trim() || "";
      const requestedPage = url.searchParams.get("page");
      const allowedStatuses = ["pending", "confirmed", "blocked", "completed", "cancelled", "undone", "no_show", "expired"];
      if ((from && !validDay(from)) || (to && !validDay(to)) || (from && to && from > to) ||
          service.length > 128 || mode.length > 100 || clientQuery.length > 80 ||
          (requestedPage !== null && !/^[1-9]\d{0,5}$/.test(requestedPage)) ||
          (status && !allowedStatuses.includes(status))) return json(response, 400, { error: "filter" });
      const clauses = [];
      const params = [];
      if (from) { clauses.push("day >= ?"); params.push(from); }
      if (to) { clauses.push("day <= ?"); params.push(to); }
      if (service) { clauses.push("service_id = ?"); params.push(service); }
      if (status) { clauses.push("status = ?"); params.push(status); }
      if (mode === "unspecified") clauses.push("record_type = 'booking' AND id NOT IN (SELECT booking_id FROM agenda_booking_modalities)");
      else if (mode) { clauses.push("id IN (SELECT booking_id FROM agenda_booking_modalities WHERE modality_id = ?)"); params.push(mode); }
      if (clientQuery) { clauses.push("instr(lower(COALESCE(client_name, '')), lower(?)) > 0"); params.push(clientQuery); }
      const where = clauses.length ? "WHERE " + clauses.join(" AND ") : "";
      const historySource = `(
          SELECT id, day, time, status, record_type, created_at, updated_at, service_id,
            service_name_snapshot, service_price_snapshot, service_price_mode_snapshot,
            service_duration_snapshot, start_at_ms, end_at_ms, client_name, client_id, expires FROM appointments
          UNION ALL
          SELECT id, day, time, status, record_type, created_at, updated_at, service_id,
            service_name_snapshot, service_price_snapshot, service_price_mode_snapshot,
            service_duration_snapshot, start_at_ms, end_at_ms, client_name, client_id, expires FROM appointment_history_visible
        )`;
      const { day: today, time: currentTime } = partsAt(requestNow);
      const values = database.prepare(`WITH classified AS (
        SELECT CASE
          WHEN record_type = 'booking' AND status = 'completed' THEN 'completed'
          WHEN record_type = 'booking' AND (status = 'confirmed' OR (status = 'pending' AND expires > ?))
            AND COALESCE(start_at_ms >= ?, (day, time) > (?, ?)) THEN 'potential'
          END AS bucket,
          CASE WHEN service_price_mode_snapshot = 'fixed' AND service_price_snapshot >= 0 THEN service_price_snapshot
            WHEN service_price_mode_snapshot = 'free' THEN 0 END AS amount
        FROM ${historySource} ${where}
      )
      SELECT bucket, SUM(amount) AS total, COUNT(*) - COUNT(amount) AS unpriced
      FROM classified WHERE bucket IS NOT NULL GROUP BY bucket`).all(requestNow, requestNow, today, currentTime, ...params);
      const summary = { completed: { total: 0, unpriced: 0 }, potential: { total: 0, unpriced: 0 } };
      for (const { bucket, total, unpriced } of values) summary[bucket] = { total, unpriced };
      const counts = Object.fromEntries(database.prepare(`SELECT status, COUNT(*) AS count FROM ${historySource} ${where}
        GROUP BY status`).all(...params).map(({ status: state, count }) => [state, count]));
      const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
      const limit = requestedPage === null ? 200 : 20;
      const pages = Math.max(1, Math.ceil(total / limit));
      // Deleting the last row of the last page lands on the previous one.
      const page = Math.min(Number(requestedPage ?? 1), pages);
      const rows = database.prepare(`SELECT id, day, time, status, record_type, created_at, updated_at,
        service_id, service_name_snapshot, service_price_snapshot, service_price_mode_snapshot,
        service_duration_snapshot, start_at_ms, end_at_ms, client_name, client_id FROM ${historySource} ${where}
        ORDER BY day DESC, time DESC, id DESC LIMIT ? OFFSET ?`).all(...params, limit, (page - 1) * limit).map(row => {
          const interval = intervalFromRow(row);
          const duration = row.service_duration_snapshot ?? (row.start_at_ms != null && row.end_at_ms != null
            ? Math.round((Number(row.end_at_ms) - Number(row.start_at_ms)) / 60000) : null);
          const modality = modalities.snapshot(row.id);
          return { ...row, ...(modality ? { modality } : {}), start_time: row.time, duration_minutes: duration,
            end_time: duration == null ? null : duration === 1440 ? "24:00" : partsAt(interval.end, agendaSettings().timezone).time };
        });
      const services = database.prepare(`SELECT service_id AS id, service_name_snapshot AS name FROM (
        SELECT service_id, service_name_snapshot FROM appointments
        UNION ALL SELECT service_id, service_name_snapshot FROM appointment_history_visible
      ) WHERE service_id IS NOT NULL GROUP BY service_id, service_name_snapshot ORDER BY name`).all();
      return json(response, 200, { rows, services, modalities: modalities.read(new URLSearchParams()).body.modalities,
        limit, total, counts, page, pages, summary });
    }
    if (adminSettings) {
      if (get) return json(response, 200, { settings: agendaSettings(), weekly_hours: weeklyHours(), exceptions: exceptions() });
      if (input?.action === "save") {
        const settings = input.settings || {};
        const hours = input.weekly_hours;
        if (!validIntervalSetting(settings.public_interval_minutes, 5, 120) ||
            !validIntervalSetting(settings.preparation_minutes, 0, 120) || !Array.isArray(hours) || hours.length !== 7) {
          return json(response, 400, { error: "settings" });
        }
        const normalized = hours.map((item, weekday) => {
          if (item.weekday !== weekday || typeof item.closed !== "boolean") return null;
          if (item.closed) return { weekday, open: null, close: null };
          if (!validTimeRange(item.open_time, item.close_time)) return null;
          return { weekday, open: timeToMinutes(item.open_time), close: timeToMinutes(item.close_time, true) };
        });
        if (normalized.some(item => !item)) return json(response, 400, { error: "hours" });
        transactionSync(database, () => {
          database.prepare("INSERT INTO agenda_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
            .run("public_interval_minutes", String(settings.public_interval_minutes));
          database.prepare("INSERT INTO agenda_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
            .run("preparation_minutes", String(settings.preparation_minutes));
          const saveHour = database.prepare("INSERT INTO agenda_weekly_hours (weekday, open_minute, close_minute) VALUES (?, ?, ?) ON CONFLICT(weekday) DO UPDATE SET open_minute = excluded.open_minute, close_minute = excluded.close_minute");
          for (const row of normalized) saveHour.run(row.weekday, row.open, row.close);
        });
      } else if (input?.action === "exceptionSave") {
        if (!validDay(input.day) || typeof input.closed !== "boolean" || (!input.closed && !validTimeRange(input.open_time, input.close_time))) return json(response, 400, { error: "exception" });
        const open = input.closed ? null : timeToMinutes(input.open_time);
        const close = input.closed ? null : timeToMinutes(input.close_time, true);
        database.prepare(`INSERT INTO agenda_exceptions (id, day, closed, open_minute, close_minute) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(day) DO UPDATE SET closed = excluded.closed, open_minute = excluded.open_minute, close_minute = excluded.close_minute`)
          .run(randomUUID(), input.day, Number(input.closed), open, close);
      } else if (input?.action === "exceptionDelete" && typeof input.id === "string") {
        database.prepare("DELETE FROM agenda_exceptions WHERE id = ?").run(input.id);
      } else return json(response, 400, { error: "input" });
      return json(response, 200, { settings: agendaSettings(), weekly_hours: weeklyHours(), exceptions: exceptions() });
    }
    if (adminCatalog) {
      if (get) return json(response, 200, { services: catalog.all().map(catalogDisplayLabels) });
      const action = input?.action;
      if (action === "create") {
        const item = { ...input, name: typeof input.name === "string" ? input.name.trim().replace(/\s+/g, " ") : "" };
        if (!validCatalogRecord(item)) return json(response, 400, { error: item.price_mode && !validPrice(item.price) ? "price" : "input" });
        const entries = catalog.all();
        if (entries.length >= 100) return json(response, 400, { error: "catalog_full" });
        if (entries.some(entry => entry.name.toLocaleLowerCase("es-AR") === item.name.toLocaleLowerCase("es-AR"))) {
          return json(response, 409, { error: "duplicate" });
        }
        const id = randomUUID();
        const kind = item.service_type === "pack" ? "pack" : "massage";
        database.prepare(`INSERT INTO booking_catalog
          (id, name, kind, active, price, service_type, category, price_mode, duration_minutes,
           description_short, description_long, image_ref, sort_order, archived, booking_mode,
           show_in_booking, show_on_services) VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, 0)`)
          .run(id, item.name, kind, item.price, item.service_type, item.category.trim(), item.price_mode,
            item.duration_minutes, item.description_short, item.description_long, item.image_ref,
            item.sort_order, item.booking_mode);
      } else if (action === "add") {
        const name = typeof input.name === "string" ? input.name.trim().replace(/\s+/g, " ") : "";
        const price = input.price ?? null;
        if (!validPrice(price)) return json(response, 400, { error: "price" });
        if (!name || name.length > 80 || !["massage", "pack"].includes(input.kind)) return json(response, 400, { error: "input" });
        const entries = catalog.all();
        if (entries.length >= 100) return json(response, 400, { error: "catalog_full" });
        if (entries.some(entry => entry.name.toLocaleLowerCase("es-AR") === name.toLocaleLowerCase("es-AR"))) {
          return json(response, 409, { error: "duplicate" });
        }
        const id = randomUUID();
        const nextOrder = Math.min(9999, Math.max(0, ...entries.map(item => item.sort_order)) + 10);
        database.prepare(`INSERT INTO booking_catalog
          (id, name, kind, active, price, service_type, category, price_mode, sort_order,
           booking_mode, show_in_booking, show_on_services) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, 'appointment', 1, 0)`)
          .run(id, name, input.kind, price, input.kind, input.kind === "pack" ? "Packs" : "Masajes",
            price === null ? "quote" : "fixed", nextOrder);
      } else if (action === "update" && typeof input.id === "string") {
        const item = Object.fromEntries(catalogFields.map(field => [field, input[field]]));
        item.name = typeof item.name === "string" ? item.name.trim().replace(/\s+/g, " ") : "";
        if (!validCatalogRecord(item)) return json(response, 400, { error: item.price_mode && !validPrice(item.price) ? "price" : "input" });
        const existing = database.prepare("SELECT id FROM booking_catalog WHERE id = ?").all(input.id)[0];
        if (!existing) return json(response, 404, { error: "not_found" });
        const entries = catalog.all().filter(entry => entry.id !== input.id);
        if (entries.some(entry => entry.name.toLocaleLowerCase("es-AR") === item.name.toLocaleLowerCase("es-AR"))) {
          return json(response, 409, { error: "duplicate" });
        }
        database.prepare(`UPDATE booking_catalog SET name = ?, kind = ?, service_type = ?, category = ?,
          price = ?, price_mode = ?, duration_minutes = ?, description_short = ?, description_long = ?,
          image_ref = ?, sort_order = ?, active = ?, archived = ?, booking_mode = ?,
          show_in_booking = ?, show_on_services = ? WHERE id = ?`)
          .run(item.name, item.service_type === "pack" ? "pack" : "massage", item.service_type,
            item.category.trim(), item.price, item.price_mode, item.duration_minutes,
            item.description_short, item.description_long, item.image_ref, item.sort_order,
            Number(item.active), Number(item.archived), item.booking_mode, Number(item.show_in_booking),
            Number(item.show_on_services), input.id);
      } else if (action === "setActive" && typeof input.id === "string" && typeof input.active === "boolean") {
        if (!setActive.run(Number(input.active), input.id).changes) return json(response, 404, { error: "not_found" });
      } else if (action === "setPrice" && typeof input.id === "string") {
        if (!validPrice(input.price)) return json(response, 400, { error: "price" });
        if (!setPrice.run(input.price, input.price === null ? "quote" : "fixed", input.id).changes) return json(response, 404, { error: "not_found" });
      } else if (action === "archive" && typeof input.id === "string") {
        const result = database.prepare("UPDATE booking_catalog SET active = 0, archived = 1, show_in_booking = 0, show_on_services = 0 WHERE id = ?").run(input.id);
        if (!result.changes) return json(response, 404, { error: "not_found" });
      } else if (action === "restore" && typeof input.id === "string") {
        const result = database.prepare("UPDATE booking_catalog SET active = 0, archived = 0, show_in_booking = 0, show_on_services = 0 WHERE id = ? AND archived = 1").run(input.id);
        if (!result.changes) return json(response, 409, { error: "not_archived" });
      } else if (action === "duplicate" && typeof input.id === "string") {
        const source = database.prepare(`${catalogSelect} WHERE id = ?`).all(input.id)[0];
        if (!source) return json(response, 404, { error: "not_found" });
        const entries = catalog.all();
        if (entries.length >= 100) return json(response, 400, { error: "catalog_full" });
        const name = (source.name + " (copia)").slice(0, 80);
        database.prepare(`INSERT INTO booking_catalog
          (id, name, kind, active, price, service_type, category, price_mode, duration_minutes,
           description_short, description_long, image_ref, sort_order, archived, booking_mode,
           show_in_booking, show_on_services) VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, 0)`)
          .run(randomUUID(), name, source.kind, source.price, source.service_type, source.category,
            source.price_mode, source.duration_minutes, source.description_short, source.description_long,
            source.image_ref, Math.min(9999, Math.max(0, ...entries.map(item => item.sort_order)) + 10), source.booking_mode);
      } else return json(response, 400, { error: "input" });
      return json(response, 200, { services: catalog.all().map(catalogDisplayLabels) });
    }
    if (!validDay(input?.day) && !(admin && get && validDay(input?.week))) return json(response, 400, { error: "day" });
    const { day, time: requestedTime, action, id } = input;
    const time = requestedTime || input.start_time;
    const settings = agendaSettings();
    const today = partsAt(requestNow, settings.timezone).day;
    const maxDay = addDays(today, 30);
    if (!admin && day > maxDay) return json(response, 400, { error: "day" });

    if (admin && get && url.searchParams.has("booking_edits")) {
      const bookingId = url.searchParams.get("booking_edits");
      const found = database.prepare(`SELECT 1 FROM appointments WHERE id = ? AND day = ? AND record_type = 'booking'
        UNION ALL SELECT 1 FROM appointment_history_visible WHERE id = ? AND day = ? AND record_type = 'booking' LIMIT 1`)
        .all(bookingId, day, bookingId, day)[0];
      if (!found) return json(response, 404, { error: "client_not_found" });
      return json(response, 200, {
        note: adminNote.all(bookingId)[0]?.note ?? "",
        changes: bookingEdits.all(bookingId).map(row => ({ ...row, changes: row.changes ? JSON.parse(row.changes) : null })),
        protected: Boolean(bookingHasLedger.all(bookingId, bookingId, bookingId)[0])
      });
    }

    function dayView(date) {
      const hours = hoursFor(date);
      const occupancy = activeRows(date, requestNow);
      const packVisits = admin && packs && new Map(packs.byDay.all(date).map(visit => [visit.appointment_id, visit]));
      const rows = occupancy.map(({ client_name, client_id, travel_before_minutes, ...row }) => {
        const range = intervalFromRow({ ...row, travel_before_minutes });
        const modality = admin && modalities.snapshot(row.id);
        const duration = row.service_duration_snapshot == null ? Math.round((range.end - range.start) / 60000) : Number(row.service_duration_snapshot);
        const visit = packVisits && packVisits.get(row.id);
        return { ...row, ...(admin && client_name ? { client_name } : {}), ...(admin && client_id ? { client_id } : {}),
          ...(modality ? { modality } : {}), ...(visit ? { pack: { id: visit.pack_id, number: visit.slot } } : {}),
          start_time: partsAt(range.start, settings.timezone).time,
          end_time: duration === 1440 ? "24:00" : partsAt(range.end, settings.timezone).time, duration_minutes: duration,
          legacy_duration: row.start_at_ms == null || row.end_at_ms == null };
      });
      const dayStart = localTimeToEpoch(date, 0, settings.timezone);
      const dayEnd = localTimeToEpoch(addDays(date, 1), 0, settings.timezone);
      const upcoming = [];
      const quickBlocks = { 30: [], 60: [] };
      if (!hours.closed) {
        const close = Number(hours.close_minute);
        for (let minute = Number(hours.open_minute); minute < close; minute += settings.public_interval_minutes) {
          const start = localTimeToEpoch(date, minute, settings.timezone);
          if (start == null || start <= requestNow) continue;
          const time = minutesToTime(minute);
          upcoming.push(time);
          for (const duration of [30, 60]) {
            const endMinute = minute + duration;
            if (endMinute > close) continue;
            const end = localTimeToEpoch(date, endMinute, settings.timezone);
            if (end == null || partsAt(end - 1, settings.timezone).day !== date) continue;
            if (!overlapsAny({ start, end, prep: 0 }, occupancy)) quickBlocks[duration].push({ time, end_time: minutesToTime(endMinute) });
          }
        }
      }
      const exception = database.prepare("SELECT id, closed, open_minute, close_minute FROM agenda_exceptions WHERE day = ?").all(date)[0];
      return { day: date, closed: hours.closed, open_time: hours.closed ? "" : minutesToTime(hours.open_minute),
        close_time: hours.closed ? "" : minutesToTime(hours.close_minute), rows, upcoming,
        hours: upcoming, available: upcoming, quick_blocks: quickBlocks,
        exception_id: exception?.id || null, day_start_ms: dayStart, day_end_ms: dayEnd };
    }
    if (admin && get && validDay(input.week)) {
      const start = Date.parse(input.week + "T00:00:00Z");
      const days = Array.from({ length: 7 }, (_, index) => new Date(start + index * 86400000).toISOString().slice(0, 10)).map(dayView);
      const end = days[days.length - 1].day;
      const completed = new Map(completedByDay.all(input.week, end, input.week, end).map(row => [row.day, Number(row.total)]));
      const expirations = new Map(finance.vouchers.expiryCounts(input.week, end).map(row => [row.day, Number(row.total)]));
      for (const day of days) {
        day.voucher_expirations = expirations.get(day.day) ?? 0;
        day.summary = { confirmed: 0, pending: 0, completed: completed.get(day.day) || 0, blocked: 0 };
        for (const row of day.rows) {
          if (["confirmed", "pending", "blocked"].includes(row.status)) day.summary[row.status]++;
        }
      }
      return json(response, 200, { days, modalities: modalities.read(new URLSearchParams()).body.modalities });
    }
    if (get && availability) {
      const serviceId = url.searchParams.get("service");
      if (!serviceId) return json(response, 400, { error: "service" });
      const [service] = database.prepare(`SELECT id, name, booking_mode, duration_minutes FROM booking_catalog
        WHERE id = ? AND active = 1 AND archived = 0 AND show_in_booking = 1`).all(serviceId);
      const result = publicSlots(day, service, requestNow, settings);
      return json(response, 200, { available: result.slots.map(slot => slot.time), slots: result.slots,
        duration_minutes: service?.duration_minutes ?? null, reason: result.reason });
    }
    if (get) return json(response, 200, dayView(day));

    if (admin && action === "rescheduleBooking") {
      const { to_day: targetDay, to_time: targetTime, previous_time: previousTime,
        to_service: serviceId, to_client_id: clientId, client_name: clientName, admin_note: note,
        expected_updated_at: expectedUpdate, expected_client_id: expectedClient, to_modality: toMode,
        modality_revision: modeRevision, rule_revision: ruleRevision } = input;
      const minute = timeToMinutes(targetTime);
      if (typeof id !== "string" || !validDay(targetDay) || timeToMinutes(previousTime) == null ||
          minute == null || minute % 5) return json(response, 400, { error: "slot" });
      if ((serviceId !== undefined && (typeof serviceId !== "string" || !serviceId || serviceId.length > 100)) ||
          (clientId != null && (typeof clientId !== "string" || !clientId || clientId.length > 100)) ||
          (toMode != null && (typeof toMode !== "string" || !toMode || toMode.length > 100))) {
        return json(response, 400, { error: "input" });
      }
      const name = clientName === undefined ? undefined : normalizeClientName(clientName);
      if (name === null) return json(response, 400, { error: "client_name" });
      if (note !== undefined && (typeof note !== "string" || note.length > 500 ||
          /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\p{Cf}]/u.test(note))) {
        return json(response, 400, { error: "admin_note" });
      }
      const result = transactionSync(database, () => {
        const row = database.prepare(`SELECT * FROM appointments WHERE id = ? AND day = ? AND time = ?
          AND record_type = 'booking' AND (status = 'confirmed' OR (status = 'pending' AND expires > ?))`)
          .all(id, day, previousTime, requestNow)[0];
        if (!row) return { error: "booking_not_editable" };
        if ((expectedUpdate !== undefined && expectedUpdate !== row.updated_at) ||
            (expectedClient !== undefined && expectedClient !== row.client_id)) return { error: "booking_stale" };
        const moved = day !== targetDay || previousTime !== targetTime;
        const serviceChanged = serviceId !== undefined && serviceId !== row.service_id;
        const clientChanged = clientId !== undefined && clientId !== row.client_id;
        const nameChanged = name !== undefined && name !== row.client_name;
        if ((serviceChanged || clientChanged) && bookingHasLedger.all(id, id, id)[0]) return { error: "booking_ledger_link" };
        if (clientChanged && clientId !== null && !clients.active(clientId)) return { error: "client_conflict" };
        const service = serviceChanged ? requestedService.all(serviceId, 1)[0] : null;
        if (serviceChanged && (!service || service.booking_mode !== "appointment" || service.service_type === "gift_card")) {
          return { error: "service_unavailable" };
        }
        const previousMode = modalities.snapshot(id);
        const targetMode = toMode === undefined ? previousMode?.modality_id ?? null : toMode;
        const modeChanged = targetMode !== (previousMode?.modality_id ?? null);
        if (packs && (serviceChanged || clientChanged || nameChanged || modeChanged) && packs.visit.get(id)) {
          return { error: "pack_session" };
        }
        const replaceMode = modeChanged || (serviceChanged && targetMode !== null);
        const changeInterval = moved || serviceChanged || modeChanged;
        const targetService = service?.id ?? row.service_id;
        const targetRule = targetMode && changeInterval ? modalities.availability(targetService, targetMode) : null;
        if (targetMode && changeInterval && !targetRule) return { error: "modality_not_found" };
        if (targetRule && ((modeRevision !== undefined && modeRevision !== targetRule.modality_revision) ||
            (ruleRevision !== undefined && ruleRevision !== targetRule.revision))) return { error: "modality_conflict" };
        const baseDuration = serviceChanged ? service.duration_minutes : row.service_duration_snapshot;
        const newMode = targetMode && replaceMode ? modalities.resolve(targetService, targetMode, undefined, baseDuration) : null;
        if (newMode?.error) return { error: newMode.error };
        if (newMode) {
          if (row.service_price_mode_snapshot !== "free" &&
              (row.service_price_mode_snapshot !== "fixed" || row.service_price_snapshot == null)) return { error: "modality_agreement_missing" };
          newMode.agreed = row.service_price_mode_snapshot === "free" ? 0 : row.service_price_snapshot;
        }
        const duration = newMode ? newMode.duration : baseDuration;
        const oldNote = note === undefined ? "" : adminNote.all(id)[0]?.note ?? "";
        const noteChanged = note !== undefined && note.trim() !== oldNote;
        if (!changeInterval && !clientChanged && !nameChanged && !noteChanged) {
          return { ok: true, id, changed: false };
        }
        const before = replaceMode ? newMode?.travel_minutes ?? 0 : previousMode?.travel_minutes ?? 0;
        const prep = replaceMode ? settings.preparation_minutes + before + (newMode?.extra_minutes ?? 0) : row.prep_minutes_snapshot;
        let start = row.start_at_ms, end = row.end_at_ms;
        if (changeInterval) {
          if (!Number.isInteger(duration) || duration <= 0) return { error: "duration_missing" };
          const misfit = adminFit(targetDay, minute, duration, prep, before, targetRule, input.outside_hours);
          if (misfit) return { error: misfit };
          start = localTimeToEpoch(targetDay, minute, settings.timezone);
          end = localTimeToEpoch(targetDay, minute + duration, settings.timezone);
          if (start == null || end == null || (row.status === "confirmed" ? end : start) <= requestNow ||
              partsAt(end - 1, settings.timezone).day !== targetDay ||
              overlapsAny({ start, end, prep, before }, activeRows(targetDay, requestNow).filter(entry => entry.id !== id))) {
            return { error: "unavailable" };
          }
        }
        database.prepare(`UPDATE appointments SET day = ?, time = ?, start_at_ms = ?, end_at_ms = ?, updated_at = ?,
          service_id = ?, service_name_snapshot = ?, service_duration_snapshot = ?, client_id = ?, client_name = ?,
          prep_minutes_snapshot = ? WHERE id = ?`)
          .run(targetDay, targetTime, start, end, Math.max(requestNow, (row.updated_at ?? 0) + 1),
            service ? service.id : row.service_id, service ? service.name : row.service_name_snapshot,
            duration, clientChanged ? clientId : row.client_id, nameChanged ? name : row.client_name, prep, id);
        if (newMode) modalities.record(id, newMode);
        else if (replaceMode) modalities.remove(id);
        if (noteChanged) {
          const value = note.trim();
          if (value) database.prepare(`INSERT INTO appointment_admin_notes (appointment_id, note) VALUES (?, ?)
            ON CONFLICT(appointment_id) DO UPDATE SET note = excluded.note`).run(id, value);
          else database.prepare("DELETE FROM appointment_admin_notes WHERE appointment_id = ?").run(id);
        }
        const changes = {
          ...(replaceMode ? { modality: { from: previousMode ?? null, to: newMode?.name ?? null } } : {}),
          ...(serviceChanged ? { service: { from: row.service_name_snapshot, to: service.name,
            previous_price: row.service_price_snapshot, previous_price_mode: row.service_price_mode_snapshot,
            previous_duration: row.service_duration_snapshot } } : {}),
          ...(clientChanged ? { client: true } : {}),
          ...(nameChanged ? { name: true } : {}),
          ...(noteChanged ? { note: true } : {})
        };
        database.prepare(`INSERT INTO appointment_schedule_history
          (appointment_id, previous_day, previous_time, next_day, next_time, changed_at, changes)
          VALUES (?, ?, ?, ?, ?, ?, ?)`)
          .run(id, day, previousTime, targetDay, targetTime, requestNow, JSON.stringify(changes));
        return { ok: true, id, changed: true, calendarChanged: moved || serviceChanged || nameChanged || duration !== row.service_duration_snapshot };
      });
      const { calendarChanged, ...body } = result;
      if (calendarChanged) syncCalendar?.(id, "changed");
      return json(response, body.ok ? 200 : 409, body);
    }

    if (admin && action === "correctSession") {
      const { to_day: targetDay, to_time: targetTime, previous_time: previousTime, expected_updated_at: expectedUpdate } = input;
      const minute = timeToMinutes(targetTime);
      if (typeof id !== "string" || !validDay(targetDay) || timeToMinutes(previousTime) == null ||
          minute == null || minute % 5) return json(response, 400, { error: "slot" });
      if (packs?.visit.get(id)) return json(response, 409, { error: "pack_session" });
      const result = transactionSync(database, () => {
        const row = database.prepare(`SELECT * FROM appointment_history_visible WHERE id = ? AND day = ? AND time = ?
          AND record_type = 'booking' AND status = 'completed'`).all(id, day, previousTime)[0];
        if (!row) return { error: "session_not_editable" };
        if (expectedUpdate !== undefined && expectedUpdate !== row.updated_at) return { error: "booking_stale" };
        if (day === targetDay && previousTime === targetTime) return { ok: true, id, changed: false };
        const interval = intervalFromRow(row);
        const duration = row.service_duration_snapshot ?? (interval.end - interval.start) / 60000;
        if (!Number.isInteger(duration) || duration <= 0) return { error: "duration_missing" };
        const before = modalities.snapshot(id)?.travel_minutes ?? 0;
        const prep = row.prep_minutes_snapshot;
        const misfit = adminFit(targetDay, minute, duration, prep, before, null, input.outside_hours);
        if (misfit) return { error: misfit };
        const start = localTimeToEpoch(targetDay, minute, settings.timezone);
        const end = localTimeToEpoch(targetDay, minute + duration, settings.timezone);
        if (start == null || end == null || partsAt(end - 1, settings.timezone).day !== targetDay) return { error: "unavailable" };
        if (end > requestNow || end <= requestNow - historyRetentionMs) return { error: "booking_time" };
        const occupied = [...activeRows(targetDay, requestNow), ...completedSessions.all(targetDay)].filter(entry => entry.id !== id);
        if (overlapsAny({ start, end, prep, before }, occupied)) return { error: "unavailable" };
        database.prepare(`UPDATE appointment_history SET day = ?, time = ?, start_at_ms = ?, end_at_ms = ?, updated_at = ? WHERE id = ?`)
          .run(targetDay, targetTime, start, end, Math.max(requestNow, (row.updated_at ?? 0) + 1), id);
        database.prepare(`INSERT INTO appointment_schedule_history
          (appointment_id, previous_day, previous_time, next_day, next_time, changed_at, changes)
          VALUES (?, ?, ?, ?, ?, ?, '{}')`).run(id, day, previousTime, targetDay, targetTime, requestNow);
        return { ok: true, id, changed: true };
      });
      if (result.changed) syncCalendar?.(id, "changed");
      return json(response, result.ok ? 200 : 409, result);
    }

    if (admin && action === "deleteHistory") {
      if (typeof id !== "string" || !Number.isSafeInteger(input.expected_updated_at ?? 0)) return json(response, 400, { error: "input" });
      if (packs?.visit.get(id)) return json(response, 409, { error: "pack_session" });
      const result = transactionSync(database, () => {
        const row = database.prepare(`SELECT status, updated_at, deleted_at FROM appointment_history
          WHERE id = ? AND day = ? AND record_type = 'booking'`).all(id, day)[0];
        if (!row) return { error: "history_not_found" };
        if (row.deleted_at != null) return { ok: true, id, changed: false };
        if ((input.expected_updated_at ?? null) !== row.updated_at) return { error: "booking_stale" };
        if (bookingHasLedger.all(id, id, id)[0]) return { error: "history_has_financial_activity" };
        // The row keeps its last change date: the usual retention period still removes it for good.
        database.prepare("UPDATE appointment_history SET deleted_at = ? WHERE id = ?").run(requestNow, id);
        return { ok: true, id, changed: true, completed: row.status === "completed" };
      });
      if (result.completed) syncCalendar?.(id, "changed");
      return json(response, result.ok ? 200 : 409, result.ok ? { ok: true, id, changed: result.changed } : result);
    }

    if (admin && action === "renameBooking") {
      if (typeof id !== "string") return json(response, 400, { error: "input" });
      if (packs?.visit.get(id)) return json(response, 409, { error: "pack_session" });
      const name = normalizeClientName(input.client_name);
      if (!name) return json(response, 400, { error: "client_name" });
      const previous = calendarName ? calendarName.all(id, day)[0] : null;
      const updated = database.prepare(`UPDATE appointments SET client_name = ?, updated_at = ?
        WHERE id = ? AND day = ? AND record_type = 'booking'
        AND (status = 'confirmed' OR (status = 'pending' AND expires > ?)) RETURNING id`)
        .all(name, requestNow, id, day, requestNow);
      if (updated.length === 1 && previous && previous.client_name !== name) syncCalendar(id, "changed");
      return updated.length === 1 ? json(response, 200, { ok: true })
        : json(response, 409, { error: "booking_not_editable" });
    }

    if (admin && ["confirm", "complete", "cancel", "undo", "no_show", "release", "unblock"].includes(action)) {
      if (typeof id !== "string") return json(response, 400, { error: "input" });
      const transition = transactionSync(database, () => {
        const visit = packs?.visit.get(id);
        const cancelling = action === "cancel" || action === "release";
        let packOutcome;
        if (visit) {
          if (cancelling && typeof input.return_credit !== "boolean") return "pack_credit_required";
          packOutcome = cancelling ? (input.return_credit ? "cancelled_returned" : "cancelled_consumed")
            : action === "no_show" ? "absent" : action === "complete" ? "completed" : null;
          if (!packOutcome) return false;
          if (visit.status !== "scheduled") {
            const archived = visit.status === packOutcome && database.prepare(
              "SELECT 1 FROM appointment_history WHERE id = ? AND day = ?"
            ).all(id, day).length;
            return archived ? "pack_replay" : false;
          }
        }
        const row = database.prepare("SELECT status, record_type FROM appointments WHERE day = ? AND id = ?").all(day, id)[0];
        if (!row) return false;
        let from = [];
        let to = "";
        if (action === "confirm") { from = ["pending"]; to = "confirmed"; }
        if (action === "complete") { from = ["confirmed"]; to = "completed"; }
        if (action === "no_show") { from = ["confirmed"]; to = "no_show"; }
        if (action === "cancel" || action === "release") { from = ["pending", "confirmed"]; to = "cancelled"; }
        if (action === "undo") { from = ["pending", "confirmed"]; to = "undone"; }
        if (action === "unblock") { from = ["blocked"]; to = "cancelled"; }
        if (!from.includes(row.status) || (action === "unblock" ? row.record_type !== "block" : row.record_type !== "booking")) return false;
        if (action === "undo" && bookingHasLedger.all(id, id, id)[0]) return "undo_has_financial_activity";
        if (to === "confirmed") {
          if (input.client_id != null && !clients.active(input.client_id)) return "invalid_client";
          return database.prepare(`UPDATE appointments SET status = 'confirmed', expires = NULL, updated_at = ?,
            client_id = COALESCE(?, client_id)
            WHERE day = ? AND id = ? AND status = 'pending' AND record_type = 'booking' RETURNING id`)
            .all(requestNow, input.client_id ?? null, day, id).length === 1;
        }
        const source = database.prepare(`SELECT id, day, time, expires, origin_key, record_type, created_at,
          service_id, service_name_snapshot, service_price_snapshot, service_price_mode_snapshot,
          service_duration_snapshot, start_at_ms, end_at_ms, prep_minutes_snapshot, client_name, google_calendar_event_id, client_id
          FROM appointments WHERE day = ? AND id = ? AND status = ? AND record_type = ?`)
          .all(day, id, row.status, row.record_type)[0];
        if (!source) return false;
        const archived = database.prepare(`INSERT INTO appointment_history
          (id, day, time, status, expires, origin_key, record_type, created_at, updated_at,
           service_id, service_name_snapshot, service_price_snapshot, service_price_mode_snapshot,
           service_duration_snapshot, start_at_ms, end_at_ms, prep_minutes_snapshot, client_name, google_calendar_event_id, client_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`)
          .all(source.id, source.day, source.time, to, source.expires, source.origin_key, source.record_type,
            source.created_at, requestNow, source.service_id, source.service_name_snapshot,
            source.service_price_snapshot, source.service_price_mode_snapshot, source.service_duration_snapshot,
            source.start_at_ms, source.end_at_ms, source.prep_minutes_snapshot, source.client_name, source.google_calendar_event_id, source.client_id);
        if (archived.length !== 1) {
          if (visit) throw new Error("Pack appointment archive failed");
          return false;
        }
        const deleted = database.prepare(`DELETE FROM appointments WHERE day = ? AND id = ? AND status = ?
          AND record_type = ? RETURNING id`).all(day, id, row.status, row.record_type);
        if (visit) {
          if (deleted.length !== 1) throw new Error("Pack appointment archive did not remove the active row");
          finishVisit(database, { appointmentId: id, outcome: packOutcome });
        }
        return deleted.length === 1;
      });
      if (transition === "pack_replay") return json(response, 200, { ok: true });
      if (transition === "pack_credit_required") return json(response, 400, { error: transition });
      if (transition === "invalid_client") return json(response, 409, { error: "client_conflict" });
      if (transition === "undo_has_financial_activity") return json(response, 409, { error: transition });
      if (transition && action !== "unblock") syncCalendar?.(id, action === "confirm" ? "confirmed" : "changed");
      if (localFunnel && transition && (action === "confirm" || action === "complete")) {
        try { localFunnel.outcome(id, action === "confirm" ? "confirmed" : "completed", requestNow); }
        catch { /* The booking has already been committed. */ }
      }
      return json(response, transition ? 200 : 409, { ok: transition });
    }

    if (admin && action === "exceptionSave") return json(response, 400, { error: "route" });
    if (!admin && (!hold || typeof input.service !== "string" || typeof time !== "string")) return json(response, 400, { error: "input" });
    const retrospective = admin && action === "logSession";
    const manualBooking = admin && (action === "createBooking" || retrospective);
    const booking = hold || manualBooking;
    if (admin && action !== "block" && !manualBooking) return json(response, 400, { error: "input" });
    if (manualBooking && (typeof input.service !== "string" || (!retrospective && !["pending", "confirmed"].includes(input.status)))) {
      return json(response, 400, { error: "input" });
    }
    if ((input.modality_id !== undefined || input.agreed_price !== undefined ||
        input.modality_revision !== undefined || input.rule_revision !== undefined) &&
        (!manualBooking || input.modality_id === undefined)) return json(response, 400, { error: "modality_input" });
    const clientName = booking ? normalizeClientName(input.client_name) : null;
    if (booking && !clientName) return json(response, 400, { error: "client_name" });

    const attemptId = hold ? input.attempt_id : undefined;
    if (attemptId !== undefined && (typeof attemptId !== "string" || !/^[a-f0-9]{32}$/.test(attemptId))) {
      return json(response, 400, { error: "attempt_id" });
    }
    const bookingId = attemptId ? digest(`tosilab-hold-v1:${originKey}:${attemptId}`).toString("hex") : randomUUID();
    const outcome = transactionSync(database, () => {
      if (packSchedule) {
        const replay = replayPack(packSchedule);
        if (replay) return { packReply: replay };
        if (packs.occupied.get(packSchedule.pack_id, packSchedule.number)) {
          return { packReply: { status: 409, body: { error: "pack_slot_occupied" } } };
        }
      }
      if (manualBooking && input.client_id != null && !clients.active(input.client_id)) return { invalidClient: true };
      if (attemptId) {
        const existing = database.prepare(`SELECT day, time, service_id, status, expires,
          start_at_ms, end_at_ms, service_duration_snapshot FROM appointments WHERE id = ?`).all(bookingId)[0];
        if (existing) {
          if (existing.status !== "pending" || existing.expires <= requestNow ||
              existing.day !== day || existing.time !== time || existing.service_id !== input.service) return { conflict: true };
          return { recovered: true, id: bookingId, start_time: existing.time,
            end_time: partsAt(existing.end_at_ms, settings.timezone).time, duration_minutes: existing.service_duration_snapshot };
        }
        if (database.prepare("SELECT id FROM appointment_history WHERE id = ?").all(bookingId).length) return { conflict: true };
      }
      const service = packSchedule ? packService(input.service) : booking ? requestedService.all(input.service, manualBooking ? 1 : 0)[0] : null;
      if (booking && !service) return { serviceUnavailable: true };
      if (booking && service.booking_mode === "inquiry") return { inquiryOnly: true };
      if (booking && service.booking_mode !== "appointment") return { serviceUnavailable: true };
      const mode = manualBooking && input.modality_id !== undefined
        ? modalities.resolve(service.id, input.modality_id, input.agreed_price, service.duration_minutes) : null;
      if (mode?.error) return { modeError: mode.error };
      if (mode && ((input.modality_revision !== undefined && input.modality_revision !== mode.modality_revision) ||
          (input.rule_revision !== undefined && input.rule_revision !== mode.revision))) return { modeError: "modality_conflict" };
      if (booking && !Number.isInteger(mode?.duration ?? service.duration_minutes)) return { durationMissing: true };
      const fullDay = admin && !manualBooking && input.full_day;
      const startMinute = fullDay ? 0 : timeToMinutes(time);
      const endMinute = booking ? startMinute + (mode?.duration ?? service.duration_minutes)
        : fullDay ? 1440 : input.end_time ? timeToMinutes(input.end_time, true) : startMinute + 60;
      const duration = endMinute - startMinute;
      if (startMinute == null || endMinute == null || duration <= 0 || startMinute % 5 || endMinute % 5) return { invalidSlot: true };
      const range = hoursFor(day);
      const before = mode?.travel_minutes ?? 0;
      const prep = booking ? settings.preparation_minutes + (mode?.extra_minutes ?? 0) + before : 0;
      if (manualBooking && !packSchedule) {
        const misfit = adminFit(day, startMinute, duration, prep, before, mode, input.outside_hours);
        if (misfit) return misfit === "outside_hours" ? { outsideHours: true } : { unavailable: true };
      } else if (booking && !bookingFits(day, startMinute, duration, prep, before, mode, range)) return { unavailable: true };
      if (hold) {
        const offered = publicSlots(day, service, requestNow, settings).slots.some(slot => slot.time === time);
        if (!offered) return { unavailable: true };
      } else if (!manualBooking && !fullDay && (!validTimeRange(time, minutesToTime(endMinute)) || range.closed || startMinute < Number(range.open_minute) || endMinute > Number(range.close_minute))) return { invalidSlot: true };
      const start = localTimeToEpoch(day, startMinute, settings.timezone);
      const end = localTimeToEpoch(day, startMinute + duration, settings.timezone);
      if (start == null || end == null || partsAt(end - 1, settings.timezone).day !== day) return { invalidSlot: true };
      if (retrospective ? end > requestNow || end <= requestNow - historyRetentionMs
        : manualBooking && (input.status === "confirmed" && !packSchedule ? end : start) <= requestNow) return { invalidTime: true };
      const candidate = { start, end, prep, before };
      const rows = activeRows(day, requestNow);
      if (retrospective) rows.push(...completedSessions.all(day));
      if (overlapsAny(candidate, rows)) return { conflict: true };
      if (hold) {
        const recent = attemptRows.all("hold", originKey, requestNow - limits.holdWindowMs);
        if (recent.length >= limits.holdAttempts) return { retryAt: recent[0].occurred_at + limits.holdWindowMs };
        const active = activeHoldCount.all(requestNow, originKey)[0].count;
        if (active >= limits.activeHolds) return { retryAt: earliestActiveHold.all(requestNow, originKey)[0].expires };
        recordAttempt.run("hold", originKey, requestNow);
      }
      const rowTime = minutesToTime(startMinute);
      if (retrospective) {
        database.prepare(`INSERT INTO appointment_history
          (id, day, time, status, record_type, created_at, updated_at, service_id, service_name_snapshot, service_price_snapshot,
           service_price_mode_snapshot, service_duration_snapshot, start_at_ms, end_at_ms, prep_minutes_snapshot, client_name, client_id)
          VALUES (?, ?, ?, 'completed', 'booking', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(bookingId, day, rowTime, requestNow, requestNow, service.id, service.name, mode?.agreed ?? service.price,
            mode ? (mode.agreed === 0 ? "free" : "fixed") : service.price_mode, duration, start, end, prep, clientName, input.client_id ?? null);
        if (mode) modalities.record(bookingId, mode);
        return { id: bookingId, start_time: rowTime, end_time: minutesToTime(startMinute + duration), duration_minutes: duration };
      }
      const status = manualBooking ? input.status : hold ? "pending" : "blocked";
      const result = insert.run(bookingId, day, rowTime, status,
        status === "pending" ? requestNow + holdMinutes * 60000 : null, hold ? originKey : null,
        booking ? "booking" : "block", requestNow, requestNow,
        service?.id ?? null, service?.name ?? null, packSchedule ? null : mode?.agreed ?? service?.price ?? null,
        packSchedule ? null : mode ? (mode.agreed === 0 ? "free" : "fixed") : service?.price_mode ?? null,
        duration, start, end, prep, clientName, manualBooking ? input.client_id ?? null : null);
      if (result.changes && packSchedule) {
        scheduleVisit(database, { packId: packSchedule.pack_id, slot: packSchedule.number, appointmentId: bookingId });
        if (packs.record.run(packSchedule.request_id, packSchedule.hash, bookingId).changes !== 1) {
          throw new Error("Pack request was not stored");
        }
      }
      if (result.changes && mode) modalities.record(bookingId, mode);
      if (result.changes && hold) attribution.recordWebBooking(bookingId, input.campaign_tags, requestNow);
      return result.changes ? { id: bookingId, start_time: rowTime, end_time: minutesToTime(startMinute + duration), duration_minutes: duration } : { conflict: true };
    });
    if (outcome.packReply) return json(response, outcome.packReply.status, outcome.packReply.body);
    if (outcome.invalidClient) return json(response, 409, { error: "client_conflict" });
    if (outcome.modeError) return json(response, outcome.modeError === "modality_input" ? 400 : 409, { error: outcome.modeError });
    if (outcome.serviceUnavailable) return json(response, 409, { error: "service_unavailable" });
    if (outcome.inquiryOnly) return json(response, 409, { error: "inquiry_only" });
    if (outcome.durationMissing) return json(response, 409, { error: "duration_missing" });
    if (outcome.retryAt) return rateLimited(response, outcome.retryAt, requestNow);
    if (outcome.conflict || outcome.unavailable) return json(response, 409, { error: "unavailable" });
    if (outcome.outsideHours) return json(response, 409, { error: "outside_hours" });
    if (outcome.invalidTime) return json(response, 400, { error: packSchedule ? "slot" : "booking_time" });
    if (outcome.invalidSlot) return json(response, 400, { error: "slot" });
    if (hold && localFunnel && !outcome.recovered) {
      try { localFunnel.hold(bookingId, input.funnel_session, requestNow); }
      catch { /* The booking has already been committed. */ }
    }
    if (manualBooking && !retrospective && input.status === "confirmed") syncCalendar?.(bookingId, "confirmed");
    if (packSchedule) return json(response, 201, { id: outcome.id });
    return json(response, outcome.recovered ? 200 : 201, { ...outcome, holdMinutes });
  };
}

module.exports = {
  createAgenda,
  cleanExpiredState,
  nextCleanupAt,
  historyRetentionMs,
  rateLimitsFromEnv,
  json
};
