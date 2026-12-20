/**
 * Reduce a request to the coarse values the counters keep: a user-agent family,
 * a referring host or campaign tag, a path without its query. Pure. Nothing here
 * keeps the full user agent, the full referrer URL or the address.
 */

import { DIRECT_REFERRER, UTM_PREFIX, sanitizeUtmSource } from "@lg/core";

export interface ParsedUA {
  browser: string;
  os: string;
  device: "mobile" | "desktop";
}

/** Coarse user-agent family. Intentionally low-resolution (no versions). */
export function parseUserAgent(ua: string): ParsedUA {
  const s = ua.toLowerCase();
  const browser = /edg\//.test(s)
    ? "Edge"
    : /firefox|fxios/.test(s)
      ? "Firefox"
      : /chrome|crios/.test(s) && !/edg\//.test(s)
        ? "Chrome"
        : /safari/.test(s) && !/chrome|crios/.test(s)
          ? "Safari"
          : "Other";
  const os = /windows/.test(s)
    ? "Windows"
    : /android/.test(s)
      ? "Android"
      : /iphone|ipad|ios/.test(s)
        ? "iOS"
        : /mac os x|macintosh/.test(s)
          ? "macOS"
          : /linux/.test(s)
            ? "Linux"
            : "Other";
  const device: "mobile" | "desktop" = /mobi|android|iphone|ipad/.test(s) ? "mobile" : "desktop";
  return { browser, os, device };
}

/** `utm_source` (or the shorter aliases) from a raw request target. */
export function taggedSource(rawPath: string): string | null {
  const q = rawPath.indexOf("?");
  if (q === -1) return null;
  const params = new URLSearchParams(rawPath.slice(q + 1));
  for (const key of ["utm_source", "ref", "from", "source"]) {
    const hit = sanitizeUtmSource(params.get(key));
    if (hit) return hit;
  }
  return null;
}

export const hostnameOf = (host: string): string => host.toLowerCase().replace(/:\d+$/, "");

/** The referring host, or `direct` for no usable referrer (absent, `-`, or unparseable). */
export function referrerHost(ref: string): string {
  if (!ref || ref === "-") return DIRECT_REFERRER;
  try {
    return new URL(ref).hostname || DIRECT_REFERRER;
  } catch {
    return DIRECT_REFERRER;
  }
}

/**
 * Where a request came from, as a stored key: the link's own tag first, the
 * `Referer` host second, and the site's own host filed as `direct`.
 */
export function referrerKeyOf(target: string, referrer: string, ownHost?: string): string {
  const tagged = taggedSource(target);
  if (tagged) return `${UTM_PREFIX}${tagged}`;
  const host = referrerHost(referrer);
  return ownHost && host === hostnameOf(ownHost) ? DIRECT_REFERRER : host;
}

export const pathOf = (target: string): string => target.split("?")[0] || "/";
