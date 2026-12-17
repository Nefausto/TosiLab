'use strict';

/** Instala el esquema aislado sin reemplazar la transacción del llamador. */
function installPacks(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS packs (
      id TEXT PRIMARY KEY NOT NULL,
      client_id TEXT NOT NULL,
      service_id TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK(quantity BETWEEN 2 AND 8),
      total_cents INTEGER NOT NULL CHECK(total_cents >= 0)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS pack_visits (
      appointment_id TEXT PRIMARY KEY NOT NULL,
      pack_id TEXT NOT NULL REFERENCES packs(id),
      slot INTEGER NOT NULL CHECK(slot > 0),
      status TEXT NOT NULL CHECK(status IN ('scheduled', 'completed', 'absent', 'cancelled_returned', 'cancelled_consumed'))
    ) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS pack_occupied_slot ON pack_visits(pack_id, slot)
      WHERE status != 'cancelled_returned';
  `);
}

/** Valida un identificador no vacío. */
function validId(id) {
  return typeof id === 'string' && id.trim().length > 0;
}

/** Crea un pack o acepta un reintento idéntico. */
function createPack(db, { id, clientId, serviceId, quantity, totalCents }) {
  if (![id, clientId, serviceId].every(validId) || !Number.isSafeInteger(quantity) || quantity < 2 || quantity > 8 ||
      !Number.isSafeInteger(totalCents) || totalCents < 0) throw new Error('Invalid pack');
  const inserted = db.prepare(`INSERT INTO packs (id, client_id, service_id, quantity, total_cents)
    VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING RETURNING id`).get(id, clientId, serviceId, quantity, totalCents);
  if (inserted) return;
  const existing = db.prepare('SELECT client_id, service_id, quantity, total_cents FROM packs WHERE id = ?').get(id);
  if (existing.client_id !== clientId || existing.service_id !== serviceId ||
      existing.quantity !== quantity || existing.total_cents !== totalCents) throw new Error('Pack conflict');
}

/** Asigna un turno a un cupo libre o devuelve el estado del intento anterior. */
function scheduleVisit(db, { packId, slot, appointmentId }) {
  if (!validId(packId) || !validId(appointmentId) || !Number.isSafeInteger(slot) || slot < 1) throw new Error('Invalid visit');
  const existing = db.prepare('SELECT * FROM pack_visits WHERE appointment_id = ?').get(appointmentId);
  if (existing) {
    if (existing.pack_id === packId && existing.slot === slot) return existing.status;
    throw new Error('Appointment conflict');
  }
  const pack = db.prepare('SELECT quantity FROM packs WHERE id = ?').get(packId);
  if (!pack || slot > pack.quantity) throw new Error('Invalid pack or slot');
  if (db.prepare("SELECT 1 FROM pack_visits WHERE pack_id = ? AND slot = ? AND status != 'cancelled_returned'").get(packId, slot)) throw new Error('Slot occupied');
  db.prepare("INSERT INTO pack_visits (appointment_id, pack_id, slot, status) VALUES (?, ?, ?, 'scheduled')").run(appointmentId, packId, slot);
  return 'scheduled';
}

/** Finaliza una visita identificada por turno con un resultado explícito. */
function finishVisit(db, { appointmentId, outcome }) {
  const allowed = ['completed', 'absent', 'cancelled_returned', 'cancelled_consumed'];
  if (!validId(appointmentId) || !allowed.includes(outcome)) throw new Error('Invalid outcome');
  const updated = db.prepare(`UPDATE pack_visits SET status = ?
    WHERE appointment_id = ? AND status = 'scheduled' RETURNING status`).get(outcome, appointmentId);
  if (updated) return;
  const visit = db.prepare('SELECT status FROM pack_visits WHERE appointment_id = ?').get(appointmentId);
  if (!visit) throw new Error('Visit not found');
  if (visit.status !== outcome) throw new Error('Visit conflict');
}

/** Cuenta cupos libres, programados y consumidos de un pack. */
function packBalance(db, packId) {
  const pack = db.prepare('SELECT quantity FROM packs WHERE id = ?').get(packId);
  if (!pack) throw new Error('Pack not found');
  const rows = db.prepare("SELECT status, COUNT(*) AS count FROM pack_visits WHERE pack_id = ? AND status != 'cancelled_returned' GROUP BY status").all(packId);
  let scheduled = 0;
  let consumed = 0;
  for (const row of rows) {
    if (row.status === 'scheduled') scheduled += row.count;
    else consumed += row.count;
  }
  return { free: pack.quantity - scheduled - consumed, scheduled, consumed };
}

module.exports = { installPacks, createPack, scheduleVisit, finishVisit, packBalance };
