/**
 * The analytics report: one response built from the visit counters. Pure shaping
 * over a `Reader`; the definitions live in `@lg/core` (visit-model, visits).
 *
 * Counters that describe people (pages, sources, devices) are stored at day
 * resolution, so for an hour-unit range they are read over the local days the
 * range touches. Counters about requests and classes are stored at real hours and
 * are read over the exact range.
 */

import {
  DWELL_BUCKETS,
  GOALS,
  EVIDENCE_REASON,
  SCROLL_DEPTHS,
  SESSION_TAB_BUCKETS,
  VISIT_CLASSES,
  addSummary,
  automatedVisits,
  axisBuckets,
  buildInsights,
  deltaPct,
  emptySummary,
  engagedShare,
  groupReferrers,
  humanVisits,
  isLeaf,
  isMeasured,
  isPartiallyMeasured,
  medianDwell,
  pagesPerVisit,
  parsePairKey,
  ratio,
  walkNav,
  type AnalyticsReport,
  type AnalyticsRow,
  type AnalyticsSources,
  type DwellBucket,
  type ModuleDescriptor,
  type NavNode,
  type ReportAutomatedFamily,
  type ReportChart,
  type ReportGoal,
  type ReportMetric,
  type ReportPage,
  type ReportSection,
  type ScrollDepth,
  type SummaryValues,
  type VisitClass,
} from "@lg/core";
import { zonedParts, type Store } from "@lg/db";
import { createReader, type Reader } from "./reader.js";
import { buildWindows, type Win } from "./window.js";

/** Rows fetched for a list that is joined back to a known set of ids. */
const WIDE = 5000;
const MAX_PAGES = 50;
const MAX_NEXT = 5;
const MAX_FLOWS = 15;
const MAX_REFERRERS = 20;
const MAX_LIST = 10;
const MAX_SCRIPT_LIST = 20;
const ANOMALY_MIN_BUCKETS = 7;
const ANOMALY_MIN_VISITS = 5;
const ANOMALY_SIGMAS = 3;
const EVIDENCE_REASONS: readonly string[] = [
  EVIDENCE_REASON.interaction,
  EVIDENCE_REASON.navHeaders,
  EVIDENCE_REASON.scriptRan,
  EVIDENCE_REASON.rendered,
  EVIDENCE_REASON.windowless,
  EVIDENCE_REASON.datacenter,
  EVIDENCE_REASON.none,
];
const AUTO_STATUSES: readonly string[] = ["verified", "declared", "likely"];

export interface ReportParams {
  current: Win;
  previous: Win;
  timeZone: string;
  hours: number;
  analyticsScript: boolean;
}

const sum = (summaries: Iterable<SummaryValues>): SummaryValues => {
  let total = emptySummary();
  for (const s of summaries) total = addSummary(total, s);
  return total;
};

/** The window people-describing counters are read over: the local days an hour range touches. */
function peopleWindow(win: Win, timeZone: string): Win {
  if (win.unit === "day") return win;
  const from = zonedParts(Date.parse(`${win.from}:00:00Z`), timeZone).day;
  const to = zonedParts(Date.parse(`${win.to}:00:00Z`), timeZone).day;
  return buildWindows({ now: new Date(), hours: 24, unit: "day", timeZone, custom: { from, to } }).current;
}

function metric(
  figure: (s: SummaryValues) => number | null,
  current: SummaryValues,
  previous: SummaryValues | null,
  series: number[],
): ReportMetric {
  const total = figure(current);
  const before = previous ? figure(previous) : null;
  return { total, previous: before, deltaPct: deltaPct(total, before), series };
}

/** Buckets whose human visits stand more than three deviations above the other buckets. */
export function findAnomalies(buckets: readonly string[], human: readonly number[]): string[] {
  if (buckets.length < ANOMALY_MIN_BUCKETS) return [];
  const total = human.reduce((n, v) => n + v, 0);
  const n = human.length - 1;
  return buckets.filter((_, i) => {
    const value = human[i]!;
    if (value < ANOMALY_MIN_VISITS) return false;
    const mean = (total - value) / n;
    const variance = human.reduce((acc, v, j) => (j === i ? acc : acc + (v - mean) ** 2), 0) / n;
    return value > mean + ANOMALY_SIGMAS * Math.sqrt(variance);
  });
}

