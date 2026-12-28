/**
 * Page requests, reported by the web app after it answered them.
 *
 * The web app is the only caller: it presents the shared key, and a request
 * without it is refused. The report carries the connection peer and forwarding
 * headers; the client address is resolved here from the one hop that cannot be
 * forged (analytics/client.ts), used to group requests in memory, and neither
 * stored nor logged.
 */

import { timingSafeEqual } from "node:crypto";
import type { HitReport } from "@lg/core";
import type { FastifyInstance } from "fastify";
import type { ClientResolver } from "../analytics/client.js";
import type { VisitAssembler } from "../analytics/visits.js";
import type { ServerEnv } from "../env.js";
import { badRequest, unauthorized } from "../errors.js";

export const INGEST_KEY_HEADER = "x-lg-ingest-key";

const MAX = { method: 16, path: 2048, ua: 512, referrer: 2048, ip: 64, forwarded: 512, fetch: 32 } as const;

const text = (v: unknown, max: number): string | null => (typeof v === "string" ? v.slice(0, max) : null);

/** Hops of X-Forwarded-For that can matter: the proxy's own entry and the one before it. */
const KEPT_HOPS = 2;

/**
 * The right end of a forwarded list. The trusted entries are the last ones, and
 * the left end is whatever the visitor sent, so a long list is cut from the left
 * and never from the right.
 */
export function lastHops(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const hops = v
    .slice(-MAX.forwarded)
    .split(",")
    .map((h) => h.trim().slice(0, MAX.ip))
    .filter(Boolean)
    .slice(-KEPT_HOPS);
  return hops.length ? hops.join(", ") : null;
}

export function sameKey(given: unknown, expected: string): boolean {
  if (typeof given !== "string") return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function parseHitReport(body: unknown): HitReport | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const method = text(b.method, MAX.method);
  const path = text(b.path, MAX.path);
  const ua = text(b.ua, MAX.ua);
  const peer = text(b.peer, MAX.ip);
  if (!method || !path || ua === null || !peer || typeof b.status !== "number" || !Number.isInteger(b.status)) return null;
  const fetchMode = text(b.fetchMode, MAX.fetch);
  const fetchDest = text(b.fetchDest, MAX.fetch);
  const forwardedFor = lastHops(b.forwardedFor);
  const cfConnectingIp = text(b.cfConnectingIp, MAX.ip);
  return {
    method: method.toUpperCase(),
    path,
    status: b.status,
    ua,
    referrer: text(b.referrer, MAX.referrer) ?? "",
    peer,
    ...(forwardedFor ? { forwardedFor } : {}),
    ...(cfConnectingIp ? { cfConnectingIp } : {}),
    ...(fetchMode ? { fetchMode } : {}),
    ...(fetchDest ? { fetchDest } : {}),
    prefetch: b.prefetch === true,
    acceptLanguage: b.acceptLanguage === true,
    objection: b.objection === true,
    ...(b.soft === true ? { soft: true } : {}),
  };
}

export function registerHitRoutes(
  app: FastifyInstance,
  env: ServerEnv,
  visits: VisitAssembler,
  resolveClient: ClientResolver,
): void {
  const key = env.analyticsIngestKey;
  if (!key) return;

  // One call per page request: keep it out of the request log unless it fails.
  app.post("/internal/hit", { logLevel: "warn" }, async (req, reply) => {
    if (!sameKey(req.headers[INGEST_KEY_HEADER], key)) throw unauthorized("Unknown caller.");
    const report = parseHitReport(req.body);
    if (!report) throw badRequest("Malformed hit record.");
    const { peer, forwardedFor, cfConnectingIp, ...rest } = report;
    // The web app forwards what it received; who the client is gets decided here.
    visits.hit({ ...rest, ...resolveClient({ peer, forwardedFor, cfConnectingIp }) });
    return reply.code(204).send();
  });
}
