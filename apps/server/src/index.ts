import { buildApp } from "./app.js";
import { loadEnv } from "./env.js";
import { getStore } from "./store.js";
import { PRESENCE_SAMPLE_SCHEDULE, DEFAULT_TIMEZONE } from "@lg/core";
import { PresenceSampler } from "./sync/presence-sampler.js";
import { SyncRunner } from "./sync/runner.js";
import { skipWhileRunning, tracked } from "./sync/tracked.js";
import { resolveGameMetadata } from "./sync/game-metadata.js";
import { resolveGameImages } from "./sync/game-images.js";
import { ingestLog } from "./analytics/ingest.js";
import { createCrawlerVerifier } from "./analytics/verify-bots.js";
import cron from "node-cron";
import { existsSync, statSync } from "node:fs";
import { basename } from "node:path";

/** Where docker-compose mounts ACCESS_LOG_DIR inside the container. */
const LOG_MOUNT = "/logs";

/** Hourly, offset from the hour boundary: game metadata rarely changes, and the
 * sweep only queries names it hasn't cached yet, so this is near-zero cost once
 * caught up. */
const GAME_METADATA_SWEEP_SCHEDULE = "23 * * * *";

/** Every 5 minutes, matching the presence sampler that records a new game's
 *  application, so its image appears within one or two ticks of first play. A
 *  sweep with nothing pending is a single query. */
const GAME_IMAGES_SWEEP_SCHEDULE = "*/5 * * * *";

/** Once a day, off the hour: reload the published crawler address ranges. */
const CRAWLER_RANGES_SCHEDULE = "41 3 * * *";

/** Every 5 minutes: incremental, idempotent access-log ingest. */
const ANALYTICS_INGEST_SCHEDULE = "*/5 * * * *";

const env = loadEnv();
// `TZ` is the owner's timezone: the default zone the observed-activity charts
// bucket in (the aggregation takes an explicit zone, so visitors can still override
// with `?tz`). Docker sets it; this is the dev fallback. Rarely changes for a
// single-user site, so an env var (edit + redeploy) is the right weight.
process.env.TZ ??= DEFAULT_TIMEZONE;
const store = getStore(env.dbPath);

// The sync worker lives in-process (§10: one container for API + CMS + sync).
const runner = new SyncRunner(
  store,
  {
    githubUsername: env.github.username,
    githubToken: env.github.token,
    ...(env.wakapi ? { wakapiUrl: env.wakapi.url, wakapiKey: env.wakapi.key } : {}),
    useMocks: !env.isProduction,
  },
  (msg) => app.log.info(msg),
  env.retainHourlyDays,
);
// Published crawler address ranges, loaded at boot and once a day. Until a list
// has loaded, its crawlers count as declared rather than verified.
const crawlers = createCrawlerVerifier();
const refreshCrawlers = () =>
  void crawlers.refresh().then(({ loaded, failed }) => {
    app.log.info(`[analytics] crawler ranges loaded: ${loaded.join(", ") || "none"}${failed.length ? `; failed: ${failed.join(", ")}` : ""}`);
  });
const app = await buildApp(store, env, { runner, verifyCrawler: (ua, ip) => crawlers.verify(ua, ip) });
if (env.analyticsIngestKey) {
  refreshCrawlers();
} else {
  app.log.warn("[analytics] ANALYTICS_INGEST_KEY is not set: visits are not measured.");
}
const crawlerTask = env.analyticsIngestKey ? cron.schedule(CRAWLER_RANGES_SCHEDULE, refreshCrawlers) : undefined;
runner.start();

// Presence is polled on its own schedule, not as a source: a source's newest
// snapshot is the truth and a missed sync costs nothing, but a missed presence
// sample is playtime that never existed. See sync/presence-sampler.ts.
const sampler = new PresenceSampler(env, store, PRESENCE_SAMPLE_SCHEDULE, (m) => app.log.info(m));
sampler.start();

// Game metadata (cover art, genre) for the playtime shelf, resolved from RAWG by
// name. Hourly is plenty: it only queries names it hasn't cached, so it's near-zero
// cost once caught up, and game metadata doesn't change. Off without a key: the
// shelf just shows monograms and no genre.
let rawgTask: ReturnType<typeof cron.schedule> | undefined;
if (env.rawg) {
  const rawg = env.rawg;
  const sweep = () =>
    tracked(store, "game-metadata", () => resolveGameMetadata(store, rawg, (m) => app.log.info(m))).catch((e) =>
      app.log.error(`[rawg] sweep failed: ${e instanceof Error ? e.message : String(e)}`),
    );
  void sweep(); // once at boot, then hourly
  rawgTask = cron.schedule(GAME_METADATA_SWEEP_SCHEDULE, sweep);
  app.log.info("[rawg] game-metadata sweep scheduled");
}

// Discord-hosted game images (activity art, then the application icon). Only
// games without a resolved image are looked up, and a miss waits a week.
const sweepGameImages = skipWhileRunning(() =>
  tracked(store, "game-images", () => resolveGameImages(store, (m) => app.log.info(m))).catch((e) =>
    app.log.error(`[game-images] sweep failed: ${e instanceof Error ? e.message : String(e)}`),
  ),
);
void sweepGameImages();
const gameImagesTask = cron.schedule(GAME_IMAGES_SWEEP_SCHEDULE, sweepGameImages);

