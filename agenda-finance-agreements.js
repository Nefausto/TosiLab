const { createHash } = require("node:crypto");

const version = "finance-agreements-v10";
const kinds = ["monthly_rental", "per_session", "fixed_commission", "percentage_commission", "referral_fixed", "referral_percentage", "custom_fixed"];
const percentKinds = new Set(["percentage_commission", "referral_percentage"]);
const agreementFields = ["action", "id", "revision", "name", "kind", "amount_minor", "rate_bps"];
const invalid = { status: 400, body: { error: "finance_input" } };
const missing = { status: 404, body: { error: "finance_target_not_found" } };
const conflict = { status: 409, body: { error: "finance_agreement_conflict" } };
const unknownPrice = { status: 409, body: { error: "finance_agreement_base_unknown" } };
const success = (body, status = 200) => ({ status, body });
const validKeys = (data, keys) => Object.keys(data).every(key => keys.includes(key));

function migrateFinanceAgreements(database, transact, now) {
  transact(() => {
    if (database.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").all(version).length) return;
    database.exec(`CREATE TABLE IF NOT EXISTS agenda_finance_agreements (
      id TEXT PRIMARY KEY NOT NULL, current_revision INTEGER NOT NULL CHECK (current_revision >= 1), archived_at INTEGER
    )`);
    database.exec(`CREATE TABLE IF NOT EXISTS agenda_finance_agreement_versions (
      agreement_id TEXT NOT NULL REFERENCES agenda_finance_agreements(id), revision INTEGER NOT NULL CHECK (revision >= 1),
      name TEXT NOT NULL, kind TEXT NOT NULL, amount_minor INTEGER, rate_bps INTEGER,
      recorded_at INTEGER NOT NULL, PRIMARY KEY (agreement_id, revision)
    ) WITHOUT ROWID`);
    database.exec(`CREATE TABLE IF NOT EXISTS agenda_finance_agreement_applications (
      movement_id TEXT PRIMARY KEY NOT NULL REFERENCES agenda_finance_movements(id), agreement_id TEXT NOT NULL,
      revision INTEGER NOT NULL, scope_key TEXT NOT NULL, basis_minor INTEGER,
      FOREIGN KEY (agreement_id, revision) REFERENCES agenda_finance_agreement_versions(agreement_id, revision),
      UNIQUE (agreement_id, scope_key)
    )`);
    database.prepare("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)").run(version, now);
  });
}

function createFinanceAgreements(database, transact, ledger) {
  const current = database.prepare(`SELECT a.id, a.archived_at, v.revision, v.name, v.kind, v.amount_minor, v.rate_bps, v.recorded_at
    FROM agenda_finance_agreements a JOIN agenda_finance_agreement_versions v ON v.agreement_id = a.id AND v.revision = a.current_revision
    WHERE a.id = ?`);
  const addVersion = database.prepare(`INSERT INTO agenda_finance_agreement_versions
    (agreement_id, revision, name, kind, amount_minor, rate_bps, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?)`);
  const application = database.prepare(`SELECT a.*, v.name, v.kind, v.amount_minor AS agreement_amount_minor, v.rate_bps
    FROM agenda_finance_agreement_applications a JOIN agenda_finance_agreement_versions v
      ON v.agreement_id = a.agreement_id AND v.revision = a.revision WHERE a.movement_id = ?`);
  const applicationAt = database.prepare("SELECT 1 FROM agenda_finance_agreement_applications WHERE agreement_id = ? AND scope_key = ?");
  const positiveRevision = value => Number.isSafeInteger(value) && value > 0;

  function settings(input, now) {
    const { action, id, revision, kind, amount_minor: amount, rate_bps: rate } = input;
    const create = action === "agreement_create";
    const archive = action === "agreement_archive";
    if (!ledger.operationId(id) || !validKeys(input, archive ? ["action", "id", "revision"] : agreementFields) ||
        (!create && !positiveRevision(revision)) || (create && revision !== undefined)) return invalid;
    const name = typeof input.name === "string" ? input.name.trim() : "";
    const percent = percentKinds.has(kind);
    if (!archive && (!name || name.length > 80 || /[\p{Cc}\p{Cf}]/u.test(name) || !kinds.includes(kind) ||
        (percent ? (!Number.isInteger(rate) || rate < 1 || rate > 10000 || amount != null) : (!ledger.amount(amount) || rate != null)))) return invalid;
    return transact(() => {
      const before = current.all(id)[0];
      if (create && before) {
        const [initial] = database.prepare(`SELECT name, kind, amount_minor, rate_bps FROM agenda_finance_agreement_versions
          WHERE agreement_id = ? AND revision = 1`).all(id);
        return initial.name === name && initial.kind === kind && initial.amount_minor === (amount ?? null) &&
          initial.rate_bps === (rate ?? null) ? success({ agreement: before }) : conflict;
      }
      if (!create && !before) return missing;
      if (before && (before.archived_at !== null || before.revision !== revision)) return conflict;
      if (archive) {
        database.prepare("UPDATE agenda_finance_agreements SET archived_at = ? WHERE id = ?").run(now, id);
      } else {
        if (create) database.prepare("INSERT INTO agenda_finance_agreements(id, current_revision) VALUES (?, 1)").run(id);
        const next = create ? 1 : revision + 1;
        addVersion.run(id, next, name, kind, amount ?? null, rate ?? null, now);
        if (!create) database.prepare("UPDATE agenda_finance_agreements SET current_revision = ? WHERE id = ?").run(next, id);
      }
      return success({ agreement: current.all(id)[0] }, create ? 201 : 200);
    });
  }

  function apply(input, now, today) {
    const { id, agreement_id, revision, day, booking_id } = input;
    if (!validKeys(input, ["action", "id", "agreement_id", "revision", "day", "booking_id"]) ||
        !ledger.operationId(id) || !ledger.operationId(agreement_id) || !positiveRevision(revision) ||
        !ledger.day(day) || day > today || (booking_id != null && !ledger.opaqueId(booking_id))) return invalid;
    const digest = createHash("sha256").update(JSON.stringify(["agreement_apply", id, agreement_id, revision, day, booking_id ?? null])).digest("hex");
    return transact(() => {
      const storedHash = ledger.original.all(id)[0]?.request_hash;
      if (storedHash) return storedHash === digest && application.all(id).length ? result(id) : conflict;
      const terms = current.all(agreement_id)[0];
      if (!terms) return missing;
      if (terms.archived_at !== null || terms.revision !== revision) return conflict;
      const monthly = terms.kind === "monthly_rental";
      const standalone = terms.kind === "custom_fixed" && booking_id == null;
      if ((monthly && booking_id != null) || (!monthly && !standalone && booking_id == null)) return invalid;
      const record = booking_id ? ledger.bookingRow.all(booking_id, booking_id)[0] : null;
      if (booking_id && !record) return missing;
      if (record && (record.status !== "completed" || day < record.session_day)) return conflict;
      const scope = monthly ? "month:" + day.slice(0, 7) : record ? "booking:" + booking_id : "day:" + day;
      if (applicationAt.all(agreement_id, scope).length) return conflict;
      const account = booking_id ? ledger.bookingState(booking_id) : null;
      const basis = percentKinds.has(terms.kind)
        ? (account ? account.amount_minor - account.discount_minor : ledger.historical(record)) : null;
      if (percentKinds.has(terms.kind) && basis === null) return unknownPrice;
      const minor = basis === null ? terms.amount_minor : Number((BigInt(basis) * BigInt(terms.rate_bps) + 5000n) / 10000n);
      if (!ledger.amount(minor)) return conflict;
      const category = monthly || terms.kind === "per_session" ? "rental"
        : terms.kind.startsWith("referral_") ? "referral_commission" : terms.kind === "custom_fixed" ? "other" : "session_commission";
      const expenseClass = monthly ? "recurring" : record ? "variable" : "fixed";
      ledger.insert.run(id, day, "expense", minor, null, booking_id ?? null, record?.client_id ?? account?.client_id ?? null,
        null, category, expenseClass, null, null, null, now, digest);
      database.prepare(`INSERT INTO agenda_finance_agreement_applications
        (movement_id, agreement_id, revision, scope_key, basis_minor) VALUES (?, ?, ?, ?, ?)`).run(id, agreement_id, revision, scope, basis);
      return result(id, 201);
    });
  }

  function result(id, status = 200) {
    return success({ movement: ledger.get.all(id)[0], application: application.all(id)[0] }, status);
  }

  return {
    write(input, now, today) {
      if (input.action === "agreement_apply") return apply(input, now, today);
      if (["agreement_create", "agreement_update", "agreement_archive"].includes(input.action)) return settings(input, now);
      return invalid;
    },
    read(id) {
      if (id === "1") return success({ kinds, agreements: database.prepare(`SELECT a.id, a.archived_at, v.revision, v.name, v.kind,
        v.amount_minor, v.rate_bps, v.recorded_at FROM agenda_finance_agreements a JOIN agenda_finance_agreement_versions v
        ON v.agreement_id = a.id AND v.revision = a.current_revision ORDER BY a.archived_at IS NOT NULL, v.name, a.id`).all() });
      if (!ledger.operationId(id)) return invalid;
      const [agreement] = current.all(id);
      if (!agreement) return missing;
      const versions = database.prepare("SELECT * FROM agenda_finance_agreement_versions WHERE agreement_id = ? ORDER BY revision DESC").all(id);
      return success({ agreement, versions });
    },
    expense(id) {
      return application.all(id)[0] ?? null;
    }
  };
}

module.exports = { createFinanceAgreements, migrateFinanceAgreements };
