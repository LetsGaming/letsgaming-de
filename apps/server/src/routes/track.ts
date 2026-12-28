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

import {
  AUTOMATION_SIGNAL,
  HIDDEN_SIGNAL,
  INPUT_SIGNAL,
  WINDOWLESS_SIGNAL,
  type EngagementDimension,
  type NavNode,
  type PulseReport,
  hasObjection,
  validateTrackEvent,
} from "@lg/core";
import type { HourlyHit, Store } from "@lg/db";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ClientResolver } from "../analytics/client.js";
import type { ScriptEvent, VisitAssembler } from "../analytics/visits.js";
import type { ServerEnv } from "../env.js";
import { badRequest, tooManyRequests, unauthorized } from "../errors.js";
import { INGEST_KEY_HEADER, lastHops, sameKey } from "./hit.js";

const MAX_EVENTS = 80; // a whole visit fits comfortably; caps abuse
const MAX_PAYLOAD = 16_384;
const SIGNALS = [AUTOMATION_SIGNAL, WINDOWLESS_SIGNAL, INPUT_SIGNAL, HIDDEN_SIGNAL] as const;

export function parsePulseReport(body: unknown): PulseReport | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const text = (v: unknown, max: number): string | undefined => (typeof v === "string" ? v.slice(0, max) : undefined);
  const peer = text(b.peer, 64);
  const ua = text(b.ua, 512);
  if (!peer || ua === undefined) return null;
  // Cut from the left: the trusted entry is the last one.
  const forwardedFor = lastHops(b.forwardedFor);
  const cfConnectingIp = text(b.cfConnectingIp, 64);
  const payload = text(b.payload, MAX_PAYLOAD);
  return {
    peer,
    ua,
    objection: b.objection === true,
    ...(forwardedFor ? { forwardedFor } : {}),
    ...(cfConnectingIp ? { cfConnectingIp } : {}),
    ...(payload !== undefined ? { payload } : {}),
  };
}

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
  resolveClient: ClientResolver,
  clientAddress: (req: FastifyRequest) => string,
): void {
  const limiter = new Limiter();

  /** A payload is text (sendBeacon sends text/plain, to avoid a CORS preflight) or already JSON. */
  const take = (ip: string, ua: string, body: unknown): void => {
    let parsed = body;
    if (typeof parsed === "string") {
      try {
        parsed = JSON.parse(parsed);
      } catch {
        throw badRequest("Malformed event payload.");
      }
    }
    // The script's notice that the visitor has just opted out.
    if ((parsed as { objection?: unknown })?.objection === true) return visits.forget(ip, ua);
    const events = (parsed as { events?: unknown })?.events;
    if (!Array.isArray(events)) throw badRequest("events must be an array.");

    const sectionIds = collectNavIds(store.ia.getNav());
    const moduleIds = new Set(store.ia.getModules().map((m) => m.id));
    const bucket = isoHour(new Date());
    const hits: HourlyHit[] = [];
    const evidence: ScriptEvent[] = [];
    for (const e of events.slice(0, MAX_EVENTS)) {
      if (!e || typeof e !== "object") continue;
      // What the browser says about itself is evidence for the visit, never a counter.
      const raw = e as { d?: unknown; k?: unknown };
      const signal = SIGNALS.find((s) => s.d === raw.d && s.k === raw.k);
      if (signal) {
        evidence.push({ dimension: signal.d, key: signal.k });
        continue;
      }
      const valid = validateTrackEvent(e as { d: EngagementDimension; k: string }, sectionIds, moduleIds);
      if (valid) {
        hits.push({ bucket, dimension: valid.dimension, key: valid.key });
        evidence.push({ dimension: valid.dimension, key: valid.key });
      }
    }
    const counted = evidence.length ? visits.script(ip, ua, evidence) : true;
    if (hits.length && counted) store.analytics.recordHourly(hits);
  };

  app.post("/api/pulse", async (req, reply) => {
    if (!limiter.allow(req.ip)) throw tooManyRequests("Too many events.");
    // Switched off, or the visitor objects: answer as always, record nothing.
    const header = (name: string): string | undefined => {
      const v = req.headers[name];
      return Array.isArray(v) ? v[0] : v;
    };
    const ua = header("user-agent") ?? "";
    if (hasObjection(header)) visits.forget(clientAddress(req), ua);
    else if (env.analyticsScript) take(clientAddress(req), ua, req.body);
    // Nothing to return; sendBeacon ignores the response.
    return reply.code(204).send();
  });

  const key = env.analyticsIngestKey;
  if (!key) return;

  // The same events, and the render ping, passed on by the web app. Sent to the
  // site's own host they come from the address the page was asked for from.
  app.post("/internal/pulse", { logLevel: "warn" }, async (req, reply) => {
    if (!sameKey(req.headers[INGEST_KEY_HEADER], key)) throw unauthorized("Unknown caller.");
    const report = parsePulseReport(req.body);
    if (!report) throw badRequest("Malformed report.");
    const { ip } = resolveClient(report);
    if (!limiter.allow(ip)) throw tooManyRequests("Too many events.");
    if (report.objection) visits.forget(ip, report.ua);
    else if (report.payload === undefined) visits.rendered(ip, report.ua);
    else if (env.analyticsScript) take(ip, report.ua, report.payload);
    return reply.code(204).send();
  });
}
