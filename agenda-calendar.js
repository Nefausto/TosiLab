const { createHash } = require("node:crypto");

const eventColumn = "google_calendar_event_id";
const actions = new Set(["create", "update", "delete"]);
const timeZone = "America/Argentina/Buenos_Aires";
const clock = new Intl.DateTimeFormat("en-CA", {
  timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZoneName: "longOffset"
});
const pesos = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

function allowedUrl(raw, kind) {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash) return null;
    if (kind === "result") return url.hostname === "script.googleusercontent.com" && url.pathname === "/macros/echo" ? url : null;
    return url.hostname === "script.google.com" && /^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url.pathname) &&
      !url.search ? url : null;
  } catch { return null; }
}

function eventId(value) {
  return typeof value === "string" && /^[A-Za-z0-9._@+-]{1,512}$/.test(value);
}

function argentinaIso(epoch) {
  if (!Number.isSafeInteger(epoch) || !Number.isFinite(new Date(epoch).getTime()) || epoch % 1000) return null;
  const parts = Object.fromEntries(clock.formatToParts(epoch).map(part => [part.type, part.value]));
  const { year, month, day, hour, minute, second, timeZoneName } = parts;
  const offset = timeZoneName === "GMT" ? "+00:00" : /^GMT([+-]\d{2}:\d{2})$/.exec(timeZoneName)?.[1];
  if (!offset || !/^\d{4}$/.test(year)) return null;
  const formatted = `${year}-${month}-${day}T${hour}:${minute}:${second}${offset}`;
  return Date.parse(formatted) === epoch ? formatted : null;
}

function historicalValue(row) {
  if (row.service_price_mode_snapshot === "free") return "Gratuito";
  if (row.service_price_mode_snapshot === "quote") return "A consultar";
  const price = row.service_price_snapshot;
  if (!Number.isSafeInteger(price) || price < 0 || price > 999999999) return "No registrado";
  if (row.service_price_mode_snapshot === "fixed") return pesos.format(price);
  if (row.service_price_mode_snapshot === "from") return "Desde " + pesos.format(price);
  return "No registrado";
}

const label = (value, max) => typeof value === "string"
  ? value.replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/gu, " ").trim().slice(0, max) : "";

function buildCalendarEventPayload(row) {
  if (!["confirmed", "completed"].includes(row.status)) return null;
  const startIso = argentinaIso(row.start_at_ms), endIso = argentinaIso(row.end_at_ms);
  const minutes = (row.end_at_ms - row.start_at_ms) / 60000;
  if (!startIso || !endIso || startIso.slice(0, 10) !== row.day || startIso.slice(11, 16) !== row.time ||
      !Number.isInteger(minutes) || minutes <= 0 ||
      (row.service_duration_snapshot != null && row.service_duration_snapshot !== minutes)) return null;
  const service = label(row.service_name_snapshot, 80), name = label(row.client_name, 80);
  const title = service ? (name ? name + " · " + service : service) : "Turno TOSI LAB";
  const status = row.status === "completed" ? "Completado" : "Confirmado";
  const description = [
    "TOSI LAB", "", "Estado: " + status, "Servicio: " + (service || "No registrado"),
    "Duración agendada: " + minutes + " minutos", "Valor histórico registrado: " + historicalValue(row)
  ].join("\n");
  return { title, description, startIso, endIso };
}

const failure = (category, ambiguous = true) => ({ ok: false, category, ambiguous });

function validateCalendarResponse(action, result) {
  if (!result || typeof result !== "object" || Array.isArray(result)) return failure("GCAL_INVALID_RESPONSE");
  if (result.ok === false) {
    if (result.error === "Unauthorized") return failure("GCAL_UNAUTHORIZED", false);
    if (result.error === "Calendar not found") return failure("GCAL_CALENDAR_NOT_FOUND", false);
    return failure("GCAL_" + action.toUpperCase() + "_FAILED");
  }
  if (result.ok !== true) return failure("GCAL_INVALID_RESPONSE");
  if (action === "delete") return result.deleted === true ? { ok: true } : failure("GCAL_INVALID_RESPONSE");
  return eventId(result.eventId) ? { ok: true, eventId: result.eventId } : failure("GCAL_INVALID_RESPONSE");
}

async function readJson(response) {
  if (!response.body) return null;
  if (!/^application\/json\b/i.test(response.headers.get("Content-Type") ?? "")) {
    void response.body.cancel().catch(() => {});
    return null;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0, text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 4096) {
        void reader.cancel().catch(() => {});
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    try { return JSON.parse(text + decoder.decode()); } catch { return null; }
  } finally { reader.releaseLock(); }
}

function createCalendarTransport(config = {}) {
  if (!config.url || !config.secret) return null;
  const url = allowedUrl(config.url);
  if (!url || typeof config.secret !== "string" || !config.secret.trim()) return async () => failure("GCAL_CONFIG_INVALID", false);
  const fetchRequest = config.fetch || fetch;
  const timeoutMs = Number.isInteger(config.timeoutMs) ? Math.min(15000, Math.max(1, config.timeoutMs)) : 5000;
  return async (action, payload) => {
    if (!actions.has(action)) return failure("GCAL_ACTION_INVALID", false);
    const controller = new AbortController();
    const signal = controller.signal;
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      let response = await fetchRequest(url.href, {
        method: "POST", headers: { "Content-Type": "application/json" }, redirect: "manual", signal,
        body: JSON.stringify({ ...payload, token: config.secret, action })
      });
      if (response.status >= 300 && response.status < 400) {
        // ContentService redirects the result. Never replay the POST, payload or secret.
        const target = allowedUrl(response.headers.get("Location"), "result");
        void response.body?.cancel().catch(() => {});
        if (![302, 303].includes(response.status) || !target) return failure("GCAL_REDIRECT_REFUSED");
        response = await fetchRequest(target.href, { method: "GET", redirect: "manual", signal });
      }
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        return failure(response.status === 429 ? "GCAL_RATE_LIMITED" : "GCAL_HTTP_FAILED");
      }
      const result = validateCalendarResponse(action, await readJson(response));
      return result.eventId === config.secret ? failure("GCAL_INVALID_RESPONSE") : result;
    } catch {
      return failure(signal.aborted ? "GCAL_" + action.toUpperCase() + "_TIMEOUT" : "GCAL_CONNECTION_FAILED");
    } finally { clearTimeout(timeout); }
  };
}

