import type {
  AnalyticsReport,
  AnalyticsRow,
  LegacyReport,
  ReportAutomatedFamily,
  ReportChart,
  ReportGoal,
  ReportMetric,
  ReportPage,
  VisitClass,
} from "@lg/core";

/** Pure view logic for the analytics screen: what to say and where to draw, never how it looks. */

/** Below this many items a rate is noise, so the count is shown instead. */
export const MIN_BASE = 5;

// ── numbers ──────────────────────────────────────────────────────────────────

export const formatCount = (n: number): string => Math.round(n).toLocaleString("en-US");

export function formatPercent(ratio: number): string {
  const p = ratio * 100;
  return `${p > 0 && p < 1 ? "<1" : Math.round(p)}%`;
}

/** "42%" when the base is large enough to mean something, otherwise "2 of 3". */
export function formatShare(part: number, base: number): string {
  if (base < MIN_BASE) return `${formatCount(part)} of ${formatCount(base)}`;
  return formatPercent(part / base);
}

export function formatSeconds(seconds: number): string {
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const rest = s % 60;
  return rest === 0 ? `${m} min`: `${m} min ${rest} s`;
}

/** Whole days in the window, at least one. */
export function daysInRange(hours: number): number {
  return Math.max(1, hours / 24);
}

export function visitorsPerDay(total: number | null, hours: number): number | null {
  return total === null ? null : total / daysInRange(hours);
}

/**
 * The part of the window that has visit data, in hours. A range that starts
 * before measurement did (a year, one month after the update) must not spread
 * its visitors over days that were never measured.
 */
export function measuredHours(report: Pick<AnalyticsReport, "range" | "chart" | "since">): number {
  const total = report.chart?.buckets.length ?? 0;
  if (total === 0) return report.range.hours;
  const first = firstMeasuredIndex(report.chart.buckets, report.range.unit, report.since, report.range.timeZone);
  return (report.range.hours * (total - Math.min(first, total - 1))) / total;
}

export function formatPerDay(value: number): string {
  const tenth = Math.round(value * 10) / 10;
  return tenth < 10 ? tenth.toFixed(1) : formatCount(value);
}

/** "30 days", "24 hours": the length of the window, for "vs previous ...". */
export function periodLabel(hours: number): string {
  if (hours % 24 !== 0) return `${hours} hours`;
  const days = hours / 24;
  return days === 1 ? "24 hours" : `${days} days`;
}

// ── deltas ───────────────────────────────────────────────────────────────────

export type DeltaDirection = "up" | "down" | "flat" | "";

export interface DeltaView {
  /** "+18%", "−4%", "+2", "0%"; empty when there is nothing honest to say. */
  text: string;
  direction: DeltaDirection;
}

const NO_DELTA: DeltaView = { text: "", direction: "" };

/** The server's percent change as text. Null renders nothing, never a fake 0%. */
export function deltaView(deltaPct: number | null | undefined): DeltaView {
  if (deltaPct === null || deltaPct === undefined || !Number.isFinite(deltaPct)) return NO_DELTA;
  const rounded = Math.round(Math.abs(deltaPct));
  if (rounded === 0) return { text: "0%", direction: "flat" };
  return deltaPct > 0 ? { text: `+${rounded}%`, direction: "up" } : { text: `−${rounded}%`, direction: "down" };
}

/**
 * A metric's change against the previous window.
 *
 * Counts compare against the previous total: when that is below MIN_BASE a percent
 * is meaningless (1 to 3 is "+200%"), so the difference in visits is shown instead.
 * Ratios have no count behind them here, so they hide the change while the visits
 * they are computed from are too few.
 */
export function metricDelta(m: ReportMetric, kind: "count" | "ratio", visits: number): DeltaView {
  if (m.previous === null || m.total === null) return NO_DELTA;
  if (kind === "ratio") return visits < MIN_BASE ? NO_DELTA : deltaView(m.deltaPct);
  if (m.previous < MIN_BASE) {
    const diff = Math.round(m.total - m.previous);
    if (diff === 0) return { text: "0", direction: "flat" };
    return diff > 0 ? { text: `+${diff}`, direction: "up" } : { text: `−${Math.abs(diff)}`, direction: "down" };
  }
  return deltaView(m.deltaPct);
}

