import type { AnalyticsReport } from "@lg/core";
import { formatPerDay, measuredHours, visitorsPerDay } from "./analytics-view";

export interface VisitsSummary {
  /** Null when the figure is undefined for the window. */
  total: number | null;
  previous: number | null;
  /** One value per time bucket, oldest first. */
  series: number[];
  /** Percent change against the previous window; null when there is none to compare. */
  deltaPct: number | null;
  /** False when the window ends before visits were first measured. */
  measured: boolean;
  /** Estimated visitors per day, as text; empty when unknown. */
  visitorsPerDay: string;
}

/** Human visits as the Dashboard shows them: the report's headline figures, untouched. */
export function visitsSummary(a: AnalyticsReport): VisitsSummary {
  const m = a.headline.humanVisits;
  const perDay = visitorsPerDay(a.headline.visitors.total, measuredHours(a));
  return {
    total: m.total,
    previous: m.previous,
    series: m.series,
    deltaPct: a.range.previous ? m.deltaPct : null,
    measured: a.measured,
    visitorsPerDay: perDay === null ? "" : formatPerDay(perDay),
  };
}
