import assert from "node:assert/strict";
import { test } from "node:test";
import {
  SUMMARY_METRICS,
  addSummary,
  deltaPct,
  emptySummary,
  isMeasured,
  isPartiallyMeasured,
  ratio,
  summarize,
  type SummaryValues,
} from "../src/index.js";

const summary = (over: Partial<SummaryValues>): SummaryValues => ({ ...emptySummary(), ...over });

test("ratios are null, never a fake 0, when the denominator is 0", () => {
  assert.equal(ratio(3, 0), null);
  assert.equal(ratio(0, 5), 0);
});

test("delta percent needs a non-zero previous", () => {
  assert.equal(deltaPct(150, 100), 50);
  assert.equal(deltaPct(50, 100), -50);
  assert.equal(deltaPct(5, 0), null);
  assert.equal(deltaPct(5, null), null);
  assert.equal(deltaPct(null, 5), null);
});

test("summarize folds counter rows into the additive metrics", () => {
  const s = summarize([
    { dimension: "path", key: "/", count: 10 },
    { dimension: "path", key: "/x", count: 2 },
    { dimension: "bot", key: "Googlebot", count: 3 },
    { dimension: "probe", key: "WordPress probe", count: 1 },
    { dimension: "viewport", key: "desktop", count: 4 },
    { dimension: "visit", key: "scroll", count: 3 },
    { dimension: "session_dwell", key: "1-3m", count: 2 },
    { dimension: "session_dwell", key: "<5s", count: 1 },
    { dimension: "click", key: "nav", count: 5 },
    { dimension: "module", key: "hero", count: 7 },
    { dimension: "session_modules", key: "4+", count: 2 },
    { dimension: "browser", key: "Chrome", count: 99 },
  ]);
  assert.equal(s.pageviews, 12);
  assert.equal(s.bots, 3);
  assert.equal(s.probes, 1);
  assert.equal(s.loads, 4);
  assert.equal(s.confirmed, 3);
  assert.equal(s.completed, 3);
  assert.equal(s.sd_0, 1);
  assert.equal(s.sd_4, 2);
  assert.equal(s.clicks, 5);
  assert.equal(s.modules_seen, 7);
  assert.equal(s.sm_4, 2);
  assert.deepEqual(Object.keys(s).sort(), [...SUMMARY_METRICS].sort());
});

test("summaries add up bucket by bucket", () => {
  const sum = addSummary(summary({ pageviews: 2, sd_1: 1 }), summary({ pageviews: 3, sd_1: 2 }));
  assert.equal(sum.pageviews, 5);
  assert.equal(sum.sd_1, 3);
});

test("confirmation is measured only from the first visit event on", () => {
  assert.equal(isMeasured(null, "2026-10-28T12"), false, "no visit event ever: nothing measured");
  assert.equal(isMeasured("2026-10-28T09", "2026-10-28T08"), false, "window ends before the cutover");
  assert.equal(isMeasured("2026-10-28T09", "2026-10-28T09"), true);
  assert.equal(isPartiallyMeasured("2026-10-28T09", "2026-10-27T00"), true);
  assert.equal(isPartiallyMeasured("2026-10-28T09", "2026-10-28T09"), false);
  assert.equal(isPartiallyMeasured(null, "2026-10-27T00"), false);
});
