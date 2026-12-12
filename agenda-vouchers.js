const { createHash, randomBytes, randomUUID } = require("node:crypto");
const { readVoucherReport } = require("./agenda-voucher-report.js");
const version = "vouchers-v11";
const allowedKinds = { amount: "amount", service: "service" };
const reasons = ["honor_issued_terms", "administrative_correction"];
const invalid = { status: 400, body: { error: "voucher_input" } };
const missing = { status: 404, body: { error: "voucher_not_found" } };
const conflict = { status: 409, body: { error: "voucher_conflict" } };
const expired = { status: 409, body: { error: "voucher_expired" } };
const ok = (body, status = 200) => ({ status, body });
const name = value => typeof value === "string" && value.trim() && value.trim().length <= 120 &&
  !/[\p{Cc}\p{Cf}]/u.test(value) ? value.trim() : null;
const designVersion = "voucher-design-v1";
const datesVersion = "voucher-dates-v1";
const datesError = error => ({ status: 409, body: { error } });

function validateDesign(input) {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      !["night", "birthday"].includes(input.template) ||
      Object.keys(input).some(key => !["template", "recipient", "dedication", "contact"].includes(key))) return null;
  const { template, recipient = "", dedication = "", contact = "" } = input;
  if ([recipient, dedication, contact].some(value => typeof value !== "string") ||
      (recipient && !name(recipient)) || (contact && !name(contact)) || dedication.length > 240 ||
      /[\p{Cc}\p{Cf}]/u.test(dedication.replace(/\r?\n/g, ""))) return null;
  return { template, recipient: recipient.trim(), dedication: dedication.trim(), contact: contact.trim() };
}

function migrateVouchers(database, transact, now) {
  transact(() => {
    const applied = key => database.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").all(key).length;
    if (!applied(version)) {
    database.exec(`CREATE TABLE IF NOT EXISTS agenda_vouchers (
      id TEXT PRIMARY KEY NOT NULL, code TEXT NOT NULL UNIQUE, kind TEXT NOT NULL CHECK (kind IN ('amount','service')),
      buyer_name TEXT NOT NULL, beneficiary_name TEXT NOT NULL, buyer_client_id TEXT REFERENCES agenda_clients(id),
      beneficiary_client_id TEXT REFERENCES agenda_clients(id),
      service_id TEXT, service_name TEXT, service_duration_minutes INTEGER,
      face_minor INTEGER NOT NULL CHECK (face_minor > 0 AND face_minor <= 99999999900),
      issued_on TEXT NOT NULL, expires_on TEXT, created_at INTEGER NOT NULL, cancelled_at INTEGER
    )`);
    database.exec(`CREATE TABLE IF NOT EXISTS agenda_voucher_events (
      id TEXT PRIMARY KEY NOT NULL, voucher_id TEXT NOT NULL REFERENCES agenda_vouchers(id),
      kind TEXT NOT NULL CHECK (kind IN ('issue','cancel','payment','refund','redeem','reverse')),
      day TEXT NOT NULL, recorded_at INTEGER NOT NULL, booking_id TEXT, reason TEXT, spent_minor INTEGER,
      credit_minor INTEGER, adjustment_minor INTEGER, reverses_id TEXT UNIQUE REFERENCES agenda_voucher_events(id),
      request_hash TEXT NOT NULL
    )`);
    database.exec("CREATE INDEX IF NOT EXISTS voucher_events_by_voucher ON agenda_voucher_events(voucher_id, recorded_at, id)");
    database.exec("CREATE INDEX IF NOT EXISTS vouchers_by_issued ON agenda_vouchers(issued_on, id)");
    database.exec("CREATE INDEX IF NOT EXISTS voucher_events_by_booking ON agenda_voucher_events(booking_id) WHERE booking_id IS NOT NULL");
    database.exec("CREATE INDEX IF NOT EXISTS finance_movements_by_voucher ON agenda_finance_movements(voucher_id) WHERE voucher_id IS NOT NULL");
    database.prepare("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)").run(version, now);
    }
    if (!applied(designVersion)) {
      database.exec(`CREATE TABLE IF NOT EXISTS agenda_voucher_designs (
        voucher_id TEXT PRIMARY KEY NOT NULL REFERENCES agenda_vouchers(id),
        revision INTEGER NOT NULL, data TEXT NOT NULL, operation_id TEXT NOT NULL
      )`);
      database.prepare("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)").run(designVersion, now);
    }
    if (!applied(datesVersion)) {
      database.exec(`CREATE TABLE IF NOT EXISTS agenda_voucher_date_changes (
        id TEXT PRIMARY KEY NOT NULL, voucher_id TEXT NOT NULL REFERENCES agenda_vouchers(id),
        revision INTEGER NOT NULL, recorded_at INTEGER NOT NULL,
        previous_issued_on TEXT NOT NULL, previous_expires_on TEXT, issued_on TEXT NOT NULL, expires_on TEXT,
        UNIQUE(voucher_id, revision)
      )`);
      database.prepare("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)").run(datesVersion, now);
    }
  });
}

