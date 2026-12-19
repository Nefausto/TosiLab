'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { migratePacks } = require('./agenda-packs.js');
const { createAgenda } = require('./agenda.js');

/** Ejecuta la migración con el límite transaccional de SQLite. */
function transaction(db, callback) {
  db.exec('BEGIN IMMEDIATE');
  try {
    callback();
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

/** Crea una base ficticia anterior a Packs. */
function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE schema_migrations (version TEXT PRIMARY KEY, applied_at INTEGER NOT NULL);
    CREATE TABLE appointments (id TEXT PRIMARY KEY);
    INSERT INTO appointments VALUES ('turno-ficticio');`);
  return db;
}

test('migración aislada de Packs es repetible y conserva las filas anteriores', () => {
  const db = fixture();
  try {
    const transact = callback => transaction(db, callback);
    migratePacks(db, transact, 123);
    migratePacks(db, transact, 456);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM schema_migrations WHERE version = 'agenda-packs-v1'").get().n, 1);
    assert.equal(db.prepare('SELECT applied_at FROM schema_migrations WHERE version = ?').get('agenda-packs-v1').applied_at, 123);
    assert.equal(db.prepare('SELECT id FROM appointments').get().id, 'turno-ficticio');
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name IN ('packs', 'pack_visits', 'pack_operations', 'pack_occupied_slot')").get().n, 4);
  } finally { db.close(); }
});

test('Agenda rechaza una base marcada antes de modificarla si no hay opt-in', () => {
  const db = fixture();
  try {
    migratePacks(db, callback => transaction(db, callback), 123);
    assert.throws(() => createAgenda(db, 'test-key'), /Pack databases cannot be opened/);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'booking_catalog'").get().n, 0);
    assert.equal(db.prepare('SELECT id FROM appointments').get().id, 'turno-ficticio');
  } finally { db.close(); }
});

test('un fallo antes de la marca revierte el DDL de Packs y conserva las filas anteriores', () => {
  const db = fixture();
  try {
    db.exec(`CREATE TRIGGER fail_pack_marker BEFORE INSERT ON schema_migrations
      WHEN NEW.version = 'agenda-packs-v1' BEGIN SELECT RAISE(ABORT, 'fallo ficticio'); END`);
    assert.throws(() => migratePacks(db, callback => transaction(db, callback), 123), /fallo ficticio/);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name IN ('packs', 'pack_visits', 'pack_operations', 'pack_occupied_slot')").get().n, 0);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM schema_migrations').get().n, 0);
    assert.equal(db.prepare('SELECT id FROM appointments').get().id, 'turno-ficticio');
  } finally { db.close(); }
});

const key = 'Bearer local-pack-fixture';
const moment = Date.parse('2030-01-06T12:00:00Z');
const day = '2030-01-07';
const service = 'Pack Recuperación';

/** Ejecuta el handler en memoria con SQLite y Calendar ficticios. */
function agendaFixture(t, { enabled = true, adapt = false } = {}) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const sent = [], tasks = [];
  const adapter = { exec: sql => db.exec(sql), prepare(sql) {
    assert.doesNotMatch(sql, /sqlite_master|sqlite_schema/i, 'el arranque no agrega lecturas del catálogo interno');
    const statement = db.prepare(sql);
    return { all: (...values) => statement.all(...values), run: (...values) => statement.run(...values) };
  } };
  const options = { localPacks: enabled, now: () => moment, originHmacConfigured: true, calendar: {
    url: 'https://script.google.com/macros/s/fake-packs/exec', secret: 'fixture-calendar-key', waitUntil: task => tasks.push(task),
    async fetch(target, request) {
      assert.equal(target, 'https://script.google.com/macros/s/fake-packs/exec');
      const payload = JSON.parse(request.body);
      sent.push(payload);
      return Response.json(payload.action === 'delete' ? { ok: true, deleted: true }
        : { ok: true, eventId: payload.eventId ?? `event-${sent.length}@fixture` });
    }
  } };
  const handler = createAgenda(adapt ? adapter : db, key, options);
  db.prepare(`UPDATE booking_catalog SET duration_minutes = 60, booking_mode = 'appointment', price = 90000,
    price_mode = 'fixed' WHERE id = ?`).run(service);
  async function call(path, body, auth = true) {
    const request = { method: body ? 'POST' : 'GET', headers: auth ? { authorization: key } : {},
      async *[Symbol.asyncIterator]() { if (body) yield JSON.stringify(body); } };
    let status, headers, result;
    await handler(request, { writeHead(code, values) { status = code; headers = values; }, end(data) { result = JSON.parse(data); } },
      new URL('http://fixture.test/api/agenda/' + path), 'a'.repeat(64));
    return { status, headers, ...result };
  }
  return { db, call, sent, options, settle: async () => { while (tasks.length) await Promise.all(tasks.splice(0)); } };
}

/** Crea una ficha activa y un pack inicial por la API privada. */
async function draftPack({ call }) {
  const { client } = await call('admin/clients', { action: 'create', first_name: 'Persona', last_name: 'Ficticia', communication_consent: false });
  const draft = { action: 'create', request_id: 'create-pack-000001', client_id: client.id, service_id: service,
    quantity: 4, total_cents: 2_400_000 };
  const result = await call('admin/packs', draft);
  assert.equal(result.status, 201);
  const schedule = (number, time = '10:00', requestId = `reserve-pack-00000${number}`) =>
    ({ action: 'schedule', request_id: requestId, pack_id: result.id, number, day, time });
  return { id: result.id, draft, schedule, clientId: client.id };
}

test('modo normal usa el adaptador all/run, no migra Packs y no expone las rutas', async t => {
  const f = agendaFixture(t, { enabled: false, adapt: true });
  assert.equal((await f.call('admin/packs')).status, 404);
  assert.equal((await f.call('admin/packs', { action: 'create' })).status, 404);
  assert.equal(f.db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name IN ('packs', 'pack_visits', 'pack_operations')").get().n, 0);
  assert.equal(f.db.prepare("SELECT count(*) AS n FROM schema_migrations WHERE version = 'agenda-packs-v1'").get().n, 0);
  assert.equal((await f.call('catalog', undefined, false)).status, 200);
});

test('Agenda migra una fixture sin Packs con opt-in, conserva un turno normal y reinicia una vez marcada', async t => {
  const f = agendaFixture(t, { enabled: false });
  const before = await f.call('admin', { action: 'createBooking', day, time: '09:00', service: 'cuerpo-completo',
    status: 'confirmed', client_name: 'Turno ficticio' });
  assert.equal(before.status, 201);
  const read = f.db.prepare('SELECT * FROM appointments WHERE id = ?');
  await f.settle();
  const old = read.get(before.id);
  f.db.exec(`CREATE TRIGGER fail_pack_marker BEFORE INSERT ON schema_migrations
    WHEN NEW.version = 'agenda-packs-v1' BEGIN SELECT RAISE(ABORT, 'fallo opt-in'); END`);
  const options = { ...f.options, localPacks: true };
  assert.throws(() => createAgenda(f.db, key, options), /fallo opt-in/);
  assert.equal(f.db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'packs'").get(), undefined);
  assert.deepEqual(read.get(before.id), old);
  f.db.exec('DROP TRIGGER fail_pack_marker');
  createAgenda(f.db, key, options);
  createAgenda(f.db, key, options);
  assert.deepEqual(read.get(before.id), old);
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM schema_migrations WHERE version = 'agenda-packs-v1'").get().n, 1);
  assert.throws(() => createAgenda(f.db, key, f.options), /Pack databases cannot be opened/);
  assert.deepEqual(f.db.prepare('PRAGMA foreign_key_check').all(), []);
});

test('crear y programar son privados e idempotentes; mover conserva turno, cupo y evento', async t => {
  const f = agendaFixture(t);
  assert.equal((await f.call('admin/packs?client_id=client-1', undefined, false)).status, 401);
  const pack = await draftPack(f);
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM appointments').get().n, 0);
  assert.equal(f.sent.length, 0);
  const replay = await f.call('admin/packs', { ...pack.draft });
  assert.equal(replay.status, 200);
  assert.equal(replay.id, pack.id);
  assert.equal((await f.call('admin/packs', { ...pack.draft, quantity: 3 })).error, 'request_conflict');
  const draft = pack.schedule(1);
  const first = await f.call('admin/packs', draft);
  assert.equal(first.status, 201);
  await f.settle();
  assert.deepEqual(f.sent.map(event => event.action), ['create']);
  assert.equal((await f.call('admin/packs', pack.schedule(1, '12:00', 'reserve-pack-replacement'))).error, 'pack_slot_occupied');
  assert.equal((await f.call('admin/packs', pack.schedule(2))).error, 'unavailable');
  assert.equal((await f.call('admin/packs', { ...draft, time: '12:00' })).error, 'request_conflict');
  assert.equal((await f.call('admin', { day, id: first.id, action: 'rescheduleBooking', previous_time: '10:00',
    to_day: day, to_time: '12:00' })).status, 200);
  await f.settle();
  const retry = await f.call('admin/packs', draft);
  assert.equal(retry.status, 200);
  assert.equal(retry.id, first.id);
  assert.deepEqual(f.sent.map(event => event.action), ['create', 'update']);
  assert.equal(f.sent[1].eventId, 'event-1@fixture');
  const details = await f.call('admin/packs?id=' + pack.id);
  assert.deepEqual(details.pack.balance, { free: 3, scheduled: 1, consumed: 0 });
  assert.equal(details.pack.slots.find(slot => slot.number === 1).time, '12:00');
  assert.equal(details.headers['Cache-Control'], 'no-store');
  const list = await f.call('admin/packs?client_id=' + pack.clientId);
  assert.equal(list.packs[0].id, pack.id);
  assert.deepEqual(list.packs[0].balance, details.pack.balance);
  const ordinaryDay = await f.call('admin?day=' + day);
  assert.deepEqual(ordinaryDay.rows.find(row => row.id === first.id).pack, { id: pack.id, number: 1 });
  assert.equal(ordinaryDay.rows.find(row => row.id === first.id).service_price_snapshot, null);
  const publiclyVisible = await f.call('availability?day=' + day + '&service=cuerpo-completo', undefined, false);
  assert.equal(publiclyVisible.available.includes('12:00'), false);
  assert.doesNotMatch(JSON.stringify(publiclyVisible), new RegExp(pack.id));
});

test('cancelación exige decisión explícita; faltas y cierres consumen sin cobro y no afectan reemplazos', async t => {
  const f = agendaFixture(t);
  const pack = await draftPack(f);
  const first = await f.call('admin/packs', pack.schedule(1));
  const change = (id, action, extra) => f.call('admin', { id, day, action, ...extra });
  assert.equal((await change(first.id, 'cancel')).error, 'pack_credit_required');
  assert.equal((await change(first.id, 'release')).error, 'pack_credit_required');
  assert.equal((await change(first.id, 'release', { return_credit: true })).status, 200);
  const next = await f.call('admin/packs', pack.schedule(1, '10:00', 'reserve-pack-replacement'));
  assert.equal(next.status, 201);
  await f.settle();
  const previousEvents = f.sent.length;
  assert.equal((await change(first.id, 'cancel', { return_credit: true })).status, 200);
  assert.equal((await change(first.id, 'cancel', { return_credit: false })).status, 409);
  await f.settle();
  assert.equal(f.sent.length, previousEvents);
  assert.equal((await change(next.id, 'no_show')).status, 200);
  const second = await f.call('admin/packs', pack.schedule(2));
  assert.equal((await change(second.id, 'complete')).status, 200);
  const third = await f.call('admin/packs', pack.schedule(3));
  assert.equal((await change(third.id, 'cancel', { return_credit: false })).status, 200);
  const { pack: detail } = await f.call('admin/packs?id=' + pack.id);
  assert.deepEqual(detail.balance, { free: 1, scheduled: 0, consumed: 3 });
  assert.deepEqual(detail.slots.map(slot => slot.status), ['absent', 'completed', 'cancelled_consumed', 'free']);
  assert.equal(f.db.prepare('SELECT status FROM appointment_history WHERE id = ?').get(first.id).status, 'cancelled');
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM agenda_finance_movements').get().n, 0);
  await f.settle();
});

test('fallar al registrar la operación o cerrar una visita revierte Agenda y Packs juntos', async t => {
  const f = agendaFixture(t);
  const pack = await draftPack(f);
  const schedule = pack.schedule(1);
  f.db.exec(`CREATE TRIGGER fail_schedule BEFORE INSERT ON pack_operations
    WHEN NEW.request_id = 'reserve-pack-000001' BEGIN SELECT RAISE(IGNORE); END`);
  await assert.rejects(f.call('admin/packs', schedule), /Pack request was not stored/);
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM appointments').get().n, 0);
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM pack_visits').get().n, 0);
  assert.equal(f.sent.length, 0);
  f.db.exec('DROP TRIGGER fail_schedule');
  const first = await f.call('admin/packs', schedule);
  await f.settle();
  f.db.exec(`CREATE TRIGGER fail_close BEFORE UPDATE ON pack_visits BEGIN SELECT RAISE(ABORT, 'fallo al cerrar'); END`);
  await assert.rejects(f.call('admin', { id: first.id, action: 'cancel', day, return_credit: true }), /fallo al cerrar/);
  assert.equal(f.db.prepare('SELECT status FROM appointments WHERE id = ?').get(first.id).status, 'confirmed');
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM appointment_history').get().n, 0);
  assert.equal(f.db.prepare('SELECT status FROM pack_visits WHERE appointment_id = ?').get(first.id).status, 'scheduled');
  assert.equal(f.sent.length, 1);
});

test('protege ficha, caja y vouchers solo para sesiones vinculadas a Packs', async t => {
  const f = agendaFixture(t);
  const pack = await draftPack(f);
  const first = await f.call('admin/packs', pack.schedule(1));
  assert.equal((await f.call('admin', { action: 'renameBooking', id: first.id, day, client_name: 'Nombre ficticio' })).error, 'pack_session');
  assert.equal((await f.call('admin', { action: 'rescheduleBooking', id: first.id, day, previous_time: '10:00',
    to_day: day, to_time: '11:00', to_service: 'cuerpo-completo' })).error, 'pack_session');
  for (const body of [{ action: 'record', kind: 'charge' }, { action: 'agreement_apply' }]) {
    assert.equal((await f.call('admin/finance', { ...body, booking_id: first.id })).error, 'pack_session');
  }
  assert.equal((await f.call('admin/vouchers', { action: 'redeem', booking_id: first.id })).error, 'pack_session');
  assert.equal((await f.call('admin/clients', { action: 'link', id: first.id, client_id: null,
    expected_client_id: pack.clientId })).error, 'pack_session');
  assert.equal((await f.call('admin/clients', { action: 'merge', id: pack.clientId })).error, 'pack_session');
  const ordinary = await f.call('admin', { action: 'createBooking', day, time: '12:00', service: 'cuerpo-completo',
    status: 'confirmed', client_name: 'Turno normal ficticio' });
  assert.equal(ordinary.status, 201);
  const linked = await f.call('admin/clients', { action: 'link', id: ordinary.id, client_id: pack.clientId, expected_client_id: null });
  assert.equal(linked.status, 200);
  assert.equal((await f.call('admin', { action: 'cancel', day, id: ordinary.id })).status, 200);
  await f.settle();
});
