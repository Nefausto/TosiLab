const { randomUUID, createHash, timingSafeEqual } = require("node:crypto");

const holdMinutes = 30;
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
  ["cuerpo-completo", "Masaje de cuerpo completo (60 min)", "massage", 45000],
  ["localizado", "Masaje localizado", "massage", 35000],
  ["Masaje descontracturante", "Masaje descontracturante", "massage"],
  ["Masaje deportivo", "Masaje deportivo", "massage"],
  ["Masaje relajante", "Masaje relajante", "massage"],
  ["Postural / cervical y lumbar", "Cervical y lumbar", "massage"],
  ["Descarga muscular", "Descarga muscular", "massage"],
  ["Masaje para personas mayores", "Masaje para personas mayores", "massage"],
  ["Pack Recuperación", "Pack Recuperación", "pack"],
  ["Pack Gym Recovery", "Pack Gym Recovery", "pack"],
  ["Pack Estrés Off", "Pack Estrés Off", "pack"],
  ["Pack Adultos Mayores", "Pack Adultos Mayores", "pack"]
];
const clock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Argentina/Buenos_Aires", dateStyle: "short", timeStyle: "short"
});

function validDay(day) {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day + "T00:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === day;
}

function scheduledHours(day) {
  const weekday = new Date(day + "T00:00:00Z").getUTCDay();
  if (!weekday) return [];
  const last = weekday === 6 ? 16 : 14;
  return Array.from({ length: last - 8 }, (_, index) =>
    String(index + 9).padStart(2, "0") + ":00");
}

function schedule(day, now, hours = scheduledHours(day)) {
  const [today, time] = clock.format(now).split(" ");
  return hours.filter(slot => day > today || (day === today && slot > time));
}

