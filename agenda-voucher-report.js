function readVoucherReport(database, from, to, today) {
  const asOf = to < today ? to : today;
  const [vouchers] = database.prepare(`WITH ledger AS (
    SELECT voucher_id, day, kind, amount_minor,
      SUM(CASE kind WHEN 'voucher_sale' THEN amount_minor ELSE -amount_minor END)
        OVER (PARTITION BY voucher_id ORDER BY day, rowid ROWS UNBOUNDED PRECEDING) AS paid_to_day
    FROM agenda_finance_movements WHERE voucher_id IS NOT NULL AND kind IN ('voucher_sale','voucher_refund') AND day <= ?
  ), paid AS (
    SELECT l.voucher_id, SUM(CASE l.kind WHEN 'voucher_sale' THEN l.amount_minor ELSE -l.amount_minor END) AS paid_minor,
      MIN(CASE WHEN l.paid_to_day >= v.face_minor THEN l.day END) AS first_paid,
      SUM(CASE WHEN l.day >= ? AND l.kind = 'voucher_sale' THEN l.amount_minor ELSE 0 END) AS collected_minor,
      SUM(CASE WHEN l.day >= ? AND l.kind = 'voucher_refund' THEN l.amount_minor ELSE 0 END) AS refunded_minor
    FROM ledger l JOIN agenda_vouchers v ON v.id = l.voucher_id GROUP BY l.voucher_id
  ), usage AS (
    SELECT e.voucher_id,
      SUM(CASE WHEN kind = 'redeem' THEN spent_minor WHEN kind = 'reverse' THEN -spent_minor ELSE 0 END) AS spent_minor,
      MAX(CASE WHEN kind = 'cancel' THEN 1 ELSE 0 END) AS cancelled,
      MAX(CASE WHEN kind = 'redeem' AND day >= ?
        AND NOT EXISTS (SELECT 1 FROM agenda_voucher_events r WHERE r.reverses_id = e.id AND r.day <= ?) THEN 1 ELSE 0 END) AS used_period
    FROM agenda_voucher_events e WHERE e.day <= ? GROUP BY e.voucher_id
  ), snapshots AS (
    SELECT v.face_minor, COALESCE(p.paid_minor, 0) AS paid_minor, p.first_paid,
      COALESCE(p.collected_minor, 0) AS collected_minor, COALESCE(p.refunded_minor, 0) AS refunded_minor,
      v.face_minor - COALESCE(u.spent_minor, 0) AS available_minor, COALESCE(u.cancelled, 0) AS cancelled,
      COALESCE(u.used_period, 0) AS used_period, v.expires_on IS NOT NULL AND v.expires_on < ? AS expired
    FROM agenda_vouchers v LEFT JOIN paid p ON p.voucher_id = v.id
      LEFT JOIN usage u ON u.voucher_id = v.id WHERE v.issued_on <= ?
  ) SELECT
    COUNT(CASE WHEN first_paid >= ? THEN 1 END) AS sold,
    COUNT(CASE WHEN used_period = 1 THEN 1 END) AS used,
    COUNT(CASE WHEN cancelled = 0 AND expired = 0 AND paid_minor < face_minor THEN 1 END) AS pending_payment,
    COUNT(CASE WHEN cancelled = 0 AND expired = 1 AND available_minor > 0 THEN 1 END) AS expired,
    COUNT(CASE WHEN cancelled = 0 AND expired = 0 AND paid_minor = face_minor AND available_minor > 0 THEN 1 END) AS available,
    COALESCE(SUM(CASE WHEN cancelled = 0 AND expired = 0 AND paid_minor = face_minor THEN available_minor END),0) AS available_minor,
    COALESCE(SUM(CASE WHEN cancelled = 0 AND expired = 0 AND paid_minor < face_minor THEN face_minor - paid_minor END),0) AS due_minor,
    COALESCE(SUM(collected_minor),0) AS collected_minor, COALESCE(SUM(refunded_minor),0) AS refunded_minor
  FROM snapshots`).all(asOf, from, from, from, asOf, asOf, asOf, asOf, from);
  const [deposits] = database.prepare(`WITH effects AS (
    SELECT kind, amount_minor FROM agenda_finance_movements WHERE kind = 'deposit' AND day BETWEEN ? AND ?
    UNION ALL SELECT r.kind, r.amount_minor FROM agenda_finance_movements r JOIN agenda_finance_movements p ON p.id = r.parent_id
      WHERE r.kind = 'refund' AND p.kind = 'deposit' AND r.day BETWEEN ? AND ?
  ) SELECT COUNT(CASE WHEN kind = 'deposit' THEN 1 END) AS entries,
    COALESCE(SUM(CASE WHEN kind = 'deposit' THEN amount_minor END),0) AS received_minor,
    COALESCE(SUM(CASE WHEN kind = 'refund' THEN amount_minor END),0) AS refunded_minor
  FROM effects`).all(from, asOf, from, asOf);
  const [outstanding] = database.prepare(`WITH accounts AS (
    SELECT a.booking_id, a.amount_minor,
      COALESCE((SELECT status FROM appointment_history WHERE id = a.booking_id),
               (SELECT status FROM appointments WHERE id = a.booking_id)) AS status
    FROM agenda_finance_accounts a
    WHERE EXISTS (SELECT 1 FROM agenda_finance_movements d WHERE d.booking_id = a.booking_id AND d.kind = 'deposit' AND d.day <= ?)
  ), balances AS (
    SELECT a.booking_id, a.status,
      a.amount_minor + COALESCE(SUM(CASE
        WHEN m.kind IN ('payment','partial_payment','deposit','balance_payment','discount','voucher_adjustment','voucher_redeem') THEN -m.amount_minor
        WHEN m.kind IN ('refund','voucher_reverse','voucher_adjustment_reverse') THEN m.amount_minor END),0) AS balance,
      COALESCE(SUM(CASE WHEN m.kind = 'deposit' THEN m.amount_minor WHEN m.kind = 'refund'
        AND EXISTS (SELECT 1 FROM agenda_finance_movements parent WHERE parent.id = m.parent_id AND parent.kind = 'deposit')
        THEN -m.amount_minor END),0) AS deposit_balance
    FROM accounts a JOIN agenda_finance_movements m ON m.booking_id = a.booking_id AND m.day <= ?
    GROUP BY a.booking_id, a.status
  ) SELECT COUNT(CASE WHEN balance > 0 AND status IN ('pending','confirmed','completed') THEN 1 END) AS open_count,
    COALESCE(SUM(CASE WHEN balance > 0 AND status IN ('pending','confirmed','completed') THEN balance END),0) AS remaining_minor,
    COUNT(CASE WHEN balance > 0 AND (status IS NULL OR status NOT IN ('pending','confirmed','completed')) THEN 1 END) AS review_count
  FROM balances WHERE deposit_balance > 0`).all(asOf, asOf);
  return { from, as_of: asOf, vouchers: { ...vouchers, net_income_minor: vouchers.collected_minor - vouchers.refunded_minor },
    deposits: { ...deposits, ...outstanding, net_received_minor: deposits.received_minor - deposits.refunded_minor } };
}

module.exports = { readVoucherReport };
