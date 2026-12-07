import type { AppointmentRow } from './appointment.types';
/** Contrato de persistencia de turnos. */
export interface AppointmentRepository {
  init(): Promise<void>;
  purgeExpired(now: Date): Promise<void>;
  listDay(day: string, now: Date): Promise<AppointmentRow[]>;
  hold(input: { day: string; time: string; expires: number }, now: Date): Promise<string | null>;
  block(input: { day: string; time: string }, now: Date): Promise<string | null>;
  confirm(day: string, id: string, now: Date): Promise<boolean>;
  release(day: string, id: string, now: Date): Promise<boolean>;
}
