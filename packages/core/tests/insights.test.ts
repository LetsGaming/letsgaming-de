import assert from "node:assert/strict";
import { test } from "node:test";
import { buildInsights, type InsightInput } from "../src/insights.js";

const base: InsightInput = {
  comparable: true,
  humanVisits: 0,
  previousHumanVisits: 0,
  referrers: [],
  previousReferrers: [],
  pages: [],
  previousPages: [],
  automatedVisits: 0,
  previousAutomatedVisits: 0,
};
const ids = (i: Partial<InsightInput>) => buildInsights({ ...base, ...i }).map((x) => x.id);
const text = (i: Partial<InsightInput>) => buildInsights({ ...base, ...i })[0]?.text;

test("nothing to say for an empty window", () => {
  assert.deepEqual(buildInsights(base), []);
});

test("traffic-change: up and down with whole-number percentages", () => {
  assert.equal(
    text({ humanVisits: 56, previousHumanVisits: 40 }),
    "Human visits are up 40% compared with the previous period (56 vs 40).",
  );
  assert.equal(
    text({ humanVisits: 15, previousHumanVisits: 20 }),
    "Human visits are down 25% compared with the previous period (15 vs 20).",
  );
});

test("traffic-change: thresholds", () => {
  assert.deepEqual(ids({ humanVisits: 13, previousHumanVisits: 10 }), ["traffic-change"]);
  assert.deepEqual(ids({ humanVisits: 12, previousHumanVisits: 10 }), []);
  assert.deepEqual(ids({ humanVisits: 7, previousHumanVisits: 9 }), []);
  assert.deepEqual(ids({ humanVisits: 30, previousHumanVisits: 9 }), []);
  assert.deepEqual(ids({ humanVisits: 8, previousHumanVisits: 10 }), []);
  assert.deepEqual(ids({ humanVisits: 7, previousHumanVisits: 10 }), ["traffic-change"]);
  assert.deepEqual(ids({ humanVisits: 56, previousHumanVisits: 40, comparable: false }), []);
});

test("new-referrer: largest one, not direct, minimum of 3, absent before", () => {
  const referrers = [
    { key: "direct", count: 40 },
    { key: "a.example", count: 4 },
    { key: "b.example", count: 5 },
    { key: "c.example", count: 2 },
  ];
  assert.equal(text({ referrers }), "b.example sent 5 visits and did not appear in the previous period.");
  assert.equal(text({ referrers: [{ key: "x.example", count: 3 }] }), "x.example sent 3 visits and did not appear in the previous period.");
  assert.deepEqual(ids({ referrers: [{ key: "x.example", count: 2 }] }), []);
  assert.deepEqual(ids({ referrers: [{ key: "direct", count: 50 }] }), []);
  assert.deepEqual(ids({ referrers: [{ key: "x.example", count: 9 }], previousReferrers: [{ key: "x.example", count: 1 }] }), []);
  assert.deepEqual(ids({ referrers: [{ key: "x.example", count: 9 }], comparable: false }), []);
});

test("page-spike: doubling needs 10 views, growth from nothing needs 20", () => {
  const spike = (views: number, prev: number) =>
    ids({ pages: [{ path: "/code", views, exitRate: null }], previousPages: prev > 0 ? [{ path: "/code", views: prev }] : [] });
  assert.deepEqual(spike(10, 5), ["page-spike"]);
  assert.deepEqual(spike(10, 6), []);
  assert.deepEqual(spike(9, 2), []);
  assert.deepEqual(spike(19, 0), []);
  assert.deepEqual(spike(20, 0), ["page-spike"]);
  assert.equal(
    text({ pages: [{ path: "/code", views: 24, exitRate: null }], previousPages: [{ path: "/code", views: 8 }] }),
    "/code got 24 views, up from 8 in the previous period.",
  );
  assert.equal(
    text({ pages: [{ path: "/life", views: 20, exitRate: null }] }),
    "/life got 20 views and had none in the previous period.",
  );
  assert.deepEqual(ids({ pages: [{ path: "/code", views: 24, exitRate: null }], comparable: false }), []);
});

test("page-spike: the largest ratio wins", () => {
  const pages = [
    { path: "/a", views: 30, exitRate: null },
    { path: "/b", views: 12, exitRate: null },
  ];
  const previousPages = [
    { path: "/a", views: 15 },
    { path: "/b", views: 3 },
  ];
  assert.equal(text({ pages, previousPages }), "/b got 12 views, up from 3 in the previous period.");
});

test("exit-heavy: threshold, minimum views and the single-page case", () => {
  const two = (views: number, exitRate: number) => [
    { path: "/code", views, exitRate },
    { path: "/", views: 5, exitRate: 0.1 },
  ];
  assert.equal(text({ pages: two(10, 0.78) }), "78% of visits that reach /code end there.");
  assert.deepEqual(ids({ pages: two(10, 0.7) }), ["exit-heavy"]);
  assert.deepEqual(ids({ pages: two(10, 0.69) }), []);
  assert.deepEqual(ids({ pages: two(9, 0.9) }), []);
  assert.deepEqual(ids({ pages: [{ path: "/code", views: 40, exitRate: 0.9 }], comparable: false }), []);
  assert.deepEqual(ids({ pages: two(10, 0.9), comparable: false }), ["exit-heavy"]);
  assert.equal(
    text({ pages: [...two(10, 0.75), { path: "/life", views: 12, exitRate: 0.9 }] }),
    "90% of visits that reach /life end there.",
  );
});

test("automation-surge: at least 50 and at least twice the previous window", () => {
  assert.deepEqual(ids({ automatedVisits: 50, previousAutomatedVisits: 25 }), ["automation-surge"]);
  assert.deepEqual(ids({ automatedVisits: 50, previousAutomatedVisits: 26 }), []);
  assert.deepEqual(ids({ automatedVisits: 49, previousAutomatedVisits: 0 }), []);
  assert.deepEqual(ids({ automatedVisits: 80, previousAutomatedVisits: 0 }), ["automation-surge"]);
  assert.deepEqual(ids({ automatedVisits: 80, previousAutomatedVisits: 0, comparable: false }), []);
  assert.equal(
    text({ automatedVisits: 120, previousAutomatedVisits: 40 }),
    "Automated visits rose to 120, from 40 in the previous period.",
  );
});

test("at most three insights, in priority order", () => {
  const all: Partial<InsightInput> = {
    humanVisits: 60,
    previousHumanVisits: 30,
    referrers: [{ key: "x.example", count: 5 }],
    pages: [
      { path: "/code", views: 30, exitRate: 0.8 },
      { path: "/", views: 20, exitRate: 0.1 },
    ],
    previousPages: [{ path: "/code", views: 10 }],
    automatedVisits: 100,
    previousAutomatedVisits: 10,
  };
  assert.deepEqual(ids(all), ["traffic-change", "new-referrer", "page-spike"]);
  assert.deepEqual(ids({ ...all, humanVisits: 30 }), ["new-referrer", "page-spike", "exit-heavy"]);
  assert.deepEqual(ids({ ...all, humanVisits: 30, referrers: [] }), ["page-spike", "exit-heavy", "automation-surge"]);
});
