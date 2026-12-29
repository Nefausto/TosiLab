const { createHash } = require("node:crypto");
const { createFinanceAgreements, migrateFinanceAgreements } = require("./agenda-finance-agreements.js");
const { createFinanceCorrections, migrateFinanceCorrections } = require("./agenda-finance-corrections.js");
const { readFinanceReport } = require("./agenda-finance-report.js");
const { createVouchers, migrateVouchers } = require("./agenda-vouchers.js");

const version = "finance-v9";
const maxMinor = 99999999900;
const methods = ["cash", "transfer", "mercado_pago", "other"];
const categories = ["rental", "session_commission", "referral_commission", "advertising", "supplies", "oils_creams",
  "laundry", "cleaning", "equipment", "maintenance", "transport", "digital_services", "training", "other"];
const expenseClasses = ["fixed", "variable", "extraordinary", "recurring"];
const incoming = ["payment", "partial_payment", "deposit", "balance_payment"];
const bookedBalance = `COALESCE(SUM(CASE WHEN m.kind IN ('${incoming.join("','")}') THEN m.amount_minor ELSE 0 END), 0) AS paid_minor,
    COALESCE(SUM(CASE WHEN m.kind = 'refund' THEN m.amount_minor ELSE 0 END), 0) AS refunded_minor,
    COALESCE(SUM(CASE WHEN m.kind IN ('discount','voucher_adjustment') THEN m.amount_minor
      WHEN m.kind = 'voucher_adjustment_reverse' THEN -m.amount_minor END), 0) AS discount_minor,
    COALESCE(SUM(CASE WHEN m.kind = 'voucher_redeem' THEN m.amount_minor
      WHEN m.kind = 'voucher_reverse' THEN -m.amount_minor END), 0) AS voucher_minor`;
const baseFields = ["action", "kind", "id", "day", "amount_minor", "reference"];
const operations = {
  charge: ["booking_id"], payment: ["booking_id", "method"], partial_payment: ["booking_id", "method"],
  deposit: ["booking_id", "method"], balance_payment: ["booking_id", "method"], discount: ["booking_id"],
  refund: ["parent_id", "method"], other_income: ["client_id", "method"],
  expense: ["booking_id", "category", "expense_class", "campaign_id"],
  expense_payment: ["parent_id", "method"], expense_refund: ["parent_id", "method"], expense_void: ["parent_id"]
};
const invalid = { status: 400, body: { error: "finance_input" } };
const missing = { status: 404, body: { error: "finance_target_not_found" } };
const conflict = { status: 409, body: { error: "finance_balance_conflict" } };
const opaqueId = value => typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
const operationId = value => typeof value === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const amount = value => Number.isSafeInteger(value) && value > 0 && value <= maxMinor;
function day(value) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d$/.test(value) || value < "1900-01-01") return false;
  const ms = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}
const reference = value => value == null || (typeof value === "string" && /^[a-zA-Z][a-zA-Z0-9_-]{0,39}$/.test(value));
const success = (body, status = 200) => ({ status, body });

