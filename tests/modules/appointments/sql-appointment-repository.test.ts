import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NodeSqliteDriver } from '../../../src/db/drivers/node-sqlite';
import { SqlAppointmentRepository } from '../../../src/modules/appointments/appointment.sql-repository';

const now = new Date('2026-12-07T13:00:00Z');
const day = '2026-12-07';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('repositorio SQL', () => {
  let db: DatabaseSync, repo: SqlAppointmentRepository;
  beforeEach(async () => { db = new DatabaseSync(':memory:'); repo = new SqlAppointmentRepository(new NodeSqliteDriver(db)); await repo.init(); });
  afterEach(() => db.close());
  it('impide duplicados y ordena filas', async () => {
    const id = await repo.hold({ day, time: '12:00', expires: +now + 1800000 }, now);
    expect(id).toMatch(uuid);
    expect(await repo.block({ day, time: '12:00' }, now)).toBeNull();
    const blocked = await repo.block({ day, time: '11:00' }, now);
    expect(blocked).toMatch(uuid);
    expect((await repo.listDay(day, now)).map(row => row.time)).toEqual(['11:00', '12:00']);
    expect(await repo.confirm(day, blocked!, now)).toBe(false);
    expect(await repo.confirm(day, id!, now)).toBe(true);
    expect(await repo.release(day, blocked!, now)).toBe(true);
    expect(await repo.release(day, id!, now)).toBe(true);
    expect(await repo.release(day, id!, now)).toBe(false);
  });
  it('purga al límite antes de cada operación', async () => {
    for (const operation of ['list', 'hold', 'block', 'confirm', 'release'] as const) {
      const id = await repo.hold({ day, time: '11:00', expires: +now + 1 }, now);
      const later = new Date(+now + 1);
      expect(db.prepare('SELECT * FROM appointments').all()).toHaveLength(1);
      if (operation === 'list') await repo.listDay(day, later);
      if (operation === 'hold') await repo.hold({ day, time: '12:00', expires: +later + 1 }, later);
      if (operation === 'block') await repo.block({ day, time: '12:00' }, later);
      if (operation === 'confirm') expect(await repo.confirm(day, id!, later)).toBe(false);
      if (operation === 'release') expect(await repo.release(day, id!, later)).toBe(false);
      expect(db.prepare('SELECT * FROM appointments WHERE id = ?').get(id!)).toBeUndefined();
      db.exec('DELETE FROM appointments');
    }
  });
});
