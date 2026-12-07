import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { NodeSqliteDriver } from '../../../src/db/drivers/node-sqlite';
import { SqlAppointmentRepository } from '../../../src/modules/appointments/appointment.sql-repository';

describe('repositorio SQL con columna adicional', () => {
  it('conserva hold, block y conflictos tras ampliar la tabla', async () => {
    const db = new DatabaseSync(':memory:');
    try {
      const repo = new SqlAppointmentRepository(new NodeSqliteDriver(db));
      await repo.init();
      db.exec('ALTER TABLE appointments ADD COLUMN name TEXT');
      const now = new Date('2026-12-07T13:00:00Z');
      const day = '2026-12-07';
      const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

      // OR IGNORE no silencia el error de un INSERT posicional con cinco valores en seis columnas.
      expect(() => db.prepare('INSERT OR IGNORE INTO appointments VALUES (?, ?, ?, ?, ?)').run('id', day, '10:00', 'pending', +now)).toThrow(/6 columns but 5 values/i);
      expect(await repo.hold({ day, time: '11:00', expires: +now + 1800000 }, now)).toMatch(uuid);
      expect(await repo.block({ day, time: '12:00' }, now)).toMatch(uuid);
      expect(await repo.block({ day, time: '11:00' }, now)).toBeNull();
      expect(await repo.hold({ day, time: '12:00', expires: +now + 1800000 }, now)).toBeNull();
    } finally {
      db.close();
    }
  });
});
