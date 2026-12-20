import { describe, expect, it } from "vitest";
import type { AnalyticsReport, ReportMetric, ReportPage } from "@lg/core";
import {
  buildBars,
  deltaView,
  firstMeasuredIndex,
  formatPerDay,
  formatShare,
  goalRows,
  headlineTiles,
  heatLevel,
  heatView,
  legacySeries,
  legacyTitle,
  metricDelta,
  pageRows,
  periodLabel,
  prettifyId,
  reasonLabel,
  topFlows,
  visitSeries,
  visitSplit,
  visitorsPerDay,
  measuredHours,
} from "../../src/lib/analytics-view";

const metric = (over: Partial<ReportMetric> = {}): ReportMetric => ({
  total: 40,
  previous: 20,
  deltaPct: 100,
  series: [1, 2],
  ...over,
});

describe("deltaView", () => {
  it("formats signed percents and never invents a 0%", () => {
    expect(deltaView(18.4)).toEqual({ text: "+18%", direction: "up" });
    expect(deltaView(-4)).toEqual({ text: "−4%", direction: "down" });
    expect(deltaView(0.2)).toEqual({ text: "0%", direction: "flat" });
    expect(deltaView(null)).toEqual({ text: "", direction: "" });
  });
});

describe("metricDelta", () => {
  it("uses the percent when the previous count is large enough", () => {
    expect(metricDelta(metric(), "count", 40).text).toBe("+100%");
  });
  it("shows the difference in visits when the previous count is below five", () => {
    expect(metricDelta(metric({ total: 3, previous: 1, deltaPct: 200 }), "count", 3)).toEqual({ text: "+2", direction: "up" });
    expect(metricDelta(metric({ total: 1, previous: 4, deltaPct: -75 }), "count", 1)).toEqual({ text: "−3", direction: "down" });
  });
  it("hides a ratio change while visits are few", () => {
    expect(metricDelta(metric(), "ratio", 4).text).toBe("");
    expect(metricDelta(metric(), "ratio", 5).text).toBe("+100%");
  });
  it("says nothing without a previous window", () => {
    expect(metricDelta(metric({ previous: null, deltaPct: null }), "count", 40).text).toBe("");
  });
});

describe("rates", () => {
  it("shows the count when the base is below five", () => {
    expect(formatShare(2, 3)).toBe("2 of 3");
    expect(formatShare(1, 4)).toBe("1 of 4");
    expect(formatShare(1, 5)).toBe("20%");
    expect(formatShare(1, 400)).toBe("<1%");
  });
  it("divides visitors by the days in the range", () => {
    expect(visitorsPerDay(60, 720)).toBe(2);
    expect(visitorsPerDay(5, 24)).toBe(5);
    expect(visitorsPerDay(null, 24)).toBeNull();
    // A year-long window measured for its last 30 days is 30 days of data, not 365.
    const days = Array.from({ length: 365 }, (_, i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10));
    const year = { range: { from: days[0]!, to: days[364]!, unit: "day" as const, timeZone: "UTC", hours: 8760, previous: null }, chart: { buckets: days, high: [], likely: [], unknown: [], automated: [], anomalies: [] } };
    expect(measuredHours({ ...year, since: `${days[335]}T00` })).toBe(30 * 24);
    expect(measuredHours({ ...year, since: null })).toBe(8760);
    expect(measuredHours({ ...year, since: "2020-01-01T00" })).toBe(8760);
  });
  it("uses one decimal below ten", () => {
    expect(formatPerDay(2.46)).toBe("2.5");
    expect(formatPerDay(9.96)).toBe("10");
    expect(formatPerDay(1234.4)).toBe("1,234");
  });
  it("names the window", () => {
    expect(periodLabel(720)).toBe("30 days");
    expect(periodLabel(24)).toBe("24 hours");
    expect(periodLabel(36)).toBe("36 hours");
  });
});

