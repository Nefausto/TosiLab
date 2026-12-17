const assert = require('node:assert/strict');
const { test } = require('node:test');
const { DatabaseSync } = require('node:sqlite');
const { installPacks, createPack, scheduleVisit, finishVisit, packBalance } = require('./agenda-packs.js');

const pack = { id: 'pack-1', clientId: 'client-1', serviceId: 'service-1', quantity: 4, totalCents: 2_400_000 };

/** Crea una Agenda ficticia para probar los cupos sin conectar el servidor. */
function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE fixture_appointments (id TEXT PRIMARY KEY, time TEXT NOT NULL);
    CREATE TABLE fixture_history (id TEXT PRIMARY KEY, time TEXT NOT NULL, outcome TEXT NOT NULL);
  `);
  return db;
}

/** Simula la transacción que Agenda debe compartir con Packs. */
function transact(db, action) {
  db.exec('BEGIN');
  try {
    const result = action();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

/** Crea un turno ficticio y ocupa su cupo en la misma transacción. */
function book(db, appointmentId, slot, time = '10:00') {
  transact(db, () => {
    db.prepare('INSERT INTO fixture_appointments (id, time) VALUES (?, ?)').run(appointmentId, time);
    scheduleVisit(db, { packId: pack.id, slot, appointmentId });
  });
}

/** Archiva el turno ficticio y finaliza su visita dentro de la transacción del llamador. */
function archive(db, appointmentId, outcome) {
  const appointment = db.prepare('DELETE FROM fixture_appointments WHERE id = ? RETURNING id, time').get(appointmentId);
  db.prepare('INSERT INTO fixture_history (id, time, outcome) VALUES (?, ?, ?)').run(appointment.id, appointment.time, outcome);
  finishVisit(db, { appointmentId, outcome });
}

/** Inicializa un pack de cuatro cupos sobre una base efímera. */
function withPack(t) {
  const db = fixture(t);
  installPacks(db);
  createPack(db, pack);
  return db;
}

test('el esquema solo se instala explícitamente y conserva el importe global al reintentar', t => {
  const db = fixture(t);
  assert.equal(db.prepare("SELECT name FROM sqlite_schema WHERE name = 'packs'").get(), undefined);
  installPacks(db);
  installPacks(db);
  createPack(db, pack);
  createPack(db, { ...pack });
  const stored = db.prepare('SELECT id, client_id, service_id, quantity, total_cents FROM packs').all();
  assert.deepEqual(stored.map(row => ({ ...row })), [{
    id: pack.id, client_id: pack.clientId, service_id: pack.serviceId, quantity: 4, total_cents: 2_400_000
  }]);
  assert.deepEqual(packBalance(db, pack.id), { free: 4, scheduled: 0, consumed: 0 });
  for (const change of [{ clientId: 'otro-cliente' }, { serviceId: 'otro-servicio' }, { quantity: 3 }, { totalCents: 10 }]) {
    assert.throws(() => createPack(db, { ...pack, ...change }), /Pack conflict/);
  }
  for (const change of [{ quantity: 1 }, { quantity: 9 }, { totalCents: -1 }, { totalCents: 2.5 }, { clientId: '' }, { serviceId: ' ' }]) {
    assert.throws(() => createPack(db, { ...pack, id: 'invalid', ...change }), /Invalid pack/);
  }
  assert.deepEqual(db.prepare('SELECT id, client_id, service_id, quantity, total_cents FROM packs').all(), stored);
  for (const quantity of [2, 8]) {
    const id = `pack-${quantity}`;
    createPack(db, { ...pack, id, quantity });
    assert.deepEqual(packBalance(db, id), { free: quantity, scheduled: 0, consumed: 0 });
  }
});

test('reprogramar el mismo turno conserva el cupo y un reintento no crea otra visita', t => {
  const db = withPack(t);
  const visit = { packId: pack.id, slot: 2, appointmentId: 'turno-1' };
  book(db, visit.appointmentId, 2);
  assert.equal(scheduleVisit(db, visit), 'scheduled');
  db.prepare('UPDATE fixture_appointments SET time = ? WHERE id = ?').run('13:00', visit.appointmentId);
  assert.equal(scheduleVisit(db, visit), 'scheduled');
  assert.equal(db.prepare('SELECT time FROM fixture_appointments WHERE id = ?').get(visit.appointmentId).time, '13:00');
  assert.deepEqual(packBalance(db, pack.id), { free: 3, scheduled: 1, consumed: 0 });
  assert.throws(() => scheduleVisit(db, { ...visit, slot: 1 }), /Appointment conflict/);
  assert.throws(() => book(db, 'turno-superpuesto', 2), /Slot occupied/);
  assert.throws(() => book(db, 'turno-fuera-del-pack', 5), /Invalid pack or slot/);
  assert.equal(db.prepare('SELECT count(*) AS n FROM fixture_appointments').get().n, 1);
  assert.equal(db.prepare('SELECT count(*) AS n FROM pack_visits').get().n, 1);
});

test('cancelar con devolución conserva la visita vieja y un reintento no afecta su reemplazo', t => {
  const db = withPack(t);
  book(db, 'turno-viejo', 1);
  transact(db, () => archive(db, 'turno-viejo', 'cancelled_returned'));
  assert.deepEqual(packBalance(db, pack.id), { free: 4, scheduled: 0, consumed: 0 });
  book(db, 'turno-nuevo', 1, '11:00');
  finishVisit(db, { appointmentId: 'turno-viejo', outcome: 'cancelled_returned' });
  assert.equal(scheduleVisit(db, { packId: pack.id, slot: 1, appointmentId: 'turno-viejo' }), 'cancelled_returned');
  assert.throws(() => finishVisit(db, { appointmentId: 'turno-viejo', outcome: 'absent' }), /Visit conflict/);
  assert.deepEqual(packBalance(db, pack.id), { free: 3, scheduled: 1, consumed: 0 });
  assert.equal(db.prepare('SELECT outcome FROM fixture_history WHERE id = ?').get('turno-viejo').outcome, 'cancelled_returned');
  assert.equal(db.prepare('SELECT status FROM pack_visits WHERE appointment_id = ?').get('turno-nuevo').status, 'scheduled');
  assert.equal(db.prepare('SELECT count(*) AS n FROM pack_visits').get().n, 2);
});

test('completar, faltar o cancelar sin devolución consume el cupo', t => {
  const db = withPack(t);
  book(db, 'turno-pendiente', 4);
  assert.throws(() => finishVisit(db, { appointmentId: 'turno-pendiente', outcome: 'cancelled' }), /Invalid outcome/);
  for (const [index, outcome] of ['completed', 'absent', 'cancelled_consumed'].entries()) {
    const slot = index + 1;
    const appointmentId = `turno-${slot}`;
    book(db, appointmentId, slot);
    transact(db, () => archive(db, appointmentId, outcome));
    finishVisit(db, { appointmentId, outcome });
    assert.throws(() => book(db, `reemplazo-${slot}`, slot), /Slot occupied/);
    assert.throws(() => finishVisit(db, { appointmentId, outcome: 'cancelled_returned' }), /Visit conflict/);
    assert.equal(db.prepare('SELECT outcome FROM fixture_history WHERE id = ?').get(appointmentId).outcome, outcome);
  }
  assert.deepEqual(packBalance(db, pack.id), { free: 0, scheduled: 1, consumed: 3 });
});

test('una falla al archivar revierte el historial, el turno y la devolución del cupo', t => {
  const db = withPack(t);
  book(db, 'turno-1', 1);
  assert.throws(() => transact(db, () => {
    archive(db, 'turno-1', 'cancelled_returned');
    assert.equal(db.prepare('SELECT count(*) AS n FROM fixture_appointments').get().n, 0);
    assert.equal(db.prepare('SELECT outcome FROM fixture_history WHERE id = ?').get('turno-1').outcome, 'cancelled_returned');
    assert.deepEqual(packBalance(db, pack.id), { free: 4, scheduled: 0, consumed: 0 });
    throw new Error('fallo ficticio');
  }), /fallo ficticio/);
  assert.equal(db.prepare('SELECT count(*) AS n FROM fixture_history').get().n, 0);
  assert.equal(db.prepare('SELECT time FROM fixture_appointments WHERE id = ?').get('turno-1').time, '10:00');
  assert.equal(db.prepare('SELECT status FROM pack_visits WHERE appointment_id = ?').get('turno-1').status, 'scheduled');
  assert.deepEqual(packBalance(db, pack.id), { free: 3, scheduled: 1, consumed: 0 });
});