// ── headline tiles ───────────────────────────────────────────────────────────

export const TILE_IDS = ["humanVisits", "visitors", "pagesPerVisit", "engagedShare"] as const;
export type TileId = (typeof TILE_IDS)[number];

export interface TileView {
  id: TileId;
  label: string;
  help: string;
  /** Empty when there is no figure for the window. */
  value: string;
  unit: string;
  delta: DeltaView;
  /** "vs previous 30 days", or empty when there is no comparison. */
  caption: string;
  spark: number[];
  sparkLabel: string;
}

const TILE_COPY: Record<TileId, { label: string; help: string; unit: string }> = {
  humanVisits: {
    label: "Human visits",
    help: "Visits where a browser rendered the page or someone used it. Requests that only looked like a browser are left out.",
    unit: "",
  },
  visitors: {
    label: "Visitors per day",
    help: "Distinct visitors counted per day, added up over the range and divided by the number of days. A person who comes on two days counts twice. No cookies are used, so this is an estimate.",
    unit: "per day",
  },
  pagesPerVisit: {
    label: "Pages per visit",
    help: "Average number of pages read in one human visit.",
    unit: "",
  },
  engagedShare: {
    label: "Engaged visits",
    help: "Share of human visits with a mouse, touch or keyboard action.",
    unit: "",
  },
};

export function headlineTiles(report: AnalyticsReport): TileView[] {
  const h = report.headline;
  const hours = report.range.hours;
  const visits = h.humanVisits.total ?? 0;
  const unit = report.range.unit;
  const caption = report.range.previous ? `vs previous ${periodLabel(hours)}`: "";

  const build = (id: TileId, m: ReportMetric, value: string, kind: "count" | "ratio", series = m.series): TileView => ({
    id,
    ...TILE_COPY[id],
    value,
    delta: report.range.previous ? metricDelta(m, kind, visits) : NO_DELTA,
    caption,
    spark: series,
    sparkLabel: `${TILE_COPY[id].label}, one value per ${unit}: ${series.join(", ") || "no data"}`,
  });

  const perDay = visitorsPerDay(h.visitors.total, measuredHours(report));
  const engaged = h.engagedShare.total;
  return [
    build("humanVisits", h.humanVisits, h.humanVisits.total === null ? "" : formatCount(h.humanVisits.total), "count"),
    build("visitors", h.visitors, perDay === null ? "" : formatPerDay(perDay), "count"),
    build("pagesPerVisit", h.pagesPerVisit, h.pagesPerVisit.total === null ? "" : h.pagesPerVisit.total.toFixed(1), "ratio"),
    build(
      "engagedShare",
      h.engagedShare,
      engaged === null ? "" : formatShare(Math.round(engaged * visits), visits),
      "ratio",
    ),
  ];
}

// ── chart axis ───────────────────────────────────────────────────────────────

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

interface BucketParts {
  y: number;
  m: number;
  d: number;
  h: number | null;
}

function parseBucket(bucket: string): BucketParts | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}))?/.exec(bucket);
  if (!m) return null;
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]), h: m[4] === undefined ? null : Number(m[4]) };
}

const pad2 = (n: number): string => String(n).padStart(2, "0");

/** "5 Dec" for a day, "5 Dec, 14:00" for an hour. */
export function bucketLabel(bucket: string): string {
  const p = parseBucket(bucket);
  if (!p) return bucket;
  const day = `${p.d} ${MONTHS[p.m - 1] ?? ""}`;
  return p.h === null ? day : `${day}, ${pad2(p.h)}:00`;
}

/** Axis tick text: a day as "5 Dec", an hour as "14:00", or the date at midnight. */
export function bucketTick(bucket: string): string {
  const p = parseBucket(bucket);
  if (!p) return bucket;
  if (p.h === null || p.h === 0) return `${p.d} ${MONTHS[p.m - 1] ?? ""}`;
  return `${pad2(p.h)}:00`;
}

/** "20 Dec 2026" */
export function formatDate(bucket: string): string {
  const p = parseBucket(bucket);
  return p ? `${p.d} ${MONTHS[p.m - 1] ?? ""} ${p.y}`: bucket;
}

