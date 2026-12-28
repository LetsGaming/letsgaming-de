#!/usr/bin/env -S node --import tsx
/**
 * Seeds an already-migrated store (see `scripts/dev-up.mjs` at the repo root)
 * with realistic mock data for everything the server itself doesn't already
 * populate on boot.
 *
 * `openStore()` (called from `apps/server/src/index.ts` on every boot) already
 * handles the baseline: schema migrations, the launch `site_content`/`site_ia`
 * seed (`seedIfEmpty`), and, since `NODE_ENV` isn't `production` in dev, the
 * sync worker's deterministic GitHub/Wakapi mocks (`useMocks: !isProduction` in
 * `sync/runner.ts`), which populate repos, languages, the contribution graph,
 * and coding-time. None of that needs redoing here.
 *
 * What's left is the data that only ever arrives from a live Discord/Lanyard
 * connection (`PresenceSampler`), a real visitor (the guestbook form, the
 * `/api/pulse` beacon), or a production reverse-proxy access log: all
 * unreachable in an offline dev session:
 *   - `presence_sessions` (game/streaming/custom activity): the Played module,
 *     its heatmap, and Wrapped's game rankings.
 *   - `music_plays` (Spotify listening): the Listening module and Wrapped's
 *     music rankings.
 *   - `guestbook`: a mix of approved (public pagination) and pending
 *     (moderation queue) entries.
 *   - `analytics_hourly` (log-derived traffic + beacon engagement): the CMS
 *     analytics dashboard. Without this the dashboard renders, but every
 *     chart and top-list is empty, which isn't a state a real install is ever
 *     in for long, so it's as untestable here as an empty guestbook would be.
 *
 * Meant to run once against a freshly created dev database: dev-up.mjs always
 * starts from an empty file, so it doesn't check for existing rows first.
 *
 * Usage: DB_PATH=<path> tsx scripts/seed-mock-data.ts
 */
import { hourBucket, localDayStartMs, openStore, shiftDay, zonedParts, type AnalyticsDimension, type HourlyHit, type Store } from "@lg/db";
import {
  CLICK_ACTIONS,
  DWELL_BUCKETS,
  GuestbookStatus,
  LAUNCH_NAV,
  VISIT_TRIGGERS,
  type ClosedVisit,
  type Goal,
  SCROLL_DEPTHS,
  THEMES,
  VIEWPORT_BUCKETS,
  classifyVisit,
  dwellKey,
  scrollKey,
  sessionTabsBucket,
  transitionKey,
  visitCounters,
  type MusicPlay,
  type PresenceCategory,
} from "@lg/core";
import { BOT_FAMILY } from "../src/analytics/agent.js";
import { PROBE_FAMILY } from "../src/analytics/probe.js";
import { dayGrainBucket } from "../src/analytics/visits.js";

/** What a browser with nothing odd about it shows, and what a request nobody rendered shows. */
const BROWSER = { botReasons: [], navHeaders: true, windowless: false, datacenter: false };
const SILENT = { botReasons: [], navHeaders: false, rendered: false, windowless: false, datacenter: false, interacted: false };

/** What one page view wrote under the old request-based method. */
const OLD_PAGE_VIEW_DIMENSIONS = ["path", "referrer", "browser", "os", "device"] as const;

const dbPath = process.env.DB_PATH;
if (!dbPath) {
  console.error("seed-mock-data: DB_PATH is not set.");
  process.exit(1);
}

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

/** Deterministic-ish PRNG (mulberry32) so re-running produces the same-shaped
 *  data: makes a seeded session reproducible for screenshots/bug reports. */
function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(20260908);
const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)]!;
const int = (min: number, max: number): number => min + Math.floor(rand() * (max - min + 1));

