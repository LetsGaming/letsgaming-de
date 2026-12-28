/**
 * The analytics dashboard's data: one response that answers the owner's
 * questions, built from visit counters (see visits.ts). Shared by the server that
 * builds it and the CMS that draws it.
 *
 * Every figure that describes people is an estimate: it counts visits the
 * classifier put in a human class. Figures about automation and raw requests are
 * plain counts.
 */

import type { AnalyticsRow, AnalyticsSources } from "./api.js";
import type { DwellBucket, ScrollDepth, SessionTabBucket } from "./engagement.js";
import type { ReferrerRule } from "./traffic-source.js";
import type { Goal, VisitClass } from "./visits.js";

/** One headline number with its comparison and trend. */
export interface ReportMetric {
  /** Null when the figure is undefined for the window (a ratio with no denominator). */
  total: number | null;
  /** Same figure over the equal-length window right before. Null when not comparable. */
  previous: number | null;
  /** Percent change against `previous`; null when either side is missing or previous is 0. */
  deltaPct: number | null;
  /** One value per bucket of the range axis, oldest first. Undefined ratios are 0. */
  series: number[];
}

export interface ReportRange {
  from: string;
  to: string;
  unit: "hour" | "day";
  timeZone: string;
  hours: number;
  /** Null when the previous window is not comparable (it starts before the visit model). */
  previous: { from: string; to: string } | null;
  approximateZone?: true;
}

/** Visits per bucket by class, for the stacked main chart. Arrays align with `buckets`. */
export interface ReportChart {
  buckets: string[];
  high: number[];
  likely: number[];
  unknown: number[];
  /** likely_auto + auto. */
  automated: number[];
  /** Buckets whose human visits stand far above the rest of the window. */
  anomalies: string[];
}

export interface ReportAutomatedFamily {
  family: string;
  status: "verified" | "declared" | "likely";
  count: number;
}

export interface ReportPage {
  path: string;
  /** Human page views, entries (first page of a visit) and exits (last page). */
  views: number;
  entries: number;
  exits: number;
  /** exits / views; null with no views. */
  exitRate: number | null;
  /** Where visits went from this page, most frequent first (at most 5). */
  next: { path: string; count: number }[];
  /** From the in-page script, for pages that are nav areas. Absent otherwise. */
  script?: {
    /** Area views the script reported. */
    views: number;
    medianActiveSeconds: number | null;
    /** Area views that reached each scroll depth. */
    scroll: Record<ScrollDepth, number>;
  };
}

export interface ReportGoal {
  goal: Goal;
  /** Human visits in which the goal happened. */
  count: number;
  /** count / human visits; null with no human visits. */
  rate: number | null;
  topSource: string | null;
  topEntry: string | null;
}

export interface ReportSection {
  id: string;
  area: string | null;
  /** Page loads in which the section was at least half visible. */
  seen: number;
}

export interface ReportInsight {
  id: "traffic-change" | "new-referrer" | "page-spike" | "exit-heavy" | "automation-surge";
  text: string;
}

export interface AnalyticsReport {
  range: ReportRange;
  /** UTC hour bucket of the first classified visit; null when nothing was measured yet. */
  since: string | null;
  /** UTC hour bucket from which headers alone no longer count as a person; null before that. */
  definitionSince: string | null;
  /** False when the window ends before `since` (or there is no `since`). */
  measured: boolean;
  /** True when the window starts before `since`: its early part has no visit data. */
  partial: boolean;

  headline: {
    humanVisits: ReportMetric;
    /** Sum of the daily distinct-visitor estimates in the window. */
    visitors: ReportMetric;
    pagesPerVisit: ReportMetric;
    /** Share (0..1) of human visits with interaction reported by the page. */
    engagedShare: ReportMetric;
  };
  chart: ReportChart;

  traffic: {
    visits: Record<VisitClass, number>;
    /** Requests by class key, including `objection` and `no_page`. */
    requests: AnalyticsRow[];
  };
  automated: {
    families: ReportAutomatedFamily[];
    /** Rule ids that put visits in an automated class, by count. */
    reasons: AnalyticsRow[];
  };
  /** Evidence that put visits in a human or unknown class, by count. */
  evidence: AnalyticsRow[];

  sources: AnalyticsSources;
  /** Referring sites, grouped by the referrer rules, human visits only. */
  referrers: AnalyticsRow[];
  /** The owner's custom rules that name a referring host, as stored. */
  referrerRules: ReferrerRule[];

  pages: ReportPage[];
  /** Most frequent page-to-page moves. */
  flows: { from: string; to: string; count: number }[];
  goals: ReportGoal[];

  devices: { device: AnalyticsRow[]; browser: AnalyticsRow[]; os: AnalyticsRow[]; viewport: AnalyticsRow[] };
  visitLength: { bucket: DwellBucket; count: number }[];
  visitPages: { bucket: SessionTabBucket; count: number }[];

  /**
   * Human visits by weekday (0 = Monday) and hour of day in the reader's zone:
   * `when[weekday][hour]`. Null when the window reaches past the hourly retention.
   */
  when: number[][] | null;

  script: {
    /** Whether the server accepts script events (ANALYTICS_SCRIPT). */
    enabled: boolean;
    clicks: AnalyticsRow[];
    projects: AnalyticsRow[];
    sections: ReportSection[];
  };

  insights: ReportInsight[];

  /** Counts under the old request-based method exist before `since`. */
  legacy: { hasData: boolean };
}

/** The view of what was stored before the visit model: requests, old definitions. */
export interface LegacyReport {
  range: ReportRange;
  /** UTC hour bucket where the old method ends, or null when it never ended. */
  until: string | null;
  chart: { buckets: string[]; pageviews: number[]; bots: number[]; probes: number[] };
  totals: { pageviews: number; bots: number; probes: number };
  paths: AnalyticsRow[];
  referrers: AnalyticsRow[];
}