function calendarOptions(env, waitUntil) {
  return { url: env.GCAL_WEBHOOK_URL, secret: env.GCAL_WEBHOOK_SECRET, waitUntil };
}

function createCalendarSync(database, config = {}) {
  const send = createCalendarTransport(config);
  if (!send) return null;
  const pending = new Map();
  // Suppress further upserts with a possibly stale ID within this instance.
  const uncertain = new Set();
  const deletedStatuses = new Set(["cancelled", "no_show", "undone"]);
  const fields = `id, day, time, status, record_type, client_name, service_name_snapshot,
    service_price_mode_snapshot, service_price_snapshot, service_duration_snapshot, start_at_ms, end_at_ms, ${eventColumn}`;
  const tables = ["appointments", "appointment_history"];
  const read = tables.map((table, index) => database.prepare(`SELECT ${fields}, ${index} AS archived, ${index ? "deleted_at" : "NULL"} AS deleted_at
    FROM ${table} WHERE id = ? AND record_type = 'booking'`));
  const write = tables.map(table => database.prepare(`UPDATE ${table} SET ${eventColumn} = ?
    WHERE id = ? AND record_type = 'booking' AND ${eventColumn} IS ? RETURNING id`));
  const current = id => read[0].all(id)[0] || read[1].all(id)[0];
  const log = config.log || (details => console.error(JSON.stringify(details)));
  function report(id, action, category, ambiguous, reconciliation = ambiguous) {
    // Keep the correlation value distinct from the actual booking ID or origin hash.
    const ref = createHash("sha256").update("tosilab-calendar-log-v1:" + id).digest("hex").slice(0, 16);
    try { log({ category, action, at: new Date().toISOString(), ref,
      result: ambiguous ? "ambiguous" : "known", reconciliation }); } catch { /* Logging is best effort. */ }
  }

  async function synchronize(id, job) {
    let lastSent, deleted = false;
    while (job.dirty) {
      job.dirty = false;
      const canCreate = job.canCreate;
      job.canCreate = false;
      const row = current(id);
      if (!row) continue;
      const existing = row[eventColumn];
      if (existing != null && !eventId(existing)) {
        report(id, "sync", "GCAL_INVALID_EVENT_ID", false, true);
        continue;
      }
      const remove = row.deleted_at != null || deletedStatuses.has(row.status);
      const action = remove ? (existing && !deleted ? "delete" : null)
        : existing && ["confirmed", "completed"].includes(row.status) ? "update"
        : canCreate && row.status === "confirmed" ? "create" : null;
      if (!action) continue;
      if (job.uncertain || uncertain.has(id)) {
        report(id, action, "GCAL_RECONCILIATION_REQUIRED", true);
        if (action !== "delete") continue;
      }
      const payload = remove ? { eventId: existing } : buildCalendarEventPayload(row);
      if (!payload) {
        report(id, action, "GCAL_INVALID_INTERVAL", false, true);
        continue;
      }
      const signature = !remove && JSON.stringify(payload);
      if (signature && signature === lastSent) continue;
      if (action === "update") payload.eventId = existing;
      const result = await send(action, payload);
      if (!result.ok) {
        report(id, action, result.category, result.ambiguous, true);
        if (result.ambiguous && action !== "delete") {
          job.uncertain = true;
          if (uncertain.size >= 256) uncertain.delete(uncertain.values().next().value);
          uncertain.add(id);
        }
        continue;
      }
      if (remove) { deleted = true; continue; }
      const latest = current(id);
      if (!latest || latest[eventColumn] !== existing ||
          write[latest.archived].all(result.eventId, id, existing).length !== 1) {
        report(id, action, "GCAL_PERSISTENCE_FAILED", true);
        continue;
      }
      lastSent = signature;
      // The result may have arrived after cancellation, completion, or a newer edit.
      if (latest.status !== row.status || latest.deleted_at !== row.deleted_at || latest.client_name !== row.client_name) job.dirty = true;
    }
  }

  return (id, reason) => {
    const ongoing = pending.get(id);
    if (ongoing) {
      ongoing.dirty = true;
      return;
    }
    const job = { dirty: true, canCreate: reason === "confirmed" };
    pending.set(id, job);
    const task = Promise.resolve().then(async () => {
      try {
        do { await synchronize(id, job); } while (job.dirty);
      } catch {
        report(id, "sync", "GCAL_PERSISTENCE_FAILED", true);
      } finally { pending.delete(id); }
    });
    try { config.waitUntil?.(task); }
    catch { report(id, "sync", "GCAL_RECONCILIATION_REQUIRED", true); }
  };
}

module.exports = { buildCalendarEventPayload, calendarOptions, createCalendarSync, createCalendarTransport, validateCalendarResponse };