/** "20 Dec 2026, 14:00 UTC" for a UTC hour bucket. */
export function formatSince(since: string): string {
  const p = parseBucket(since);
  if (!p) return since;
  return p.h === null ? formatDate(since) : `${formatDate(since)}, ${pad2(p.h)}:00 UTC`;
}

/**
 * Index of the first bucket that has visit data. Buckets before it are not zero
 * traffic, they were never measured. The UTC hour is converted into the chart's
 * zone first, because day buckets follow the reader's calendar.
 */
export function firstMeasuredIndex(
  buckets: readonly string[],
  unit: "hour" | "day",
  since: string | null,
  timeZone: string,
): number {
  const p = since ? parseBucket(since) : null;
  if (!p) return 0;
  const instant = new Date(Date.UTC(p.y, p.m - 1, p.d, p.h ?? 0));
  let key: string;
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        hourCycle: "h23",
      })
        .formatToParts(instant)
        .map((x) => [x.type, x.value]),
    ) as Record<string, string>;
    const day = `${parts.year}-${parts.month}-${parts.day}`;
    key = unit === "day" ? day : `${day}T${parts.hour}`;
  } catch {
    key = unit === "day" ? since!.slice(0, 10) : since!;
  }
  const i = buckets.findIndex((b) => b >= key);
  return i === -1 ? buckets.length : i;
}

/** The smallest "nice" step (1, 2, 5, 10, ...) that is at least raw. */
function niceStep(raw: number): number {
  if (raw <= 1) return 1;
  const pow = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 5, 10]) if (m * pow >= raw) return m * pow;
  return 10 * pow;
}

export interface BarSeries {
  key: string;
  label: string;
  /** A CSS colour, normally a token reference. */
  color: string;
  values: number[];
  /** Drawn quieter than the others. */
  quiet?: boolean;
}

export interface BarSegment {
  key: string;
  color: string;
  quiet: boolean;
  y: number;
  h: number;
}

export interface BarColumn {
  index: number;
  bucket: string;
  label: string;
  /** Left edge of the bar. */
  x: number;
  w: number;
  /** Centre of the slot, for markers and the tooltip. */
  cx: number;
  /** Left edge and width of the whole slot, for hit testing. */
  slotX: number;
  slotW: number;
  total: number;
  values: { key: string; label: string; color: string; count: number }[];
  segments: BarSegment[];
  anomaly: boolean;
}

export interface BarsGeometry {
  width: number;
  height: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  columns: BarColumn[];
  yTicks: { value: number; y: number; label: string }[];
  xTicks: { x: number; label: string; anchor: "start" | "middle" | "end" }[];
  /** Width of the unmeasured strip at the left of the plot; 0 when everything is measured. */
  unmeasuredWidth: number;
  total: number;
}

export interface BarsInput {
  buckets: readonly string[];
  series: readonly BarSeries[];
  width: number;
  height: number;
  firstMeasured?: number;
  anomalies?: readonly string[];
}

const PAD = { top: 12, right: 8, bottom: 22, left: 34 };