function migrateFinance(database, transact, now) {
  transact(() => {
    if (database.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").all(version).length) return;
    database.exec(`CREATE TABLE IF NOT EXISTS agenda_finance_accounts (
      booking_id TEXT PRIMARY KEY NOT NULL, client_id TEXT REFERENCES agenda_clients(id),
      session_day TEXT NOT NULL, service_id TEXT, service_name TEXT, duration_minutes INTEGER,
      historical_minor INTEGER CHECK (historical_minor IS NULL OR historical_minor >= 0),
      amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0), recorded_at INTEGER NOT NULL
    )`);
    database.exec(`CREATE TABLE IF NOT EXISTS agenda_finance_movements (
      id TEXT PRIMARY KEY NOT NULL, day TEXT NOT NULL, kind TEXT NOT NULL,
      amount_minor INTEGER NOT NULL CHECK (amount_minor > 0 AND amount_minor <= 99999999900),
      method TEXT CHECK (method IS NULL OR method IN ('cash', 'transfer', 'mercado_pago', 'other')),
      booking_id TEXT, client_id TEXT REFERENCES agenda_clients(id), voucher_id TEXT,
      category TEXT, expense_class TEXT, campaign_id TEXT REFERENCES agenda_campaigns(id),
      parent_id TEXT REFERENCES agenda_finance_movements(id), reference TEXT, created_at INTEGER NOT NULL,
      request_hash TEXT NOT NULL
    )`);
    database.exec("CREATE INDEX IF NOT EXISTS finance_movements_by_day ON agenda_finance_movements(day, id)");
    database.exec("CREATE INDEX IF NOT EXISTS finance_movements_by_parent ON agenda_finance_movements(parent_id)");
    database.exec("CREATE INDEX IF NOT EXISTS finance_movements_by_booking ON agenda_finance_movements(booking_id) WHERE booking_id IS NOT NULL");
    database.prepare("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)").run(version, now);
  });
  migrateFinanceAgreements(database, transact, now);
  migrateVouchers(database, transact, now);
  migrateFinanceCorrections(database, transact, now);
}

function createFinance(database, transact) {
  const columns = "id, day, kind, amount_minor, method, booking_id, client_id, voucher_id, category, expense_class, campaign_id, parent_id, reference, created_at";
  const listed = `${columns}, (SELECT COUNT(*) FROM agenda_finance_revisions v
    WHERE v.movement_id = agenda_finance_movements.id) AS revision`;
  const get = database.prepare(`SELECT ${listed} FROM agenda_finance_movements WHERE id = ?`);
  // Un movimiento borrado conserva su identificador ocupado: un reintento tardío no puede volver a crearlo.
  const original = database.prepare(`WITH wanted(id) AS (SELECT ?)
    SELECT m.request_hash FROM agenda_finance_movements m JOIN wanted w ON m.id = w.id
    UNION ALL SELECT 'deleted' FROM agenda_finance_revisions v JOIN wanted w ON v.movement_id = w.id WHERE v.action = 'delete'`);
  const insert = database.prepare(`INSERT INTO agenda_finance_movements(${columns}, request_hash)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const accountRow = database.prepare("SELECT * FROM agenda_finance_accounts WHERE booking_id = ?");
  const balanceRows = database.prepare(`SELECT ${bookedBalance} FROM agenda_finance_movements m WHERE m.booking_id = ?`);
  const clientBalances = database.prepare(`WITH linked AS (
    SELECT h.id, h.status FROM appointment_history_visible h WHERE h.client_id = ? AND h.record_type = 'booking'
    UNION ALL
    SELECT a.id, a.status FROM appointments a WHERE a.client_id = ? AND a.record_type = 'booking'
      AND NOT EXISTS (SELECT 1 FROM appointment_history h WHERE h.id = a.id)
  ), amounts AS (
    SELECT l.id, l.status, f.amount_minor, ${bookedBalance}
    FROM linked l LEFT JOIN agenda_finance_accounts f ON f.booking_id = l.id
      LEFT JOIN agenda_finance_movements m ON m.booking_id = f.booking_id
    GROUP BY l.id, l.status, f.amount_minor
  ), remaining AS (
    SELECT *, MAX(0, amount_minor - paid_minor + refunded_minor - discount_minor - voucher_minor) AS balance
    FROM amounts
  )
  SELECT COUNT(*) AS bookings, COUNT(amount_minor) AS accounted,
    SUM(CASE WHEN amount_minor IS NOT NULL THEN paid_minor END) AS paid_minor,
    SUM(CASE WHEN amount_minor IS NOT NULL THEN refunded_minor END) AS refunded_minor,
    SUM(CASE WHEN amount_minor IS NOT NULL THEN voucher_minor END) AS voucher_minor,
    SUM(CASE WHEN status IN ('pending','confirmed','completed') THEN balance END) AS pending_minor,
    SUM(CASE WHEN status NOT IN ('pending','confirmed','completed') THEN balance END) AS review_minor,
    COUNT(CASE WHEN status NOT IN ('pending','confirmed','completed') AND balance > 0 THEN 1 END) AS review_count
  FROM remaining`);
  const clientIncome = database.prepare(`WITH RECURSIVE family(id) AS (
    SELECT id FROM agenda_clients WHERE id = ? AND merged_into IS NULL
    UNION SELECT c.id FROM agenda_clients c JOIN family f ON c.merged_into = f.id
  )
  SELECT SUM(m.amount_minor) AS amount FROM agenda_finance_movements m
  WHERE m.kind = 'other_income' AND m.booking_id IS NULL AND m.client_id IN (SELECT id FROM family)`);
  const bookingFields = "day AS session_day, client_id, service_id, service_name_snapshot AS service_name, service_duration_snapshot AS duration_minutes, service_price_snapshot, service_price_mode_snapshot, status";
  const bookingRow = database.prepare(`SELECT ${bookingFields} FROM appointment_history_visible WHERE id = ? AND record_type = 'booking'
    UNION ALL SELECT ${bookingFields} FROM appointments WHERE id = ? AND record_type = 'booking' LIMIT 1`);
  const putAccount = database.prepare(`INSERT INTO agenda_finance_accounts
    (booking_id, client_id, session_day, service_id, service_name, duration_minutes, historical_minor, amount_minor, recorded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const subTotal = database.prepare(`SELECT COALESCE(SUM(amount_minor), 0) AS total FROM agenda_finance_movements
    WHERE parent_id = ? AND kind = ?`);
  const paidExpense = database.prepare(`SELECT COALESCE(SUM(p.amount_minor), 0) AS paid, COALESCE(SUM(
    (SELECT COALESCE(SUM(r.amount_minor), 0) FROM agenda_finance_movements r WHERE r.parent_id = p.id AND r.kind = 'expense_refund')), 0) AS refunded
    FROM agenda_finance_movements p WHERE p.parent_id = ? AND p.kind = 'expense_payment'`);
  const readClient = database.prepare("SELECT 1 FROM agenda_clients WHERE id = ?");
  const readCampaign = database.prepare("SELECT 1 FROM agenda_campaigns WHERE id = ?");
  const bookingCampaign = database.prepare(`SELECT campaign_id FROM agenda_attributions
    WHERE subject_type = 'booking' AND subject_id = ? AND dimension = 'campaign' ORDER BY revision DESC LIMIT 1`);

  function historical(booking) {
    if (!booking) return null;
    if (booking.service_price_mode_snapshot === "free") return 0;
    const value = booking.service_price_snapshot;
    return booking.service_price_mode_snapshot === "fixed" && Number.isSafeInteger(value) && value >= 0 && value <= maxMinor / 100
      ? value * 100 : null;
  }
  function bookingState(id) {
    const account = accountRow.all(id)[0];
    if (!account) return null;
    const totals = balanceRows.all(id)[0];
    return { ...account, ...totals, remaining_minor: account.amount_minor - totals.paid_minor + totals.refunded_minor - totals.discount_minor - totals.voucher_minor };
  }
  function clientSummary(id) {
    // Current explicit booking links take precedence over historical finance snapshots.
    const [totals] = clientBalances.all(id, id);
    return { ...totals, other_income_minor: clientIncome.all(id)[0].amount };
  }
  function insertAccount(id, row, agreed, now) {
    putAccount.run(id, row.client_id, row.session_day, row.service_id, row.service_name, row.duration_minutes,
      historical(row), agreed, now);
  }
  function expenseBalance(expense) {
    const { paid, refunded } = paidExpense.all(expense.id)[0];
    return expense.amount_minor - subTotal.all(expense.id, "expense_void")[0].total - paid + refunded;
  }
  function result(id, status = 200) {
    const movement = get.all(id)[0];
    return success({ movement, account: movement.booking_id ? bookingState(movement.booking_id) : null }, status);
  }
  const agreements = createFinanceAgreements(database, transact, {
    operationId, opaqueId, amount, day, bookingRow, historical, bookingState, original, insert, get
  });
  const vouchers = createVouchers(database, transact, {
    operationId, opaqueId, amount, day, bookingRow, historical, bookingState, original, insert, insertAccount, get, subTotal, methods
  });
  const corrections = createFinanceCorrections(database, transact, {
    operationId, opaqueId, amount, day, reference, methods, usesMethod: kind => Boolean(operations[kind]?.includes("method")),
    get, original, bookingState, expenseBalance
  });
  function write(input, now, today) {
    if (!input || typeof input !== "object" || Array.isArray(input)) return invalid;
    if (typeof input.action === "string" && input.action.startsWith("agreement_")) return agreements.write(input, now, today);
    if (typeof input.action === "string" && input.action.startsWith("movement_")) return corrections.write(input, now, today);
    if (input.action !== "record" ||
        typeof input.kind !== "string" || !Object.hasOwn(operations, input.kind)) return invalid;
    const { id, kind, day: when, amount_minor: minor, method, booking_id, client_id, category, expense_class,
      campaign_id, parent_id, reference: ref } = input;
    const keys = [...baseFields, ...operations[kind]];
    const hasMethod = operations[kind].includes("method");
    if (Object.keys(input).some(key => !keys.includes(key)) || !operationId(id) || !day(when) || when > today ||
        !amount(minor) || !reference(ref) || (hasMethod && !methods.includes(method)) ||
        [booking_id, client_id, campaign_id, parent_id].some(value => value != null && !opaqueId(value))) return invalid;
    if (operations[kind].includes("parent_id") && parent_id == null) return invalid;
    if (kind === "expense" && (!categories.includes(category) || !expenseClasses.includes(expense_class) ||
        (campaign_id != null && category !== "advertising"))) return invalid;
    if ((kind === "charge" || kind === "discount" || incoming.includes(kind)) && booking_id == null) return invalid;
    const hash = createHash("sha256").update(JSON.stringify(keys.map(key => input[key] ?? null))).digest("hex");
    return transact(() => {
      const prior = original.all(id)[0];
      if (prior) return prior.request_hash === hash ? result(id) : conflict;
      let bookingId = booking_id ?? null, clientId = client_id ?? null;
      let movementCategory = category ?? null, movementClass = expense_class ?? null, campaignId = campaign_id ?? null;
      const matchedBooking = bookingId ? bookingRow.all(bookingId, bookingId)[0] : null;
      if (bookingId && !matchedBooking && !accountRow.all(bookingId).length) return missing;
      if (clientId && !readClient.all(clientId).length) return missing;
      if (campaignId && !readCampaign.all(campaignId).length) return missing;
      if (bookingId) clientId = matchedBooking?.client_id ?? accountRow.all(bookingId)[0]?.client_id ?? null;
      if (kind === "charge" || kind === "discount" || incoming.includes(kind)) {
        const state = bookingState(bookingId);
        const billable = matchedBooking && ["pending", "confirmed", "completed"].includes(matchedBooking.status);
        if (kind === "charge") {
          if (state || !billable) return conflict;
          insertAccount(bookingId, matchedBooking, minor, now);
        } else {
          if (!billable) return conflict;
          const agreed = state?.remaining_minor ?? historical(matchedBooking);
          if (agreed == null || minor > agreed || (["payment", "balance_payment"].includes(kind) && minor !== agreed) ||
              (["partial_payment", "deposit"].includes(kind) && minor >= agreed)) return conflict;
          if (!state) insertAccount(bookingId, matchedBooking, agreed, now);
        }
      }
      if (incoming.includes(kind)) campaignId = bookingCampaign.all(bookingId)[0]?.campaign_id ?? null;
      if (parent_id) {
        const parent = get.all(parent_id)[0];
        if (!parent) return missing;
        if (when < parent.day) return conflict;
        bookingId = parent.booking_id;
        clientId = parent.client_id;
        campaignId = parent.campaign_id;
        movementCategory = parent.category;
        movementClass = parent.expense_class;
        if (kind === "refund" || kind === "expense_refund") {
          const eligible = kind === "refund" ? [...incoming, "other_income"].includes(parent.kind) : parent.kind === "expense_payment";
          if (!eligible || minor > parent.amount_minor - subTotal.all(parent.id, kind)[0].total) return conflict;
        } else if (kind === "expense_payment" || kind === "expense_void") {
          if (parent.kind !== "expense" || minor > expenseBalance(parent)) return conflict;
        }
      }
      insert.run(id, when, kind, minor, method ?? null, bookingId, clientId, null, movementCategory, movementClass,
        campaignId, parent_id ?? null, ref ?? null, now, hash);
      return result(id, 201);
    });
  }

  function read(params, clock, retentionMs) {
    const today = clock.day;
    if ([...params.keys()].some(key => !["booking", "agreements", "expense", "options", "changes", "from", "to"].includes(key) || params.getAll(key).length > 1)) return invalid;
    if (params.has("options")) return params.size === 1 && params.get("options") === "1"
      ? success({ today, methods, categories, expense_classes: expenseClasses }) : invalid;
    if (params.has("changes")) return params.size === 1 && params.get("changes") === "1" ? corrections.read() : invalid;
    if (params.has("agreements")) return params.size === 1 ? agreements.read(params.get("agreements")) : invalid;
    if (params.has("expense")) {
      const expenseId = params.get("expense");
      if (params.size !== 1 || !operationId(expenseId)) return invalid;
      const expense = get.all(expenseId)[0];
      if (!expense || expense.kind !== "expense") return missing;
      return success({ expense, remaining_minor: expenseBalance(expense), agreement: agreements.expense(expenseId),
        movements: database.prepare(`SELECT ${listed} FROM agenda_finance_movements
          WHERE parent_id = ? OR parent_id IN (SELECT id FROM agenda_finance_movements WHERE parent_id = ?)
          ORDER BY day DESC, id`).all(expenseId, expenseId) });
    }
    const id = params.get("booking");
    if (id !== null) {
      if (!opaqueId(id) || params.size !== 1) return invalid;
      const row = bookingRow.all(id, id)[0], account = bookingState(id);
      if (!row && !account) return missing;
      return success({ account, historical_minor: account ? account.historical_minor : historical(row),
        movements: database.prepare(`SELECT ${listed} FROM agenda_finance_movements WHERE booking_id = ? ORDER BY day DESC, id`).all(id) });
    }
    const from = params.get("from") ?? today.slice(0, 7) + "-01";
    const to = params.get("to") ?? today;
    if (!day(from) || !day(to) || from > to || to > today || (Date.parse(to) - Date.parse(from)) / 86400000 > 730) return invalid;
    const rows = database.prepare(`SELECT ${listed} FROM agenda_finance_movements
      WHERE day BETWEEN ? AND ? ORDER BY day DESC, id LIMIT 20001`).all(from, to);
    if (rows.length > 20000) return { status: 422, body: { error: "finance_range_too_large" } };
    const sums = { received_minor: 0, refunded_minor: 0, registered_expenses_minor: 0, paid_expenses_minor: 0, expense_refunds_minor: 0,
      voided_expenses_minor: 0, discounts_minor: 0 };
    for (const row of rows) {
      const group = [...incoming, "other_income", "voucher_sale"].includes(row.kind) ? "received_minor"
        : ({ refund: "refunded_minor", voucher_refund: "refunded_minor", expense: "registered_expenses_minor", expense_payment: "paid_expenses_minor",
          expense_refund: "expense_refunds_minor", expense_void: "voided_expenses_minor", discount: "discounts_minor" })[row.kind];
      if (group) sums[group] += row.amount_minor;
    }
    sums.cash_minor = sums.received_minor - sums.refunded_minor - sums.paid_expenses_minor + sums.expense_refunds_minor;
    return success({ from, to, totals: sums, movements: rows, report: readFinanceReport(database, from, to, clock, retentionMs),
      options: { methods, categories, expense_classes: expenseClasses } });
  }

  return { read, write, vouchers, clientSummary, report: (from, to, clock, retentionMs) => readFinanceReport(database, from, to, clock, retentionMs) };
}

module.exports = { createFinance, migrateFinance };
