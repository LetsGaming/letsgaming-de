import { hasObjection, type PulseReport } from "@lg/core";
import type { H3Event } from "h3";

const TIMEOUT_MS = 2000;

/**
 * Pass a script report or the render ping on to the API server, with who sent it.
 * The site's own host is asked so that these arrive from the same address as the
 * page did: a browser can reach two hosts over two different IP families. Nothing
 * is stored or logged here, and a server that is down only loses the report.
 */
export async function forwardPulse(event: H3Event, payload?: string): Promise<void> {
  const api = process.env.API_URL?.replace(/\/$/, "");
  const key = process.env.ANALYTICS_INGEST_KEY;
  const peer = event.node.req.socket.remoteAddress ?? "127.0.0.1";
  if (!api || !key) return;
  const header = (name: string): string | undefined => getRequestHeader(event, name);
  const forwardedFor = header("x-forwarded-for")?.split(",").slice(-2).join(",");
  const cfConnectingIp = header("cf-connecting-ip");
  const report: PulseReport = {
    peer,
    ...(forwardedFor ? { forwardedFor } : {}),
    ...(cfConnectingIp ? { cfConnectingIp } : {}),
    ua: header("user-agent") ?? "",
    objection: hasObjection(header),
    ...(payload !== undefined ? { payload } : {}),
  };
  await fetch(`${api}/internal/pulse`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-lg-ingest-key": key },
    body: JSON.stringify(report),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => {});
}
