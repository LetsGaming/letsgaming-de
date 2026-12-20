import assert from "node:assert/strict";
import { test } from "node:test";
import { openStore, shiftDay, zonedParts, type HourlyHit } from "@lg/db";
import type { AnalyticsReport, LegacyReport, VisitClass } from "@lg/core";
import { buildApp } from "../../src/app.js";
import { loadEnv } from "../../src/env.js";
import { findAnomalies, modulesInPageOrder } from "../../src/analytics/report.js";
import { catchUp } from "../../src/analytics/rollup.js";
import { dayGrainBucket } from "../../src/analytics/visits.js";

const TOKEN = "c".repeat(40);
const auth = { authorization: `Bearer ${TOKEN}` };
const TZ = "Europe/Berlin";
const HOUR = 3_600_000;

const isoHour = (ms: number) => new Date(ms).toISOString().slice(0, 13);
const today = (): string => zonedParts(Date.now(), TZ).day;
/** The Berlin day `back` days ago. */
const ago = (back: number): string => shiftDay(today(), -back);
/** Index of a Berlin day on the axis of a 7 day range. */
const idx7 = (back: number): number => 6 - back;

const hits = (bucket: string, dimension: HourlyHit["dimension"], key: string, n = 1): HourlyHit[] =>
  Array.from({ length: n }, () => ({ bucket, dimension, key }));
/** Where the assembler writes counters that describe people: one hour per Berlin day. */
const noon = (day: string): string => dayGrainBucket(Date.parse(`${day}T12:00:00Z`));
/** Class counters of one day, written at 10:00 UTC (inside that Berlin day all year). */
const classes = (day: string, n: Partial<Record<VisitClass, number>>): HourlyHit[] =>
  Object.entries(n).flatMap(([cls, count]) => hits(`${day}T10`, "v_class", cls, count));
const people = (day: string, dimension: HourlyHit["dimension"], key: string, n = 1): HourlyHit[] =>
  hits(noon(day), dimension, key, n);

async function setup(extra: Record<string, string> = {}) {
  const store = openStore(":memory:");
  const env = loadEnv({ CMS_TOKEN: TOKEN, WEB_ORIGIN: "http://localhost:4321", ...extra });
  const app = await buildApp(store, env);
  const get = async <T = AnalyticsReport>(query = "hours=168", path = "/api/cms/analytics"): Promise<T> => {
    const res = await app.inject({ method: "GET", url: `${path}?${query}&tz=${TZ}`, headers: auth });
    assert.equal(res.statusCode, 200, res.body);
    return res.json() as T;
  };
  return { app, store, get };
}

test("an empty store reports zeros, nulls and no insights", async () => {
  const { get, app } = await setup();
  const r = await get();
  assert.equal(r.measured, false);
  assert.equal(r.partial, false);
  assert.equal(r.since, null);
  assert.equal(r.range.previous, null);
  assert.equal(r.range.unit, "day");
  assert.equal(r.chart.buckets.length, 7);
  assert.deepEqual(r.chart.high, new Array(7).fill(0));
  assert.deepEqual(r.chart.anomalies, []);
  assert.equal(r.headline.humanVisits.total, 0);
  assert.equal(r.headline.humanVisits.previous, null);
  assert.equal(r.headline.humanVisits.deltaPct, null);
  assert.equal(r.headline.pagesPerVisit.total, null);
  assert.equal(r.headline.engagedShare.total, null);
  assert.deepEqual(r.headline.engagedShare.series, new Array(7).fill(0));
  assert.deepEqual(Object.values(r.traffic.visits), [0, 0, 0, 0, 0]);
  assert.deepEqual(r.pages, []);
  assert.deepEqual(r.goals.map((g) => [g.goal, g.count, g.rate, g.topSource, g.topEntry]), [
    ["contact", 0, null, null, null],
    ["guestbook", 0, null, null, null],
    ["wave", 0, null, null, null],
    ["outbound", 0, null, null, null],
  ]);
  assert.equal(r.visitLength.length, 7);
  assert.equal(r.visitPages.length, 4);
  assert.equal(r.when, null);
  assert.deepEqual(r.insights, []);
  assert.equal(r.legacy.hasData, false);
  assert.equal(r.script.enabled, true);
  await app.close();
});

