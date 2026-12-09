const { randomUUID } = require("node:crypto");

const version = "followups-v12";
const kinds = ["post_session", "check_in", "voucher_pending", "upcoming", "unanswered", "authorized_contact", "manual"];
const states = ["pending", "postponed", "completed", "cancelled"];
const defaults = Object.freeze({
  confirmation: "Hola, {{nombre}}. Te escribo de TosiLab para confirmar los datos de tu turno.\nGracias.",
  reminder: "Hola, {{nombre}}. Te escribo de TosiLab para recordarte tu pr\u00f3ximo turno.",
  thanks: "Hola, {{nombre}}. Gracias por tu visita a TosiLab.",
  check_in: "Hola, {{nombre}}. Te escribo de TosiLab para consultar c\u00f3mo fue tu experiencia.",
  voucher_ready: "Hola, {{nombre}}. Te aviso que el voucher de TosiLab est\u00e1 disponible.",
  voucher_expiry: "Hola, {{nombre}}. Te escribo de TosiLab para recordarte el vencimiento del voucher.",
  rebook: "Hola, {{nombre}}. Si te gustar\u00eda coordinar otro turno en TosiLab, pod\u00e9s responderme por ac\u00e1."
});
const idValid = value => typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
const invalid = { status: 400, body: { error: "input" } };
const conflict = { status: 409, body: { error: "followup_conflict" } };
const missing = { status: 404, body: { error: "followup_not_found" } };
const success = body => ({ status: 200, body });
const pageSize = 30;
const actions = {
  create: ["client_id", "kind", "due_on"], resolve: ["id", "revision", "status", "due_on"],
  save_template: ["kind", "body", "revision"], draft: ["kind", "client_id"]
};

