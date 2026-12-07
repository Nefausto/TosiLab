import { clock } from './appointment.rules';
/** Calcula horarios futuros en Buenos Aires. */
export function schedule(day: string, now: Date): string[] {
  const weekday = new Date(day + 'T00:00:00Z').getUTCDay();
  const [today, time] = clock.format(now).split(' ');
  if (!weekday || day < today) return [];
  const last = weekday === 6 ? 16 : 14;
  return Array.from({ length: last - 8 }, (_, index) => String(index + 9).padStart(2, '0') + ':00').filter(slot => day > today || slot > time);
}
