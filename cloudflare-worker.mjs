import { DurableObject } from "cloudflare:workers";
import agenda from "./agenda.js";
import calendar from "./agenda-calendar.js";
import funnel from "./agenda-funnel.js";
import originContext from "./origin-context.js";

function apiError(error, status) {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

export class BookingCalendar extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    this.database = {
      exec: query => sql.exec(query),
      prepare: query => ({
        all: (...params) => sql.exec(query, ...params).toArray(),
        run: (...params) => {
          const cursor = sql.exec(query, ...params);
          cursor.toArray();
          return { changes: cursor.rowsWritten };
        }
      }),
      transactionSync: callback => ctx.storage.transactionSync(callback)
    };
    this.limits = agenda.rateLimitsFromEnv(env);
    this.handle = env.TOSILAB_AGENDA_KEY && agenda.createAgenda({
      ...this.database
    }, "Bearer " + env.TOSILAB_AGENDA_KEY, {
      originHmacConfigured: Boolean(env.TOSILAB_RATE_LIMIT_HMAC_KEY),
      localFunnel: env.TOSILAB_FUNNEL_LOCAL === "1",
      localPacks: env.TOSILAB_PACKS_LOCAL === "1",
      calendar: calendar.calendarOptions(env, task => ctx.waitUntil(task)),
      limits: this.limits
    });
    this.cleanupAlarmQueue = Promise.resolve();
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (!this.handle) return apiError("agenda_disabled", 503);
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
      }, url, request.headers.get(originContext.trustedOriginHeader));
      await this.refreshCleanupAlarm();
      return result;
    } catch {
      return apiError("agenda_error", 500);
    }
  }

  refreshCleanupAlarm() {
    this.cleanupAlarmQueue = this.cleanupAlarmQueue.then(async () => {
      const next = agenda.nextCleanupAt(this.database, this.limits);
      const current = await this.ctx.storage.getAlarm();
      if (next == null) {
        if (current != null) await this.ctx.storage.deleteAlarm();
      } else if (current !== next) {
        await this.ctx.storage.setAlarm(next);
      }
    }).catch(() => {});
    return this.cleanupAlarmQueue;
  }

  async alarm() {
    if (!this.handle) return;
    agenda.cleanExpiredState(this.database, Date.now(), this.limits);
    await this.refreshCleanupAlarm();
  }
}

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/agenda/")) {
      const funnelRoute = url.pathname === "/api/agenda/funnel" || url.pathname === "/api/agenda/admin/funnel";
      if (funnelRoute && (env.TOSILAB_FUNNEL_LOCAL !== "1" || !funnel.isLoopback(url.hostname))) {
        return apiError("not_found", 404);
      }
      // Contingency must not depend on waking a Durable Object with incomplete configuration.
      if (!env.TOSILAB_AGENDA_KEY || !env.CALENDAR) return apiError("agenda_disabled", 503);
      if (url.pathname === "/api/agenda/funnel") {
        return env.CALENDAR.getByName("tosilab").fetch(request).catch(() => apiError("agenda_error", 500));
      }
      const trustedRequest = originContext.withTrustedOrigin(request, env.TOSILAB_RATE_LIMIT_HMAC_KEY);
      return env.CALENDAR.getByName("tosilab").fetch(trustedRequest).catch(() => apiError("agenda_error", 500));
    }
    return env.ASSETS.fetch(request);
  }
};
