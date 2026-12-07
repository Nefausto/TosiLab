import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAgenda } from '../agenda.js';
import { availability, block, confirm, hold, release } from '../src/modules/appointments/appointment.service';
import { inPublicWindow } from '../src/modules/appointments/appointment.rules';
import { schedule } from '../src/modules/appointments/appointment.schedule';
import { NodeSqliteDriver } from '../src/db/drivers/node-sqlite';
import { SqlAppointmentRepository } from '../src/modules/appointments/appointment.sql-repository';
import { request } from './helpers/fake-http';

const day = '2026-12-07';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Context = { handler: Function; repo: SqlAppointmentRepository; legacyDb: DatabaseSync; db: DatabaseSync };

/** Compara un resultado de creación sin exigir UUID idénticos. */
function compareCreated(old: { status: number; body: { id: string; holdMinutes: number } }, current: Awaited<ReturnType<typeof hold>>) {
  expect(old.status).toBe(201); expect(old.body.id).toMatch(uuid);
  expect(current.ok).toBe(true);
  if (!current.ok) throw new Error('Se esperaba una creación exitosa');
  expect(current.id).toMatch(uuid); expect(old.body).toEqual({ id: old.body.id, holdMinutes: current.holdMinutes });
}
/** Envía una operación JSON al legado. */
const post = (handler: Function, path: string, data: object) => request(handler, `/api/agenda/${path}`, 'POST', JSON.stringify(data), 'Bearer k');
/** Consulta la agenda pública o administrativa del legado. */
const get = (handler: Function, date = day, admin = false) => request(handler, `/api/agenda/${admin ? 'admin' : 'availability'}?day=${date}`, 'GET', '', 'Bearer k');
/** Crea una reserva equivalente en ambos repositorios. */
async function createPair({ handler, repo }: Context, time = '11:00', blocked = false) {
  const old = await post(handler, blocked ? 'admin' : 'hold', { day, time, ...(blocked ? { action: 'block' } : {}) });
  const current = await (blocked ? block(repo, day, time, new Date()) : hold(repo, day, time, new Date()));
  compareCreated(old, current);
  if (!current.ok) throw new Error('Se esperaba una creación exitosa');
  return { old: old.body.id as string, current: current.id };
}

