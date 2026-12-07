import type { AppointmentRow } from './appointment.types';
import type { AppointmentRepository } from './appointment.repository';
import type { SqlDriver } from '../../db/sql-driver';

export class SqlAppointmentRepository implements AppointmentRepository {
  /** Recibe el adaptador SQL. */
  constructor(private readonly db: SqlDriver) {}
  /** Crea la tabla de turnos. */
  async init() {
    this.db.exec(`
    CREATE TABLE IF NOT EXISTS appointments (
      id TEXT PRIMARY KEY,
      day TEXT NOT NULL,
      time TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'blocked')),
      expires INTEGER,
      UNIQUE (day, time)
    );
  `);
  }
  /** Elimina reservas pendientes vencidas. */
  async purgeExpired(now: Date) { this.db.run("DELETE FROM appointments WHERE status = 'pending' AND expires <= ?", +now); }
  /** Lista los turnos vigentes del día. */
  async listDay(day: string, now: Date): Promise<AppointmentRow[]> {
    await this.purgeExpired(now);
    return this.db.all<AppointmentRow>('SELECT id, time, status FROM appointments WHERE day = ? ORDER BY time', day);
  }
  /** Inserta una reserva pendiente si el horario está libre. */
  async hold(input: { day: string; time: string; expires: number }, now: Date) {
    await this.purgeExpired(now);
    const id = crypto.randomUUID();
    return this.db.run('INSERT OR IGNORE INTO appointments (id, day, time, status, expires) VALUES (?, ?, ?, ?, ?)', id, input.day, input.time, 'pending', input.expires) ? id : null;
  }
  /** Bloquea un horario libre. */
  async block(input: { day: string; time: string }, now: Date) {
    await this.purgeExpired(now);
    const id = crypto.randomUUID();
    return this.db.run('INSERT OR IGNORE INTO appointments (id, day, time, status, expires) VALUES (?, ?, ?, ?, ?)', id, input.day, input.time, 'blocked', null) ? id : null;
  }
  /** Confirma una reserva pendiente vigente. */
  async confirm(day: string, id: string, now: Date) {
    await this.purgeExpired(now);
    return Boolean(this.db.run("UPDATE appointments SET status = 'confirmed', expires = NULL WHERE day = ? AND id = ? AND status = 'pending'", day, id));
  }
  /** Elimina un turno por identificador. */
  async release(day: string, id: string, now: Date) {
    await this.purgeExpired(now);
    return Boolean(this.db.run('DELETE FROM appointments WHERE day = ? AND id = ?', day, id));
  }
}