test("totals, headline figures and the chart add up for a seeded window", async () => {
  const { get, store, app } = await setup();
  store.analytics.recordHourly([
    ...classes(ago(3), { high: 4, likely: 2, unknown: 3, likely_auto: 5, auto: 6 }),
    ...classes(ago(1), { high: 1, likely: 1 }),
    ...people(ago(3), "v_page", "/", 6),
    ...people(ago(3), "v_page", "/code", 4),
    ...people(ago(1), "v_page", "/", 2),
    ...people(ago(3), "visitors", "all", 5),
    ...people(ago(1), "visitors", "all", 2),
    ...hits(`${ago(3)}T10`, "req", "high", 9),
    ...hits(`${ago(3)}T10`, "req", "objection", 2),
  ]);
  const r = await get();
  assert.equal(r.measured, true);
  assert.equal(r.partial, true, "the window starts before the first visit");
  assert.deepEqual(r.traffic.visits, { high: 5, likely: 3, unknown: 3, likely_auto: 5, auto: 6 });
  assert.deepEqual(r.traffic.requests, [
    { key: "high", count: 9 },
    { key: "objection", count: 2 },
  ]);
  assert.equal(r.headline.humanVisits.total, 8);
  assert.equal(r.headline.visitors.total, 7);
  assert.equal(r.headline.pagesPerVisit.total, 1.5);
  assert.equal(r.headline.engagedShare.total, 5 / 8);
  assert.deepEqual(r.headline.humanVisits.series, [0, 0, 0, 6, 0, 2, 0]);
  assert.deepEqual(r.headline.visitors.series, [0, 0, 0, 5, 0, 2, 0]);
  assert.equal(r.headline.pagesPerVisit.series[idx7(3)], 10 / 6);
  assert.equal(r.chart.buckets[idx7(3)], ago(3));
  assert.equal(r.chart.high[idx7(3)], 4);
  assert.equal(r.chart.likely[idx7(3)], 2);
  assert.equal(r.chart.unknown[idx7(3)], 3);
  assert.equal(r.chart.automated[idx7(3)], 11);
  assert.deepEqual(r.pages.map((p) => [p.path, p.views]), [["/", 8], ["/code", 4]]);
  await app.close();
});

test("hour presets and custom day ranges select the right counters", async () => {
  const { get, store, app } = await setup();
  const now = Date.now();
  store.analytics.recordHourly([
    ...hits(isoHour(now - 2 * HOUR), "v_class", "high", 3),
    ...hits(isoHour(now - 30 * HOUR), "v_class", "high", 5),
    ...hits(isoHour(now - 100 * HOUR), "v_class", "likely", 7),
  ]);
  const day24 = await get("hours=24");
  assert.equal(day24.range.unit, "hour");
  assert.equal(day24.chart.buckets.length, 24);
  assert.equal(day24.headline.humanVisits.total, 3);
  assert.equal((await get("hours=72")).headline.humanVisits.total, 8);
  assert.equal((await get("hours=168")).headline.humanVisits.total, 15);

  const thirty = zonedParts(now - 30 * HOUR, TZ).day;
  const custom = await get(`from=${thirty}&to=${thirty}`);
  assert.equal(custom.range.unit, "day");
  assert.equal(custom.range.from, thirty);
  assert.equal(custom.range.to, thirty);
  assert.equal(custom.chart.buckets.length, 1);
  assert.equal(custom.headline.humanVisits.total, 5);
  await app.close();
});

test("range parameters are validated", async () => {
  const { app } = await setup();
  const status = async (q: string) =>
    (await app.inject({ method: "GET", url: `/api/cms/analytics?${q}`, headers: auth })).statusCode;
  assert.equal(await status("from=2026-02-10&to=2026-02-01"), 400);
  assert.equal(await status("from=2026-02-01"), 400);
  assert.equal(await status("to=2026-02-01"), 400);
  assert.equal(await status("from=2020-01-01&to=2026-01-01"), 400);
  assert.equal(await status("hours=24&tz=Not/AZone"), 200);
  const body = (await app.inject({ method: "GET", url: "/api/cms/analytics?tz=Not/AZone", headers: auth })).json();
  assert.equal(body.range.timeZone, "Europe/Berlin");
  await app.close();
});

