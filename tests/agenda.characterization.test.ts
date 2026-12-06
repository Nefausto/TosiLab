import { DatabaseSync } from 'node:sqlite';
import { createAgenda } from '../agenda.js';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { request } from './helpers/fake-http';

const day = '2026-12-07', admin = '/api/agenda/admin', availability = '/api/agenda/availability', hold = '/api/agenda/hold';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('agenda legacy', () => {
  let db: DatabaseSync, handler: Function;
  /** Envía un cuerpo JSON a la agenda. */
  const post = (path: string, data: unknown, auth = '') => request(handler, path, 'POST', JSON.stringify(data), auth);
  /** Consulta un día de la agenda. */
  const get = (path: string, d = day, auth = '') => request(handler, `${path}?day=${d}`, 'GET', '', auth);
  /** Ejecuta una acción administrativa autenticada. */
  const action = (data: object) => post(admin, { day, ...data }, 'Bearer k');
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-07T13:00:00Z')); db = new DatabaseSync(':memory:'); handler = createAgenda(db, 'Bearer k'); });
  afterEach(() => { db.close(); vi.useRealTimers(); });

  describe('R1 horarios', () => {
    it.each([
      ['lunes actual excluye las 10:00', day, ['11:00','12:00','13:00','14:00']],
      ['martes ofrece 09:00 a 14:00', '2026-12-08', ['09:00','10:00','11:00','12:00','13:00','14:00']],
      ['sábado ofrece 09:00 a 16:00', '2026-12-12', ['09:00','10:00','11:00','12:00','13:00','14:00','15:00','16:00']],
      ['domingo no ofrece horarios', '2026-12-13', []],
      ['día pasado no ofrece horarios', '2026-12-04', []],
    ])('%s', async (_name, d, slots) => { expect(await get(availability, d as string)).toMatchObject({ status: 200, body: { available: slots } }); });
    it.each(['09:30', '08:00'])('rechaza el horario inválido %s con 400 slot', async time => {
      expect(await post(hold, { day, time })).toMatchObject({ status: 400, body: { error: 'slot' } });
    });
  });
  describe('R2 expiración', () => {
    it('crea un hold con UUID y duración de 30 minutos', async () => {
      expect(await post(hold, { day, time: '11:00' })).toMatchObject({ status: 201, body: { id: expect.stringMatching(uuid), holdMinutes: 30 } });
    });
    it('conserva la fila vencida hasta el próximo request', async () => {
      await post(hold, { day, time: '11:00' }); vi.advanceTimersByTime(1800000);
      expect(db.prepare('SELECT status FROM appointments').all()).toMatchObject([{ status: 'pending' }]);
      await get(availability); expect(db.prepare('SELECT * FROM appointments').all()).toHaveLength(0);
    });
    it('purga a los 30 minutos exactos y permite un nuevo hold', async () => {
      await post(hold, { day, time: '11:00' }); vi.advanceTimersByTime(1800000);
      expect(await post(hold, { day, time: '11:00' })).toMatchObject({ status: 201, body: { id: expect.stringMatching(uuid) } });
    });
  });
  describe('R3 ventana', () => {
    it('permite al público el día +30', async () => { expect((await get(availability, '2027-01-06')).status).toBe(200); });
    it('rechaza al público el día +31 con 400 day', async () => { expect(await get(availability, '2027-01-07')).toMatchObject({ status: 400, body: { error: 'day' } }); });
    it('permite al admin el día +31', async () => { expect((await get(admin, '2027-01-07', 'Bearer k')).status).toBe(200); });
  });
  describe('R4 orden de validación', () => {
    it('devuelve 404 not_found para una ruta desconocida', async () => { expect(await request(handler, '/other')).toMatchObject({ status: 404, body: { error: 'not_found' } }); });
    it('devuelve 401 antes de 405 para admin sin autorización', async () => { expect(await request(handler, admin, 'PUT', '{')).toMatchObject({ status: 401, body: { error: 'unauthorized' } }); });
    it('devuelve 401 antes de 400 para admin sin autorización', async () => { expect(await request(handler, admin, 'POST', '{')).toMatchObject({ status: 401, body: { error: 'unauthorized' } }); });
    it('devuelve 405 antes de validar el cuerpo en admin autenticado', async () => { expect(await request(handler, admin, 'PUT', '{', 'Bearer k')).toMatchObject({ status: 405, body: { error: 'method' } }); });
    it('devuelve 405 method al hacer POST a availability', async () => { expect(await request(handler, availability, 'POST')).toMatchObject({ status: 405, body: { error: 'method' } }); });
    it('devuelve 405 method al hacer GET a hold', async () => { expect(await request(handler, hold)).toMatchObject({ status: 405, body: { error: 'method' } }); });
    it('devuelve 400 input para JSON roto', async () => { expect(await request(handler, hold, 'POST', '{')).toMatchObject({ status: 400, body: { error: 'input' } }); });
    it('devuelve 400 input para cuerpo mayor a 4096', async () => { expect(await request(handler, hold, 'POST', 'x'.repeat(4097))).toMatchObject({ status: 400, body: { error: 'input' } }); });
    it('devuelve 400 day para fecha imposible', async () => { expect(await get(availability, '2026-02-30')).toMatchObject({ status: 400, body: { error: 'day' } }); });
    it('devuelve 400 day para fecha imposible en admin autenticado', async () => { expect(await get(admin, '2026-02-30', 'Bearer k')).toMatchObject({ status: 400, body: { error: 'day' } }); });
  });
  describe('R5 unicidad', () => {
    it('devuelve 409 unavailable para un segundo hold', async () => { await post(hold, { day, time: '11:00' }); expect(await post(hold, { day, time: '11:00' })).toMatchObject({ status: 409, body: { error: 'unavailable' } }); });
    it('quita el horario reservado de available', async () => { await post(hold, { day, time: '11:00' }); expect((await get(availability)).body.available).not.toContain('11:00'); });
  });
  describe('admin block', () => {
    it('crea un bloqueo sin expiración y ocupa el horario público', async () => {
      expect(await action({ action: 'block', time: '13:00' })).toMatchObject({ status: 201, body: { id: expect.stringMatching(uuid), holdMinutes: 30 } });
      expect(db.prepare('SELECT status, expires FROM appointments').get()).toMatchObject({ status: 'blocked', expires: null });
      expect((await get(availability)).body.available).not.toContain('13:00');
    });
    it.each([undefined, 'other'])('rechaza acción %s con 400 slot', async actionName => { expect(await action({ action: actionName })).toMatchObject({ status: 400, body: { error: 'slot' } }); });
  });
  describe('admin confirm', () => {
    it('confirma pending y no expira a los 31 minutos', async () => {
      const pending = await post(hold, { day, time: '11:00' });
      expect(await action({ action: 'confirm', id: pending.body.id })).toMatchObject({ status: 200, body: { ok: true } });
      vi.advanceTimersByTime(31 * 60000);
      expect((await get(admin, day, 'Bearer k')).body.rows).toMatchObject([{ id: pending.body.id, status: 'confirmed' }]);
    });
    it('rechaza confirmar blocked con 409', async () => { const blocked = await action({ action: 'block', time: '13:00' }); expect(await action({ action: 'confirm', id: blocked.body.id })).toMatchObject({ status: 409, body: { ok: false } }); });
    it('rechaza confirmar id inexistente con 409', async () => { expect(await action({ action: 'confirm', id: 'missing' })).toMatchObject({ status: 409, body: { ok: false } }); });
  });
  describe('admin release', () => {
    it.each(['pending', 'confirmed', 'blocked'])('borra una fila %s', async status => {
      const row = status === 'blocked' ? await action({ action: 'block', time: '11:00' }) : await post(hold, { day, time: '11:00' });
      if (status === 'confirmed') await action({ action: 'confirm', id: row.body.id });
      expect(await action({ action: 'release', id: row.body.id })).toMatchObject({ status: 200, body: { ok: true } });
      expect(db.prepare('SELECT * FROM appointments').all()).toHaveLength(0);
    });
    it('rechaza liberar id inexistente con 409', async () => { expect(await action({ action: 'release', id: 'missing' })).toMatchObject({ status: 409, body: { ok: false } }); });
  });
  describe('admin validaciones y listado', () => {
    it.each(['confirm', 'release'])('rechaza id no string en %s con 400 input', async name => { expect(await action({ action: name, id: 1 })).toMatchObject({ status: 400, body: { error: 'input' } }); });
    it('lista available y rows ordenadas por hora', async () => {
      const blocked = await action({ action: 'block', time: '13:00' }); const pending = await post(hold, { day, time: '11:00' });
      expect(await get(admin, day, 'Bearer k')).toMatchObject({ status: 200, body: { available: ['12:00', '14:00'], rows: [{ id: pending.body.id, time: '11:00', status: 'pending' }, { id: blocked.body.id, time: '13:00', status: 'blocked' }] } });
    });
  });
  describe('R7 no-store', () => {
    it.each([200, 400, 401, 404, 405, 409])('envía no-store con estado %i', async status => {
      if (status === 409) await post(hold, { day, time: '11:00' });
      const result = status === 200 ? await get(availability) : status === 400 ? await get(availability, 'bad') : status === 401 ? await get(admin) : status === 404 ? await request(handler, '/other') : status === 405 ? await request(handler, hold) : await post(hold, { day, time: '11:00' });
      expect(result.status).toBe(status); expect(result.headers['Cache-Control']).toBe('no-store');
    });
  });
});
