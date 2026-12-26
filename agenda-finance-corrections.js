const { createHash } = require("node:crypto");

const version = "finance-revisions-v17";
const editable = ["day", "amount_minor", "method", "reference"];
const spending = ["expense", "expense_payment", "expense_refund", "expense_void"];
const invalid = { status: 400, body: { error: "finance_input" } };
const refuse = error => ({ status: 409, body: { error } });

function migrateFinanceCorrections(database, transact, now) {
  transact(() => {
    if (database.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").all(version).length) return;
    // Sin clave foránea a propósito: la revisión sobrevive al movimiento borrado.
    database.exec(`CREATE TABLE IF NOT EXISTS agenda_finance_revisions (
      id TEXT PRIMARY KEY NOT NULL, movement_id TEXT NOT NULL, revision INTEGER NOT NULL CHECK (revision >= 1),
      action TEXT NOT NULL CHECK (action IN ('edit', 'delete')), previous TEXT NOT NULL, next TEXT,
      changed_at INTEGER NOT NULL, request_hash TEXT NOT NULL, UNIQUE (movement_id, revision)
    )`);
    database.exec("CREATE INDEX IF NOT EXISTS finance_revisions_by_date ON agenda_finance_revisions(changed_at)");
    database.prepare("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)").run(version, now);
  });
}

function createFinanceCorrections(database, transact, ledger) {
  const replay = database.prepare("SELECT request_hash, movement_id FROM agenda_finance_revisions WHERE id = ?");
  const children = database.prepare(`SELECT COUNT(*) AS count, COALESCE(SUM(amount_minor), 0) AS total, MIN(day) AS first_day
    FROM agenda_finance_movements WHERE parent_id = ?`);
  const bookingMovements = database.prepare(`SELECT COUNT(*) AS count FROM agenda_finance_movements
    WHERE booking_id = ? AND id <> ? AND kind NOT IN ('${spending.join("','")}')`);
  const voucherEvents = database.prepare("SELECT 1 FROM agenda_voucher_events WHERE booking_id = ? LIMIT 1");
  const account = database.prepare("SELECT * FROM agenda_finance_accounts WHERE booking_id = ?");
  const application = database.prepare("SELECT * FROM agenda_finance_agreement_applications WHERE movement_id = ?");
  const record = database.prepare(`INSERT INTO agenda_finance_revisions
    (id, movement_id, revision, action, previous, next, changed_at, request_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  const recent = database.prepare(`SELECT movement_id, revision, action, previous, next, changed_at
    FROM agenda_finance_revisions ORDER BY changed_at DESC, rowid DESC LIMIT 100`);

  /** Saldo que quedaría si el movimiento pasara a valer `next`; null si no depende de un saldo. */
  function balanceAfter(row, next) {
    const change = next - row.amount_minor;
    if (row.kind === "expense") return ledger.expenseBalance(row) + change;
    if (row.kind === "expense_payment" || row.kind === "expense_void") {
      return ledger.expenseBalance(ledger.get.all(row.parent_id)[0]) - change;
    }
    if (row.kind === "expense_refund") {
      return ledger.expenseBalance(ledger.get.all(ledger.get.all(row.parent_id)[0].parent_id)[0]) + change;
    }
    if (!row.booking_id) return null;
    const { remaining_minor: remaining } = ledger.bookingState(row.booking_id);
    return ["charge", "refund"].includes(row.kind) ? remaining + change : remaining - change;
  }

  function result(movementId, bookingId) {
    const movement = ledger.get.all(movementId)[0] ?? null;
    const booking = movement?.booking_id ?? bookingId;
    return { status: 200, body: { movement, deleted: !movement, account: booking ? ledger.bookingState(booking) : null } };
  }

  function write(input, now, today) {
    const { action, id, movement_id: movementId, revision, day, amount_minor: minor, method = null, reference = null } = input;
    const removing = action === "movement_delete";
    if (!removing && action !== "movement_edit") return invalid;
    const keys = ["action", "id", "movement_id", "revision", ...(removing ? [] : editable)];
    if (Object.keys(input).some(key => !keys.includes(key)) || !ledger.operationId(id) || !ledger.opaqueId(movementId) ||
        !Number.isInteger(revision) || revision < 0) return invalid;
    if (!removing && (!ledger.day(day) || day > today || !ledger.amount(minor) || !ledger.reference(reference))) return invalid;
    const hash = createHash("sha256").update(JSON.stringify(keys.map(key => input[key] ?? null))).digest("hex");
    return transact(() => {
      const prior = replay.all(id)[0];
      if (prior) return prior.request_hash === hash ? result(movementId) : refuse("finance_balance_conflict");
      const row = ledger.get.all(movementId)[0];
      if (!row) return { status: 404, body: { error: "finance_target_not_found" } };
      if (row.voucher_id) return refuse("finance_voucher_movement");
      if (row.revision !== revision) return refuse("finance_movement_stale");
      if (!removing && (ledger.usesMethod(row.kind) ? !ledger.methods.includes(method) : method !== null)) return invalid;
      const linked = children.all(movementId)[0];
      if (removing && (linked.count || (row.kind === "charge" && bookingMovements.all(row.booking_id, movementId)[0].count))) {
        return refuse("finance_has_children");
      }
      const target = removing ? 0 : minor;
      const parent = row.parent_id ? ledger.get.all(row.parent_id)[0] : null;
      if (!removing && ((parent && day < parent.day) || (linked.first_day && day > linked.first_day))) return refuse("finance_date_conflict");
      if (row.kind !== "expense" && target < linked.total) return refuse("finance_balance_conflict");
      if (["refund", "expense_refund"].includes(row.kind) &&
          target > parent.amount_minor - children.all(parent.id)[0].total + row.amount_minor) return refuse("finance_balance_conflict");
      const balance = balanceAfter(row, target);
      if (balance !== null && balance < 0) return refuse("finance_balance_conflict");

      const { revision: _, ...stored } = row;
      const previous = { ...stored, request_hash: ledger.original.all(movementId)[0].request_hash };
      if (removing) {
        const applied = application.all(movementId)[0];
        if (applied) {
          previous.application = applied;
          database.prepare("DELETE FROM agenda_finance_agreement_applications WHERE movement_id = ?").run(movementId);
        }
        // Sin otros movimientos, el turno vuelve a su precio histórico y se puede volver a cobrar o deshacer.
        if (row.booking_id && !spending.includes(row.kind) && !bookingMovements.all(row.booking_id, movementId)[0].count &&
            !voucherEvents.all(row.booking_id).length) {
          previous.account = account.all(row.booking_id)[0];
          database.prepare("DELETE FROM agenda_finance_accounts WHERE booking_id = ?").run(row.booking_id);
        }
        record.run(id, movementId, revision + 1, "delete", JSON.stringify(previous), null, now, hash);
        database.prepare("DELETE FROM agenda_finance_movements WHERE id = ?").run(movementId);
        return result(movementId, row.booking_id);
      }
      if (day === row.day && minor === row.amount_minor && method === row.method && reference === row.reference) return result(movementId);
      // Un pago completo que ya no cubre el saldo pasa a ser parcial.
      const kind = ["payment", "balance_payment"].includes(row.kind) && minor < row.amount_minor && balance > 0 ? "partial_payment" : row.kind;
      record.run(id, movementId, revision + 1, "edit", JSON.stringify(previous),
        JSON.stringify({ ...stored, kind, day, amount_minor: minor, method, reference }), now, hash);
      database.prepare("UPDATE agenda_finance_movements SET kind = ?, day = ?, amount_minor = ?, method = ?, reference = ? WHERE id = ?")
        .run(kind, day, minor, method, reference, movementId);
      if (row.kind === "charge") database.prepare("UPDATE agenda_finance_accounts SET amount_minor = ? WHERE booking_id = ?").run(minor, row.booking_id);
      return result(movementId);
    });
  }

  const visible = text => {
    if (!text) return null;
    const { kind, day, amount_minor, method, reference, category } = JSON.parse(text);
    return { kind, day, amount_minor, method, reference, category };
  };
  const read = () => ({ status: 200, body: { changes: recent.all().map(row => ({ ...row, previous: visible(row.previous), next: visible(row.next) })) } });
  return { read, write };
}

module.exports = { createFinanceCorrections, migrateFinanceCorrections };