test("a counter written at 23:30 UTC lands on the next Berlin day", async () => {
  const { get, store, app } = await setup();
  store.analytics.recordHourly(hits(`${ago(3)}T23`, "v_class", "high"));
  const r = await get();
  assert.equal(r.chart.high[idx7(2)], 1, "counted on the Berlin day after the UTC day");
  assert.equal(r.chart.high[idx7(3)], 0);
  await app.close();
});

test("the previous window is compared, and omitted when it predates the visit model", async () => {
  const { get, store, app } = await setup();
  store.analytics.recordHourly([
    ...classes(ago(2), { high: 12, likely: 8 }),
    ...classes(ago(10), { high: 6, likely: 4 }),
  ]);
  const early = await get();
  assert.equal(early.range.previous, null, "the previous window starts before the first visit");
  assert.equal(early.headline.humanVisits.total, 20);
  assert.equal(early.headline.humanVisits.previous, null);
  assert.equal(early.headline.humanVisits.deltaPct, null);
  assert.deepEqual(early.insights, []);

  store.analytics.recordHourly(classes(ago(30), { high: 1 }));
  const r = await get();
  assert.deepEqual(r.range.previous, { from: ago(13), to: ago(7) });
  assert.equal(r.headline.humanVisits.total, 20);
  assert.equal(r.headline.humanVisits.previous, 10);
  assert.equal(r.headline.humanVisits.deltaPct, 100);
  assert.deepEqual(r.insights.map((i) => i.id), ["traffic-change"]);
  assert.match(r.insights[0]!.text, /up 100% compared with the previous period \(20 vs 10\)/);
  await app.close();
});

test("a window that starts before the first visit is partial, one that ends before it is not measured", async () => {
  const { get, store, app } = await setup();
  store.analytics.recordHourly(classes(ago(2), { high: 3 }));
  const partial = await get();
  assert.equal(partial.measured, true);
  assert.equal(partial.partial, true);
  assert.equal(partial.since, `${ago(2)}T10`);

  const before = await get(`from=${ago(20)}&to=${ago(10)}`);
  assert.equal(before.measured, false);
  assert.equal(before.headline.humanVisits.total, 0);

  const inside = await get(`from=${ago(1)}&to=${ago(0)}`);
  assert.equal(inside.measured, true);
  assert.equal(inside.partial, false);
  await app.close();
});

test("hour ranges read people counters over the local days they touch", async () => {
  const { get, store, app } = await setup();
  store.analytics.recordHourly([
    ...hits(isoHour(Date.now() - HOUR), "v_class", "high", 3),
    ...people(today(), "v_page", "/", 3),
    ...people(today(), "v_source", "direct", 3),
    ...people(today(), "visitors", "all", 3),
  ]);
  const r = await get("hours=24");
  assert.equal(r.range.unit, "hour");
  assert.equal(r.headline.humanVisits.total, 3);
  assert.equal(r.headline.visitors.total, 3);
  assert.deepEqual(r.pages.map((p) => [p.path, p.views]), [["/", 3]]);
  assert.deepEqual(r.sources.rows, [{ key: "direct", count: 3, share: 1 }]);
  await app.close();
});