function validPrice(price) {
  return price === null || (Number.isInteger(price) && price >= 0 && price <= maxPrice);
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

function cleanExpiredState(database, now, limits = defaultRateLimits) {
  database.prepare("DELETE FROM appointments WHERE status = 'pending' AND expires <= ?").run(now);
  database.prepare(`DELETE FROM security_attempts
    WHERE (category = 'hold' AND occurred_at <= ?)
       OR (category = 'admin' AND occurred_at <= ?)`)
    .run(now - limits.holdWindowMs, now - limits.adminWindowMs);
}

function nextCleanupAt(database, limits = defaultRateLimits) {
  const [row] = database.prepare(`SELECT MIN(expires_at) AS next_at FROM (
    SELECT occurred_at + ? AS expires_at FROM security_attempts WHERE category = 'hold'
    UNION ALL
    SELECT occurred_at + ? AS expires_at FROM security_attempts WHERE category = 'admin'
    UNION ALL
    SELECT expires AS expires_at FROM appointments WHERE status = 'pending' AND expires IS NOT NULL
  )`).all(limits.holdWindowMs, limits.adminWindowMs);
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
      UNIQUE (day, time)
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
  `);
  if (!database.prepare("PRAGMA table_info(appointments)").all().some(column => column.name === "origin_key")) {
    database.exec("ALTER TABLE appointments ADD COLUMN origin_key TEXT");
  }
  if (!database.prepare("PRAGMA table_info(booking_catalog)").all().some(column => column.name === "price")) {
    database.exec("ALTER TABLE booking_catalog ADD COLUMN price INTEGER CHECK (price BETWEEN 0 AND 999999999)");
  }
  const addService = database.prepare("INSERT OR IGNORE INTO booking_catalog (id, name, kind, price) VALUES (?, ?, ?, ?)");
  for (const [id, name, kind, price = null] of defaultCatalog) addService.run(id, name, kind, price);
  const catalog = database.prepare("SELECT id, name, kind, active, price FROM booking_catalog ORDER BY price IS NULL, rowid");
  const activeCatalog = database.prepare("SELECT id, name, kind, price FROM booking_catalog WHERE active = 1 ORDER BY price IS NULL, rowid");
  const setActive = database.prepare("UPDATE booking_catalog SET active = ? WHERE id = ?");
  const setPrice = database.prepare("UPDATE booking_catalog SET price = ? WHERE id = ?");
  const activeService = database.prepare("SELECT id FROM booking_catalog WHERE id = ? AND active = 1");
  const dayRows = database.prepare("SELECT id, time, status FROM appointments WHERE day = ? ORDER BY time");
  const insert = database.prepare(`INSERT OR IGNORE INTO appointments
    (id, day, time, status, expires, origin_key) VALUES (?, ?, ?, ?, ?, ?)`);
  const confirm = database.prepare("UPDATE appointments SET status = 'confirmed', expires = NULL WHERE day = ? AND id = ? AND status = 'pending'");
  const remove = database.prepare("DELETE FROM appointments WHERE day = ? AND id = ?");
  const unblock = database.prepare("DELETE FROM appointments WHERE day = ? AND id = ? AND status = 'blocked'");
  const attemptRows = database.prepare(`SELECT occurred_at FROM security_attempts
    WHERE category = ? AND origin_key = ? AND occurred_at > ? ORDER BY occurred_at`);
  const recordAttempt = database.prepare("INSERT INTO security_attempts (category, origin_key, occurred_at) VALUES (?, ?, ?)");
  const clearAdminAttempts = database.prepare("DELETE FROM security_attempts WHERE category = 'admin' AND origin_key = ?");
  const activeHoldCount = database.prepare(`SELECT COUNT(*) AS count FROM appointments
    WHERE status = 'pending' AND expires > ? AND origin_key = ?`);
  const earliestActiveHold = database.prepare(`SELECT MIN(expires) AS expires FROM appointments
    WHERE status = 'pending' AND expires > ? AND origin_key = ?`);
  const keyHash = digest(adminKey);

  return async function handleAgenda(request, response, url, originKey) {
    const admin = url.pathname === "/api/agenda/admin";
    const availability = url.pathname === "/api/agenda/availability";
    const hold = url.pathname === "/api/agenda/hold";
    const publicCatalog = url.pathname === "/api/agenda/catalog";
    const adminCatalog = url.pathname === "/api/agenda/admin/catalog";
    if (!admin && !availability && !hold && !publicCatalog && !adminCatalog) {
      return json(response, 404, { error: "not_found" });
    }
    const get = request.method === "GET";
    if ((get && hold) || (!get && (request.method !== "POST" || availability || publicCatalog))) {
      return json(response, 405, { error: "method" });
    }
    const protectedOrigin = hold || admin || adminCatalog;
    if (protectedOrigin && (!options.originHmacConfigured || typeof originKey !== "string" || !/^[a-f0-9]{64}$/.test(originKey))) {
      return json(response, 503, { error: "rate_limit_unavailable" });
    }
    const requestNow = now();
    cleanExpiredState(database, requestNow, limits);
    if (admin || adminCatalog) {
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
    let input;
    try {
      input = get ? { day: url.searchParams.get("day"), week: url.searchParams.get("week") } : await readBody(request);
    } catch {
      return json(response, 400, { error: "input" });
    }
    if (publicCatalog) return json(response, 200, { services: activeCatalog.all() });
    if (adminCatalog) {
      if (get) return json(response, 200, { services: catalog.all() });
      if (input?.action === "add") {
        const name = typeof input.name === "string" ? input.name.trim().replace(/\s+/g, " ") : "";
        const price = input.price ?? null;
        if (!validPrice(price)) return json(response, 400, { error: "price" });
        if (!name || name.length > 80 || !["massage", "pack"].includes(input.kind)) {
          return json(response, 400, { error: "input" });
        }
        const entries = catalog.all();
        if (entries.some(entry => entry.name.toLocaleLowerCase("es-AR") === name.toLocaleLowerCase("es-AR"))) {
          return json(response, 409, { error: "duplicate" });
        }
        if (entries.length >= 100) return json(response, 400, { error: "catalog_full" });
        addService.run(randomUUID(), name, input.kind, price);
      } else if (input?.action === "setActive" && typeof input.id === "string" && typeof input.active === "boolean") {
        if (!setActive.run(Number(input.active), input.id).changes) return json(response, 404, { error: "not_found" });
      } else if (input?.action === "setPrice" && typeof input.id === "string") {
        if (!validPrice(input.price)) return json(response, 400, { error: "price" });
        if (!setPrice.run(input.price, input.id).changes) return json(response, 404, { error: "not_found" });
      } else return json(response, 400, { error: "input" });
      return json(response, 200, { services: catalog.all() });
    }
    if (!validDay(input?.day) && !(admin && get && validDay(input?.week))) {
      return json(response, 400, { error: "day" });
    }
    const { day, time, action, id } = input;
    const currentDate = new Date(requestNow);
    function readDay(date) {
      const rows = dayRows.all(date);
      const hours = scheduledHours(date);
      const upcoming = schedule(date, currentDate, hours);
      return { day: date, rows, hours, upcoming, available: upcoming.filter(slot => !rows.some(row => row.time === slot)) };
    }
    if (admin && get && validDay(input.week)) {
      const start = Date.parse(input.week + "T00:00:00Z");
      const days = Array.from({ length: 7 }, (_, index) => new Date(start + index * 86400000).toISOString().slice(0, 10))
        .filter(date => new Date(date + "T00:00:00Z").getUTCDay() !== 0).map(readDay);
      return json(response, 200, { days });
    }
    const slots = schedule(day, currentDate);
    const maxDay = clock.format(new Date(+currentDate + 30 * 86400000)).split(" ")[0];
    if (!admin && day > maxDay) return json(response, 400, { error: "day" });

    if (get) {
      const { rows, available } = readDay(day);
      return json(response, 200, admin ? { available, rows } : { available });
    }
    if (admin && (action === "confirm" || action === "release" || action === "unblock")) {
      if (typeof id !== "string") return json(response, 400, { error: "input" });
      const statement = action === "confirm" ? confirm : action === "unblock" ? unblock : remove;
      const result = statement.run(day, id);
      return json(response, result.changes ? 200 : 409, { ok: Boolean(result.changes) });
    }
    if ((admin && action !== "block") || !slots.includes(time)) {
      return json(response, 400, { error: "slot" });
    }
    if (hold && input.service !== undefined && input.service !== "Orientación" &&
        (typeof input.service !== "string" || !activeService.all(input.service).length)) {
      return json(response, 409, { error: "service_unavailable" });
    }
    const bookingId = randomUUID();
    const status = admin ? "blocked" : "pending";
    const expires = admin ? null : requestNow + holdMinutes * 60000;
    const outcome = hold ? transactionSync(database, () => {
      const recent = attemptRows.all("hold", originKey, requestNow - limits.holdWindowMs);
      if (recent.length >= limits.holdAttempts) {
        return { retryAt: recent[0].occurred_at + limits.holdWindowMs };
      }
      const active = activeHoldCount.all(requestNow, originKey)[0].count;
      if (active >= limits.activeHolds) {
        return { retryAt: earliestActiveHold.all(requestNow, originKey)[0].expires };
      }
      recordAttempt.run("hold", originKey, requestNow);
      const result = insert.run(bookingId, day, time, status, expires, originKey);
      return result.changes ? { id: bookingId } : { conflict: true };
    }) : transactionSync(database, () => {
      const result = insert.run(bookingId, day, time, status, expires, null);
      return result.changes ? { id: bookingId } : { conflict: true };
    });
    if (outcome.retryAt) return rateLimited(response, outcome.retryAt, requestNow);
    if (outcome.conflict) return json(response, 409, { error: "unavailable" });
    return json(response, 201, { id: outcome.id, holdMinutes });
  };
}

module.exports = {
  createAgenda,
  cleanExpiredState,
  nextCleanupAt,
  rateLimitsFromEnv,
  json
};
