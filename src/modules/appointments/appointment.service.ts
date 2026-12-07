import type { AppointmentRepository } from './appointment.repository';
import { holdMinutes } from './appointment.rules';
import { schedule } from './appointment.schedule';

/** Calcula horarios disponibles y filas del día. */
export async function availability(repo: AppointmentRepository, day: string, now: Date) {
  const rows = await repo.listDay(day, now);
  return { available: schedule(day, now).filter(slot => !rows.some(row => row.time === slot)), rows };
}
/** Reserva temporalmente un horario válido e informa conflictos. */
export async function hold(repo: AppointmentRepository, day: string, time: string, now: Date) {
  if (!schedule(day, now).includes(time)) return { ok: false as const, error: 'slot' as const };
  const id = await repo.hold({ day, time, expires: +now + holdMinutes * 60000 }, now);
  return id === null ? { ok: false as const, error: 'unavailable' as const } : { ok: true as const, id, holdMinutes };
}
/** Bloquea un horario válido e informa conflictos. */
export async function block(repo: AppointmentRepository, day: string, time: string, now: Date) {
  if (!schedule(day, now).includes(time)) return { ok: false as const, error: 'slot' as const };
  const id = await repo.block({ day, time }, now);
  return id === null ? { ok: false as const, error: 'unavailable' as const } : { ok: true as const, id, holdMinutes };
}
/** Confirma una reserva pendiente. */
export async function confirm(repo: AppointmentRepository, day: string, id: string, now: Date) { return await repo.confirm(day, id, now); }
/** Libera un turno. */
export async function release(repo: AppointmentRepository, day: string, id: string, now: Date) { return await repo.release(day, id, now); }
