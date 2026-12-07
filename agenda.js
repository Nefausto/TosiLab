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
  { id: "orientacion", name: "No sé qué masaje elegir", kind: "massage", service_type: "consultation", category: "Consultas", price_mode: "quote", booking_mode: "appointment", show_in_booking: 1, show_on_services: 0, sort_order: 130, description_short: "Coordinamos un turno y conversamos para elegir la opción que mejor se adapte a vos." },
  { id: "gift-card", name: "Gift Card", kind: "massage", service_type: "gift_card", category: "Gift Cards", price_mode: "quote", booking_mode: "inquiry", show_in_booking: 1, show_on_services: 1, sort_order: 140, description_short: "Tarjetas regalo digitales para compartir un momento de descanso." }
];
const serviceTypes = ["massage", "pack", "gift_card", "consultation", "other"];
const priceModes = ["fixed", "from", "quote", "free"];
const bookingModes = ["appointment", "inquiry"];
const imageReferences = new Set(["", "tosilab-masaje-portada", "tosilab-foto-portada", "hero-masaje-terapeutico"]);
const catalogFields = ["name", "service_type", "category", "price", "price_mode", "duration_minutes", "description_short", "description_long", "image_ref", "sort_order", "active", "archived", "booking_mode", "show_in_booking", "show_on_services"];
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

function validCatalogRecord(item) {
  return typeof item.name === "string" && item.name.trim().length > 0 && item.name.trim().length <= 80 &&
    serviceTypes.includes(item.service_type) && typeof item.category === "string" && item.category.trim().length > 0 && item.category.trim().length <= 40 &&
    validPrice(item.price) && priceModes.includes(item.price_mode) &&
    ((["fixed", "from"].includes(item.price_mode) && item.price !== null) || (["quote", "free"].includes(item.price_mode) && item.price === null)) &&
    (item.duration_minutes === null || (Number.isInteger(item.duration_minutes) && item.duration_minutes >= 5 && item.duration_minutes <= 480)) &&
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
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at INTEGER NOT NULL
    );
  `);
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
    service_duration_snapshot: "INTEGER"
  };
  const appointmentColumns = new Set(database.prepare("PRAGMA table_info(appointments)").all().map(column => column.name));
  for (const [name, definition] of Object.entries(addAppointmentColumns)) {
    if (!appointmentColumns.has(name)) database.exec(`ALTER TABLE appointments ADD COLUMN ${name} ${definition}`);
  }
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
  });
  catalogColumns = new Set(database.prepare("PRAGMA table_info(booking_catalog)").all().map(column => column.name));
  const catalogSelect = `SELECT id, name, kind, active, price, service_type, category, price_mode,
    duration_minutes, description_short, description_long, image_ref, sort_order, archived,
    booking_mode, show_in_booking, show_on_services FROM booking_catalog`;
  const catalog = database.prepare(`${catalogSelect} ORDER BY sort_order, rowid`);
  const activeCatalog = database.prepare(`${catalogSelect} WHERE active = 1 AND archived = 0 AND (show_in_booking = 1 OR show_on_services = 1) ORDER BY sort_order, rowid`);
  const setActive = database.prepare("UPDATE booking_catalog SET active = ? WHERE id = ? AND archived = 0");
  const setPrice = database.prepare("UPDATE booking_catalog SET price = ?, price_mode = ? WHERE id = ?");
  const activeService = database.prepare(`SELECT id, name, price, price_mode, duration_minutes FROM booking_catalog
    WHERE id = ? AND active = 1 AND archived = 0 AND show_in_booking = 1 AND booking_mode = 'appointment'`);
  const dayRows = database.prepare("SELECT id, time, status FROM appointments WHERE day = ? ORDER BY time");
  const insert = database.prepare(`INSERT OR IGNORE INTO appointments
    (id, day, time, status, expires, origin_key, service_id, service_name_snapshot,
     service_price_snapshot, service_price_mode_snapshot, service_duration_snapshot)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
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
    if (hold && typeof input.service !== "string") return json(response, 400, { error: "service" });
    const bookingId = randomUUID();
    const status = admin ? "blocked" : "pending";
    const expires = admin ? null : requestNow + holdMinutes * 60000;
    const outcome = hold ? transactionSync(database, () => {
      const serviceId = input.service === "Orientación" ? "orientacion" : input.service;
      const [service] = activeService.all(serviceId);
      if (!service) return { serviceUnavailable: true };
      const recent = attemptRows.all("hold", originKey, requestNow - limits.holdWindowMs);
      if (recent.length >= limits.holdAttempts) {
        return { retryAt: recent[0].occurred_at + limits.holdWindowMs };
      }
      const active = activeHoldCount.all(requestNow, originKey)[0].count;
      if (active >= limits.activeHolds) {
        return { retryAt: earliestActiveHold.all(requestNow, originKey)[0].expires };
      }
      recordAttempt.run("hold", originKey, requestNow);
      const result = insert.run(bookingId, day, time, status, expires, originKey, service.id,
        service.name, service.price, service.price_mode, service.duration_minutes);
      return result.changes ? { id: bookingId } : { conflict: true };
    }) : transactionSync(database, () => {
      const result = insert.run(bookingId, day, time, status, expires, null, null, null, null, null, null);
      return result.changes ? { id: bookingId } : { conflict: true };
    });
    if (outcome.serviceUnavailable) return json(response, 409, { error: "service_unavailable" });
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
