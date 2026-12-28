/**
 * The visit vocabulary: what the server measures about one visit, how sure it is
 * that a person made it, and which counters a closed visit becomes.
 *
 * A visit exists only in server memory while it is open. This file is the single
 * place that turns a closed visit into stored values, so it is also the privacy
 * filter: only the allow-listed, coarse keys built here can reach the store.
 */

import { DWELL_BUCKETS, dwellBucket, sessionTabsBucket, type DwellBucket } from "./engagement.js";

/** How sure the classifier is, from "a person interacted" to "says it is a program". */
export const VISIT_CLASSES = ["high", "likely", "unknown", "likely_auto", "auto"] as const;
export type VisitClass = (typeof VISIT_CLASSES)[number];

/** The classes counted as estimated human traffic. `unknown` is never added to either side. */
export const HUMAN_CLASSES: readonly VisitClass[] = ["high", "likely"];
export const isHumanClass = (c: VisitClass): boolean => HUMAN_CLASSES.includes(c);

/** Site functions that count as an outcome of a visit. */
export const GOALS = ["contact", "guestbook", "wave", "outbound"] as const;
export type Goal = (typeof GOALS)[number];

/** Reasons a visit landed in a human or unknown class. Automated reasons are classifier rule ids. */
export const EVIDENCE_REASON = {
  interaction: "interaction",
  navHeaders: "nav-headers",
  /** Written by earlier versions; kept so stored history still reads. */
  scriptRan: "script-ran",
  rendered: "page-rendered",
  windowless: "no-screen",
  datacenter: "datacenter",
  none: "no-evidence",
  verified: "crawler-verified",
  declared: "crawler-declared",
  spoofed: "spoofed-crawler",
} as const;

export {
  DAY_GRAIN_DIMENSIONS,
  HOUR_GRAIN_VISIT_DIMENSIONS,
  VISIT_DIMENSIONS,
  type VisitDimension,
} from "./visit-dimensions.js";
import type { VisitDimension } from "./visit-dimensions.js";

export const VISIT_IDLE_MS = 30 * 60 * 1000;
/** Open visits held in memory at once; the oldest is closed early past this. */
export const MAX_OPEN_VISITS = 5000;
/** Pages kept per visit for flows; later pages still count in `v_pages`. */
export const MAX_VISIT_PAGES = 50;

const OTHER_PATH = "(other)";
const PATH_KEY = /^\/[^\s|>]{0,119}$/;

/** A path as a counter key: bounded, and free of the separators keys are built with. */
export function pathKey(path: string): string {
  return PATH_KEY.test(path) ? path : OTHER_PATH;
}

export const flowKey = (from: string, to: string): string => `${from}>${to}`;
export const pairKey = (kind: "es" | "gs" | "ge", a: string, b: string): string => `${kind}|${a}|${b}`;

/** What the classifier knows about a visit when it closes. */
export interface VisitEvidence {
  /** A self-identifying user agent: family and rule id. */
  declared?: { family: string; rule: string };
  /** Address matched the operator's published ranges; null when no list exists for it. */
  verified?: boolean | null;
  /** Rule ids of every automation signal seen on any request of the visit. */
  botReasons: readonly string[];
  /** A page request carried the headers a browser navigation sends. */
  navHeaders: boolean;
  /** A browser rendered the page: its render ping, the script or a data request arrived. */
  rendered: boolean;
  /** The script found a window that no screen holds, as a headless browser has. */
  windowless: boolean;
  /** The address belongs to a cloud provider, where servers live and visitors rarely do. */
  datacenter: boolean;
  /** The script saw a mouse, key or touch event the browser marked as real. */
  interacted: boolean;
}

export interface VisitVerdict {
  class: VisitClass;
  reasons: string[];
  /** Set for automated classes: `<family>:<verified|declared|likely>`. */
  auto?: string;
}

const LIKELY_AUTO_FAMILY = "Unidentified automation";

/**
 * The class of a closed visit. Order matters: a program that says so is the most
 * certain statement available, then any automation signal, and only a visit with
 * neither can be human. A crawler name from an address outside the operator's
 * ranges is a liar, so it drops to likely automated.
 */
export function classifyVisit(e: VisitEvidence): VisitVerdict {
  if (e.declared && e.verified !== false) {
    const status = e.verified === true ? "verified" : "declared";
    return {
      class: "auto",
      reasons: [e.declared.rule, status === "verified" ? EVIDENCE_REASON.verified : EVIDENCE_REASON.declared],
      auto: `${e.declared.family}:${status}`,
    };
  }
  if (e.declared) {
    return {
      class: "likely_auto",
      reasons: [EVIDENCE_REASON.spoofed, e.declared.rule],
      auto: `${e.declared.family}:likely`,
    };
  }
  if (e.botReasons.length > 0) {
    return { class: "likely_auto", reasons: [...new Set(e.botReasons)], auto: `${LIKELY_AUTO_FAMILY}:likely` };
  }
  if (e.interacted) {
    return { class: "high", reasons: [EVIDENCE_REASON.interaction] };
  }
  // Request headers can all be copied, so they never make a person on their own.
  const headers = e.navHeaders ? [EVIDENCE_REASON.navHeaders] : [];
  if (e.rendered && !e.windowless && !e.datacenter) {
    return { class: "likely", reasons: [...headers, EVIDENCE_REASON.rendered] };
  }
  const doubts = [
    ...(e.windowless ? [EVIDENCE_REASON.windowless] : []),
    ...(e.datacenter ? [EVIDENCE_REASON.datacenter] : []),
  ];
  const reasons = doubts.length ? doubts : headers;
  return { class: "unknown", reasons: reasons.length ? reasons : [EVIDENCE_REASON.none] };
}

