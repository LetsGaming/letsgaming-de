/**
 * Is a crawler that names itself really that crawler?
 *
 * Google, Bing and OpenAI publish the address ranges their crawlers use. A visit
 * whose user agent names one of them is checked against those ranges while the
 * address is in memory: a match is "verified", a miss is a spoof, and an operator
 * with no list (or a list that failed to load) stays "declared".
 *
 * The lists are public files fetched by this server. No visitor data is sent
 * anywhere, and the address being checked is never stored.
 */

export interface CrawlerOperator {
  id: string;
  /** Matches the lower-cased user agent of this operator's crawlers. */
  agent: RegExp;
  lists: readonly string[];
}

const GOOGLE_RANGES = "https://developers.google.com/static/search/apis/ipranges";

export const CRAWLER_OPERATORS: readonly CrawlerOperator[] = [
  {
    id: "google",
    agent: /googlebot|googleother|google-inspectiontool|storebot-google|adsbot-google|mediapartners-google|apis-google|google-extended|google-read-aloud|feedfetcher-google/,
    lists: [
      `${GOOGLE_RANGES}/googlebot.json`,
      `${GOOGLE_RANGES}/special-crawlers.json`,
      `${GOOGLE_RANGES}/user-triggered-fetchers.json`,
      `${GOOGLE_RANGES}/user-triggered-fetchers-google.json`,
    ],
  },
  { id: "bing", agent: /bingbot|bingpreview|msnbot/, lists: ["https://www.bing.com/toolbox/bingbot.json"] },
  {
    id: "openai",
    agent: /gptbot|oai-searchbot|chatgpt-user/,
    lists: ["https://openai.com/gptbot.json", "https://openai.com/searchbot.json", "https://openai.com/chatgpt-user.json"],
  },
];

export interface Range {
  /** 4 or 6: the two families are never compared with each other. */
  family: 4 | 6;
  base: bigint;
  bits: number;
}

function parseV4(ip: string): bigint | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0n;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p) || Number(p) > 255) return null;
    n = (n << 8n) | BigInt(Number(p));
  }
  return n;
}

function parseV6(ip: string): bigint | null {
  const [head, tail, extra] = ip.split("::");
  if (extra !== undefined) return null;
  const groups = (s: string | undefined): string[] => (s ? s.split(":") : []);
  const left = groups(head);
  const right = groups(tail);
  const missing = 8 - left.length - right.length;
  if (tail === undefined ? left.length !== 8 : missing < 1) return null;
  const all = [...left, ...Array<string>(tail === undefined ? 0 : missing).fill("0"), ...right];
  let n = 0n;
  for (const g of all) {
    if (!/^[0-9a-f]{1,4}$/i.test(g)) return null;
    n = (n << 16n) | BigInt(parseInt(g, 16));
  }
  return n;
}

/** An address as a number with its family, or null when it is neither IPv4 nor IPv6. */
export function parseAddress(ip: string): { family: 4 | 6; value: bigint } | null {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  const v4 = parseV4(mapped ? mapped[1]! : ip);
  if (v4 !== null) return { family: 4, value: v4 };
  const v6 = ip.includes(":") ? parseV6(ip) : null;
  return v6 === null ? null : { family: 6, value: v6 };
}

export function parseRange(cidr: string): Range | null {
  const [address, prefix] = cidr.split("/");
  const parsed = address ? parseAddress(address) : null;
  const bits = Number(prefix);
  const width = parsed?.family === 4 ? 32 : 128;
  if (!parsed || !Number.isInteger(bits) || bits < 0 || bits > width) return null;
  return { family: parsed.family, base: parsed.value >> BigInt(width - bits), bits };
}

export function inRange(address: { family: 4 | 6; value: bigint }, range: Range): boolean {
  if (address.family !== range.family) return false;
  const width = address.family === 4 ? 32 : 128;
  return address.value >> BigInt(width - range.bits) === range.base;
}

/** The ranges in one published list. The three operators share this file shape. */
export function rangesOf(json: unknown): Range[] {
  const prefixes = (json as { prefixes?: unknown })?.prefixes;
  if (!Array.isArray(prefixes)) return [];
  const out: Range[] = [];
  for (const p of prefixes) {
    const cidr = (p as { ipv4Prefix?: unknown; ipv6Prefix?: unknown })?.ipv4Prefix ?? (p as { ipv6Prefix?: unknown })?.ipv6Prefix;
    const range = typeof cidr === "string" ? parseRange(cidr) : null;
    if (range) out.push(range);
  }
  return out;
}

export type FetchJson = (url: string) => Promise<unknown>;

const defaultFetch: FetchJson = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
};

export interface CrawlerVerifier {
  /** True or false for an operator whose ranges are loaded; null for anyone else. */
  verify(ua: string, ip: string): boolean | null;
  /** Load every list again. An operator keeps its old ranges when a list fails. */
  refresh(): Promise<{ loaded: string[]; failed: string[] }>;
}

export function createCrawlerVerifier(
  operators: readonly CrawlerOperator[] = CRAWLER_OPERATORS,
  fetchJson: FetchJson = defaultFetch,
): CrawlerVerifier {
  const ranges = new Map<string, Range[]>();

  return {
    verify(ua, ip) {
      const s = ua.toLowerCase();
      const operator = operators.find((o) => o.agent.test(s));
      const known = operator ? ranges.get(operator.id) : undefined;
      if (!known) return null;
      const address = parseAddress(ip);
      return address !== null && known.some((r) => inRange(address, r));
    },

    async refresh() {
      const loaded: string[] = [];
      const failed: string[] = [];
      for (const operator of operators) {
        try {
          const lists = await Promise.all(operator.lists.map(fetchJson));
          const all = lists.flatMap(rangesOf);
          // An empty answer is a broken list, not an operator with no addresses.
          if (all.length === 0) throw new Error("no ranges");
          ranges.set(operator.id, all);
          loaded.push(operator.id);
        } catch {
          failed.push(operator.id);
        }
      }
      return { loaded, failed };
    },
  };
}
