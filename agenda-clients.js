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

function createClients(database, transact) {
  const read = database.prepare(`SELECT ${clientColumns} FROM agenda_clients WHERE id = ?`);
  const duplicates = database.prepare(`SELECT c.id, c.first_name, c.last_name, c.archived_at,
    (c.name_key = s.name_key OR c.reverse_name_key = s.name_key) AS same_name,
    COALESCE(c.phone_key = s.phone_key, 0) AS same_phone,
    COALESCE(c.email_key = s.email_key, 0) AS same_email
    FROM agenda_clients s JOIN agenda_clients c ON c.id <> s.id AND
      (c.name_key = s.name_key OR c.reverse_name_key = s.name_key OR c.phone_key = s.phone_key OR c.email_key = s.email_key)
    WHERE s.id = ? ORDER BY c.archived_at IS NOT NULL, c.name_key, c.id LIMIT 20`);
  const conflict = { status: 409, body: { error: "client_conflict" } };
  const missing = { status: 404, body: { error: "client_not_found" } };
  const invalid = { status: 400, body: { error: "input" } };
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
    const clients = database.prepare(`SELECT ${clientColumns} FROM agenda_clients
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
    list(params) {
      const id = params.get("id");
      if ([...params.keys()].some(param => !["id", "state", "after"].includes(param))) return invalid;
      if (id !== null) return isId(id) ? detail(id) : invalid;
      return list({ state: params.get("state") ?? undefined, after: params.get("after") });
    },
    write(input, now) {
      if (!input || typeof input !== "object" || Array.isArray(input)) return invalid;
      const { action, id, revision } = input;
      if (typeof action !== "string") return invalid;
      // Search terms may contain personal data; keep them out of request URLs.
      if (action === "search") return Object.keys(input).every(key => ["action", "q", "state", "after"].includes(key)) ? list(input) : invalid;
      const fields = ["first_name", "last_name", "phone", "email", "communication_consent"];
      const actions = { create: fields, update: ["id", "revision", ...fields], archive: ["id", "revision"] };
      if (!Object.hasOwn(actions, action) || Object.keys(input).some(key => key !== "action" && !actions[action].includes(key))) return invalid;
      const data = action === "archive" ? null : readFields(input);
      if (action !== "archive" && !data) return invalid;
      if (action !== "create" && (!isId(id) || !Number.isSafeInteger(revision) || revision < 1)) return invalid;
      return transact(() => {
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
