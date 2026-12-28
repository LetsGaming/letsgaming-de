/**
 * The visit assembler: groups requests from one client into a visit, in memory,
 * and turns the visit into counters when it ends.
 *
 * The grouping key is an HMAC of the client address and user agent under a random
 * salt that exists only in this process and is replaced every Berlin day. The key,
 * the address and the user agent are never written anywhere: not to the store, not
 * to a log, not into a counter key. When a visit closes, `visitCounters` in
 * @lg/core is the only path to the store, and it emits coarse, allow-listed values.
 *
 * Consequences that are accepted and shown on the dashboard: a restart ends every
 * open visit early, a visit cannot span midnight, and two people behind one
 * address with the same browser are one visit.
 */

import { createHmac, randomBytes } from "node:crypto";
import {
  AREA,
  HOUR_GRAIN_VISIT_DIMENSIONS,
  MAX_OPEN_VISITS,
  MAX_VISIT_PAGES,
  VISIT_IDLE_MS,
  classifyVisit,
  isHumanClass,
  pathKey,
  visitCounters,
  type Goal,
  type HitRecord,
  type VisitDimension,
} from "@lg/core";
import { ROLLUP_TIME_ZONE, bucketDay, hourBucket, localDayStartMs, type HourlyHit } from "@lg/db";
import { parseUserAgent, pathOf, referrerKeyOf, type ParsedUA } from "./normalize.js";
import { HEADER_RULE, SOFT_REASONS, signalOf } from "./signals.js";
import { sourceOf } from "./source.js";

const HOUR_MS = 3_600_000;
/** Page requests a person does not make in one minute. */
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_PAGES = 30;
/**
 * Distinct visitors remembered per day. The set only has to tell "seen today"
 * from "new", so past this size new visitors are no longer counted instead of
 * the set growing with whatever a flood of forged clients sends.
 */
const MAX_COUNTED_VISITORS = 100_000;
/** A single visit never writes more request counters than this. */
const MAX_REQUEST_COUNTERS = 1000;

/** Requests the page itself makes once its script runs. */
const FUNCTIONAL_API = /^\/api\/(presence|module\/|music\/day|playtime\/day)/;
const GOAL_ROUTES: readonly { path: RegExp; goal: Goal }[] = [
  { path: /^\/api\/contact$/, goal: "contact" },
  { path: /^\/api\/guestbook$/, goal: "guestbook" },
  { path: /^\/api\/reactions\/wave$/, goal: "wave" },
];
/** Named clicks that leave the site for a profile or a repository. */
const OUTBOUND_CLICKS: ReadonlySet<string> = new Set(["social", "github-profile", "hero-github", "project", "featured"]);

export interface ApiCall {
  ip: string;
  ua: string;
  method: string;
  path: string;
  status: number;
}

export interface ScriptEvent {
  dimension: string;
  key: string;
}

export interface VisitAssemblerOptions {
  record: (hits: HourlyHit[]) => void;
  ownHost?: string;
  expectCdn?: boolean;
  /** Whether an address belongs to a cloud provider. */
  datacenter?: (ip: string) => boolean;
  /** True or false when the operator of a declared crawler publishes its addresses, null when not. */
  verify?: (ua: string, ip: string) => boolean | null;
  /** Upper bound of the per-day visitor set. Defaults to MAX_COUNTED_VISITORS. */
  maxCountedVisitors?: number;
  /** How long a visit stays open without a request. Defaults to VISIT_IDLE_MS. */
  idleMs?: number;
  /** The area id served at `/` (the first nav entry). Defaults to the launch home area. */
  homeArea?: () => string;
  now?: () => number;
}

interface OpenVisit {
  first: number;
  last: number;
  pages: string[];
  pageCount: number;
  requests: number;
  source: string;
  referrer: string;
  agent: ParsedUA | null;
  declared?: { family: string; rule: string };
  verified?: boolean | null;
  reasons: Set<string>;
  navHeaders: boolean;
  rendered: boolean;
  /** The script reported at least once, so the span says something about the stay. */
  reported: boolean;
  windowless: boolean;
  datacenter: boolean;
  interacted: boolean;
  goals: Set<Goal>;
  recentPages: number[];
}

/**
 * One spelling per address. The web app and the API can see the same client as an
 * IPv4-mapped IPv6 address on one side and plain IPv4 on the other, and loopback
 * as either family.
 */
const sameAddress = (ip: string): string => {
  const plain = ip.trim().toLowerCase().replace(/^::ffff:/, "");
  return plain === "::1" ? "127.0.0.1" : plain;
};

/** The hour bucket that stands for a whole Berlin day: local noon, on any day length. */
export function dayGrainBucket(ms: number): string {
  const day = bucketDay(hourBucket(ms), ROLLUP_TIME_ZONE);
  return hourBucket(localDayStartMs(day, ROLLUP_TIME_ZONE) + 12 * HOUR_MS);
}

