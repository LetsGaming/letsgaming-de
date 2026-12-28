import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import { AREA } from "@lg/core";
import type { Store } from "@lg/db";
import type { ServerEnv } from "./env.js";
import { registerErrorHandler } from "./errors.js";
import { registerOAuthRoutes } from "./auth/github-oauth.js";
import { registerDevLoginRoutes } from "./auth/dev-login.js";
import { registerAnalyticsRoutes } from "./routes/analytics.js";
import { registerAssetRoutes } from "./routes/assets.js";
import { registerCmsRoutes } from "./routes/cms.js";
import { registerArtOverrideRoutes } from "./routes/art-overrides.js";
import { registerCmsStatusRoutes } from "./routes/cms-status.js";
import type { SyncRunner } from "./sync/runner.js";
import { registerContactRoutes } from "./routes/contact.js";
import { registerGuestbookRoutes } from "./routes/guestbook.js";
import { registerHealthRoutes } from "./routes/health.js";
import { registerPresenceMediaRoutes } from "./routes/presence-media.js";
import { registerPresenceRoutes } from "./routes/presence.js";
import { registerPlaytimeRoutes } from "./routes/playtime.js";
import { registerMusicRoutes } from "./routes/music.js";
import { registerModuleRoutes } from "./routes/module.js";
import { registerReactionRoutes } from "./routes/reactions.js";
import { registerReadRoutes } from "./routes/read.js";
import { registerTrackRoutes } from "./routes/track.js";
import { registerHitRoutes } from "./routes/hit.js";
import { createVisitAssembler, type VisitAssembler } from "./analytics/visits.js";
import { hostnameOf } from "./analytics/normalize.js";
import { createClientResolver } from "./analytics/client.js";
import { refreshStoredBuckets } from "./analytics/rollup.js";

/** How often idle visits are closed and written as counters. */
const VISIT_SWEEP_MS = 60_000;

/** Public API routes whose requests say something about a visit. */
const VISIT_API = /^\/api\/(?!cms\b|pulse\b)/;

function headerOf(req: FastifyRequest, name: string): string | undefined {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v;
}

function ownHostOf(env: ServerEnv): string | undefined {
  if (env.analyticsOwnHost) return env.analyticsOwnHost;
  try {
    return hostnameOf(new URL(env.webOrigin.split(",")[0]!.trim()).host);
  } catch {
    return undefined;
  }
}

