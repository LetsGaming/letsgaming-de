/**
 * Page requests, reported by the web app after it answered them.
 *
 * The web app is the only caller: it presents the shared key, and a request
 * without it is refused before the body is read. The record carries the client
 * address so the visit assembler can group requests in memory; nothing here
 * stores or logs it.
 */

import { timingSafeEqual } from "node:crypto";
import type { HitRecord } from "@lg/core";
import type { FastifyInstance } from "fastify";
import type { VisitAssembler } from "../analytics/visits.js";
import type { ServerEnv } from "../env.js";
import { badRequest, unauthorized } from "../errors.js";

export const INGEST_KEY_HEADER = "x-lg-ingest-key";

const MAX = { method: 16, path: 2048, ua: 512, referrer: 2048, ip: 64, fetch: 32 } as const;

const text = (v: unknown, max: number): string | null => (typeof v === "string" ? v.slice(0, max) : null);

function sameKey(given: unknown, expected: string): boolean {
  if (typeof given !== "string") return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function parseHitRecord(body: unknown): HitRecord | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const method = text(b.method, MAX.method);
  const path = text(b.path, MAX.path);
  const ua = text(b.ua, MAX.ua);
  const ip = text(b.ip, MAX.ip);
  if (!method || !path || ua === null || !ip || typeof b.status !== "number" || !Number.isInteger(b.status)) return null;
  const fetchMode = text(b.fetchMode, MAX.fetch);
  const fetchDest = text(b.fetchDest, MAX.fetch);
  return {
    method: method.toUpperCase(),
    path,
    status: b.status,
    ua,
    referrer: text(b.referrer, MAX.referrer) ?? "",
    ip,
    viaCdn: b.viaCdn === true,
    ...(fetchMode ? { fetchMode } : {}),
    ...(fetchDest ? { fetchDest } : {}),
    prefetch: b.prefetch === true,
    acceptLanguage: b.acceptLanguage === true,
    objection: b.objection === true,
  };
}

export function registerHitRoutes(app: FastifyInstance, env: ServerEnv, visits: VisitAssembler): void {
  const key = env.analyticsIngestKey;
  if (!key) return;

  app.post("/internal/hit", async (req, reply) => {
    if (!sameKey(req.headers[INGEST_KEY_HEADER], key)) throw unauthorized("Unknown caller.");
    const record = parseHitRecord(req.body);
    if (!record) throw badRequest("Malformed hit record.");
    visits.hit(record);
    return reply.code(204).send();
  });
}
