/**
 * Is a visitor's address one a cloud provider rents out?
 *
 * Programs that pose as browsers mostly run on rented servers. The providers
 * publish their address ranges; this server downloads the lists and checks the
 * address while it is in memory. No visitor data is sent anywhere.
 */

import { inRange, parseAddress, parseRange, type Range } from "./verify-bots.js";

export interface DatacenterSource {
  id: string;
  url: string;
  cidrs: (body: string) => unknown[];
}

interface Prefixes {
  prefixes?: { ip_prefix?: unknown; ipv4Prefix?: unknown; ipv6Prefix?: unknown }[];
  ipv6_prefixes?: { ipv6_prefix?: unknown }[];
  regions?: { cidrs?: { cidr?: unknown }[] }[];
}

const json = (body: string) => JSON.parse(body) as Prefixes;

export const DATACENTER_SOURCES: readonly DatacenterSource[] = [
  {
    id: "aws",
    url: "https://ip-ranges.amazonaws.com/ip-ranges.json",
    cidrs: (b) => {
      const j = json(b);
      return [...(j.prefixes ?? []).map((p) => p.ip_prefix), ...(j.ipv6_prefixes ?? []).map((p) => p.ipv6_prefix)];
    },
  },
  {
    id: "google",
    url: "https://www.gstatic.com/ipranges/cloud.json",
    cidrs: (b) => (json(b).prefixes ?? []).map((p) => p.ipv4Prefix ?? p.ipv6Prefix),
  },
  {
    id: "oracle",
    url: "https://docs.oracle.com/iaas/tools/public_ip_ranges.json",
    cidrs: (b) => (json(b).regions ?? []).flatMap((r) => (r.cidrs ?? []).map((c) => c.cidr)),
  },
  {
    id: "digitalocean",
    url: "https://digitalocean.com/geo/google.csv",
    cidrs: (b) => b.split("\n").map((line) => line.split(",")[0]),
  },
];

export type FetchText = (url: string) => Promise<string>;

const defaultFetch: FetchText = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
};

export interface DatacenterList {
  has(ip: string): boolean;
  /** Load every list again. A source keeps its old ranges when it fails. */
  refresh(): Promise<{ loaded: string[]; failed: string[] }>;
}

export function createDatacenterList(
  fetchText: FetchText = defaultFetch,
  sources: readonly DatacenterSource[] = DATACENTER_SOURCES,
): DatacenterList {
  const ranges = new Map<string, Range[]>();
  return {
    has(ip) {
      const address = parseAddress(ip);
      return address !== null && [...ranges.values()].some((list) => list.some((r) => inRange(address, r)));
    },
    async refresh() {
      const loaded: string[] = [];
      const failed: string[] = [];
      await Promise.all(
        sources.map(async (source) => {
          try {
            const all = source
              .cidrs(await fetchText(source.url))
              .flatMap((c) => (typeof c === "string" ? (parseRange(c.trim()) ?? []) : []));
            if (all.length === 0) throw new Error("no ranges");
            ranges.set(source.id, all);
            loaded.push(source.id);
          } catch {
            failed.push(source.id);
          }
        }),
      );
      return { loaded, failed };
    },
  };
}
