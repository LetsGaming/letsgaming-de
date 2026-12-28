import { buildApp } from "./app.js";
import { loadEnv } from "./env.js";
import { getStore } from "./store.js";
import { PRESENCE_SAMPLE_SCHEDULE, DEFAULT_TIMEZONE } from "@lg/core";
import { PresenceSampler } from "./sync/presence-sampler.js";
import { SyncRunner } from "./sync/runner.js";
import { skipWhileRunning, tracked } from "./sync/tracked.js";
import { resolveGameMetadata } from "./sync/game-metadata.js";
import { resolveGameImages } from "./sync/game-images.js";
import { createCrawlerVerifier } from "./analytics/verify-bots.js";
import { createDatacenterList } from "./analytics/datacenter.js";
import cron from "node-cron";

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
// Cloud provider ranges: a silent visit from a server's address is not counted as a person.
const datacenters = createDatacenterList();
const refreshDatacenters = () =>
  void datacenters.refresh().then(({ loaded, failed }) => {
    app.log.info(`[analytics] data-centre ranges loaded: ${loaded.join(", ") || "none"}${failed.length ? `; failed: ${failed.join(", ")}` : ""}`);
  });
const app = await buildApp(store, env, {
  runner,
  verifyCrawler: (ua, ip) => crawlers.verify(ua, ip),
  isDatacenter: (ip) => datacenters.has(ip),
});
if (env.analyticsIngestKey) {
  refreshCrawlers();
  refreshDatacenters();
} else {
  app.log.warn("[analytics] ANALYTICS_INGEST_KEY is not set: visits are not measured.");
}
const crawlerTask = env.analyticsIngestKey
  ? cron.schedule(CRAWLER_RANGES_SCHEDULE, () => {
      refreshCrawlers();
      refreshDatacenters();
    })
  : undefined;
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


const shutdown = async (signal: string) => {
  app.log.info(`${signal} received, shutting down`);
  runner.stop();
  sampler.stop();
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
