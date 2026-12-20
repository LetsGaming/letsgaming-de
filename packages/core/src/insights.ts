/**
 * Plain-language observations for the analytics dashboard. Each rule has a
 * minimum sample, so a handful of visits never produces a headline.
 */

import type { ReportInsight } from "./analytics-report.js";
import { DIRECT_REFERRER } from "./traffic-source.js";

export const MAX_INSIGHTS = 3;

export const INSIGHT_MIN = {
  trafficPrevious: 10,
  trafficChangePct: 25,
  referrerVisits: 3,
  pageViews: 10,
  pageViewsFromNothing: 20,
  pageGrowth: 2,
  exitViews: 10,
  exitRate: 0.7,
  automated: 50,
  automatedGrowth: 2,
} as const;

export interface InsightPage {
  path: string;
  views: number;
  /** exits / views; null with no views. */
  exitRate: number | null;
}

export interface InsightInput {
  /** The previous window exists and lies inside the measured period. */
  comparable: boolean;
  humanVisits: number;
  previousHumanVisits: number;
  /** Referrer labels (already grouped) with human visit counts. */
  referrers: readonly { key: string; count: number }[];
  previousReferrers: readonly { key: string; count: number }[];
  pages: readonly InsightPage[];
  previousPages: readonly { path: string; views: number }[];
  automatedVisits: number;
  previousAutomatedVisits: number;
}

const pct = (n: number): number => Math.round(n);

function trafficChange(i: InsightInput): ReportInsight | null {
  if (!i.comparable || i.previousHumanVisits < INSIGHT_MIN.trafficPrevious) return null;
  const change = ((i.humanVisits - i.previousHumanVisits) / i.previousHumanVisits) * 100;
  if (Math.abs(change) < INSIGHT_MIN.trafficChangePct) return null;
  const dir = change > 0 ? "up" : "down";
  return {
    id: "traffic-change",
    text: `Human visits are ${dir} ${pct(Math.abs(change))}% compared with the previous period (${i.humanVisits} vs ${i.previousHumanVisits}).`,
  };
}

function newReferrer(i: InsightInput): ReportInsight | null {
  if (!i.comparable) return null;
  const before = new Set(i.previousReferrers.filter((r) => r.count > 0).map((r) => r.key));
  const best = i.referrers
    .filter((r) => r.key !== DIRECT_REFERRER && r.count >= INSIGHT_MIN.referrerVisits && !before.has(r.key))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))[0];
  if (!best) return null;
  return {
    id: "new-referrer",
    text: `${best.key} sent ${best.count} visits and did not appear in the previous period.`,
  };
}

function pageSpike(i: InsightInput): ReportInsight | null {
  if (!i.comparable) return null;
  const before = new Map(i.previousPages.map((p) => [p.path, p.views]));
  let best: { path: string; views: number; prev: number; ratio: number } | null = null;
  for (const p of i.pages) {
    const prev = before.get(p.path) ?? 0;
    if (p.views < INSIGHT_MIN.pageViews) continue;
    if (prev === 0 ? p.views < INSIGHT_MIN.pageViewsFromNothing : p.views < prev * INSIGHT_MIN.pageGrowth) continue;
    const ratio = p.views / Math.max(prev, 1);
    if (!best || ratio > best.ratio || (ratio === best.ratio && p.views > best.views)) {
      best = { path: p.path, views: p.views, prev, ratio };
    }
  }
  if (!best) return null;
  const text =
    best.prev === 0
      ? `${best.path} got ${best.views} views and had none in the previous period.`
      : `${best.path} got ${best.views} views, up from ${best.prev} in the previous period.`;
  return { id: "page-spike", text };
}

function exitHeavy(i: InsightInput): ReportInsight | null {
  if (i.pages.filter((p) => p.views > 0).length < 2) return null;
  let best: { path: string; rate: number } | null = null;
  for (const p of i.pages) {
    if (p.views < INSIGHT_MIN.exitViews || p.exitRate === null || p.exitRate < INSIGHT_MIN.exitRate) continue;
    if (!best || p.exitRate > best.rate) best = { path: p.path, rate: p.exitRate };
  }
  if (!best) return null;
  return { id: "exit-heavy", text: `${pct(best.rate * 100)}% of visits that reach ${best.path} end there.` };
}

function automationSurge(i: InsightInput): ReportInsight | null {
  if (!i.comparable || i.automatedVisits < INSIGHT_MIN.automated) return null;
  if (i.automatedVisits < i.previousAutomatedVisits * INSIGHT_MIN.automatedGrowth) return null;
  return {
    id: "automation-surge",
    text: `Automated visits rose to ${i.automatedVisits}, from ${i.previousAutomatedVisits} in the previous period.`,
  };
}

const RULES = [trafficChange, newReferrer, pageSpike, exitHeavy, automationSurge] as const;

/** At most MAX_INSIGHTS observations, in rule priority order. */
export function buildInsights(input: InsightInput): ReportInsight[] {
  const out: ReportInsight[] = [];
  for (const rule of RULES) {
    const insight = rule(input);
    if (insight) out.push(insight);
    if (out.length === MAX_INSIGHTS) break;
  }
  return out;
}