/** A visit at the moment it closes. Held in memory only; never stored as a row. */
export interface ClosedVisit {
  verdict: VisitVerdict;
  /** Served pages in order, already reduced to path keys. */
  pages: readonly string[];
  /** All page requests, including those past MAX_VISIT_PAGES. */
  pageCount: number;
  source: string;
  referrer: string;
  device: string;
  browser: string;
  os: string;
  goals: readonly Goal[];
  /** The span the visit was seen for, or null when nothing after the first page says how long it stayed. */
  durationMs: number | null;
}

export interface VisitCounter {
  dimension: VisitDimension;
  key: string;
}

/**
 * The counters one closed visit becomes. Automated and unknown visits get a class
 * and a reason and nothing that describes a person; only human classes fill the
 * page, source and device dimensions.
 */
export function visitCounters(v: ClosedVisit): VisitCounter[] {
  const out: VisitCounter[] = [{ dimension: "v_class", key: v.verdict.class }];
  for (const reason of v.verdict.reasons) out.push({ dimension: "v_reason", key: reason });
  if (v.verdict.auto) out.push({ dimension: "v_auto", key: v.verdict.auto });
  if (!isHumanClass(v.verdict.class) || v.pages.length === 0) return out;

  const entry = v.pages[0]!;
  const exit = v.pages[v.pages.length - 1]!;
  out.push({ dimension: "v_entry", key: entry }, { dimension: "v_exit", key: exit });
  for (const page of v.pages) out.push({ dimension: "v_page", key: page });
  for (let i = 1; i < v.pages.length; i++) {
    if (v.pages[i] !== v.pages[i - 1]) out.push({ dimension: "v_flow", key: flowKey(v.pages[i - 1]!, v.pages[i]!) });
  }
  out.push(
    { dimension: "v_pages", key: sessionTabsBucket(v.pageCount) },
    ...(v.durationMs === null ? [] : [{ dimension: "v_time" as const, key: dwellBucket(v.durationMs) }]),
    { dimension: "v_source", key: v.source },
    { dimension: "v_referrer", key: v.referrer },
    { dimension: "v_device", key: v.device },
    { dimension: "v_browser", key: v.browser },
    { dimension: "v_os", key: v.os },
    { dimension: "v_x", key: pairKey("es", entry, v.source) },
  );
  for (const goal of new Set(v.goals)) {
    out.push(
      { dimension: "v_goal", key: goal },
      { dimension: "v_x", key: pairKey("gs", goal, v.source) },
      { dimension: "v_x", key: pairKey("ge", goal, entry) },
    );
  }
  return out;
}

/** Split a `v_x` key back into its kind and two values, or null when malformed. */
export function parsePairKey(key: string): { kind: "es" | "gs" | "ge"; a: string; b: string } | null {
  const [kind, a, b, extra] = key.split("|");
  if ((kind !== "es" && kind !== "gs" && kind !== "ge") || !a || !b || extra !== undefined) return null;
  return { kind, a, b };
}

/** The one cookie the site sets for a visitor: their own opt-out, a fixed value, no identifier. */
export const OPTOUT_COOKIE = "lg_optout";
export const OPTOUT_COOKIE_VALUE = "1";

/**
 * Whether a request objects to being measured: Do Not Track, Global Privacy
 * Control, or the opt-out cookie. `header` returns a request header by lower-case name.
 */
export function hasObjection(header: (name: string) => string | undefined): boolean {
  if (header("dnt") === "1" || header("sec-gpc") === "1") return true;
  const cookie = header("cookie");
  if (!cookie) return false;
  return cookie.split(";").some((part) => part.trim() === `${OPTOUT_COOKIE}=${OPTOUT_COOKIE_VALUE}`);
}

export const isDwellBucket = (k: string): k is DwellBucket => (DWELL_BUCKETS as readonly string[]).includes(k);

/**
 * One page request, with the client already resolved by the server (see
 * HitReport for what the web app sends). The address is used to group requests in
 * memory and dropped; nothing in this record is stored as it is.
 */
export interface HitRecord {
  method: string;
  /** Request target, query included (read for utm tags and probe rules, never stored). */
  path: string;
  status: number;
  ua: string;
  referrer: string;
  ip: string;
  /** The hop in front of the site's own proxy was the CDN. */
  viaCdn: boolean;
  /** Sec-Fetch-Mode and Sec-Fetch-Dest, when sent. */
  fetchMode?: string;
  fetchDest?: string;
  /** Sec-Purpose or Purpose said prefetch or prerender. */
  prefetch: boolean;
  acceptLanguage: boolean;
  /** DNT: 1, Sec-GPC: 1 or the opt-out cookie. */
  objection: boolean;
  /**
   * A move to another page without a page load: the site fetched the next page's
   * data from inside an open page. `path` is the page that asked. It can extend a
   * visit and never starts one.
   */
  soft?: boolean;
}

/**
 * A page request as the web app reports it. The web app does not decide who the
 * client is: it passes on the connection peer and the forwarding headers as it
 * received them, and the server resolves the address from the one hop it can
 * trust. A header the visitor can set must never become the client address.
 */
export type HitReport = Omit<HitRecord, "ip" | "viaCdn"> & {
  /** The address that connected to the web app (the site's own proxy, in production). */
  peer: string;
  /** X-Forwarded-For and CF-Connecting-IP, verbatim. */
  forwardedFor?: string;
  cfConnectingIp?: string;
};

/** A script report or render ping, as the web app passes it on. */
export type PulseReport = Pick<HitReport, "peer" | "forwardedFor" | "cfConnectingIp" | "ua" | "objection"> & {
  /** The script's body, unread. Absent for the render ping. */
  payload?: string;
};