/** Module ids in page order: nav order, each leaf's modules in order, the unplaced last. */
export function modulesInPageOrder(
  nav: NavNode[],
  modules: readonly ModuleDescriptor[],
): { id: string; area: string | null }[] {
  const known = new Set(modules.map((m) => m.id));
  const placed = new Map<string, string>();
  walkNav(nav, (node) => {
    if (node.hidden || !isLeaf(node)) return;
    for (const id of node.modules ?? []) if (known.has(id) && !placed.has(id)) placed.set(id, node.id);
  });
  const out = [...placed].map(([id, area]) => ({ id, area: area as string | null }));
  for (const m of modules) if (!placed.has(m.id)) out.push({ id: m.id, area: null });
  return out;
}

/** Path of every nav area: the first entry is the home page, the others live at `/<id>`. */
function areaPaths(nav: NavNode[]): Map<string, string> {
  const out = new Map<string, string>();
  const home = nav[0]?.id;
  walkNav(nav, (node) => {
    if (node.hidden || !isLeaf(node)) return;
    out.set(node.id === home ? "/" : `/${node.id}`, node.id);
  });
  return out;
}

const countsOf = (rows: readonly AnalyticsRow[]): Map<string, number> => new Map(rows.map((r) => [r.key, r.count]));

function sourcesOf(rows: readonly AnalyticsRow[]): AnalyticsSources {
  const total = rows.reduce((n, r) => n + r.count, 0);
  return { total, rows: rows.map((r) => ({ key: r.key, count: r.count, share: ratio(r.count, total) })) };
}

function familiesOf(rows: readonly AnalyticsRow[]): ReportAutomatedFamily[] {
  return rows.flatMap((r) => {
    const cut = r.key.lastIndexOf(":");
    const family = r.key.slice(0, cut);
    const status = r.key.slice(cut + 1);
    return cut > 0 && AUTO_STATUSES.includes(status)
      ? [{ family, status: status as ReportAutomatedFamily["status"], count: r.count }]
      : [];
  });
}

function pagesOf(
  store: Store,
  reader: Reader,
  people: Reader,
  win: Win,
  ppl: Win,
  flows: { from: string; to: string; count: number }[],
): ReportPage[] {
  const views = people.top("v_page", ppl, MAX_PAGES);
  const entries = countsOf(people.top("v_entry", ppl, WIDE));
  const exits = countsOf(people.top("v_exit", ppl, WIDE));

  const next = new Map<string, { path: string; count: number }[]>();
  for (const f of flows) {
    const list = next.get(f.from) ?? [];
    list.push({ path: f.to, count: f.count });
    next.set(f.from, list);
  }

  const areas = areaPaths(store.ia.getNav());
  const tabs = countsOf(reader.top("tab", win, WIDE));
  const dwell = new Map<string, Partial<Record<DwellBucket, number>>>();
  for (const row of reader.top("dwell", win, WIDE)) {
    const [area, bucket] = row.key.split("|");
    if (!area || !bucket) continue;
    const hist = dwell.get(area) ?? {};
    hist[bucket as DwellBucket] = (hist[bucket as DwellBucket] ?? 0) + row.count;
    dwell.set(area, hist);
  }
  const depths = new Map<string, Record<ScrollDepth, number>>();
  for (const row of reader.top("scroll", win, WIDE)) {
    const [area, depth] = row.key.split("|");
    if (!area || !depth || !(SCROLL_DEPTHS as readonly string[]).includes(depth)) continue;
    const d = depths.get(area) ?? ({ "25": 0, "50": 0, "75": 0, "100": 0 } as Record<ScrollDepth, number>);
    d[depth as ScrollDepth] += row.count;
    depths.set(area, d);
  }

  return views.map((v): ReportPage => {
    const exitCount = exits.get(v.key) ?? 0;
    const area = areas.get(v.key);
    return {
      path: v.key,
      views: v.count,
      entries: entries.get(v.key) ?? 0,
      exits: exitCount,
      exitRate: ratio(exitCount, v.count),
      next: (next.get(v.key) ?? []).slice(0, MAX_NEXT),
      ...(area
        ? {
            script: {
              views: tabs.get(area) ?? 0,
              medianActiveSeconds: medianDwell(dwell.get(area) ?? {})?.seconds ?? null,
              scroll: depths.get(area) ?? ({ "25": 0, "50": 0, "75": 0, "100": 0 } as Record<ScrollDepth, number>),
            },
          }
        : {}),
    };
  });
}