/** Build the Fastify app with all routes registered. Pure: no listening. */
export async function buildApp(
  store: Store,
  env: ServerEnv,
  deps: {
    runner?: SyncRunner;
    logStream?: { write(line: string): void };
    visits?: VisitAssembler;
    verifyCrawler?: (ua: string, ip: string) => boolean | null;
    isDatacenter?: (ip: string) => boolean;
  } = {},
): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: env.logLevel,
      ...(deps.logStream ? { stream: deps.logStream } : {}),
      // The default request serializer adds remoteAddress and remotePort. With
      // trustProxy on, that is the visitor's address, on disk in the container log.
      serializers: {
        req: (req: { method: string; url: string; host?: string }) => ({
          method: req.method,
          url: req.url,
          host: req.host,
        }),
      },
      // Keep secrets/PII out of logs (undercuts the privacy-by-omission stance otherwise).
      redact: {
        paths: ["req.headers.authorization", "req.headers.cookie", 'res.headers["set-cookie"]'],
        remove: true,
      },
    },
    // Behind the homelab reverse proxy, honour X-Forwarded-* so `req.ip` is the
    // real client (the contact rate-limiter keys on it). Off by default so a
    // directly-exposed server can't be fooled by a spoofed header (BUG-01).
    trustProxy: env.trustProxy,
  });

  // One place that maps thrown AppErrors / validation failures to safe responses
  // and turns anything unexpected into a 500 without leaking internals.
  registerErrorHandler(app);

  // Minimal security headers on every response. Kept hand-rolled rather than
  // pulling in helmet: the API serves JSON + images, so the surface is small.
  // HSTS is safe to send behind the TLS-terminating proxy (browsers ignore it
  // over plain HTTP); the site's CSP is configured in the Nuxt app.
  app.addHook("onSend", async (_req, reply) => {
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("X-Frame-Options", "DENY");
    reply.header("Referrer-Policy", "no-referrer");
    reply.header("Strict-Transport-Security", "max-age=63072000; includeSubDomains");
  });

  // Cookies are signed with the session secret (used for the CMS session).
  await app.register(cookie, { secret: env.sessionSecret });
  await app.register(multipart);

  // Never reflect an arbitrary origin *with credentials* (SEC-02). `*` is treated
  // as "public, no credentials"; the credentialed CMS path requires explicit origins.
  const allowAll = env.webOrigin.trim() === "*";
  if (allowAll) {
    app.log.warn(
      "WEB_ORIGIN=* — CORS credentials are disabled. Set explicit origin(s) for the CMS to work cross-origin.",
    );
  }
  await app.register(cors, {
    origin: allowAll ? true : env.webOrigin.split(",").map((o) => o.trim()),
    // Must list every method the routes register. PATCH was missing since the CMS
    // was written: it's how asset metadata (alt/caption/title/slug) is edited, and
    // it fails at *preflight*, so the browser blocks it before the server sees a
    // request, and nothing appears in the server log to explain it. It stayed
    // hidden because an empty asset library never PATCHes anything.
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    credentials: !allowAll,
  });

  const ownHost = ownHostOf(env);
  const visits =
    deps.visits ??
    createVisitAssembler({
      record: (hits) => {
        store.analytics.recordHourly(hits);
        refreshStoredBuckets(store, hits.map((h) => h.bucket));
      },
      ...(ownHost ? { ownHost } : {}),
      expectCdn: env.analyticsExpectCdn,
      ...(env.analyticsVisitIdleMs ? { idleMs: env.analyticsVisitIdleMs } : {}),
      homeArea: () => store.ia.getNav()[0]?.id ?? AREA.home,
      ...(deps.verifyCrawler ? { verify: deps.verifyCrawler } : {}),
      ...(deps.isDatacenter ? { datacenter: deps.isDatacenter } : {}),
    });
  const resolveClient = createClientResolver({ trustProxy: env.trustProxy });
  const clientOf = (req: FastifyRequest) =>
    resolveClient({
      peer: req.socket.remoteAddress ?? "",
      forwardedFor: headerOf(req, "x-forwarded-for"),
      cfConnectingIp: headerOf(req, "cf-connecting-ip"),
    });
  const sweep = setInterval(() => visits.sweep(), Math.min(VISIT_SWEEP_MS, (env.analyticsVisitIdleMs ?? VISIT_SWEEP_MS) / 2));
  sweep.unref();
  // Open visits exist only in memory, so shutdown is the last chance to count them.
  app.addHook("onClose", async () => {
    clearInterval(sweep);
    visits.flush();
  });
  app.addHook("onResponse", async (req, reply) => {
    if (!VISIT_API.test(req.url)) return;
    visits.api({
      ip: clientOf(req).ip,
      ua: req.headers["user-agent"] ?? "",
      method: req.method,
      path: req.url,
      status: reply.statusCode,
    });
  });

  registerHealthRoutes(app, store);
  registerReadRoutes(app, store, env);
  registerTrackRoutes(app, store, env, visits, resolveClient, (req) => clientOf(req).ip);
  registerHitRoutes(app, env, visits, resolveClient);
  registerContactRoutes(app, env);
  registerGuestbookRoutes(app, store);
  registerReactionRoutes(app, store);
  registerPresenceRoutes(app, env, store);
  registerPlaytimeRoutes(app, store);
  registerMusicRoutes(app, store);
  registerModuleRoutes(app, store, env);
  registerPresenceMediaRoutes(app, store);
  registerCmsRoutes(app, store, env);
  registerArtOverrideRoutes(app, store, env);
  registerCmsStatusRoutes(app, store, env, deps.runner);
  registerAnalyticsRoutes(app, store, env);
  await registerAssetRoutes(app, store, env);
  registerOAuthRoutes(app, env);
  // No-op unless NODE_ENV is non-production; see dev-login.ts for the guards.
  registerDevLoginRoutes(app, env);

  return app;
}