const bucketFor = (dimension: VisitDimension, ms: number): string =>
  HOUR_GRAIN_VISIT_DIMENSIONS.includes(dimension) ? hourBucket(ms) : dayGrainBucket(ms);

export interface VisitAssembler {
  /** A page request reported by the web app. */
  hit(record: HitRecord): void;
  /** A public API request the server answered itself. */
  api(call: ApiCall): void;
  /**
   * Events the in-page script posted. False when they should not be counted
   * either: the visit looks like a program's and no input says otherwise.
   */
  script(ip: string, ua: string, events: readonly ScriptEvent[]): boolean;
  /** A browser asked for the image only a rendered page asks for. */
  rendered(ip: string, ua: string): void;
  /** Drop a client's open visit without counting it: they have objected. */
  forget(ip: string, ua: string): void;
  /** Close visits that have been idle too long. */
  sweep(): void;
  /** Close every open visit (shutdown, day change). */
  flush(): void;
  readonly openCount: number;
}

export function createVisitAssembler(options: VisitAssemblerOptions): VisitAssembler {
  const now = options.now ?? Date.now;
  const idleMs = options.idleMs ?? VISIT_IDLE_MS;
  const open = new Map<string, OpenVisit>();
  const countedVisitors = new Set<string>();
  let salt = randomBytes(32);
  let saltDay = bucketDay(hourBucket(now()), ROLLUP_TIME_ZONE);

  const keyOf = (ip: string, ua: string): string =>
    createHmac("sha256", salt).update(sameAddress(ip)).update("\n").update(ua).digest("base64");

  const close = (key: string, visit: OpenVisit): void => {
    open.delete(key);
    const person = visit.interacted || (visit.rendered && !visit.windowless);
    const botReasons = [...visit.reasons].filter((r) => !(person && SOFT_REASONS.has(r)));
    const verdict = classifyVisit({
      ...(visit.declared ? { declared: visit.declared } : {}),
      ...(visit.verified !== undefined ? { verified: visit.verified } : {}),
      botReasons,
      navHeaders: visit.navHeaders,
      rendered: visit.rendered,
      windowless: visit.windowless,
      datacenter: visit.datacenter,
      interacted: visit.interacted,
    });
    const human = isHumanClass(verdict.class);
    const hits: HourlyHit[] = [];
    const requests = Math.min(visit.requests, MAX_REQUEST_COUNTERS);

    // A browser that was never served a page (a dead link, nothing else) made
    // requests but no visit.
    if (visit.pageCount === 0 && (human || verdict.class === "unknown")) {
      for (let i = 0; i < requests; i++) hits.push({ bucket: hourBucket(visit.first), dimension: "req", key: "no_page" });
      if (hits.length) options.record(hits);
      return;
    }

    const counters = visitCounters({
      verdict,
      pages: visit.pages,
      pageCount: visit.pageCount,
      source: visit.source,
      referrer: visit.referrer,
      device: visit.agent?.device ?? "desktop",
      browser: visit.agent?.browser ?? "Other",
      os: visit.agent?.os ?? "Other",
      goals: [...visit.goals],
      durationMs: visit.reported || visit.pageCount > 1 ? visit.last - visit.first : null,
    });
    for (const c of counters) hits.push({ bucket: bucketFor(c.dimension, visit.first), dimension: c.dimension, key: c.key });
    for (let i = 0; i < requests; i++) hits.push({ bucket: hourBucket(visit.first), dimension: "req", key: verdict.class });
    if (human && !countedVisitors.has(key)) {
      if (countedVisitors.size < (options.maxCountedVisitors ?? MAX_COUNTED_VISITORS)) {
        countedVisitors.add(key);
        hits.push({ bucket: dayGrainBucket(visit.first), dimension: "visitors", key: "all" });
      } else {
        // Not counted, and said so: the dashboard lists this next to the requests.
        hits.push({ bucket: hourBucket(visit.first), dimension: "req", key: "visitor_cap" });
      }
    }
    options.record(hits);
  };

  const flush = (): void => {
    for (const [key, visit] of [...open]) close(key, visit);
  };

  /** A new Berlin day gets a new salt, so no key outlives the day it was made on. */
  const rotate = (): void => {
    const day = bucketDay(hourBucket(now()), ROLLUP_TIME_ZONE);
    if (day === saltDay) return;
    flush();
    countedVisitors.clear();
    salt = randomBytes(32);
    saltDay = day;
  };

  const live = (key: string): OpenVisit | undefined => {
    const visit = open.get(key);
    if (!visit) return undefined;
    if (now() - visit.last > idleMs) {
      close(key, visit);
      return undefined;
    }
    return visit;
  };

  /** An objection covers what is still in memory too, not only what comes next. */
  const forget = (ip: string, ua: string): void => {
    rotate();
    open.delete(keyOf(ip, ua));
  };

  const start = (key: string): OpenVisit => {
    if (open.size >= MAX_OPEN_VISITS) {
      const oldest = open.entries().next().value;
      if (oldest) close(oldest[0], oldest[1]);
    }
    const t = now();
    const visit: OpenVisit = {
      first: t,
      last: t,
      pages: [],
      pageCount: 0,
      requests: 0,
      source: "direct",
      referrer: "direct",
      agent: null,
      reasons: new Set(),
      navHeaders: false,
      rendered: false,
      reported: false,
      windowless: false,
      datacenter: false,
      interacted: false,
      goals: new Set(),
      recentPages: [],
    };
    open.set(key, visit);
    return visit;
  };

  /**
   * A move inside an open page, reported by the site's data request or by the
   * script. Both report the same move, and the first page is already there from
   * its page load, so a page equal to the last one is not a new page.
   */
  const addMove = (visit: OpenVisit, page: string): void => {
    if (visit.pageCount === 0 || visit.pages[visit.pages.length - 1] === page) return;
    visit.last = now();
    visit.pageCount++;
    if (visit.pages.length < MAX_VISIT_PAGES) visit.pages.push(page);
  };
  const homeArea = (): string => options.homeArea?.() ?? AREA.home;

  return {
    get openCount() {
      return open.size;
    },

    hit(record) {
      rotate();
      if (record.soft) {
        if (record.objection) return forget(record.ip, record.ua);
        const visit = live(keyOf(record.ip, record.ua));
        if (visit) addMove(visit, pathKey(pathOf(record.path)));
        return;
      }
      const signal = signalOf(record, {
        ...(options.ownHost ? { ownHost: options.ownHost } : {}),
        expectCdn: options.expectCdn === true,
      });
      if (signal.kind === "ignored") return;

      // An objection means no grouping at all. The request is still counted, as
      // automation when it says or shows that it is, otherwise as one anonymous total.
      if (record.objection) {
        forget(record.ip, record.ua);
        const key = signal.declared ? "auto" : signal.kind === "automated" ? "likely_auto" : "objection";
        options.record([{ bucket: hourBucket(now()), dimension: "req", key }]);
        return;
      }

      const key = keyOf(record.ip, record.ua);
      const visit = live(key) ?? start(key);
      const t = now();
      visit.last = t;
      visit.requests++;
      for (const reason of signal.botReasons) visit.reasons.add(reason);
      if (signal.declared && !visit.declared) {
        visit.declared = signal.declared;
        visit.verified = options.verify ? options.verify(record.ua, record.ip) : null;
      }
      if (signal.navHeaders) visit.navHeaders = true;
      if (signal.kind !== "page") return;

      if (visit.pageCount === 0) {
        visit.referrer = referrerKeyOf(record.path, record.referrer, options.ownHost);
        visit.source = sourceOf(visit.referrer);
        visit.agent = parseUserAgent(record.ua);
        visit.datacenter = options.datacenter?.(record.ip) === true;
      }
      visit.pageCount++;
      if (visit.pages.length < MAX_VISIT_PAGES) visit.pages.push(pathKey(pathOf(record.path)));
      visit.recentPages = visit.recentPages.filter((at) => t - at < RATE_WINDOW_MS);
      visit.recentPages.push(t);
      if (visit.recentPages.length > RATE_MAX_PAGES) visit.reasons.add(HEADER_RULE.rate);
    },

    forget,

    rendered(ip, ua) {
      rotate();
      const visit = live(keyOf(ip, ua));
      if (!visit) return;
      visit.last = now();
      visit.rendered = true;
    },

    api(call) {
      rotate();
      // Never opens a visit: the site's own server also calls the API, and a page
      // the web app did not report has nothing to attach to.
      const visit = live(keyOf(call.ip, call.ua));
      if (!visit) return;
      visit.last = now();
      const path = pathOf(call.path);
      if (call.method === "GET" && FUNCTIONAL_API.test(path)) visit.rendered = true;
      if (call.method === "POST" && call.status >= 200 && call.status < 300) {
        const goal = GOAL_ROUTES.find((r) => r.path.test(path))?.goal;
        if (goal) visit.goals.add(goal);
      }
    },

    script(ip, ua, events) {
      rotate();
      const visit = live(keyOf(ip, ua));
      if (!visit) return true;
      visit.last = now();
      visit.rendered = true;
      visit.reported = true;
      for (const e of events) {
        if (e.dimension === "input" && e.key === "hidden") continue;
        if (e.dimension === "tab") addMove(visit, e.key === homeArea() ? "/" : pathKey(`/${e.key}`));
        else if (e.dimension === "input") visit.interacted = true;
        else if (e.dimension === "automation" && e.key === "windowless") visit.windowless = true;
        else if (e.dimension === "automation") visit.reasons.add(HEADER_RULE.webdriver);
        else if (e.dimension === "click" && OUTBOUND_CLICKS.has(e.key)) visit.goals.add("outbound");
      }
      const doubted = visit.windowless || visit.datacenter || visit.reasons.has(HEADER_RULE.webdriver);
      return visit.interacted || !doubted;
    },

    sweep() {
      rotate();
      const t = now();
      for (const [key, visit] of [...open]) if (t - visit.last > idleMs) close(key, visit);
    },

    flush,
  };
}