const scenarios: { name: string; run: (ctx: Context) => Promise<void> }[] = [
  ...[
    ['lunes', day], ['martes', '2026-12-08'], ['sábado', '2026-12-12'], ['domingo', '2026-12-13'], ['pasado', '2026-12-04'],
  ].map(([name, date]) => ({ name: `disponibilidad ${name}`, run: async ({ handler, repo }: Context) => {
    const old = await get(handler, date); const current = await availability(repo, date, new Date());
    expect(old.status).toBe(200); expect(old.body).toEqual({ available: current.available });
  } })),
  ...[['+30', '2027-01-06'], ['+31', '2027-01-07']].map(([name, date]) => ({ name: `ventana pública ${name}`, run: async ({ handler }: Context) => {
    const old = await get(handler, date); const allowed = inPublicWindow(date, new Date());
    expect(old.status).toBe(allowed ? 200 : 400);
    expect(old.body).toEqual(allowed ? { available: schedule(date, new Date()) } : { error: 'day' });
  } })),
  { name: 'ventana admin +31', run: async ({ handler, repo }) => {
    const date = '2027-01-07', old = await get(handler, date, true);
    expect(old.status).toBe(200); expect(old.body).toEqual(await availability(repo, date, new Date()));
  } },
  { name: 'hold', run: async ctx => { await createPair(ctx); } },
  { name: 'conflicto', run: async ctx => {
    await createPair(ctx); const old = await post(ctx.handler, 'hold', { day, time: '11:00' });
    expect(old).toMatchObject({ status: 409, body: { error: 'unavailable' } }); expect(await hold(ctx.repo, day, '11:00', new Date())).toEqual({ ok: false, error: 'unavailable' });
  } },
  ...(['hold', 'block'] as const).flatMap(operation => [
    [day, '09:30'], [day, '08:00'], [day, '15:00'], [day, 'invalid'], [day, '10:00'], ['2026-12-13', '11:00'], ['2026-12-04', '11:00'],
  ].map(([date, time]) => ({ name: `${operation} slot inválido ${date} ${time}`, run: async ({ handler, repo }: Context) => {
    const old = await post(handler, operation === 'hold' ? 'hold' : 'admin', { day: date, time, ...(operation === 'block' ? { action: 'block' } : {}) });
    const current = await (operation === 'hold' ? hold : block)(repo, date, time, new Date());
    expect(old).toMatchObject({ status: 400, body: { error: 'slot' } }); expect(current).toEqual({ ok: false, error: old.body.error });
  } }))),
  { name: 'conflicto block', run: async ctx => {
    await createPair(ctx); const old = await post(ctx.handler, 'admin', { day, time: '11:00', action: 'block' });
    expect(old).toMatchObject({ status: 409, body: { error: 'unavailable' } }); expect(await block(ctx.repo, day, '11:00', new Date())).toEqual({ ok: false, error: old.body.error });
  } },
  { name: 'expiración exacta', run: async ctx => {
    await createPair(ctx); vi.advanceTimersByTime(1800000);
    expect(ctx.legacyDb.prepare('SELECT * FROM appointments').all()).toHaveLength(1); expect(ctx.db.prepare('SELECT * FROM appointments').all()).toHaveLength(1);
    await createPair(ctx);
  } },
  { name: 'block y disponibilidad', run: async ctx => {
    await createPair(ctx, '13:00', true); const old = await get(ctx.handler);
    expect(old.status).toBe(200); expect(old.body).toEqual({ available: (await availability(ctx.repo, day, new Date())).available });
  } },
  ...['pending', 'blocked', 'missing'].map(status => ({ name: `confirm ${status}`, run: async (ctx: Context) => {
    const ids = status === 'missing' ? { old: 'missing', current: 'missing' } : await createPair(ctx, '11:00', status === 'blocked');
    const old = await post(ctx.handler, 'admin', { day, action: 'confirm', id: ids.old });
    const ok = await confirm(ctx.repo, day, ids.current, new Date());
    expect(old.status).toBe(ok ? 200 : 409); expect(old.body).toEqual({ ok }); expect(ok).toBe(status === 'pending');
  } })),
  { name: 'confirmado no expira', run: async ctx => {
    const ids = await createPair(ctx);
    const oldConfirm = await post(ctx.handler, 'admin', { day, action: 'confirm', id: ids.old });
    const ok = await confirm(ctx.repo, day, ids.current, new Date());
    expect(oldConfirm).toMatchObject({ status: 200, body: { ok } }); expect(ok).toBe(true);
    vi.advanceTimersByTime(31 * 60000);
    const old = await get(ctx.handler, day, true), current = await availability(ctx.repo, day, new Date());
    expect(old.status).toBe(200); expect(old.body.available).toEqual(current.available);
    expect(old.body.rows).toEqual([{ id: ids.old, time: '11:00', status: 'confirmed' }]);
    expect(current.rows).toEqual([{ id: ids.current, time: '11:00', status: 'confirmed' }]);
  } },
  ...['pending', 'confirmed', 'blocked', 'missing'].map(status => ({ name: `release ${status}`, run: async (ctx: Context) => {
    const ids = status === 'missing' ? { old: 'missing', current: 'missing' } : await createPair(ctx, '11:00', status === 'blocked');
    if (status === 'confirmed') { await post(ctx.handler, 'admin', { day, action: 'confirm', id: ids.old }); await confirm(ctx.repo, day, ids.current, new Date()); }
    const old = await post(ctx.handler, 'admin', { day, action: 'release', id: ids.old });
    const ok = await release(ctx.repo, day, ids.current, new Date());
    expect(old.status).toBe(ok ? 200 : 409); expect(old.body).toEqual({ ok }); expect(ok).toBe(status !== 'missing');
  } })),
  { name: 'listado admin ordenado', run: async ctx => {
    const blocked = await createPair(ctx, '13:00', true), pending = await createPair(ctx);
    const old = await get(ctx.handler, day, true), current = await availability(ctx.repo, day, new Date());
    expect(old.status).toBe(200); expect(old.body.available).toEqual(current.available);
    expect(old.body.rows).toEqual([{ id: pending.old, time: '11:00', status: 'pending' }, { id: blocked.old, time: '13:00', status: 'blocked' }]);
    expect(current.rows).toEqual([{ id: pending.current, time: '11:00', status: 'pending' }, { id: blocked.current, time: '13:00', status: 'blocked' }]);
  } },
];

describe.each(scenarios)('equivalencia: $name', ({ run }) => {
  let ctx: Context;
  beforeEach(async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-07T13:00:00Z'));
    const legacyDb = new DatabaseSync(':memory:'), db = new DatabaseSync(':memory:');
    const handler = createAgenda(legacyDb, 'Bearer k'), repo = new SqlAppointmentRepository(new NodeSqliteDriver(db));
    await repo.init(); ctx = { legacyDb, db, handler, repo };
  });
  afterEach(() => { ctx.legacyDb.close(); ctx.db.close(); vi.useRealTimers(); });
  it('conserva el resultado lógico del legado', async () => { await run(ctx); });
});