test("pages carry exit rate, next pages and script figures for nav areas", async () => {
  const { get, store, app } = await setup();
  store.analytics.recordHourly([
    ...classes(ago(1), { high: 10 }),
    ...people(ago(1), "v_page", "/", 10),
    ...people(ago(1), "v_page", "/code", 8),
    ...people(ago(1), "v_page", "/blog/post", 2),
    ...people(ago(1), "v_entry", "/", 8),
    ...people(ago(1), "v_entry", "/code", 2),
    ...people(ago(1), "v_exit", "/code", 6),
    ...people(ago(1), "v_exit", "/", 2),
    ...people(ago(1), "v_flow", "/>/code", 6),
    ...people(ago(1), "v_flow", "/>/life", 3),
    ...people(ago(1), "v_flow", "/>/about", 2),
    ...people(ago(1), "v_flow", "/>/blog/post", 2),
    ...people(ago(1), "v_flow", "/>/a", 1),
    ...people(ago(1), "v_flow", "/>/b", 1),
    ...people(ago(1), "v_flow", "/code>/", 1),
    ...hits(`${ago(1)}T10`, "tab", "code", 4),
    ...hits(`${ago(1)}T10`, "tab", "home", 7),
    ...hits(`${ago(1)}T10`, "dwell", "code|1-3m", 3),
    ...hits(`${ago(1)}T10`, "dwell", "code|<5s", 1),
    ...hits(`${ago(1)}T10`, "scroll", "code|25", 3),
    ...hits(`${ago(1)}T10`, "scroll", "code|75", 1),
  ]);
  const r = await get();
  const byPath = new Map(r.pages.map((p) => [p.path, p]));
  const code = byPath.get("/code")!;
  assert.equal(code.views, 8);
  assert.equal(code.entries, 2);
  assert.equal(code.exits, 6);
  assert.equal(code.exitRate, 0.75);
  assert.deepEqual(code.next, [{ path: "/", count: 1 }]);
  assert.deepEqual(code.script, {
    views: 4,
    medianActiveSeconds: 120,
    scroll: { "25": 3, "50": 0, "75": 1, "100": 0 },
  });

  const home = byPath.get("/")!;
  assert.equal(home.exitRate, 0.2);
  assert.equal(home.next.length, 5, "at most five next pages");
  assert.deepEqual(home.next.slice(0, 3), [
    { path: "/code", count: 6 },
    { path: "/life", count: 3 },
    { path: "/about", count: 2 },
  ]);
  assert.equal(home.script?.views, 7, "the first nav entry is the home page");

  const blog = byPath.get("/blog/post")!;
  assert.equal(blog.exitRate, 0);
  assert.equal(blog.script, undefined);
  assert.equal(r.flows[0]!.from, "/");
  assert.deepEqual(r.flows[0], { from: "/", to: "/code", count: 6 });
  assert.equal(r.flows.length, 7);
  await app.close();
});

test("goals report a rate against human visits and their top source and entry", async () => {
  const { get, store, app } = await setup();
  store.analytics.recordHourly([
    ...classes(ago(1), { high: 6, likely: 4 }),
    ...people(ago(1), "v_goal", "contact", 3),
    ...people(ago(1), "v_goal", "guestbook", 1),
    ...people(ago(1), "v_x", "gs|contact|search", 2),
    ...people(ago(1), "v_x", "gs|contact|direct", 1),
    ...people(ago(1), "v_x", "ge|contact|/about", 3),
    ...people(ago(1), "v_x", "gs|guestbook|search", 1),
    ...people(ago(1), "v_x", "gs|guestbook|direct", 1),
    ...people(ago(1), "v_x", "ge|guestbook|/", 1),
    ...people(ago(1), "v_x", "es|/|direct", 9),
  ]);
  const r = await get();
  assert.deepEqual(r.goals, [
    { goal: "contact", count: 3, rate: 0.3, topSource: "search", topEntry: "/about" },
    { goal: "guestbook", count: 1, rate: 0.1, topSource: "direct", topEntry: "/" },
    { goal: "wave", count: 0, rate: 0, topSource: null, topEntry: null },
    { goal: "outbound", count: 0, rate: 0, topSource: null, topEntry: null },
  ]);
  await app.close();
});