function seedGuestbook(store: Store): void {
  const entries: { name: string; message: string; approve: boolean }[] = [
    { name: "Mara K.", message: "Love the new site, the code section is so clean!", approve: true },
    { name: "Jonas", message: "Zufällig hier gelandet, aber richtig schön gemacht. Weiter so!", approve: true },
    { name: "Priya", message: "The presence widget is such a fun little detail.", approve: true },
    { name: "Tobi", message: "Grüße aus Köln 👋 schönes Home-Lab-Setup!", approve: true },
    { name: "Sam R.", message: "Found your plantcare-tracker repo, exactly what I needed as a reference.", approve: true },
    { name: "Lena", message: "Die Gästebuch-Funktion ist ein netter Retro-Touch.", approve: true },
    { name: "Devon", message: "Clean interfaces indeed, the whole site loads instantly.", approve: true },
    { name: "Nina B.", message: "Bin auch Fachinformatikerin, cool das hier zu sehen!", approve: true },
    { name: "Chris", message: "The LED shelf project sounds awesome, got any writeups?", approve: true },
    { name: "Yuki", message: "Stumbled in from GitHub, great use of a self-hosted CMS.", approve: true },
    { name: "Benjamin", message: "Schönen guten Tag! Netter Blog.", approve: true },
    { name: "Aisha", message: "This is exactly the kind of personal site the web needs more of.", approve: true },
    { name: "spam-bot9000", message: "CHEAP WATCHES CLICK HERE http://example.invalid", approve: false },
    { name: "Marcel", message: "Hey, gerade erst entdeckt, bin gespannt was als nächstes kommt.", approve: false },
    { name: "Olive", message: "Testing the guestbook, hope this shows up in moderation!", approve: false },
  ];

  entries.forEach((entry, i) => {
    const createdAt = new Date(Date.now() - (entries.length - i) * HOUR_MS * int(3, 9)).toISOString();
    const id = store.guestbook.add({ name: entry.name, message: entry.message, createdAt, flags: [], score: 0 });
    if (entry.approve) store.guestbook.setStatus(id, GuestbookStatus.Approved);
  });
  const approved = entries.filter((e) => e.approve).length;
  console.log(`[seed] guestbook: ${entries.length} entries (${approved} approved, ${entries.length - approved} pending)`);
}

function seedPlaySessions(store: Store): void {
  const games = ["Balatro", "Hollow Knight", "Baldur's Gate 3", "Stardew Valley", "Slay the Spire", "plantcare-tracker (dev build)"];
  const customStatuses = ["☕ debugging", "🌱 watering the monstera", "🔧 soldering something"];
  const streamingApps = ["OBS Studio"];

  const windowDays = 21;
  let sessions = 0;
  for (let d = 0; d < windowDays; d++) {
    const dayStart = Date.now() - d * DAY_MS;
    // Most days have some activity, a few are quiet: a real playtime ledger
    // never has a perfectly full strip.
    if (rand() < 0.2) continue;

    const gameCount = int(1, 2);
    for (let g = 0; g < gameCount; g++) {
      const startedAt = new Date(dayStart - int(1, 20) * HOUR_MS);
      const minutes = int(20, 150);
      const seenAt = new Date(startedAt.getTime() + minutes * 60_000);
      store.sessions.observe({
        category: "game" as PresenceCategory,
        name: pick(games),
        startedAt: startedAt.toISOString(),
        seenAt: seenAt.toISOString(),
        startedExact: true,
      });
      sessions++;
    }

    if (rand() < 0.15) {
      const startedAt = new Date(dayStart - int(1, 20) * HOUR_MS);
      const seenAt = new Date(startedAt.getTime() + int(15, 90) * 60_000);
      store.sessions.observe({
        category: "streaming" as PresenceCategory,
        name: pick(streamingApps),
        startedAt: startedAt.toISOString(),
        seenAt: seenAt.toISOString(),
        startedExact: true,
      });
      sessions++;
    }

    if (rand() < 0.3) {
      const startedAt = new Date(dayStart - int(1, 20) * HOUR_MS);
      const seenAt = new Date(startedAt.getTime() + int(10, 60) * 60_000);
      store.sessions.observe({
        category: "custom" as PresenceCategory,
        name: pick(customStatuses),
        startedAt: startedAt.toISOString(),
        seenAt: seenAt.toISOString(),
        startedExact: true,
      });
      sessions++;
    }
  }
  console.log(`[seed] presence_sessions: ${sessions} sessions across ${windowDays} days`);
}

