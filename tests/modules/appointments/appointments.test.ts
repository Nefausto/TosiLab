import { describe, expect, it, vi } from 'vitest';
import { block, hold } from '../../../src/modules/appointments/appointment.service';
import type { AppointmentRepository } from '../../../src/modules/appointments/appointment.repository';

const now = new Date('2026-12-07T13:00:00Z');
const day = '2026-12-07';

describe.each([{ name: 'hold', run: hold }, { name: 'block', run: block }])('$name', ({ name, run }) => {
  /** Crea un repositorio simulado para observar todas sus operaciones. */
  function repository(id: string | null) {
    return {
      init: vi.fn(), purgeExpired: vi.fn(), listDay: vi.fn(),
      hold: vi.fn().mockResolvedValue(id), block: vi.fn().mockResolvedValue(id),
      confirm: vi.fn(), release: vi.fn(),
    } satisfies AppointmentRepository;
  }

  it('acepta un horario válido', async () => {
    const repo = repository('id');
    expect(await run(repo, day, '11:00', now)).toEqual({ ok: true, id: 'id', holdMinutes: 30 });
    expect(repo[name as 'hold' | 'block']).toHaveBeenCalledOnce();
    if (name === 'hold') expect(repo.hold).toHaveBeenCalledWith({ day, time: '11:00', expires: +now + 1800000 }, now);
    else expect(repo.block).toHaveBeenCalledWith({ day, time: '11:00' }, now);
  });

  it.each([
    ['domingo', '2026-12-13', '11:00'], ['día pasado', '2026-12-04', '11:00'],
    ['hora transcurrida', day, '10:00'], ['media hora', day, '09:30'],
    ['antes de abrir', day, '08:00'], ['después de cerrar', day, '15:00'],
    ['formato inválido', day, 'invalid'],
  ])('rechaza %s sin consultar el repositorio', async (_reason, date, time) => {
    const repo = repository(null);
    expect(await run(repo, date, time, now)).toEqual({ ok: false, error: 'slot' });
    for (const method of Object.values(repo)) expect(method).not.toHaveBeenCalled();
  });

  it('distingue un horario válido ocupado', async () => {
    const repo = repository(null);
    expect(await run(repo, day, '11:00', now)).toEqual({ ok: false, error: 'unavailable' });
    expect(repo[name as 'hold' | 'block']).toHaveBeenCalledOnce();
  });
});
