import { DurableObject } from "cloudflare:workers";
import agenda from "./agenda.js";

export class BookingCalendar extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    this.handle = env.TOSILAB_AGENDA_KEY && agenda.createAgenda({
      exec: query => sql.exec(query),
      prepare: query => ({
        all: (...params) => sql.exec(query, ...params).toArray(),
        run: (...params) => ({ changes: sql.exec(query, ...params).rowsWritten })
      })
    }, "Bearer " + env.TOSILAB_AGENDA_KEY);
  }

  async fetch(request) {
    if (!this.handle) return Response.json({ error: "agenda_disabled" }, { status: 503 });
    let result;
    let init;
    try {
      await this.handle({
        method: request.method,
        headers: Object.fromEntries(request.headers),
        async *[Symbol.asyncIterator]() {
          if (request.body) yield* request.body.pipeThrough(new TextDecoderStream());
        }
      }, {
        writeHead(status, headers) { init = { status, headers }; },
        end(body) { result = new Response(body, init); }
      }, new URL(request.url));
      return result;
    } catch {
      return Response.json({ error: "agenda_error" }, { status: 500 });
    }
  }
}

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/agenda/")) {
      return env.CALENDAR.getByName("tosilab").fetch(request);
    }
    return env.ASSETS.fetch(request);
  }
};