function seedMusicPlays(store: Store): void {
  const tracks: Omit<MusicPlay, "startedAt" | "seenAt">[] = [
    { trackId: "t1", song: "Bloom", artist: "Odesza", album: "In Return" },
    { trackId: "t2", song: "Redbone", artist: "Childish Gambino", album: "Awaken, My Love!" },
    { trackId: "t3", song: "Midnight City", artist: "M83", album: "Hurry Up, We're Dreaming" },
    { trackId: "t4", song: "Instant Crush", artist: "Daft Punk, Julian Casablancas", album: "Random Access Memories" },
    { trackId: "t5", song: "Silver Springs", artist: "Fleetwood Mac", album: "Rumours" },
    { trackId: "t6", song: "Feel Good Inc.", artist: "Gorillaz", album: "Demon Days" },
    { trackId: "t7", song: "Are You Bored Yet?", artist: "Wallows, Clairo" },
    { trackId: "t8", song: "Loom", artist: "Bonobo, WhoMadeWho", album: "Fragments" },
  ];

  const windowDays = 18;
  let plays = 0;
  for (let d = 0; d < windowDays; d++) {
    if (rand() < 0.25) continue;
    const dayStart = Date.now() - d * DAY_MS;
    const playCount = int(1, 4);
    for (let p = 0; p < playCount; p++) {
      const track = pick(tracks);
      const startedAt = new Date(dayStart - int(1, 22) * HOUR_MS);
      const minutes = int(2, 5);
      const seenAt = new Date(startedAt.getTime() + minutes * 60_000);
      store.music.observe({
        ...track,
        startedAt: startedAt.toISOString(),
        seenAt: seenAt.toISOString(),
      });
      plays++;
    }
  }
  console.log(`[seed] music_plays: ${plays} plays across ${windowDays} days`);
}

/**
 * Seeds `analytics_hourly` for the CMS analytics dashboard, in both worlds it
 * shows: the last 30 days carry visit-model counters written the way the
 * visit assembler writes them (`visits.ts`), and the days before that carry only
 * the request-based counters the old access-log ingest wrote, so the legacy view
 * has history and the first day of the visit model has a "since" to compare with.
 *
 * Section ids for the script dimensions come from `LAUNCH_NAV` (skipping the
 * hidden blog area) rather than being hard-coded, so this stays valid if the nav
 * ever changes.
 */
const VISIT_MODEL_DAYS = 30;
const OLD_METHOD_DAYS = 30;
const SPIKE_DAYS_AGO = 9;
const BERLIN = "Europe/Berlin";

type Hits = HourlyHit[];
const push = (hits: Hits, bucket: string, dimension: AnalyticsDimension, key: string): void => {
  hits.push({ bucket, dimension, key });
};

/** Weighted choice: `[value, weight]` pairs. */
function weighted<T>(options: readonly (readonly [T, number])[]): T {
  const total = options.reduce((n, [, w]) => n + w, 0);
  let r = rand() * total;
  for (const [value, w] of options) {
    r -= w;
    if (r < 0) return value;
  }
  return options[options.length - 1]![0];
}

