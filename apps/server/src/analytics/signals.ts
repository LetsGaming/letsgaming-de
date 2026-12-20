/**
 * What one request says about the client that sent it.
 *
 * The path and user-agent rules are the existing rule table (classify.ts). This
 * adds the request headers a log line never had: fetch metadata, Accept-Language
 * and whether the request came through the CDN. A signal is evidence for the
 * visit it belongs to; the verdict is made once, when the visit closes.
 */

import type { HitRecord } from "@lg/core";
import { BOT_RULES } from "./agent.js";
import { classifyHit } from "./classify.js";

/** Rule ids of user agents that say what they are. Everything else is inferred. */
const DECLARED_RULES = new Set(BOT_RULES.map((r) => r.id));

export const HEADER_RULE = {
  noFetchMetadata: "hdr-no-fetch-metadata",
  noAcceptLanguage: "hdr-no-accept-language",
  notViaCdn: "not-via-cdn",
  rate: "rate-limit",
  webdriver: "script-webdriver",
} as const;

/**
 * Signals a real person can trip: an old or unusual browser, a privacy tool that
 * strips a header. They mark a visit as likely automated only while nothing shows
 * a person; interaction reported by the page overrides them.
 */
export const SOFT_REASONS: ReadonlySet<string> = new Set([
  "ua-stale-browser",
  "ua-unknown-suffix",
  HEADER_RULE.noFetchMetadata,
  HEADER_RULE.noAcceptLanguage,
]);

export type SignalKind = "ignored" | "page" | "notfound" | "automated";

export interface RequestSignal {
  kind: SignalKind;
  /** Rule id of the path or user-agent rule that matched. */
  rule: string;
  declared?: { family: string; rule: string };
  botReasons: string[];
  /** The request looks like a browser navigating to a document. */
  navHeaders: boolean;
}

const major = (s: string, re: RegExp): number | null => {
  const m = re.exec(s);
  return m ? Number(m[1]) : null;
};

/**
 * Browsers that send Sec-Fetch-* on every HTTPS request: Chromium 80, Firefox 90,
 * Safari 16.4 (17 is used as the floor, and for every browser on iOS, which is
 * WebKit underneath whatever it calls itself).
 */
export function sendsFetchMetadata(ua: string): boolean {
  const s = ua.toLowerCase();
  if (/iphone|ipad|crios|fxios|edgios/.test(s)) return (major(s, /\bos (\d+)[_.]/) ?? 0) >= 17;
  const chromium = major(s, /\b(?:chrome|edg)\/(\d+)/);
  if (chromium !== null) return chromium >= 80;
  const firefox = major(s, /\bfirefox\/(\d+)/);
  if (firefox !== null) return firefox >= 90;
  const safari = major(s, /\bversion\/(\d+)[\d.]* (?:mobile\/\S+ )?safari\//);
  return safari !== null && safari >= 17;
}

function isSubresource(hit: HitRecord): boolean {
  if (hit.fetchDest !== undefined && hit.fetchDest !== "document") return true;
  return hit.fetchMode !== undefined && hit.fetchMode !== "navigate";
}

export interface SignalOptions {
  ownHost?: string;
  /** Production sits behind a CDN, so a page request without its header bypassed it. */
  expectCdn: boolean;
}

export function signalOf(hit: HitRecord, options: SignalOptions): RequestSignal {
  const verdict = classifyHit({
    method: hit.method,
    path: hit.path,
    status: hit.status,
    ua: hit.ua,
    referrer: hit.referrer,
    ...(options.ownHost ? { ownHost: options.ownHost } : {}),
  });
  const base = { rule: verdict.rule, botReasons: [] as string[], navHeaders: false };
  if (verdict.class === "ignored" || hit.prefetch) return { ...base, kind: "ignored" };
  if (verdict.class === "probe") return { ...base, kind: "automated", botReasons: [verdict.rule] };
  // A browser says what a request is for. Anything that is not a navigation to a
  // document (a manifest, an icon, a fetch from a page) is a part of some page,
  // not a page, and says nothing about who is visiting. Only what was asked for
  // (a probe path, above) is judged on such a request.
  if (isSubresource(hit)) return { ...base, kind: "ignored" };
  if (verdict.class === "bot") {
    return DECLARED_RULES.has(verdict.rule)
      ? { ...base, kind: "automated", declared: { family: verdict.family ?? "Other bot", rule: verdict.rule } }
      : { ...base, kind: "automated", botReasons: [verdict.rule] };
  }

  const botReasons: string[] = [];
  if (options.expectCdn && !hit.viaCdn) botReasons.push(HEADER_RULE.notViaCdn);
  if (hit.fetchMode === undefined && sendsFetchMetadata(hit.ua)) botReasons.push(HEADER_RULE.noFetchMetadata);
  if (!hit.acceptLanguage) botReasons.push(HEADER_RULE.noAcceptLanguage);

  const navHeaders = hit.fetchMode === "navigate" && hit.fetchDest === "document" && hit.acceptLanguage;
  return { ...base, kind: verdict.class === "notfound" ? "notfound" : "page", botReasons, navHeaders };
}
