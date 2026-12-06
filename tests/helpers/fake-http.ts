import { expect } from 'vitest';

/** Simula una petición y verifica la política de caché. */
export async function request(handler: Function, path: string, method = 'GET', body = '', authorization = '') {
  const req = { method, headers: { authorization },
    /** Entrega el cuerpo simulado. */
    async *[Symbol.asyncIterator]() { if (body) yield body; } };
  let status = 0, headers: Record<string, string> = {}, text = '';
  const res = {
    /** Captura estado y encabezados. */
    writeHead(s: number, h: Record<string, string>) { status = s; headers = h; },
    /** Captura el cuerpo de respuesta. */
    end(value: string) { text = value; }
  };
  await handler(req, res, new URL(path, 'http://localhost'));
  expect(headers['Cache-Control']).toBe('no-store');
  return { status, body: JSON.parse(text), headers };
}