function seedOldMethod(hits: Hits, firstDay: string): { days: number; pageviews: number } {
  const sections = LAUNCH_NAV.filter((n) => !n.hidden).map((n) => n.id);
  const paths = ["/", "/code", "/life", "/about", "/datenschutz", "/docs", "/docs/api", "/docs/guides/extending", "/docs/concepts/the-cms"];
  const referrers = [
    "direct", "direct", "direct",
    "github.com", "www.reddit.com", "news.ycombinator.com",
    "t.co", "discord.com", "www.google.com", "www.bing.com",
  ];
  const browsers = ["Chrome", "Chrome", "Firefox", "Safari", "Edge", "Other"];
  const osList = ["Windows", "Windows", "macOS", "Linux", "iOS", "Android", "Other"];
  const devices = ["desktop", "desktop", "desktop", "mobile"];
  const botKeys = Object.values(BOT_FAMILY);
  const probeKeys = Object.values(PROBE_FAMILY);
  const projects = ["plantcare-tracker", "LED-Controller-Websocket", "homelab"];

  /** Distinct sections a mock visit touched, in visiting order. */
  const sampleSections = (n: number): string[] => {
    const pool = [...sections];
    const result: string[] = [];
    for (let i = 0; i < n && pool.length; i++) {
      result.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]!);
    }
    return result;
  };

  let pageviews = 0;
  for (let d = 0; d < OLD_METHOD_DAYS; d++) {
    const day = shiftDay(firstDay, -d);
    for (let h = 0; h < 24; h++) {
      const bucket = `${day}T${String(h).padStart(2, "0")}`;

      // Quiet overnight (UTC), busier the rest of the day.
      const activity = h >= 5 && h <= 22 ? 1 : 0.25;

      const views = Math.round(int(1, 6) * activity * (0.5 + rand()));
      for (let i = 0; i < views; i++) {
        const view: Partial<Record<(typeof OLD_PAGE_VIEW_DIMENSIONS)[number], string>> = {
          path: pick(paths),
          browser: pick(browsers),
          os: pick(osList),
          device: pick(devices),
        };
        if (rand() < 0.7) view.referrer = pick(referrers);
        for (const dimension of OLD_PAGE_VIEW_DIMENSIONS) {
          if (view[dimension]) push(hits, bucket, dimension, view[dimension]);
        }
        pageviews++;
      }

      // Engagement as the old script reported it, including the counters it has since stopped sending.
      const visits = Math.round(int(0, 3) * activity);
      for (let v = 0; v < visits; v++) {
        const visited = sampleSections(int(1, sections.length));
        for (const section of visited) {
          push(hits, bucket, "tab", section);
          push(hits, bucket, "dwell", dwellKey(section, pick(DWELL_BUCKETS)));
          if (rand() < 0.7) push(hits, bucket, "scroll", scrollKey(section, pick(SCROLL_DEPTHS)));
        }
        for (let i = 1; i < visited.length; i++) {
          push(hits, bucket, "transition", transitionKey(visited[i - 1]!, visited[i]!));
        }
        push(hits, bucket, "exit", visited[visited.length - 1]!);
        push(hits, bucket, "session_tabs", sessionTabsBucket(visited.length));
        push(hits, bucket, "session_dwell", pick(DWELL_BUCKETS));
        if (rand() < 0.3) push(hits, bucket, "click", pick(CLICK_ACTIONS));
        if (rand() < 0.2) push(hits, bucket, "project", pick(projects));
        push(hits, bucket, "viewport", pick(VIEWPORT_BUCKETS));
        push(hits, bucket, "theme", pick(THEMES));
      }

      // Crawlers and uptime pings hit constantly; scan bursts are occasional.
      if (rand() < 0.5) push(hits, bucket, "bot", pick(botKeys));
      if (rand() < 0.1) {
        const family = pick(probeKeys);
        const burst = int(2, 6);
        for (let i = 0; i < burst; i++) push(hits, bucket, "probe", family);
      }
    }
  }
  return { days: OLD_METHOD_DAYS, pageviews };
}

const AREA_OF_PATH: Record<string, string> = { "/": "home", "/code": "code", "/life": "life", "/about": "about" };
const SITE_PAGES = ["/", "/code", "/life", "/about", "/docs", "/docs/guides/extending", "/datenschutz"] as const;
const HUMAN_HOURS: readonly (readonly [number, number])[] = [
  [7, 2], [8, 3], [9, 4], [10, 5], [11, 5], [12, 6], [13, 5], [14, 5], [15, 5], [16, 5], [17, 6],
  [18, 7], [19, 8], [20, 9], [21, 9], [22, 7], [23, 4], [0, 2], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [6, 1],
];
const SEARCH_HOSTS = ["www.google.com", "www.google.com", "www.google.com", "duckduckgo.com", "www.bing.com"] as const;
const AUTOMATION_REASONS = ["probe-wordpress", "probe-secrets-dotfile", "hdr-no-fetch-metadata", "hdr-no-accept-language"] as const;
const projects = ["plantcare-tracker", "LED-Controller-Websocket", "homelab"];

