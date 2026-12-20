/**
 * Figures shared by the server (rollups, deltas, report) and the web app
 * (display), so a definition cannot drift between the two.
 *
 * Nothing here knows about a visitor. The summary store keeps additive per-bucket
 * figures: one per visit class, estimated visitors, pages read by human visits and
 * goals (all from closed visits, see `visitCounters`), plus the script's counters
 * (loads, engaged loads, finished visits, clicks, tabs, sections). A window's value
 * is the sum of its buckets. Ratios and medians are derived from those sums.
 */

import { DWELL_BUCKETS, SESSION_TAB_BUCKETS, type DwellBucket } from "./engagement.js";
import { VISIT_CLASSES } from "./visits.js";

/** `n / d`, or null when there is nothing to divide by (never a fake 0). */
export function ratio(n: number, d: number): number | null {
  return d > 0 ? n / d : null;
}

/** Relative change, in percent. Null when there is nothing to compare against. */
export function deltaPct(total: number | null, previous: number | null): number | null {
  if (total === null || previous === null || previous === 0) return null;
  return ((total - previous) / previous) * 100;
}

// ── dwell medians ────────────────────────────────────────────────────────────

/**
 * Representative seconds per dwell bucket. The counters only say how many visits
 * fell in each bucket, so a median is the midpoint of the bucket holding the 50th
 * percentile. The open-ended "10m+" bucket is assumed to be 15 minutes.
 */
export const DWELL_MIDPOINT_SECONDS: Record<DwellBucket, number> = {
  "<5s": 2.5,
  "5-15s": 10,
  "15-30s": 22.5,
  "30-60s": 45,
  "1-3m": 120,
  "3-10m": 390,
  "10m+": 900,
};

export function medianDwell(counts: Partial<Record<DwellBucket, number>>): {
  seconds: number;
  bucket: DwellBucket;
} | null {
  const total = DWELL_BUCKETS.reduce((n, b) => n + (counts[b] ?? 0), 0);
  if (total === 0) return null;
  let seen = 0;
  for (const bucket of DWELL_BUCKETS) {
    seen += counts[bucket] ?? 0;
    if (seen >= total / 2) return { seconds: DWELL_MIDPOINT_SECONDS[bucket], bucket };
  }
  return null;
}

// ── summary metrics ──────────────────────────────────────────────────────────

/** The dimensions a summary is computed from. Rollups of the rest feed lists only. */
export const SUMMARY_DIMENSIONS = [
  "path",
  "bot",
  "probe",
  "viewport",
  "visit",
  "session_dwell",
  "click",
  "tab",
  "module",
  "session_modules",
  "v_class",
  "v_page",
  "v_goal",
  "visitors",
] as const;

const SESSION_MODULE_METRICS = ["sm_1", "sm_2", "sm_3", "sm_4"] as const;
const SESSION_DWELL_METRICS = ["sd_0", "sd_1", "sd_2", "sd_3", "sd_4", "sd_5", "sd_6"] as const;
/** One figure per visit class, in VISIT_CLASSES order. */
const VISIT_CLASS_METRICS = ["v_high", "v_likely", "v_unknown", "v_likely_auto", "v_auto"] as const;

/**
 * Every additive per-bucket figure the store keeps in `analytics_summary`.
 * Additive on purpose: a window's value is the sum of its buckets, and ratios and
 * medians are derived from those sums afterwards.
 */
export const SUMMARY_METRICS = [
  "pageviews",
  "bots",
  "probes",
  "loads",
  "confirmed",
  "completed",
  "clicks",
  "tabs",
  "modules_seen",
  ...SESSION_MODULE_METRICS,
  ...SESSION_DWELL_METRICS,
  ...VISIT_CLASS_METRICS,
  "visitors",
  "human_pages",
  "goals",
] as const;
export type SummaryMetric = (typeof SUMMARY_METRICS)[number];
export type SummaryValues = Record<SummaryMetric, number>;

export function emptySummary(): SummaryValues {
  return Object.fromEntries(SUMMARY_METRICS.map((m) => [m, 0])) as SummaryValues;
}

export function addSummary(a: SummaryValues, b: Partial<SummaryValues>): SummaryValues {
  const out = { ...a };
  for (const m of SUMMARY_METRICS) out[m] += b[m] ?? 0;
  return out;
}

const SIMPLE_METRIC: Partial<Record<string, SummaryMetric>> = {
  path: "pageviews",
  bot: "bots",
  probe: "probes",
  viewport: "loads",
  visit: "confirmed",
  session_dwell: "completed",
  click: "clicks",
  tab: "tabs",
  module: "modules_seen",
  visitors: "visitors",
  v_page: "human_pages",
  v_goal: "goals",
};

/** Fold counter rows (any buckets, any dimensions) into one summary. */
export function summarize(rows: Iterable<{ dimension: string; key: string; count: number }>): SummaryValues {
  const out = emptySummary();
  for (const { dimension, key, count } of rows) {
    const simple = SIMPLE_METRIC[dimension];
    if (simple) out[simple] += count;
    if (dimension === "session_modules") {
      const i = (SESSION_TAB_BUCKETS as readonly string[]).indexOf(key);
      if (i >= 0) out[SESSION_MODULE_METRICS[i]!] += count;
    } else if (dimension === "session_dwell") {
      const i = (DWELL_BUCKETS as readonly string[]).indexOf(key);
      if (i >= 0) out[SESSION_DWELL_METRICS[i]!] += count;
    } else if (dimension === "v_class") {
      const i = (VISIT_CLASSES as readonly string[]).indexOf(key);
      if (i >= 0) out[VISIT_CLASS_METRICS[i]!] += count;
    }
  }
  return out;
}

// ── visit figures ────────────────────────────────────────────────────────────

/** Estimated human visits: high confidence plus likely human. Never includes `unknown`. */
export function humanVisits(s: SummaryValues): number {
  return s.v_high + s.v_likely;
}

export function automatedVisits(s: SummaryValues): number {
  return s.v_likely_auto + s.v_auto;
}

/** Pages a human visit read, on average. Null with no human visits. */
export function pagesPerVisit(s: SummaryValues): number | null {
  return ratio(s.human_pages, humanVisits(s));
}

/** Share of human visits in which the page reported interaction. */
export function engagedShare(s: SummaryValues): number | null {
  return ratio(s.v_high, humanVisits(s));
}

// ── confirmation cutover ─────────────────────────────────────────────────────

/**
 * Whether any part of `[from, to]` is on or after the first confirmed visit.
 * All three are bucket strings in the same format. Before `since` nothing could
 * have been confirmed, so a 0 there is "not measured", not "no visits".
 */
export function isMeasured(since: string | null, to: string): boolean {
  return since !== null && since <= to;
}

/** Whether the window starts before `since` (its early part is not measured). */
export function isPartiallyMeasured(since: string | null, from: string): boolean {
  return since !== null && since > from;
}
