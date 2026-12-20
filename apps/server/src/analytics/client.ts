/**
 * Who sent a request, from the one hop that cannot be forged.
 *
 * X-Forwarded-For is a list that every proxy appends to, and its left end is
 * whatever the visitor chose to send. The only entry this site can trust is the
 * last one: the site's own proxy appends the address that connected to it. That
 * address is either a CDN edge or a client that reached the origin directly.
 *
 * - Edge address (inside the CDN's published ranges): the request came through
 *   the CDN, and the CDN's own client header is trustworthy, because the CDN
 *   overwrites anything the visitor put there.
 * - Anything else: that address is the client, and it bypassed the CDN.
 *
 * This assumes the proxy passes its peer on unchanged. A proxy configured to
 * replace its peer with the CDN's client header (nginx real_ip) would make every
 * request look direct; ANALYTICS_EXPECT_CDN must stay off in that setup.
 */

import { parseAddress, parseRange } from "./verify-bots.js";

/** Cloudflare's edge ranges as published at cloudflare.com/ips on 2026-12-20. */
export const CLOUDFLARE_RANGES: readonly string[] = [
  "173.245.48.0/20",
  "103.21.244.0/22",
  "103.22.200.0/22",
  "103.31.4.0/22",
  "141.101.64.0/18",
  "108.162.192.0/18",
  "190.93.240.0/20",
  "188.114.96.0/20",
  "197.234.240.0/22",
  "198.41.128.0/17",
  "162.158.0.0/15",
  "104.16.0.0/13",
  "104.24.0.0/14",
  "172.64.0.0/13",
  "131.0.72.0/22",
  "2400:cb00::/32",
  "2606:4700::/32",
  "2803:f800::/32",
  "2405:b500::/32",
  "2405:8100::/32",
  "2a06:98c0::/29",
  "2c0f:f248::/32",
];

export interface ClientInput {
  /** The address of the TCP connection. */
  peer: string;
  forwardedFor?: string | undefined;
  cfConnectingIp?: string | undefined;
}

export interface ResolvedClient {
  ip: string;
  viaCdn: boolean;
}

export type ClientResolver = (input: ClientInput) => ResolvedClient;

export interface ClientResolverOptions {
  /** The site runs behind its own reverse proxy, which appends its peer to X-Forwarded-For. */
  trustProxy: boolean;
  cdnRanges?: readonly string[];
}

export function createClientResolver(options: ClientResolverOptions): ClientResolver {
  const ranges = (options.cdnRanges ?? CLOUDFLARE_RANGES).flatMap((cidr) => parseRange(cidr) ?? []);
  const isEdge = (ip: string): boolean => {
    const address = parseAddress(ip);
    if (!address) return false;
    const width = address.family === 4 ? 32 : 128;
    return ranges.some((r) => r.family === address.family && address.value >> BigInt(width - r.bits) === r.base);
  };

  return ({ peer, forwardedFor, cfConnectingIp }) => {
    const hops = (forwardedFor ?? "")
      .split(",")
      .map((h) => h.trim())
      .filter(Boolean);
    const before = options.trustProxy ? hops[hops.length - 1] : undefined;
    const connected = before ?? peer;
    if (!isEdge(connected)) return { ip: connected, viaCdn: false };
    // Through the CDN: its client header first, else the hop it appended.
    const client = cfConnectingIp?.trim();
    const viaHeader = client && parseAddress(client) ? client : undefined;
    return { ip: viaHeader ?? hops[hops.length - 2] ?? connected, viaCdn: true };
  };
}