export function buildBars(input: BarsInput): BarsGeometry {
  const { buckets, series, width, height } = input;
  const first = Math.min(Math.max(0, input.firstMeasured ?? 0), buckets.length);
  const x0 = PAD.left;
  const x1 = Math.max(x0 + 1, width - PAD.right);
  const y0 = PAD.top;
  const y1 = height - PAD.bottom;
  const n = buckets.length;
  const slotW = n > 0 ? (x1 - x0) / n : 0;
  const gap = slotW > 8 ? 2 : slotW > 4 ? 1 : 0;
  const barW = Math.max(1, slotW - gap);

  const totals = buckets.map((_, i) => series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0));
  const measuredTotals = totals.slice(first);
  const peak = Math.max(0, ...measuredTotals);
  const step = niceStep(peak / 3);
  const top = Math.max(step * 3, Math.ceil(peak / step) * step);
  const yAt = (v: number): number => y1 - (v / top) * (y1 - y0);
  const anomalies = new Set(input.anomalies ?? []);

  const columns: BarColumn[] = [];
  for (let i = first; i < n; i++) {
    const bucket = buckets[i] as string;
    const sx = x0 + i * slotW;
    let acc = 0;
    const segments: BarSegment[] = [];
    const values: BarColumn["values"] = [];
    for (const s of series) {
      const count = s.values[i] ?? 0;
      values.push({ key: s.key, label: s.label, color: s.color, count });
      if (count <= 0) continue;
      const yTop = yAt(acc + count);
      const yBottom = yAt(acc);
      segments.push({ key: s.key, color: s.color, quiet: s.quiet === true, y: yTop, h: Math.max(1, yBottom - yTop) });
      acc += count;
    }
    columns.push({
      index: i,
      bucket,
      label: bucketLabel(bucket),
      x: sx + (slotW - barW) / 2,
      w: barW,
      cx: sx + slotW / 2,
      slotX: sx,
      slotW,
      total: totals[i] ?? 0,
      values,
      segments,
      anomaly: anomalies.has(bucket),
    });
  }

  const yTicks: BarsGeometry["yTicks"] = [];
  for (let v = 0; v <= top; v += step) yTicks.push({ value: v, y: yAt(v), label: formatCount(v) });

  const labelCount = Math.max(2, Math.min(n, Math.floor((x1 - x0) / 64)));
  const xTicks: BarsGeometry["xTicks"] = [];
  const seen = new Set<number>();
  for (let k = 0; k < labelCount && n > 0; k++) {
    const i = labelCount === 1 ? 0 : Math.round((k * (n - 1)) / (labelCount - 1));
    if (seen.has(i)) continue;
    seen.add(i);
    xTicks.push({
      x: x0 + i * slotW + slotW / 2,
      label: bucketTick(buckets[i] as string),
      anchor: k === 0 ? "start" : k === labelCount - 1 ? "end" : "middle",
    });
  }

  return {
    width,
    height,
    x0,
    x1,
    y0,
    y1,
    columns,
    yTicks,
    xTicks,
    unmeasuredWidth: first * slotW,
    total: totals.slice(first).reduce((a, b) => a + b, 0),
  };
}

/** The main chart's layers, bottom to top. Automated sits on top and is drawn quiet. */
export function visitSeries(chart: ReportChart, showAutomated: boolean): BarSeries[] {
  const list: BarSeries[] = [
    { key: "high", label: "High confidence", color: "var(--stack-1)", values: chart.high },
    { key: "likely", label: "Likely human", color: "var(--stack-3)", values: chart.likely },
    { key: "unknown", label: "Unconfirmed", color: "var(--stack-7)", values: chart.unknown },
  ];
  if (showAutomated) list.push({ key: "automated", label: "Automated", color: "var(--muted)", values: chart.automated, quiet: true });
  return list;
}

export function legacySeries(legacy: LegacyReport): BarSeries[] {
  return [
    { key: "pageviews", label: "Page views", color: "var(--stack-1)", values: legacy.chart.pageviews },
    { key: "bots", label: "Bots", color: "var(--stack-5)", values: legacy.chart.bots },
    { key: "probes", label: "Probes", color: "var(--stack-6)", values: legacy.chart.probes },
  ];
}

export function legacyTitle(until: string | null): string {
  return until ? `Before ${formatDate(until)}: requests, old method`: "Requests, old method";
}

// ── who is visiting ──────────────────────────────────────────────────────────

export interface VisitSplit {
  total: number;
  human: number;
  unknown: number;
  automated: number;
  high: number;
  likely: number;
}

export function visitSplit(visits: Record<VisitClass, number>): VisitSplit {
  const human = visits.high + visits.likely;
  const automated = visits.likely_auto + visits.auto;
  return { total: human + visits.unknown + automated, human, unknown: visits.unknown, automated, high: visits.high, likely: visits.likely };
}

export const REQUEST_CLASS_LABELS: Record<string, string> = {
  high: "High confidence",
  likely: "Likely human",
  unknown: "Unconfirmed",
  likely_auto: "Likely automated",
  auto: "Automated",
  objection: "Visitors who asked not to be measured",
  no_page: "No page served (dead links, stray files)",
  visitor_cap: "Visits whose visitor was not counted (daily limit reached)",
};

export const FAMILY_STATUS_LABELS: Record<ReportAutomatedFamily["status"], string> = {
  verified: "Verified",
  declared: "Says so",
  likely: "Likely",
};

