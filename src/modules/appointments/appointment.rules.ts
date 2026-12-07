export const holdMinutes = 30;
export const publicWindowDays = 30;
export const clock = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'short', timeStyle: 'short' });
/** Valida una fecha de calendario. */
export function validDay(day: unknown): day is string {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === day;
}
/** Comprueba el límite público de fechas. */
export function inPublicWindow(day: string, now: Date): boolean {
  return day <= clock.format(new Date(+now + publicWindowDays * 86400000)).split(' ')[0];
}