function flowsOf(people: Reader, ppl: Win): { from: string; to: string; count: number }[] {
  return people.top("v_flow", ppl, WIDE).flatMap((r) => {
    const cut = r.key.indexOf(">");
    return cut > 0 ? [{ from: r.key.slice(0, cut), to: r.key.slice(cut + 1), count: r.count }] : [];
  });
}

function goalsOf(people: Reader, ppl: Win, humans: number): ReportGoal[] {
  const counts = countsOf(people.top("v_goal", ppl, GOALS.length));
  const best = { gs: new Map<string, AnalyticsRow>(), ge: new Map<string, AnalyticsRow>() };
  for (const row of people.top("v_x", ppl, WIDE)) {
    const pair = parsePairKey(row.key);
    if (!pair || pair.kind === "es") continue;
    const slot = best[pair.kind];
    const top = slot.get(pair.a);
    if (!top || row.count > top.count || (row.count === top.count && pair.b < top.key)) {
      slot.set(pair.a, { key: pair.b, count: row.count });
    }
  }
  return GOALS.map((goal) => {
    const count = counts.get(goal) ?? 0;
    return {
      goal,
      count,
      rate: ratio(count, humans),
      topSource: best.gs.get(goal)?.key ?? null,
      topEntry: best.ge.get(goal)?.key ?? null,
    };
  });
}

/** Human visits by weekday (0 = Monday) and hour in `timeZone`, or null when the hourly rows do not reach back far enough. */
function whenMatrix(store: Store, win: Win, since: string | null, timeZone: string): number[][] | null {
  const bounds = store.analytics.hourlyBounds();
  if (since === null || since > win.toB || bounds === null) return null;
  const from = since > win.fromB ? since : win.fromB;
  if (from < bounds.first) return null;
  const matrix = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  for (const row of store.analytics.seriesHourly("v_class", from, win.toB, "hour", ["high", "likely"])) {
    const { weekday, hour } = zonedParts(Date.parse(`${row.bucket}:00:00Z`), timeZone);
    matrix[(weekday + 6) % 7]![hour]! += row.count;
  }
  return matrix;
}