// Traffic analytics: if an access log is configured, ingest it in-process on a
// schedule (incremental + idempotent) so path/referrer/browser/OS/device stats
// populate without a separate cron. Engagement analytics come from the live
// beacon; this is the log-derived half. Missing/rotated files degrade quietly.
let ingestTask: ReturnType<typeof cron.schedule> | undefined;
if (env.accessLog) {
  const file = env.accessLog;
  const ownHost =
    env.analyticsOwnHost ??
    (() => {
      try {
        return new URL(env.webOrigin).host;
      } catch {
        return undefined;
      }
    })();
  const runIngest = () => {
    try {
      const r = ingestLog(store, file, ownHost);
      // A run that returns instead of throwing is a working pipeline, even on
      // a quiet day with zero hits: that's the distinction the CMS dashboard
      // needs: "nothing happened" (this) vs. "ingest is broken" (the catch
      // below), which used to look identical from the numbers alone.
      store.analytics.recordIngestSuccess(file, new Date().toISOString());
      if (r.hits) {
        app.log.info(`[analytics] ingested ${r.linesRead} line(s), ${r.hits} hit(s)`);
      } else if (r.linesRead > 0) {
        // Lines were read and none parsed. ADR 0013's "degrade quietly" is right
        // for a *missing* log and wrong for a present, unreadable one: the two
        // looked identical, so a format mismatch was indistinguishable from "not
        // configured". The parser wants nginx/Apache combined; Caddy and Traefik
        // default to JSON. Say so once, with evidence, instead of nothing.
        app.log.warn(
          `[analytics] read ${r.linesRead} line(s) from ${r.file} and parsed none — ` +
            `the parser expects nginx/Apache combined format. First unreadable line: ` +
            `${r.unparsedSample ?? "(none captured)"}`,
        );
      }
    } catch (err) {
      const message = (err as Error).message;
      // Recorded before the diagnostic branching below (which has its own
      // early returns) so every failure path (ENOENT, EACCES, or anything
      // else) updates the watermark the CMS dashboard reads, not just the
      // generic warning at the bottom.
      store.analytics.recordIngestFailure(file, message);
      // ACCESS_LOG_DIR is the HOST directory; ACCESS_LOG is the path INSIDE the
      // container, under the /logs mount. Both look like paths, and setting them
      // consistently, the intuitive move, is wrong. "ENOENT" is technically
      // true and useless: the file exists, just not where we were told to look.
      // If the same basename is sitting under /logs, say the actual fix.
      if (message.includes("ENOENT") && !file.startsWith(`${LOG_MOUNT}/`)) {
        const guess = `${LOG_MOUNT}/${basename(file)}`;
        if (existsSync(guess)) {
          app.log.warn(
            `[analytics] ACCESS_LOG is "${file}", which doesn't exist in the container — ` +
              `that looks like the HOST path. The log is mounted at ${LOG_MOUNT}. ` +
              `Set ACCESS_LOG=${guess} (ACCESS_LOG_DIR stays the host directory).`,
          );
          return;
        }
      }
      // EACCES: the file is there and we can't read it. The container runs as
      // `node` (see Dockerfile) and a proxy access log is typically root:adm 0640,
      // so this is the default outcome, not an edge case. "permission denied" is
      // true and unactionable: report who we are and what the file wants, so the
      // fix is arithmetic rather than a guess.
      if (message.includes("EACCES")) {
        try {
          const st = statSync(file);
          const mode = (st.mode & 0o777).toString(8).padStart(4, "0");
          // Lead with the writer, not with chmod. This file is replaced on a
          // schedule (scripts/ingest-analytics.sh scps it in), so a one-off chmod
          // works exactly until the next copy and then silently stops, which
          // reads as "it worked once and broke itself", the least debuggable
          // shape a problem can have. Whoever creates the file owns its mode.
          const owner = st.uid === 0 && st.gid === 0 ? "root:root" : `${st.uid}:${st.gid}`;
          app.log.warn(
            `[analytics] can't read ${file}: mode ${mode}, owner ${owner}; this process is ` +
              `${process.getuid?.() ?? "?"}:${process.getgid?.() ?? "?"} (the container runs as ` +
              `\`node\`, not root). Fix this where the file is *written*, not with a one-off ` +
              `chmod — anything that recreates it (scripts/ingest-analytics.sh, logrotate, a ` +
              `sync job) resets the mode and breaks ingest again with nothing having changed. ` +
              `If ingest-analytics.sh copies this log, make sure it is the version that ` +
              `chmods 0644 before moving the file into place.`,
          );
          return;
        } catch {
          /* fall through to the generic warning */
        }
      }
      app.log.warn(`[analytics] ingest skipped: ${message}`);
    }
  };
  runIngest(); // once at boot
  ingestTask = cron.schedule(ANALYTICS_INGEST_SCHEDULE, runIngest); // then every 5 minutes
  app.log.info(`[analytics] access-log ingest scheduled for ${file}`);
}

const shutdown = async (signal: string) => {
  app.log.info(`${signal} received, shutting down`);
  runner.stop();
  sampler.stop();
  ingestTask?.stop();
  crawlerTask?.stop();
  rawgTask?.stop();
  gameImagesTask.stop();
  await app.close();
  store.close();
  process.exit(0);
};
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

await app.listen({ port: env.port, host: env.host });
