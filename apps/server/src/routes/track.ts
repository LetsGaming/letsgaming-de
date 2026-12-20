/**
 * Engagement tracking relay (PROJECT.md §9, privacy addendum).
 *
 * The public site sends small, cookieless (endpoint deliberately named neutrally so tracker-blockers do not match it) `navigator.sendBeacon` payloads
 * describing *anonymous, already-bucketed* engagement: which section was
 * viewed, for how long (bucketed), where the visitor moved to/from, how far
 * they scrolled, and named clicks. This endpoint validates every event against
 * the shared vocabulary and the live nav, then increments aggregate counters.
 *
 * Privacy properties, by construction:
 *   - no cookie is read or set; no session id; no identifier of any kind.
 *   - the client IP is used only for a transient in-memory rate limit and is
 *     never stored (same posture as the contact relay).
 *   - only counters are written (day, dimension, key): never raw event rows,
 *     so a single visit can't be reconstructed.
 *   - the day is assigned by the server; the client sends no timestamps.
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

/** Tiny in-memory limiter (no IP stored): cap beacons per client per window. */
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
    if (!env.analyticsScript || hasObjection(header)) return reply.code(204).send();

    // Body arrives as text/plain (sendBeacon, to avoid a CORS preflight) or JSON.
    let parsed: unknown = req.body;
    if (typeof parsed === "string") {
      try {
        parsed = JSON.parse(parsed);
      } catch {
        throw badRequest("Malformed event payload.");
      }
    }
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