export function buildReport(store: Store, params: ReportParams): AnalyticsReport {
  const { current, timeZone } = params;
  const unit = current.unit;
  const since = store.analytics.visitModelSince();
  // The first rendered page marks where headers alone stopped counting as a person.
  const definitionSince =
    store.analytics.seriesHourly("v_reason", "0000", "9999", "hour", [EVIDENCE_REASON.rendered])[0]?.bucket ?? null;
  const comparable =
    since !== null && params.previous.fromB >= since && (definitionSince === null || params.previous.fromB >= definitionSince);
  const previousWin = comparable ? params.previous : null;

  const reader = createReader(store, unit, timeZone);
  const people = unit === "day" ? reader : createReader(store, "day", timeZone);
  const ppl = peopleWindow(current, timeZone);
  const pplPrevious = previousWin ? peopleWindow(previousWin, timeZone) : null;

  const axis = axisBuckets(current.from, current.to, unit);
  const byBucket = reader.summaries(current);
  const pplByBucket = unit === "day" ? byBucket : people.summaries(ppl);
  const cur = sum(byBucket.values());
  const pplCur = unit === "day" ? cur : sum(pplByBucket.values());
  const prev = previousWin ? sum(reader.summaries(previousWin).values()) : null;
  const pplPrev = previousWin ? (unit === "day" ? prev : sum(people.summaries(pplPrevious!).values())) : null;

  const perBucket = axis.map((b) => byBucket.get(b) ?? emptySummary());
  const perPeople =
    unit === "day"
      ? perBucket
      : axis.map((b) => pplByBucket.get(zonedParts(Date.parse(`${b}:00:00Z`), timeZone).day) ?? emptySummary());

  const human = perBucket.map(humanVisits);
  const chart: ReportChart = {
    buckets: axis,
    high: perBucket.map((s) => s.v_high),
    likely: perBucket.map((s) => s.v_likely),
    unknown: perBucket.map((s) => s.v_unknown),
    automated: perBucket.map(automatedVisits),
    anomalies: unit === "day" ? findAnomalies(axis, human) : [],
  };

  const humans = humanVisits(pplCur);
  const referrerRules = store.content.getReferrerRules();
  const labelled = (win: Win) => groupReferrers(people.top("v_referrer", win, WIDE), referrerRules);
  const referrers = labelled(ppl);

  const flows = flowsOf(people, ppl);
  const pages = pagesOf(store, reader, people, current, ppl, flows);

  const requests = reader.top("req", current, MAX_LIST);
  const reasons = people.top("v_reason", ppl, WIDE);
  const nav = store.ia.getNav();
  const modules = countsOf(reader.top("module", current, WIDE));
  const dwellCounts = countsOf(people.top("v_time", ppl, DWELL_BUCKETS.length));
  const pageCounts = countsOf(people.top("v_pages", ppl, SESSION_TAB_BUCKETS.length));

  const insights = buildInsights({
    comparable: previousWin !== null,
    humanVisits: humanVisits(cur),
    previousHumanVisits: prev ? humanVisits(prev) : 0,
    referrers,
    previousReferrers: pplPrevious ? labelled(pplPrevious) : [],
    pages,
    previousPages: pplPrevious ? people.top("v_page", pplPrevious, WIDE).map((r) => ({ path: r.key, views: r.count })) : [],
    automatedVisits: automatedVisits(cur),
    previousAutomatedVisits: prev ? automatedVisits(prev) : 0,
  });

  return {
    range: {
      from: current.from,
      to: current.to,
      unit,
      timeZone,
      hours: params.hours,
      previous: previousWin ? { from: previousWin.from, to: previousWin.to } : null,
      ...(reader.approximateZone || people.approximateZone ? { approximateZone: true as const } : {}),
    },
    since,
    definitionSince,
    measured: isMeasured(since, current.toB),
    partial: isPartiallyMeasured(since, current.fromB),

    headline: {
      humanVisits: metric(humanVisits, cur, prev, human),
      visitors: metric((s) => s.visitors, pplCur, pplPrev, perPeople.map((s) => s.visitors)),
      pagesPerVisit: metric(pagesPerVisit, pplCur, pplPrev, perPeople.map((s) => pagesPerVisit(s) ?? 0)),
      engagedShare: metric(engagedShare, pplCur, pplPrev, perPeople.map((s) => engagedShare(s) ?? 0)),
    },
    chart,

    traffic: {
      visits: Object.fromEntries(
        VISIT_CLASSES.map((c) => [c, cur[`v_${c}` as const]]),
      ) as Record<VisitClass, number>,
      requests,
    },
    automated: {
      families: familiesOf(people.top("v_auto", ppl, WIDE)),
      reasons: reasons.filter((r) => !EVIDENCE_REASONS.includes(r.key)),
    },
    evidence: reasons.filter((r) => EVIDENCE_REASONS.includes(r.key)),

    sources: sourcesOf(people.top("v_source", ppl, MAX_LIST)),
    referrers: referrers.slice(0, MAX_REFERRERS),
    referrerRules,

    pages,
    flows: flows.slice(0, MAX_FLOWS),
    goals: goalsOf(people, ppl, humans),

    devices: {
      device: people.top("v_device", ppl, MAX_LIST),
      browser: people.top("v_browser", ppl, MAX_LIST),
      os: people.top("v_os", ppl, MAX_LIST),
      viewport: reader.top("viewport", current, MAX_LIST),
    },
    visitLength: DWELL_BUCKETS.map((bucket) => ({ bucket, count: dwellCounts.get(bucket) ?? 0 })),
    visitPages: SESSION_TAB_BUCKETS.map((bucket) => ({ bucket, count: pageCounts.get(bucket) ?? 0 })),

    when: whenMatrix(store, current, since, timeZone),

    script: {
      enabled: params.analyticsScript,
      clicks: reader.top("click", current, MAX_SCRIPT_LIST),
      projects: reader.top("project", current, MAX_SCRIPT_LIST),
      sections: modulesInPageOrder(nav, store.ia.getModules()).map(
        ({ id, area }): ReportSection => ({ id, area, seen: modules.get(id) ?? 0 }),
      ),
    },

    insights,
    legacy: { hasData: store.analytics.hasDimension("path") },
  };
}
