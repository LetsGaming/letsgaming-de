/**
 * Events from the in-page script.
 *
 * The public site posts small, already-bucketed events with `navigator.sendBeacon`:
 * which area and section came into view, visible time (bucketed), scroll depth,
 * named clicks, and one signal that someone is there. This endpoint validates
 * every event against the shared vocabulary and the live nav, increments
 * counters, and hands the events to the visit assembler as evidence for the open
 * visit of the same client. The path is named neutrally so content blockers that
 * match on names leave it alone.
 *
 * By construction:
 *   - no cookie is set and the payload carries no identifier. The opt-out cookie
 *     and the DNT and GPC headers are read, and any of them drops the request.
 *   - the client address is used in memory for the rate limit and to find the
 *     open visit, and is never stored.
 *   - only counters are written, never event rows.
 *   - the time bucket is assigned by the server; the client sends no timestamps.
 */

import { type EngagementDimension, type NavNode, hasObjection, validateTrackEvent } from "@lg/core";
import type { HourlyHit, Store } from "@lg/db";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ScriptEvent, VisitAssembler } from "../analytics/visits.js";
import type { ServerEnv } from "../env.js";
import { badRequest, tooManyRequests } from "../errors.js";

const MAX_EVENTS = 80; // a whole visit fits comfortably; caps abuse

/** Current UTC hour bucket, "YYYY-MM-DDTHH". */
function isoHour(d: Date): string {
  return d.toISOString().slice(0, 13);
}

/** All node ids in the nav tree: the set of valid section ids for tracking. */
function collectNavIds(nodes: NavNode[], into: Set<string> = new Set()): Set<string> {
  for (const n of nodes) {
    into.add(n.id);
    if (n.children) collectNavIds(n.children, into);
  }
  return into;
}

/** Tiny in-memory limiter (no IP stored): cap posts per client per window. */
class Limiter {
  private hits = new Map<string, number[]>();
  private lastSweep = 0;
  constructor(
    private readonly max = 300,
    private readonly windowMs = 10 * 60 * 1000,
  ) {}
  allow(key: string): boolean {
    const now = Date.now();
    if (now - this.lastSweep > this.windowMs) {
      this.lastSweep = now;
      for (const [k, t] of this.hits) if (!t.some((x) => now - x < this.windowMs)) this.hits.delete(k);
    }
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (recent.length >= this.max) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    return true;
  }
}

export function registerTrackRoutes(
  app: FastifyInstance,
  store: Store,
  env: ServerEnv,
  visits: VisitAssembler,
  clientAddress: (req: FastifyRequest) => string,
): void {
  const limiter = new Limiter();

  app.post("/api/pulse", async (req, reply) => {
    if (!limiter.allow(req.ip)) throw tooManyRequests("Too many events.");
    // Switched off, or the visitor objects: answer as always, record nothing.
    const header = (name: string): string | undefined => {
      const v = req.headers[name];
      return Array.isArray(v) ? v[0] : v;
    };
    const forget = () => {
      visits.forget(clientAddress(req), header("user-agent") ?? "");
      return reply.code(204).send();
    };
    if (hasObjection(header)) return forget();
    if (!env.analyticsScript) return reply.code(204).send();

    // Body arrives as text/plain (sendBeacon, to avoid a CORS preflight) or JSON.
    let parsed: unknown = req.body;
    if (typeof parsed === "string") {
      try {
        parsed = JSON.parse(parsed);
      } catch {
        throw badRequest("Malformed event payload.");
      }
    }
    // The script's notice that the visitor has just opted out. The API may sit on
    // another host than the site, where the opt-out cookie never arrives.
    if ((parsed as { objection?: unknown })?.objection === true) return forget();
    const events = (parsed as { events?: unknown })?.events;
    if (!Array.isArray(events)) throw badRequest("events must be an array.");

    const sectionIds = collectNavIds(store.ia.getNav());
    const moduleIds = new Set(store.ia.getModules().map((m) => m.id));
    const bucket = isoHour(new Date());
    const hits: HourlyHit[] = [];
    const evidence: ScriptEvent[] = [];
    for (const e of events.slice(0, MAX_EVENTS)) {
      if (!e || typeof e !== "object") continue;
      // An automated browser reports itself: evidence for the visit, never a counter.
      const raw = e as { d?: unknown; k?: unknown };
      if (raw.d === "automation" && raw.k === "webdriver") {
        evidence.push({ dimension: "automation", key: "webdriver" });
        continue;
      }
      const valid = validateTrackEvent(
        e as { d: EngagementDimension; k: string },
        sectionIds,
        moduleIds,
      );
      if (valid) {
        hits.push({ bucket, dimension: valid.dimension, key: valid.key });
        evidence.push({ dimension: valid.dimension, key: valid.key });
      }
    }
    if (hits.length) store.analytics.recordHourly(hits);
    if (evidence.length) visits.script(clientAddress(req), header("user-agent") ?? "", evidence);

    // Nothing to return; sendBeacon ignores the response.
    return reply.code(204).send();
  });
}