function pagesOfVisit(): string[] {
  const pages: string[] = [weighted([["/", 48], ["/code", 20], ["/life", 10], ["/about", 7], ["/docs", 9], ["/docs/guides/extending", 4], ["/datenschutz", 2]])];
  while (pages.length < 6 && rand() < 0.55 - pages.length * 0.07) {
    const here = pages[pages.length - 1]!;
    const next = weighted(
      (SITE_PAGES as readonly string[]).map((p) => [p, p === here ? 0 : p === "/code" ? 5 : p === "/life" ? 4 : p === "/datenschutz" ? 0.3 : 2] as const),
    );
    pages.push(next);
  }
  return pages;
}

function seedVisitModel(hits: Hits, today: string, now: number): { human: number; automated: number } {
  const nav = LAUNCH_NAV.filter((n) => !n.hidden);
  const modulesOf = new Map<string, readonly string[]>(nav.map((n) => [n.id, n.modules ?? []]));
  let human = 0;
  let automated = 0;

  for (let k = VISIT_MODEL_DAYS - 1; k >= 0; k--) {
    const day = shiftDay(today, -k);
    const dayStart = localDayStartMs(day, BERLIN);
    const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
    const factor = weekday === 6 ? 0.7 : weekday === 0 ? 0.8 : 1;
    const spike = k === SPIKE_DAYS_AGO;
    const humans = spike ? 70 : Math.round(int(5, 17) * factor);
    const unknowns = Math.round(humans * (0.1 + rand() * 0.15));
    const bots = Math.round(humans * (2.5 + rand() * 3));

    const at = (): number => {
      const localHour = weighted(HUMAN_HOURS);
      return dayStart + (localHour * 60 + int(0, 59)) * 60_000;
    };
    const record = (ms: number, visit: ClosedVisit, requests: number): void => {
      if (ms > now) return;
      for (const c of visitCounters(visit)) {
        push(hits, c.dimension === "v_class" ? hourBucket(ms) : dayGrainBucket(ms), c.dimension, c.key);
      }
      for (let i = 0; i < requests; i++) push(hits, hourBucket(ms), "req", visit.verdict.class);
    };
    const blank = { pages: [] as string[], pageCount: 0, source: "direct", referrer: "direct", device: "desktop", browser: "Other", os: "Other", goals: [] as Goal[], durationMs: 0 };

    for (let i = 0; i < humans; i++) {
      const ms = at();
      const interacted = rand() < 0.38;
      const verdict = classifyVisit({ ...BROWSER, rendered: interacted || rand() < 0.8, interacted });
      const mobile = rand() < 0.35;
      const source = spike && rand() < 0.7 ? "referral" : weighted([["direct", 46], ["search", 32], ["social", 9], ["referral", 11], ["campaign", 2]] as const);
      const referrer = spike && source === "referral" && rand() < 0.9
        ? "news.ycombinator.com"
        : source === "search" ? pick(SEARCH_HOSTS)
        : source === "social" ? pick(["t.co", "www.reddit.com"])
        : source === "referral" ? pick(["github.com", "news.ycombinator.com", "discord.com"])
        : source === "campaign" ? "utm:newsletter"
        : "direct";
      const pages = spike && source === "referral" ? ["/code", ...pagesOfVisit().slice(1)] : pagesOfVisit();
      const goals: Goal[] = [];
      if (rand() < 0.04) goals.push("contact");
      if (rand() < 0.03) goals.push("guestbook");
      if (rand() < 0.03) goals.push("wave");
      if (rand() < 0.1) goals.push("outbound");
      const visit: ClosedVisit = {
        verdict,
        pages,
        pageCount: pages.length,
        source,
        referrer,
        device: mobile ? "mobile" : "desktop",
        browser: mobile ? weighted([["Safari", 6], ["Chrome", 4]] as const) : weighted([["Chrome", 50], ["Firefox", 25], ["Edge", 10], ["Safari", 12]] as const),
        os: mobile ? weighted([["iOS", 6], ["Android", 4]] as const) : weighted([["Windows", 55], ["macOS", 25], ["Linux", 20]] as const),
        goals,
        durationMs: interacted ? int(8, 420) * 1000 : int(1, 20) * 1000,
      };
      record(ms, visit, pages.length + int(0, 2));
      if (ms <= now && !(rand() < 0.1)) push(hits, dayGrainBucket(ms), "visitors", "all");
      human++;

      // What the in-page script reports for a visit that ran it.
      if (ms > now || !verdict.reasons.includes("interaction") && !verdict.reasons.includes("page-rendered")) continue;
      const bucket = hourBucket(ms);
      push(hits, bucket, "viewport", mobile ? "mobile" : weighted([["desktop", 9], ["tablet", 1]] as const));
      if (interacted) push(hits, bucket, "visit", pick(VISIT_TRIGGERS));
      for (const page of pages) {
        const area = AREA_OF_PATH[page];
        if (!area) continue;
        push(hits, bucket, "tab", area);
        if (!interacted) continue;
        push(hits, bucket, "dwell", dwellKey(area, pick(DWELL_BUCKETS)));
        if (rand() < 0.7) push(hits, bucket, "scroll", scrollKey(area, pick(SCROLL_DEPTHS)));
        const modules = modulesOf.get(area) ?? [];
        if (modules.length > 0 && rand() < 0.8) push(hits, bucket, "module", pick(modules));
        if (area === "code" && rand() < 0.4) push(hits, bucket, "project", pick(projects));
      }
      if (interacted && rand() < 0.35) push(hits, bucket, "click", pick(CLICK_ACTIONS));
    }

    for (let i = 0; i < unknowns; i++) {
      record(at(), { ...blank, verdict: classifyVisit(SILENT) }, 1);
    }

    for (let i = 0; i < bots; i++) {
      const ms = dayStart + int(0, 1439) * 60_000;
      const kind = weighted([["search", 30], ["ai", 20], ["other", 50]] as const);
      const verdict = classifyVisit(
        kind === "search"
          ? { declared: { family: BOT_FAMILY.search, rule: "ua-search-engine" }, verified: true, ...SILENT }
          : kind === "ai"
            ? { declared: { family: BOT_FAMILY.ai, rule: "ua-ai-crawler" }, verified: null, ...SILENT }
            : { botReasons: [pick(AUTOMATION_REASONS), ...(rand() < 0.4 ? [pick(AUTOMATION_REASONS)] : [])], navHeaders: false, rendered: false, windowless: false, datacenter: false, interacted: false },
      );
      record(ms, { ...blank, verdict }, int(1, 5));
      automated++;
    }
  }
  return { human, automated };
}

function seedAnalytics(store: Store): void {
  const hits: Hits = [];
  const now = Date.now();
  const today = zonedParts(now, BERLIN).day;
  const old = seedOldMethod(hits, shiftDay(today, -VISIT_MODEL_DAYS));
  const model = seedVisitModel(hits, today, now);
  store.analytics.recordHourly(hits);
  console.log(
    `[seed] analytics_hourly: ${hits.length} hits (request counters for ${old.days} days before the visit model, ${old.pageviews} page views; visit counters for ${VISIT_MODEL_DAYS} days, ${model.human} human visits and ${model.automated} automated)`,
  );
}

const store = openStore(dbPath);
try {
  seedGuestbook(store);
  seedPlaySessions(store);
  seedMusicPlays(store);
  seedAnalytics(store);
  console.log("[seed] done.");
} finally {
  store.close();
}