const report = (over: Partial<AnalyticsReport> = {}): AnalyticsReport =>
  ({
    range: { from: "2026-11-20", to: "2026-12-19", unit: "day", timeZone: "UTC", hours: 720, previous: { from: "a", to: "b" } },
    headline: {
      humanVisits: metric({ total: 90, previous: 60, deltaPct: 50 }),
      visitors: metric({ total: 60, previous: 30, deltaPct: 100 }),
      pagesPerVisit: metric({ total: 1.84, previous: 1.5, deltaPct: 23 }),
      engagedShare: metric({ total: 0.5, previous: 0.4, deltaPct: 25 }),
    },
    ...over,
  }) as AnalyticsReport;

describe("headlineTiles", () => {
  it("builds the four tiles", () => {
    const t = headlineTiles(report());
    expect(t.map((x) => x.value)).toEqual(["90", "2.0", "1.8", "50%"]);
    expect(t[0]?.caption).toBe("vs previous 30 days");
    expect(t[0]?.delta.text).toBe("+50%");
  });
  it("drops the comparison when there is no previous window", () => {
    const t = headlineTiles(report({ range: { ...report().range, previous: null } }));
    expect(t[0]?.delta.text).toBe("");
    expect(t[0]?.caption).toBe("");
  });
  it("shows the engaged count, not a rate, for a handful of visits", () => {
    const r = report();
    r.headline.humanVisits = metric({ total: 3 });
    r.headline.engagedShare = metric({ total: 2 / 3 });
    expect(headlineTiles(r)[3]?.value).toBe("2 of 3");
  });
  it("leaves the value empty when the figure is undefined", () => {
    const r = report();
    r.headline.pagesPerVisit = metric({ total: null });
    expect(headlineTiles(r)[2]?.value).toBe("");
  });
});

describe("buildBars", () => {
  const input = {
    buckets: ["2026-12-01", "2026-12-02", "2026-12-03"],
    series: [
      { key: "a", label: "A", color: "red", values: [1, 0, 4] },
      { key: "b", label: "B", color: "blue", values: [1, 2, 0] },
    ],
    width: 340,
    height: 200,
  };
  it("stacks series from the baseline and scales to the busiest bucket", () => {
    const g = buildBars(input);
    expect(g.total).toBe(8);
    expect(g.columns).toHaveLength(3);
    const third = g.columns[2]!;
    expect(third.total).toBe(4);
    expect(third.segments).toHaveLength(1);
    expect(third.segments[0]!.y + third.segments[0]!.h).toBeCloseTo(g.y1);
    expect(g.yTicks[0]?.value).toBe(0);
    expect(g.yTicks.at(-1)!.value).toBeGreaterThanOrEqual(4);
  });
  it("skips zero segments and draws nothing before the first measured bucket", () => {
    const g = buildBars({ ...input, firstMeasured: 1 });
    expect(g.columns.map((c) => c.bucket)).toEqual(["2026-12-02", "2026-12-03"]);
    expect(g.unmeasuredWidth).toBeGreaterThan(0);
    expect(g.total).toBe(6);
    expect(g.columns[0]!.segments.map((s) => s.key)).toEqual(["b"]);
  });
  it("flags anomalies and handles an empty axis", () => {
    expect(buildBars({ ...input, anomalies: ["2026-12-03"] }).columns[2]!.anomaly).toBe(true);
    const empty = buildBars({ buckets: [], series: [], width: 300, height: 100 });
    expect(empty.columns).toEqual([]);
    expect(empty.total).toBe(0);
  });
});

describe("firstMeasuredIndex", () => {
  const days = ["2026-12-18", "2026-12-19", "2026-12-20"];
  it("starts at the day that contains the first measured hour", () => {
    expect(firstMeasuredIndex(days, "day", "2026-12-19T14", "UTC")).toBe(1);
  });
  it("converts the UTC hour into the chart zone", () => {
    expect(firstMeasuredIndex(days, "day", "2026-12-19T23", "Europe/Berlin")).toBe(2);
  });
  it("compares hours directly", () => {
    const hours = ["2026-12-20T12", "2026-12-20T13", "2026-12-20T14"];
    expect(firstMeasuredIndex(hours, "hour", "2026-12-20T13", "UTC")).toBe(1);
  });
  it("is zero without a since", () => {
    expect(firstMeasuredIndex(days, "day", null, "UTC")).toBe(0);
  });
});

