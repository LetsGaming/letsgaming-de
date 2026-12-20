import { hasObjection, type HitReport } from "@lg/core";
import type { H3Event } from "h3";

/**
 * Report each answered page request to the API server, which measures visits.
 *
 * This runs after the response has been sent, so it can never slow a page down or
 * break one: the report is fire-and-forget with a short timeout, and a server
 * that is down only loses the count. Nothing is stored or logged here. Without
 * API_URL and ANALYTICS_INGEST_KEY the plugin does nothing.
 *
 * The report passes on the connection peer and the forwarding headers unchanged.
 * Deciding who the client is belongs to the server (analytics/client.ts), which
 * trusts only the hop the site's own proxy added.
 */

const INGEST_KEY_HEADER = "x-lg-ingest-key";
const REPORT_TIMEOUT_MS = 2000;

/** The data request a page makes when the visitor moves to another page without a load. */
const PAGE_DATA = "/api/site";

/** Build output, images and the web app's own data routes are never page views. */
const NOT_A_PAGE =
  /^\/(_nuxt|__nuxt|_image|_ipx|api)(\/|$)|\.(css|js|mjs|map|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|json|txt|xml)$/i;

/** The path of the page that made a same-origin data request, or null when it was anything else. */
export function softNavigationPath(fetchSite: string | undefined, referer: string | undefined): string | null {
  if (fetchSite !== "same-origin" || !referer) return null;
  try {
    return new URL(referer).pathname || "/";
  } catch {
    return null;
  }
}

export default defineNitroPlugin((nitro) => {
  const api = process.env.API_URL?.replace(/\/$/, "");
  const key = process.env.ANALYTICS_INGEST_KEY;
  if (!api || !key) return;

  const REPORTED = "lgHitReported";
  const PEER = "lgHitPeer";

  // The peer is read while the connection is certainly open. At that moment a
  // socket without an address is a local pipe or unix socket (how the Nuxt dev
  // server reaches this process), which only something on this machine can
  // open. Later, a closed TCP socket has no address either, and that must not
  // be mistaken for a local connection.
  nitro.hooks.hook("request", (event) => {
    event.context[PEER] = event.node.req.socket.remoteAddress ?? "127.0.0.1";
  });

  const report = (event: H3Event, status: number): void => {
    if (event.context[REPORTED]) return;
    event.context[REPORTED] = true;
    const header = (name: string): string | undefined => getRequestHeader(event, name);
    let path = event.path || "/";
    let soft = false;
    if ((path.split("?")[0] ?? "/") === PAGE_DATA) {
      // Sent from inside an open page: the page that asked is the one being shown.
      const from = softNavigationPath(header("sec-fetch-site"), header("referer"));
      if (!from) return;
      path = from;
      soft = true;
    } else if (NOT_A_PAGE.test(path.split("?")[0] ?? "/")) {
      return;
    }
    const peer = event.context[PEER];
    if (typeof peer !== "string") return;
    // Only the right end matters to the server, and only that end is trustworthy.
    const forwardedFor = header("x-forwarded-for")?.split(",").slice(-2).join(",");
    const cfConnectingIp = header("cf-connecting-ip");

    const fetchMode = header("sec-fetch-mode");
    const fetchDest = header("sec-fetch-dest");
    const record: HitReport = {
      method: event.method,
      path,
      status,
      ua: header("user-agent") ?? "",
      referrer: header("referer") ?? "",
      peer,
      ...(forwardedFor ? { forwardedFor } : {}),
      ...(cfConnectingIp ? { cfConnectingIp } : {}),
      ...(fetchMode ? { fetchMode } : {}),
      ...(fetchDest ? { fetchDest } : {}),
      prefetch: /prefetch|prerender/i.test(header("sec-purpose") ?? header("purpose") ?? ""),
      acceptLanguage: Boolean(header("accept-language")),
      objection: hasObjection(header),
      ...(soft ? { soft: true } : {}),
    };

    void fetch(`${api}/internal/hit`, {
      method: "POST",
      headers: { "content-type": "application/json", [INGEST_KEY_HEADER]: key },
      body: JSON.stringify(record),
      signal: AbortSignal.timeout(REPORT_TIMEOUT_MS),
    }).catch(() => {});
  };

  nitro.hooks.hook("afterResponse", (event) => report(event, getResponseStatus(event)));
  // A request that ends in an error (a page that does not exist, a scanner's
  // probe) never reaches afterResponse, and those are the requests that show
  // automation most clearly.
  nitro.hooks.hook("error", (error, context) => {
    if (!context.event) return;
    const status = (error as { statusCode?: unknown }).statusCode;
    report(context.event, typeof status === "number" ? status : 500);
  });
});