function createVouchers(database, transact, ledger) {
  const fields = {
    issue: ["kind", "buyer_name", "beneficiary_name", "buyer_client_id", "beneficiary_client_id", "service_id", "face_minor", "expires_on"],
    payment: ["voucher_id", "amount_minor", "method"], refund: ["voucher_id", "amount_minor", "method", "parent_id"],
    redeem: ["voucher_id", "booking_id", "amount_minor", "expired_reason"],
    reverse: ["voucher_id", "parent_id", "reason"], cancel: ["voucher_id", "reason"]
  };
  const row = database.prepare("SELECT * FROM agenda_vouchers WHERE id = ?");
  const readDesign = database.prepare("SELECT revision, data, operation_id FROM agenda_voucher_designs WHERE voucher_id = ?");
  const saveDesign = database.prepare(`INSERT INTO agenda_voucher_designs (voucher_id, revision, data, operation_id) VALUES (?, ?, ?, ?)
    ON CONFLICT(voucher_id) DO UPDATE SET revision=excluded.revision, data=excluded.data, operation_id=excluded.operation_id`);
  const readDateChanges = database.prepare(`SELECT revision, recorded_at, previous_issued_on, previous_expires_on, issued_on, expires_on
    FROM agenda_voucher_date_changes WHERE voucher_id = ? ORDER BY revision DESC`);
  const dateRevision = database.prepare("SELECT COALESCE(MAX(revision),0) AS revision FROM agenda_voucher_date_changes WHERE voucher_id = ?");
  const dateOperation = database.prepare("SELECT voucher_id, revision, issued_on, expires_on FROM agenda_voucher_date_changes WHERE id = ?");
  const recordDateChange = database.prepare(`INSERT INTO agenda_voucher_date_changes
    (id, voucher_id, revision, recorded_at, previous_issued_on, previous_expires_on, issued_on, expires_on) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  const setDates = database.prepare("UPDATE agenda_vouchers SET issued_on = ?, expires_on = ? WHERE id = ?");
  const operationBeforeIssue = database.prepare(`SELECT 1 FROM agenda_voucher_events WHERE voucher_id = ? AND kind <> 'issue' AND day < ? LIMIT 1`);
  const redemptionAfterExpiry = database.prepare(`SELECT 1 FROM agenda_voucher_events r WHERE r.voucher_id = ? AND r.kind = 'redeem' AND r.day > ?
    AND NOT EXISTS (SELECT 1 FROM agenda_voucher_events x WHERE x.reverses_id = r.id) LIMIT 1`);
  const privateEventFields = `e.id, e.kind, e.day, e.recorded_at, e.booking_id, e.reason, e.spent_minor, e.credit_minor, e.adjustment_minor, e.reverses_id,
    m.amount_minor, m.method, m.parent_id`;
  const history = database.prepare(`SELECT ${privateEventFields} FROM agenda_voucher_events e
    LEFT JOIN agenda_finance_movements m ON m.id = e.id WHERE e.voucher_id = ? ORDER BY e.recorded_at DESC, e.id DESC`);
  const event = database.prepare(`INSERT INTO agenda_voucher_events(id, voucher_id, kind, day, recorded_at, booking_id,
    reason, spent_minor, credit_minor, adjustment_minor, reverses_id, request_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const currentEvent = database.prepare("SELECT voucher_id, request_hash FROM agenda_voucher_events WHERE id = ?");
  const totalsFor = database.prepare(`SELECT
    COALESCE(SUM(CASE WHEN kind = 'voucher_sale' THEN amount_minor WHEN kind = 'voucher_refund' THEN -amount_minor END),0) AS paid_minor,
    COALESCE(SUM(CASE WHEN kind = 'voucher_refund' THEN amount_minor END),0) AS refunded_minor,
    MIN(CASE WHEN kind = 'voucher_sale' THEN day END) AS first_payment_on
    FROM agenda_finance_movements WHERE voucher_id = ?`);
  const spentFor = database.prepare(`SELECT COALESCE(SUM(CASE WHEN kind = 'redeem' THEN spent_minor WHEN kind = 'reverse' THEN -spent_minor END),0)
    AS spent_minor FROM agenda_voucher_events WHERE voucher_id = ?`);
  const client = database.prepare("SELECT 1 FROM agenda_clients WHERE id = ? AND archived_at IS NULL");
  const canonical = database.prepare(`WITH RECURSIVE aliases(id, merged_into) AS (
    SELECT id, merged_into FROM agenda_clients WHERE id = ?
    UNION SELECT c.id, c.merged_into FROM agenda_clients c JOIN aliases a ON c.id = a.merged_into
  ) SELECT id FROM aliases WHERE merged_into IS NULL LIMIT 1`);
  const service = database.prepare(`SELECT id, name, price AS service_price_snapshot, price_mode AS service_price_mode_snapshot, duration_minutes
    FROM booking_catalog WHERE id = ? AND active = 1 AND archived = 0 AND booking_mode = 'appointment'`);
  const remainingAtExpiry = `v.cancelled_at IS NULL AND v.face_minor > COALESCE((
    SELECT SUM(CASE WHEN e.kind = 'reverse' THEN -e.spent_minor ELSE e.spent_minor END) FROM agenda_voucher_events e
    WHERE e.voucher_id = v.id AND e.kind IN ('redeem', 'reverse')
  ), 0)`;
  const expiryCounts = database.prepare(`SELECT v.expires_on AS day, COUNT(*) AS total
    FROM agenda_vouchers v WHERE v.expires_on BETWEEN ? AND ? AND ${remainingAtExpiry}
    GROUP BY v.expires_on`);

  function state(voucher, today, eventRows) {
    const totals = totalsFor.all(voucher.id)[0];
    const spent = spentFor.all(voucher.id)[0].spent_minor;
    const remaining = voucher.face_minor - spent;
    const isExpired = voucher.expires_on != null && voucher.expires_on < today;
    const commercial_status = voucher.cancelled_at !== null ? "cancelled" : remaining === 0 ? "used"
      : isExpired ? "expired" : spent > 0 ? "partially_used" : "issued";
    const payment_status = totals.paid_minor === voucher.face_minor ? "paid" : totals.paid_minor > 0 ? "partial"
      : totals.refunded_minor > 0 ? "refunded" : "pending";
    return { ...voucher, ...totals, spent_minor: spent, remaining_minor: remaining, commercial_status, payment_status,
      ...(eventRows ? { history: history.all(voucher.id) } : {}) };
  }

  function detail(id, today, status) {
    const found = row.all(id)[0];
    if (!found) return missing;
    const design = readDesign.all(id)[0];
    const date_changes = readDateChanges.all(id);
    return ok({ voucher: { ...state(found, today, true), design: design ? JSON.parse(design.data) : null,
      design_revision: design?.revision ?? 0, date_revision: date_changes[0]?.revision ?? 0, date_changes } }, status);
  }

  function updateDates(input, now, today) {
    const { id, voucher_id, revision, issued_on, expires_on } = input;
    if (!ledger.operationId(id) || !ledger.operationId(voucher_id) || !Number.isSafeInteger(revision) || revision < 0 ||
        !ledger.day(issued_on) || issued_on > today || (expires_on !== null && (!ledger.day(expires_on) || expires_on < issued_on)) ||
        Object.keys(input).some(key => !["action", "id", "voucher_id", "revision", "issued_on", "expires_on"].includes(key))) return invalid;
    return transact(() => {
      const prior = dateOperation.all(id)[0];
      if (prior) return prior.voucher_id === voucher_id && prior.revision === revision + 1 && prior.issued_on === issued_on &&
        prior.expires_on === expires_on ? detail(voucher_id, today) : datesError("voucher_dates_stale");
      const voucher = row.all(voucher_id)[0];
      if (!voucher) return missing;
      if (dateRevision.all(voucher_id)[0].revision !== revision) return datesError("voucher_dates_stale");
      if (voucher.issued_on === issued_on && voucher.expires_on === expires_on) return detail(voucher_id, today);
      if (issued_on !== voucher.issued_on && operationBeforeIssue.all(voucher_id, issued_on).length) return datesError("voucher_dates_prior_operation");
      if (expires_on !== null && (voucher.expires_on === null || expires_on < voucher.expires_on) &&
          redemptionAfterExpiry.all(voucher_id, expires_on).length) return datesError("voucher_dates_existing_redemption");
      recordDateChange.run(id, voucher_id, revision + 1, now, voucher.issued_on, voucher.expires_on, issued_on, expires_on);
      setDates.run(issued_on, expires_on, voucher_id);
      return detail(voucher_id, today);
    });
  }

  function updateDesign(input, today) {
    const { id, voucher_id, revision } = input;
    const design = validateDesign(input.design);
    if (!design || !ledger.operationId(id) || !ledger.operationId(voucher_id) || !Number.isSafeInteger(revision) || revision < 0 ||
        Object.keys(input).some(key => !["action", "id", "voucher_id", "revision", "design"].includes(key))) return invalid;
    const data = JSON.stringify(design);
    return transact(() => {
      if (!row.all(voucher_id).length) return missing;
      const prior = readDesign.all(voucher_id)[0];
      if (prior?.operation_id === id) return prior.data === data && prior.revision === revision + 1 ? detail(voucher_id, today) : conflict;
      if ((prior?.revision ?? 0) !== revision) return conflict;
      saveDesign.run(voucher_id, revision + 1, data, id);
      return detail(voucher_id, today);
    });
  }

  function create(input, now, today, hash) {
    const { id, kind, day, service_id, expires_on, buyer_client_id, beneficiary_client_id } = input;
    const buyer = name(input.buyer_name), beneficiary = name(input.beneficiary_name);
    const design = input.design === undefined ? null : validateDesign(input.design);
    if (input.design !== undefined && !design) return invalid;
    if (typeof kind !== "string" || !Object.hasOwn(allowedKinds, kind) || !buyer || !beneficiary ||
        (expires_on != null && (!ledger.day(expires_on) || expires_on < day)) ||
        (kind === "service" ? !ledger.opaqueId(service_id) : service_id != null)) return invalid;
    if ([buyer_client_id, beneficiary_client_id].some(id => id != null && !client.all(id).length)) return missing;
    const item = kind === "service" ? service.all(service_id)[0] : null;
    if (kind === "service" && !item) return missing;
    const minor = input.face_minor ?? ledger.historical(item);
    if (!ledger.amount(minor)) return invalid;
    let code;
    const findCode = database.prepare("SELECT 1 FROM agenda_vouchers WHERE code = ?");
    for (let attempt = 0; attempt < 4; attempt++) {
      code = "TL-" + randomBytes(10).toString("hex").toUpperCase().match(/.{5}/g).join("-");
      if (!findCode.all(code).length) break;
      code = null;
    }
    if (!code) return conflict;
    database.prepare(`INSERT INTO agenda_vouchers(id, code, kind, buyer_name, beneficiary_name, buyer_client_id,
      beneficiary_client_id, service_id, service_name, service_duration_minutes, face_minor, issued_on, expires_on, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, code, kind, buyer, beneficiary, buyer_client_id ?? null,
      beneficiary_client_id ?? null, item?.id ?? null, item?.name ?? null, item?.duration_minutes ?? null, minor, day, expires_on ?? null, now);
    event.run(id, id, "issue", day, now, null, null, null, null, null, null, hash);
    if (design) saveDesign.run(id, 1, JSON.stringify(design), id);
    return detail(id, today, 201);
  }

  function movement(id, day, kind, minor, method, booking, clientId, voucherId, parent, now, hash) {
    ledger.insert.run(id, day, kind, minor, method, booking, clientId, voucherId, null, null, null, parent, null, now, hash);
  }
  function activeRedemption(voucher, booking) {
    return database.prepare(`SELECT 1 FROM agenda_voucher_events r WHERE r.voucher_id = ? AND r.booking_id = ?
      AND r.kind = 'redeem' AND NOT EXISTS (SELECT 1 FROM agenda_voucher_events x WHERE x.reverses_id = r.id)`).all(voucher, booking).length;
  }

  function write(input, now, today) {
    if (!input || typeof input !== "object" || Array.isArray(input)) return invalid;
    if (input.action === "lookup") return typeof input.code === "string" && Object.keys(input).every(key => ["action", "code"].includes(key))
      ? read(new URLSearchParams({ code: input.code }), today) : invalid;
    if (input.action === "design") return updateDesign(input, today);
    if (input.action === "dates") return updateDates(input, now, today);
    const { action, id, voucher_id, amount_minor: amount, method, booking_id, parent_id, reason, expired_reason } = input;
    const day = action === "issue" && (input.day === undefined || input.day === "") ? today : input.day;
    if (typeof action !== "string" || !Object.hasOwn(fields, action) || !ledger.operationId(id) ||
        !ledger.day(day) || day > today || (action !== "issue" && !ledger.operationId(voucher_id))) return invalid;
    const keys = ["action", "id", "day", ...fields[action]];
    if (action === "issue" && input.design !== undefined) keys.push("design");
    if (Object.keys(input).some(key => !keys.includes(key)) || (amount != null && !ledger.amount(amount)) ||
        [booking_id, parent_id, input.buyer_client_id, input.beneficiary_client_id].some(value => value != null && !ledger.opaqueId(value))) return invalid;
    const hash = createHash("sha256").update(JSON.stringify(keys.map(key =>
      action === "issue" && key === "day" && input.day === "" ? null : input[key] ?? null
    ))).digest("hex");
    return transact(() => {
      const prior = currentEvent.all(id)[0];
      if (prior) return prior.request_hash === hash ? detail(prior.voucher_id, today) : conflict;
      if (ledger.original.all(id).length) return conflict;
      if (action === "issue") return create({ ...input, day }, now, today, hash);
      const voucher = row.all(voucher_id)[0];
      if (!voucher) return missing;
      if (day < voucher.issued_on) return invalid;
      const status = state(voucher, today);
      let spent = null, credit = null, adjustment = null, linkedBooking = null, reverses = null, note = null;
      if (action === "payment" || action === "refund") {
        if (!ledger.amount(amount) || !ledger.methods.includes(method)) return invalid;
        if (action === "payment") {
          if (voucher.cancelled_at !== null) return conflict;
          if (voucher.expires_on !== null && voucher.expires_on < today) return expired;
          if (status.paid_minor + amount > voucher.face_minor) return conflict;
          movement(id, day, "voucher_sale", amount, method, null, voucher.buyer_client_id, voucher_id, null, now, hash);
        } else {
          const original = parent_id ? ledger.get.all(parent_id)[0] : null;
          if (!original || original.voucher_id !== voucher_id || original.kind !== "voucher_sale" || day < original.day ||
              status.spent_minor || amount > original.amount_minor - ledger.subTotal.all(parent_id, "voucher_refund")[0].total) return conflict;
          movement(id, day, "voucher_refund", amount, method, null, voucher.buyer_client_id, voucher_id, parent_id, now, hash);
        }
      } else if (action === "cancel") {
        if (!reasons.includes(reason)) return invalid;
        if (voucher.cancelled_at !== null || status.spent_minor) return conflict;
        note = reason;
        database.prepare("UPDATE agenda_vouchers SET cancelled_at = ? WHERE id = ?").run(now, voucher_id);
      } else if (action === "redeem") {
        if (!booking_id || (expired_reason != null && !reasons.includes(expired_reason))) return invalid;
        if (voucher.cancelled_at !== null || status.remaining_minor <= 0 || status.payment_status !== "paid") return conflict;
        if (voucher.expires_on !== null && (voucher.expires_on < today || voucher.expires_on < day) && !expired_reason) return expired;
        const booking = ledger.bookingRow.all(booking_id, booking_id)[0];
        if (!booking) return missing;
        if (!["pending", "confirmed", "completed"].includes(booking.status) || activeRedemption(voucher_id, booking_id)) return conflict;
        if (voucher.beneficiary_client_id) {
          const identity = canonical.all(voucher.beneficiary_client_id)[0]?.id;
          if (!identity || !booking.client_id || canonical.all(booking.client_id)[0]?.id !== identity) return conflict;
        }
        if (voucher.kind === "service" && booking.service_id !== voucher.service_id) return conflict;
        const account = ledger.bookingState(booking_id);
        const agreed = ledger.historical(booking) ?? (voucher.kind === "service" ? voucher.face_minor : null);
        const remaining = account?.remaining_minor ?? agreed;
        if (remaining == null || remaining <= 0) return conflict;
        if (voucher.kind === "service") {
          if (amount != null) return invalid;
          spent = status.remaining_minor;
          credit = Math.min(remaining, spent);
          adjustment = remaining - credit;
        } else {
          if (!ledger.amount(amount) || amount > remaining || amount > status.remaining_minor) return conflict;
          spent = credit = amount;
          adjustment = 0;
        }
        if (!account) ledger.insertAccount(booking_id, booking, agreed, now);
        linkedBooking = booking_id;
        note = expired_reason ?? null;
        movement(id, day, "voucher_redeem", credit, null, booking_id, booking.client_id, voucher_id, null, now, hash);
        if (adjustment) movement(randomUUID(), day, "voucher_adjustment", adjustment, null, booking_id, booking.client_id, voucher_id, id, now, hash);
      } else if (action === "reverse") {
        if (!parent_id || reason !== "administrative_correction") return invalid;
        const previous = database.prepare(`SELECT * FROM agenda_voucher_events WHERE id = ? AND kind = 'redeem'
          AND voucher_id = ? AND NOT EXISTS (SELECT 1 FROM agenda_voucher_events x WHERE x.reverses_id = ?)`).all(parent_id, voucher_id, parent_id)[0];
        if (!previous || day < previous.day || voucher.cancelled_at !== null) return conflict;
        const original = ledger.get.all(parent_id)[0];
        linkedBooking = previous.booking_id;
        spent = previous.spent_minor;
        credit = previous.credit_minor;
        adjustment = previous.adjustment_minor;
        reverses = parent_id;
        note = reason;
        movement(id, day, "voucher_reverse", credit, null, linkedBooking, original.client_id, voucher_id, parent_id, now, hash);
        if (adjustment) movement(randomUUID(), day, "voucher_adjustment_reverse", adjustment, null, linkedBooking, original.client_id, voucher_id, id, now, hash);
      }
      event.run(id, voucher_id, action, day, now, linkedBooking, note, spent, credit, adjustment, reverses, hash);
      return detail(voucher_id, today, 201);
    });
  }

  function read(params, today) {
    if (params.size === 1 && params.get("report") === "1") return ok({ report: readVoucherReport(database, today.slice(0, 7) + "-01", today, today) });
    if ([...params.keys()].some(key => !["id", "code", "after", "client", "booking", "expires"].includes(key) || params.getAll(key).length > 1) ||
        [...params.keys()].filter(key => key !== "after").length > 1 ||
        (params.has("after") && (params.has("id") || params.has("code")))) return invalid;
    const id = params.get("id"), code = params.get("code"), cursor = params.get("after"), clientId = params.get("client"), booking = params.get("booking");
    const expires = params.get("expires");
    if (id !== null) return ledger.operationId(id) ? detail(id, today) : invalid;
    if (code !== null) {
      const normalized = code.trim().toUpperCase();
      if (!/^TL(?:-[A-F0-9]{5}){4}$/.test(normalized)) return invalid;
      const match = database.prepare("SELECT id FROM agenda_vouchers WHERE code = ?").all(normalized)[0];
      return match ? detail(match.id, today) : missing;
    }
    if (clientId !== null && !ledger.operationId(clientId)) return invalid;
    if (booking !== null && !ledger.opaqueId(booking)) return invalid;
    if (expires !== null && !ledger.day(expires)) return invalid;
    if (cursor !== null && !ledger.operationId(cursor)) return invalid;
    const anchor = cursor ? row.all(cursor)[0] : null;
    if (cursor && !anchor) return invalid;
    const root = clientId ? canonical.all(clientId)[0]?.id : null;
    if (clientId && !root) return missing;
    const rows = database.prepare(`WITH RECURSIVE aliases(id) AS (
      SELECT ? WHERE ? IS NOT NULL UNION SELECT c.id FROM agenda_clients c JOIN aliases a ON c.merged_into = a.id
    ) SELECT * FROM agenda_vouchers v
      WHERE (? IS NULL OR buyer_client_id IN (SELECT id FROM aliases) OR beneficiary_client_id IN (SELECT id FROM aliases))
        AND (? IS NULL OR EXISTS (SELECT 1 FROM agenda_voucher_events e WHERE e.booking_id = ? AND e.voucher_id = v.id))
        ${expires !== null ? "AND v.expires_on = ? AND " + remainingAtExpiry : ""}
        AND (? IS NULL OR (issued_on,id) < (?,?)) ORDER BY issued_on DESC,id DESC LIMIT 31`)
      .all(root, root, root, booking, booking, ...(expires !== null ? [expires] : []), anchor?.id ?? null, anchor?.issued_on ?? null, anchor?.id ?? null);
    const next = rows.length > 30 ? (rows.pop(), rows.at(-1).id) : null;
    return ok({ vouchers: rows.map(item => state(item, today, false)), next, methods: ledger.methods, override_reasons: reasons });
  }

  return { read, write, expiryCounts: (start, end) => expiryCounts.all(start, end) };
}

module.exports = { createVouchers, migrateVouchers };
