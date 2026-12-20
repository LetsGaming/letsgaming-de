import assert from "node:assert/strict";
import { test } from "node:test";
import { humanVisits } from "@lg/core";
import { openStore } from "@lg/db";
import { refreshStoredBuckets, rollupRange } from "../../src/analytics/rollup.js";

const NOW = new Date("2026-12-10T13:10:00Z");
type S = ReturnType<typeof openStore>;

function storeWithSummaries(): S {
  const store = openStore(":memory:");
  store.analytics.recordHourly([{ bucket: "2026-12-09T20", dimension: "v_class", key: "auto" }]);
  store.analytics.recordHourly([{ bucket: "2026-12-10T11", dimension: "v_class", key: "auto" }]);
  rollupRange(store, "hour", "2026-12-09T20", "2026-12-10T13", { initial: true, now: NOW });
  rollupRange(store, "day", "2026-12-09", "2026-12-10", { initial: true, now: NOW });
  return store;
}

const humansIn = (store: S, grain: "hour" | "day", bucket: string): number => {
  const s = store.analytics.summaryByBucket(grain, bucket, bucket).get(bucket);
  return s ? humanVisits(s) : 0;
};

test("a visit written into an hour that is already summarised shows once that hour is recomputed", () => {
  const store = storeWithSummaries();
  store.analytics.recordHourly([{ bucket: "2026-12-10T11", dimension: "v_class", key: "likely" }]);
  assert.equal(humansIn(store, "hour", "2026-12-10T11"), 0, "the stored summary predates the visit");
  refreshStoredBuckets(store, ["2026-12-10T11"]);
  assert.equal(humansIn(store, "hour", "2026-12-10T11"), 1);
  store.close();
});

test("a visit that closes after midnight updates the stored day it started on", () => {
  const store = storeWithSummaries();
  store.analytics.recordHourly([{ bucket: "2026-12-09T20", dimension: "v_class", key: "likely" }]);
  assert.equal(humansIn(store, "day", "2026-12-09"), 0);
  refreshStoredBuckets(store, ["2026-12-09T20"]);
  assert.equal(humansIn(store, "day", "2026-12-09"), 1);
  assert.equal(humansIn(store, "hour", "2026-12-09T20"), 1);
  store.close();
});

test("buckets that are still read live are left alone, and an empty store is fine", () => {
  const store = storeWithSummaries();
  store.analytics.recordHourly([{ bucket: "2026-12-10T13", dimension: "v_class", key: "likely" }]);
  refreshStoredBuckets(store, ["2026-12-10T13"]);
  assert.equal(humansIn(store, "hour", "2026-12-10T13"), 1);
  store.close();

  const empty = openStore(":memory:");
  refreshStoredBuckets(empty, ["2026-12-10T11"]);
  empty.close();
});