test("evidence reasons are kept apart from the rules that flagged automation", async () => {
  const { get, store, app } = await setup();
  store.analytics.recordHourly([
    ...classes(ago(1), { high: 4 }),
    ...people(ago(1), "v_reason", "interaction", 4),
    ...people(ago(1), "v_reason", "nav-headers", 3),
    ...people(ago(1), "v_reason", "script-ran", 2),
    ...people(ago(1), "v_reason", "no-evidence", 1),
    ...people(ago(1), "v_reason", "probe-wordpress", 7),
    ...people(ago(1), "v_reason", "hdr-no-fetch-metadata", 2),
    ...people(ago(1), "v_reason", "crawler-verified", 5),
    ...people(ago(1), "v_auto", "Search engine:verified", 5),
    ...people(ago(1), "v_auto", "AI crawler:declared", 3),
    ...people(ago(1), "v_auto", "Unidentified automation:likely", 7),
    ...people(ago(1), "v_auto", "Odd:Name:declared", 1),
  ]);
  const r = await get();
  assert.deepEqual(r.evidence, [
    { key: "interaction", count: 4 },
    { key: "nav-headers", count: 3 },
    { key: "script-ran", count: 2 },
    { key: "no-evidence", count: 1 },
  ]);
  assert.deepEqual(r.automated.reasons, [
    { key: "probe-wordpress", count: 7 },
    { key: "crawler-verified", count: 5 },
    { key: "hdr-no-fetch-metadata", count: 2 },
  ]);
  assert.deepEqual(r.automated.families, [
    { family: "Unidentified automation", status: "likely", count: 7 },
    { family: "Search engine", status: "verified", count: 5 },
    { family: "AI crawler", status: "declared", count: 3 },
    { family: "Odd:Name", status: "declared", count: 1 },
  ]);
  await app.close();
});

test("the when matrix is in the reader's zone with Monday as 0", async () => {
  const { get, store, app } = await setup();
  let monday = ago(1);
  while (new Date(`${monday}T00:00:00Z`).getUTCDay() !== 1) monday = shiftDay(monday, -1);
  const sunday = shiftDay(monday, -1);
  const cell = (day: string, utcHour: number) => {
    const p = zonedParts(Date.parse(`${day}T${String(utcHour).padStart(2, "0")}:30:00Z`), TZ);
    return { weekday: (p.weekday + 6) % 7, hour: p.hour };
  };
  store.analytics.recordHourly([
    ...hits(`${sunday}T12`, "v_class", "likely", 3),
    ...hits(`${sunday}T23`, "v_class", "high", 2),
    ...hits(`${monday}T08`, "v_class", "high", 4),
    ...hits(`${monday}T08`, "v_class", "unknown", 9),
    ...hits(`${monday}T08`, "v_class", "auto", 9),
  ]);
  const r = await get("hours=720");
  assert.ok(r.when);
  const expected = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  for (const [day, h, n] of [[sunday, 12, 3], [sunday, 23, 2], [monday, 8, 4]] as const) {
    const c = cell(day, h);
    expected[c.weekday]![c.hour]! += n;
  }
  assert.deepEqual(r.when, expected);
  assert.equal(cell(sunday, 12).weekday, 6, "Sunday is 6");
  assert.equal(cell(sunday, 23).weekday, 0, "Sunday 23:30 UTC is already Monday in Berlin");
  assert.equal(cell(monday, 8).weekday, 0);
  await app.close();
});

test("the when matrix is null once the hourly rows no longer reach back to the first visit", async () => {
  const { get, store, app } = await setup();
  const old = ago(40);
  store.analytics.recordHourly(classes(old, { high: 2 }));
  store.analytics.materialize("day", old);
  store.analytics.clearHourly(`${old}T00`, `${old}T23`);
  store.analytics.recordHourly(classes(ago(2), { high: 2 }));
  assert.ok(store.analytics.visitModelSince());
  const r = await get("hours=2160");
  assert.equal(r.measured, true);
  assert.equal(r.when, null);
  assert.notEqual((await get(`from=${ago(1)}&to=${ago(0)}`)).when, null, "a window inside the hourly rows has a matrix");
  await app.close();
});