function migrateFollowups(database, transact, now) {
  transact(() => {
    if (database.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").all(version).length) return;
    database.exec(`CREATE TABLE IF NOT EXISTS agenda_followups (
      id TEXT PRIMARY KEY NOT NULL,
      client_id TEXT NOT NULL REFERENCES agenda_clients(id),
      kind TEXT NOT NULL CHECK (kind IN ('${kinds.join("','")}')),
      due_on TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('${states.join("','")}')),
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, resolved_at INTEGER,
      revision INTEGER NOT NULL DEFAULT 1,
      CHECK ((resolved_at IS NOT NULL) = (status IN ('completed', 'cancelled')))
    )`);
    database.exec("CREATE INDEX IF NOT EXISTS followups_by_due ON agenda_followups(due_on, id)");
    database.exec("CREATE INDEX IF NOT EXISTS followups_by_client ON agenda_followups(client_id, due_on, id)");
    database.exec("CREATE INDEX IF NOT EXISTS followups_by_resolution ON agenda_followups(resolved_at) WHERE resolved_at IS NOT NULL");
    database.exec(`CREATE TABLE IF NOT EXISTS agenda_followup_templates (
      kind TEXT PRIMARY KEY NOT NULL CHECK (kind IN ('${Object.keys(defaults).join("','")}')),
      body TEXT NOT NULL, updated_at INTEGER NOT NULL, revision INTEGER NOT NULL
    )`);
    database.prepare("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)").run(version, now);
  });
}

function templateText(value) {
  if (typeof value !== "string") return null;
  const body = value.replace(/\r\n/g, "\n").trim();
  if (!body || body.length > 500 || /[<>\p{Cf}]/u.test(body) ||
      /\p{Cc}/u.test(body.replace(/\n/g, "")) ||
      /[{}]/.test(body.replaceAll("{{nombre}}", ""))) return null;
  return body;
}

function createFollowups(database, transact, validDay) {
  const readTask = database.prepare("SELECT * FROM agenda_followups WHERE id = ?");
  const readClient = database.prepare(`SELECT first_name, phone, communication_consent_at FROM agenda_clients
    WHERE id = ? AND archived_at IS NULL AND merged_into IS NULL`);
  const readTemplate = database.prepare("SELECT kind, body, updated_at, revision FROM agenda_followup_templates WHERE kind = ?");
  const template = kind => readTemplate.all(kind)[0] ?? { kind, body: defaults[kind], updated_at: null, revision: 0 };

  function read(params) {
    const client = params.get("client") || null;
    const state = params.get("state") || null;
    const after = params.get("after") || null;
    if ((client && !idValid(client)) || (state && !states.includes(state)) || (after && !idValid(after))) return invalid;
    const anchor = after && readTask.all(after)[0];
    if (after && (!anchor || (client && anchor.client_id !== client) || (state && anchor.status !== state))) return invalid;
    const tasks = database.prepare(`SELECT f.*, c.first_name, c.last_name,
        (c.archived_at IS NULL AND c.merged_into IS NULL AND c.communication_consent_at IS NOT NULL) AS can_contact
      FROM agenda_followups f JOIN agenda_clients c ON c.id = f.client_id
      WHERE (? IS NULL OR f.client_id = ?) AND (? IS NULL OR f.status = ?)
        AND (? IS NULL OR (f.due_on, f.id) > (?, ?))
      ORDER BY f.due_on, f.id LIMIT ?`).all(client, client, state, state, anchor?.id ?? null,
        anchor?.due_on ?? null, anchor?.id ?? null, pageSize + 1);
    const page = tasks.slice(0, pageSize);
    return success({ tasks: page, next: tasks.length > pageSize ? page.at(-1).id : null,
      templates: Object.keys(defaults).map(template) });
  }

  function write(input, now, today) {
    if (!input || typeof input !== "object" || Array.isArray(input) || !Object.hasOwn(actions, input.action) ||
        Object.keys(input).some(key => key !== "action" && !actions[input.action].includes(key))) return invalid;
    return transact(() => {
      if (input.action === "create") {
        if (!idValid(input.client_id) || !kinds.includes(input.kind) ||
            !validDay(input.due_on) || input.due_on < today) return invalid;
        if (!readClient.all(input.client_id).length) return missing;
        const id = randomUUID();
        database.prepare(`INSERT INTO agenda_followups(id, client_id, kind, due_on, status, created_at, updated_at)
          VALUES (?, ?, ?, ?, 'pending', ?, ?)`).run(id, input.client_id, input.kind, input.due_on, now, now);
        return { status: 201, body: { task: readTask.all(id)[0] } };
      }
      if (input.action === "resolve") {
        if (!idValid(input.id) || !["completed", "cancelled", "postponed", "pending"].includes(input.status) ||
            !Number.isSafeInteger(input.revision) || input.revision < 1) return invalid;
        const row = readTask.all(input.id)[0];
        if (!row) return missing;
        if (row.revision !== input.revision || row.resolved_at !== null ||
            (input.status === "pending" && row.status !== "postponed")) return conflict;
        const terminal = input.status === "completed" || input.status === "cancelled";
        const due = terminal ? row.due_on : input.due_on;
        if (!terminal && (!validDay(due) || due < today)) return invalid;
        database.prepare(`UPDATE agenda_followups SET status = ?, due_on = ?, updated_at = ?,
          resolved_at = ?, revision = revision + 1 WHERE id = ?`).run(input.status, due, now, terminal ? now : null, row.id);
        return success({ task: readTask.all(row.id)[0] });
      }
      if (input.action === "save_template") {
        if (!Object.hasOwn(defaults, input.kind) || !Number.isSafeInteger(input.revision) || input.revision < 0) return invalid;
        const body = templateText(input.body);
        if (body === null) return invalid;
        const row = template(input.kind);
        if (row.revision !== input.revision) return conflict;
        database.prepare(`INSERT INTO agenda_followup_templates(kind, body, updated_at, revision) VALUES (?, ?, ?, 1)
          ON CONFLICT(kind) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at,
            revision = agenda_followup_templates.revision + 1`).run(input.kind, body, now);
        return success({ template: template(input.kind) });
      }
      if (input.action === "draft") {
        if (!Object.hasOwn(defaults, input.kind) || !idValid(input.client_id)) return invalid;
        const client = readClient.all(input.client_id)[0];
        if (!client) return missing;
        if (client.communication_consent_at === null) return { status: 403, body: { error: "contact_consent_required" } };
        const number = (client.phone ?? "").replace(/[ ().-]/g, "");
        const destination = /^\+[1-9][0-9]{7,14}$/.test(number) ? number.slice(1) : null;
        return success({ message: template(input.kind).body.replaceAll("{{nombre}}", () => client.first_name), destination });
      }
      return invalid;
    });
  }
  function report(from, to, clock) {
    const [scheduled] = database.prepare(`SELECT COUNT(*) AS total,
      COUNT(CASE WHEN status = 'pending' THEN 1 END) AS pending,
      COUNT(CASE WHEN status = 'postponed' THEN 1 END) AS postponed,
      COUNT(CASE WHEN status IN ('pending', 'postponed') AND due_on < ? THEN 1 END) AS overdue
      FROM agenda_followups WHERE due_on BETWEEN ? AND ?`).all(clock.day, from, to);
    const through = to < clock.day ? to : clock.day;
    const fromEpoch = from < "1900-01-01" ? 0 : clock.dayStart(from);
    const limit = through === clock.day ? clock.now + 1 : clock.dayStartAfter(through);
    const [resolved] = database.prepare(`SELECT
      COUNT(CASE WHEN status = 'completed' THEN 1 END) AS completed,
      COUNT(CASE WHEN status = 'cancelled' THEN 1 END) AS cancelled
      FROM agenda_followups WHERE resolved_at >= ? AND resolved_at < ?`).all(fromEpoch, limit);
    return { scheduled, resolved, through };
  }
  return { read, write, report };
}

module.exports = { createFollowups, migrateFollowups };
