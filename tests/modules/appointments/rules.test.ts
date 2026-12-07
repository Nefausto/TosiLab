import { describe, expect, it } from 'vitest';
import { inPublicWindow, validDay } from '../../../src/modules/appointments/appointment.rules';
import { schedule } from '../../../src/modules/appointments/appointment.schedule';

describe('core rules', () => {
  const now = new Date('2026-12-07T13:00:00Z');
  it('validates calendar days and public window', () => {
    expect(validDay('2026-02-30')).toBe(false);
    expect(validDay('2026-12-07')).toBe(true);
    expect(validDay(null)).toBe(false);
    expect(inPublicWindow('2027-01-06', now)).toBe(true);
    expect(inPublicWindow('2027-01-07', now)).toBe(false);
  });
  it('uses Buenos Aires time and strict future slots', () => {
    expect(schedule('2026-12-07', now)).toEqual(['11:00','12:00','13:00','14:00']);
    expect(schedule('2026-12-08', now)).toHaveLength(6);
    expect(schedule('2026-12-12', now)).toHaveLength(8);
    expect(schedule('2026-12-13', now)).toEqual([]);
    expect(schedule('2026-12-04', now)).toEqual([]);
  });
});