describe("chart series", () => {
  const chart = { buckets: ["x"], high: [1], likely: [2], unknown: [3], automated: [9], anomalies: [] };
  it("adds automated only on request, as a quiet layer", () => {
    expect(visitSeries(chart, false).map((s) => s.key)).toEqual(["high", "likely", "unknown"]);
    const on = visitSeries(chart, true);
    expect(on.at(-1)).toMatchObject({ key: "automated", quiet: true });
  });
  it("shapes the legacy chart and its title", () => {
    const s = legacySeries({ chart: { buckets: ["x"], pageviews: [1], bots: [2], probes: [3] } } as never);
    expect(s.map((x) => x.key)).toEqual(["pageviews", "bots", "probes"]);
    expect(legacyTitle("2026-12-20T14")).toBe("Before 20 Dec 2026: requests, old method");
    expect(legacyTitle(null)).toBe("Requests, old method");
  });
});

describe("visitSplit", () => {
  it("groups the five classes into human, unknown and automated", () => {
    expect(visitSplit({ high: 2, likely: 3, unknown: 4, likely_auto: 5, auto: 6 })).toEqual({
      total: 20,
      human: 5,
      unknown: 4,
      automated: 11,
      high: 2,
      likely: 3,
    });
  });
});

describe("reasonLabel", () => {
  it("has a plain sentence for known ids", () => {
    expect(reasonLabel("probe-wordpress")).toBe("Asked for WordPress files this site does not have");
    expect(reasonLabel("hdr-no-fetch-metadata")).toContain("current browser");
  });
  it("falls back to a readable id", () => {
    expect(reasonLabel("ua-new-thing")).toBe("Ua new thing");
    expect(prettifyId("")).toBe("");
  });
});

describe("pageRows", () => {
  const page = (path: string, views: number, over: Partial<ReportPage> = {}): ReportPage => ({
    path,
    views,
    entries: 1,
    exits: 1,
    exitRate: views ? 1 / views : null,
    next: [],
    ...over,
  });
  it("sorts by views and applies the small-base rule to exits", () => {
    const rows = pageRows([page("/a", 3), page("/b", 20, { exits: 5 })]);
    expect(rows.map((r) => r.path)).toEqual(["/b", "/a"]);
    expect(rows[0]?.exitRate).toBe("25%");
    expect(rows[1]?.exitRate).toBe("1 of 3");
  });
  it("reads the script block only when present", () => {
    const script = { views: 10, medianActiveSeconds: 75, scroll: { "25": 9, "50": 7, "75": 5, "100": 4 } };
    const [r] = pageRows([page("/p", 10, { script })]);
    expect(r?.activeTime).toBe("1 min 15 s");
    expect(r?.readToEnd).toBe("40%");
    expect(pageRows([page("/q", 10)])[0]?.activeTime).toBeNull();
  });
});

describe("goals and flows", () => {
  it("hides rates for a handful of visits", () => {
    const g = [{ goal: "wave" as const, count: 2, rate: 0.5, topSource: null, topEntry: null }];
    expect(goalRows(g, 4)[0]).toMatchObject({ label: "Sent a wave", rate: "" });
    expect(goalRows(g, 8)[0]?.rate).toBe("50%");
  });
  it("keeps the busiest journeys", () => {
    const flows = [
      { from: "/", to: "/a", count: 1 },
      { from: "/", to: "/b", count: 5 },
      { from: "/a", to: "/b", count: 3 },
    ];
    expect(topFlows(flows, 2).map((f) => f.count)).toEqual([5, 3]);
  });
});

describe("heat map", () => {
  it("maps counts to five levels", () => {
    expect(heatLevel(0, 10)).toBe(0);
    expect(heatLevel(1, 10)).toBe(1);
    expect(heatLevel(10, 10)).toBe(4);
    expect(heatLevel(5, 0)).toBe(0);
  });
  it("builds seven rows of 24 cells", () => {
    const when = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
    when[2]![14] = 6;
    const v = heatView(when);
    expect(v.max).toBe(6);
    expect(v.rows).toHaveLength(7);
    expect(v.rows[2]?.day).toBe("Wednesday");
    expect(v.rows[2]?.cells[14]).toMatchObject({ count: 6, level: 4 });
  });
});