test("a day far above the rest of the window is marked as an anomaly", async () => {
  const { get, store, app } = await setup();
  const baseline = [6, 7, 6, 8, 7, 6, 7, 8, 7, 7];
  const spike = 4;
  const rows = baseline.flatMap((n, i) => classes(ago(9 - i), { high: i === spike ? 40 : n }));
  store.analytics.recordHourly(rows);
  const r = await get("hours=240");
  assert.equal(r.chart.buckets.length, 10);
  assert.deepEqual(r.chart.anomalies, [ago(9 - spike)]);

  const flat = await setup();
  flat.store.analytics.recordHourly(baseline.flatMap((n, i) => classes(ago(9 - i), { high: n })));
  assert.deepEqual((await flat.get("hours=240")).chart.anomalies, []);

  const short = await setup();
  short.store.analytics.recordHourly(classes(ago(2), { high: 60 }));
  assert.deepEqual((await short.get("hours=120")).chart.anomalies, [], "fewer than seven buckets");
  await Promise.all([app.close(), flat.app.close(), short.app.close()]);
});

test("findAnomalies needs five human visits and compares against the other buckets", () => {
  const days = Array.from({ length: 8 }, (_, i) => `d${i}`);
  assert.deepEqual(findAnomalies(days, [0, 0, 0, 0, 0, 0, 0, 4]), []);
  assert.deepEqual(findAnomalies(days, [0, 0, 0, 0, 0, 0, 0, 5]), ["d7"]);
  assert.deepEqual(findAnomalies(days, [10, 10, 10, 10, 10, 10, 10, 10]), []);
  assert.deepEqual(findAnomalies(days.slice(0, 6), [0, 0, 0, 0, 0, 50]), []);
});

test("the old figures live on their own endpoint and never reach the human numbers", async () => {
  const { get, store, app } = await setup();
  store.analytics.recordHourly([
    ...hits(`${ago(5)}T10`, "path", "/", 3),
    ...hits(`${ago(5)}T10`, "path", "/docs/a", 2),
    ...hits(`${ago(5)}T10`, "path", "/docs/b", 1),
    ...hits(`${ago(5)}T10`, "referrer", "news.ycombinator.com", 2),
    ...hits(`${ago(5)}T10`, "bot", "Googlebot", 2),
    ...hits(`${ago(4)}T10`, "probe", "wordpress", 1),
    ...classes(ago(1), { high: 2 }),
  ]);
  const legacy = await get<LegacyReport>("hours=168", "/api/cms/analytics/legacy");
  assert.equal(legacy.range.unit, "day");
  assert.deepEqual(legacy.totals, { pageviews: 6, bots: 2, probes: 1 });
  assert.equal(legacy.chart.pageviews[idx7(5)], 6);
  assert.equal(legacy.chart.probes[idx7(4)], 1);
  assert.equal(legacy.chart.buckets.length, 7);
  assert.equal(legacy.until, `${ago(1)}T10`);
  assert.deepEqual(legacy.paths[0], { key: "/", count: 3 });
  assert.equal(legacy.paths.find((p) => p.key === "/docs")?.count, 3);
  assert.equal(legacy.referrers[0]?.count, 2);

  const r = await get();
  assert.equal(r.headline.humanVisits.total, 2, "only visit counters count as visits");
  assert.equal(r.legacy.hasData, true);
  assert.deepEqual(r.pages, []);
  assert.deepEqual(r.chart.automated, new Array(7).fill(0));
  await app.close();
});

test("both reads need the CMS token", async () => {
  const { app } = await setup();
  for (const url of ["/api/cms/analytics", "/api/cms/analytics/legacy"]) {
    assert.equal((await app.inject({ method: "GET", url })).statusCode, 401, url);
  }
  await app.close();
});

test("clearing everything removes the counters the report reads", async () => {
  const { get, store, app } = await setup();
  store.analytics.recordHourly(classes(ago(0), { high: 3 }));
  catchUp(store);
  const res = await app.inject({ method: "POST", url: "/api/cms/analytics/clear", headers: auth, payload: { range: "all" } });
  assert.equal(res.statusCode, 200);
  const r = await get();
  assert.equal(r.headline.humanVisits.total, 0);
  assert.equal(r.since, null);
  assert.equal(store.analytics.getRollupState("day"), null);
  await app.close();
});