export const FAMILY_STATUS_HELP: Record<ReportAutomatedFamily["status"], string> = {
  verified: "Says what it is, and comes from the operator's published addresses.",
  declared: "Says what it is. Its address could not be checked.",
  likely: "Behaves like a program, or claims a name its address does not back up.",
};

export function prettifyId(id: string): string {
  const text = id.replace(/-/g, " ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : id;
}

const REASON_LABELS: Record<string, string> = {
  "ua-search-engine": "Search engine crawler",
  "ua-ai-crawler": "AI crawler",
  "ua-link-preview": "Link preview fetcher from a chat or social app",
  "ua-monitor": "Uptime or speed monitor",
  "ua-headless": "Headless browser or test tool",
  "ua-http-library": "Command-line tool or programming library",
  "ua-generic-bot": "Calls itself a bot, crawler or spider",
  "ua-tool-token": "Names a scanning or analysis tool",
  "ua-empty": "Sent no browser name",
  "ua-no-platform": "Browser name without an operating system",
  "ua-stale-browser": "Claims a very old browser version",
  "ua-no-engine": "Browser name without a rendering engine",
  "ua-malformed-webkit": "Browser name that is built wrong (WebKit part)",
  "ua-malformed-chrome-version": "Browser name that is built wrong (Chrome version)",
  "ua-embedded-url": "Browser name that contains a web address",
  "ua-unknown-suffix": "Browser name with an unknown extra ending",
  "probe-admin-panel": "Looked for database admin panels",
  "probe-wordpress": "Asked for WordPress files this site does not have",
  "probe-secrets-dotfile": "Looked for hidden config files such as .env",
  "probe-secrets-file": "Looked for files with passwords or keys",
  "probe-backup-file": "Looked for backup or database dump files",
  "probe-backup-dir": "Looked for backup folders",
  "probe-shell-endpoint": "Looked for server control endpoints",
  "probe-webshell": "Looked for planted web shells",
  "probe-traversal": "Tried to reach files outside the site",
  "probe-server-script": "Asked for server scripts such as .php",
  "probe-scanner-furniture": "Asked for known scanner targets",
  "probe-query-wordpress": "Used WordPress tricks in the address",
  "probe-query-php": "Used PHP tricks in the address",
  "probe-query-lfi": "Tried to read local files through the address",
  "probe-query-cloaker": "Used ad cloaking parameters in the address",
  "http-post-page": "Sent a write request to a page",
  "http-head": "Sent header-only requests",
  "referer-self-http": "Referrer claims this site over plain http",
  "referer-spam": "Came with a spam referrer",
  "hdr-no-fetch-metadata": "Claims to be a current browser but sent none of the headers one sends",
  "hdr-no-accept-language": "Sent no language preference",
  "not-via-cdn": "Did not arrive through the site's CDN",
  "rate-limit": "Sent requests faster than a person can",
  "script-webdriver": "The page reported that a program drives the browser",
  interaction: "Used the mouse, touch or keyboard",
  "page-rendered": "The browser rendered the page",
  "no-screen": "Window without a screen, as a headless browser has",
  datacenter: "Address of a cloud provider, where servers run",
  "nav-headers": "Request looks like a browser opening a page",
  "script-ran": "The page script ran",
  "no-evidence": "No sign either way",
  "crawler-verified": "Crawler confirmed by its operator's addresses",
  "crawler-declared": "Says it is a crawler",
  "spoofed-crawler": "Claims to be a crawler but not from its operator's addresses",
};

export function reasonLabel(id: string): string {
  return REASON_LABELS[id] ?? prettifyId(id);
}

export function requestClassLabel(key: string): string {
  return REQUEST_CLASS_LABELS[key] ?? prettifyId(key);
}

export function labelRows(rows: readonly AnalyticsRow[], label: (key: string) => string): AnalyticsRow[] {
  return rows.map((r) => ({ key: label(r.key), count: r.count }));
}

// ── sources, goals, pages, flows ─────────────────────────────────────────────

const SOURCE_LABELS: Record<string, string> = {
  search: "Search engines",
  social: "Social networks",
  campaign: "Campaign links",
  referral: "Other websites",
  direct: "Direct or unknown",
};

export const sourceLabel = (key: string): string => SOURCE_LABELS[key] ?? prettifyId(key);

export const GOAL_LABELS: Record<ReportGoal["goal"], string> = {
  contact: "Sent a contact message",
  guestbook: "Signed the guestbook",
  wave: "Sent a wave",
  outbound: "Followed a link to GitHub or a profile",
};

export interface GoalRow {
  goal: ReportGoal["goal"];
  label: string;
  count: number;
  /** Empty when the number of visits is too small for a rate. */
  rate: string;
  topSource: string | null;
  topEntry: string | null;
}

export function goalRows(goals: readonly ReportGoal[], humanVisits: number): GoalRow[] {
  return goals.map((g) => ({
    goal: g.goal,
    label: GOAL_LABELS[g.goal] ?? prettifyId(g.goal),
    count: g.count,
    rate: g.rate === null || humanVisits < MIN_BASE ? "" : formatPercent(g.rate),
    topSource: g.topSource,
    topEntry: g.topEntry,
  }));
}

export interface PageRow {
  path: string;
  views: number;
  entries: number;
  exits: number;
  exitRate: string;
  /** Null for pages without a script block. */
  activeTime: string | null;
  readToEnd: string | null;
  next: { path: string; count: number }[];
}

export function pageRows(pages: readonly ReportPage[]): PageRow[] {
  return [...pages]
    .sort((a, b) => b.views - a.views || a.path.localeCompare(b.path))
    .map((p) => {
      const s = p.script;
      return {
        path: p.path,
        views: p.views,
        entries: p.entries,
        exits: p.exits,
        exitRate: p.views === 0 ? "" : formatShare(p.exits, p.views),
        activeTime: s ? (s.medianActiveSeconds === null ? "" : formatSeconds(s.medianActiveSeconds)) : null,
        readToEnd: s ? (s.views === 0 ? "" : formatShare(s.scroll["100"] ?? 0, s.views)) : null,
        next: p.next,
      };
    });
}

export function topFlows(flows: readonly { from: string; to: string; count: number }[], limit: number) {
  return [...flows].sort((a, b) => b.count - a.count).slice(0, limit);
}

// ── devices, visit length, pages per visit ───────────────────────────────────

const DWELL_LABELS: Record<string, string> = {
  "<5s": "Under 5 s",
  "5-15s": "5 to 15 s",
  "15-30s": "15 to 30 s",
  "30-60s": "30 to 60 s",
  "1-3m": "1 to 3 min",
  "3-10m": "3 to 10 min",
  "10m+": "Over 10 min",
};

const PAGES_LABELS: Record<string, string> = { "1": "1 page", "2": "2 pages", "3": "3 pages", "4+": "4 or more" };

export const dwellLabel = (bucket: string): string => DWELL_LABELS[bucket] ?? bucket;
export const pagesLabel = (bucket: string): string => PAGES_LABELS[bucket] ?? bucket;

export function bucketRows<T extends { count: number }>(rows: readonly T[], key: (r: T) => string, label: (k: string) => string): AnalyticsRow[] {
  return rows.map((r) => ({ key: label(key(r)), count: r.count }));
}

// ── when ─────────────────────────────────────────────────────────────────────

export interface HeatCell {
  hour: number;
  count: number;
  /** 0 for no visits, then 1 to 4 from light to dark. */
  level: 0 | 1 | 2 | 3 | 4;
}

export interface HeatView {
  max: number;
  rows: { day: string; short: string; cells: HeatCell[] }[];
}

export function heatLevel(count: number, max: number): HeatCell["level"] {
  if (count <= 0 || max <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((count / max) * 4))) as HeatCell["level"];
}

export function heatView(when: number[][]): HeatView {
  const max = Math.max(0, ...when.flat());
  return {
    max,
    rows: WEEKDAYS.map((day, d) => ({
      day,
      short: WEEKDAY_SHORT[d] as string,
      cells: Array.from({ length: 24 }, (_, hour) => {
        const count = when[d]?.[hour] ?? 0;
        return { hour, count, level: heatLevel(count, max) };
      }),
    })),
  };
}

export const hourLabel = (hour: number): string => `${pad2(hour)}:00`;