test("another zone's day range is flagged approximate", async () => {
  const { app } = await setup();
  const q = async (query: string) =>
    (await app.inject({ method: "GET", url: `/api/cms/analytics?${query}`, headers: auth })).json() as AnalyticsReport;
  assert.equal((await q("hours=168&tz=America/New_York")).range.approximateZone, true);
  assert.equal((await q(`hours=168&tz=${TZ}`)).range.approximateZone, undefined);
  await app.close();
});

test("script lists and sections follow the vocabulary and the page order", async () => {
  const { get, store, app } = await setup({ ANALYTICS_SCRIPT: "off" });
  const [first] = store.ia.getModules();
  assert.ok(first);
  store.analytics.recordHourly([
    ...classes(ago(1), { high: 1 }),
    ...hits(`${ago(1)}T10`, "click", "contact-cta", 3),
    ...hits(`${ago(1)}T10`, "project", "homelab", 2),
    ...hits(`${ago(1)}T10`, "viewport", "mobile", 4),
    ...hits(`${ago(1)}T10`, "module", first.id, 5),
  ]);
  const r = await get();
  assert.equal(r.script.enabled, false);
  assert.deepEqual(r.script.clicks, [{ key: "contact-cta", count: 3 }]);
  assert.deepEqual(r.script.projects, [{ key: "homelab", count: 2 }]);
  assert.deepEqual(r.devices.viewport, [{ key: "mobile", count: 4 }]);
  assert.equal(r.script.sections.find((s) => s.id === first.id)?.seen, 5);
  assert.equal(r.script.sections.length, store.ia.getModules().length);
  await app.close();
});

test("modulesInPageOrder lists placed modules in nav order, then the unplaced ones", () => {
  const label = { en: "x" };
  const nav = [
    { id: "home", label, modules: ["b", "a"] },
    { id: "hidden", label, modules: ["c"], hidden: true },
  ];
  const modules = ["a", "b", "c", "d"].map((id) => ({ id })) as unknown as Parameters<typeof modulesInPageOrder>[1];
  assert.deepEqual(modulesInPageOrder(nav, modules), [
    { id: "b", area: "home" },
    { id: "a", area: "home" },
    { id: "c", area: null },
    { id: "d", area: null },
  ]);
});

test("a year of daily counters for 40 paths answers correctly and fast", async () => {
  const { get, store, app } = await setup();
  const rows: HourlyHit[] = [];
  const paths = Array.from({ length: 40 }, (_, i) => `/p${i}`);
  for (let back = 0; back < 365; back++) {
    const day = ago(back);
    rows.push(...classes(day, { high: 5, likely: 5 }));
    paths.forEach((p, i) => {
      const n = 1 + (i % 3);
      rows.push(...people(day, "v_page", p, n), ...people(day, "v_entry", p, 1), ...people(day, "v_exit", p, 1));
      rows.push(...people(day, "v_flow", `${p}>${paths[(i + 1) % 40]}`, 1));
    });
    rows.push(...people(day, "v_referrer", "news.ycombinator.com", 2), ...people(day, "visitors", "all", 8));
  }
  store.analytics.recordHourly(rows);
  catchUp(store);

  const started = performance.now();
  const r = await get("hours=8760");
  const elapsed = performance.now() - started;

  assert.equal(r.chart.buckets.length, 365);
  assert.equal(r.headline.humanVisits.total, 365 * 10);
  assert.equal(r.headline.visitors.total, 365 * 8);
  assert.equal(r.pages.length, 40);
  assert.equal(r.pages.find((p) => p.path === "/p0")?.views, 365);
  assert.equal(r.pages.find((p) => p.path === "/p1")?.views, 730);
  assert.equal(r.pages.find((p) => p.path === "/p0")?.exitRate, 1);
  assert.deepEqual(r.pages.find((p) => p.path === "/p0")?.next, [{ path: "/p1", count: 365 }]);
  assert.equal(r.flows.length, 15);
  assert.equal(r.referrers[0]?.count, 730);
  assert.ok(elapsed < 2000, `took ${Math.round(elapsed)} ms`);
  await app.close();
});
