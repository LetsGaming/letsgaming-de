/**
 * Analytics read + maintenance API (authed). Serves the report the CMS dashboard
 * shows, the old request-based figures for the period before the visit model, and
 * lets the owner clear ranges. Read-only over anonymous counts: there's nothing
 * personal to expose or protect.
 *
 * Figures are read from the materialized rollups (`analytics_summary`,
 * `analytics_rollup`): hour grain for ranges up to 72 hours, Berlin-day grain
 * above, with the still-open bucket topped up from `analytics_hourly`. A day range
 * in another zone reads the hourly rows directly (retention bound). Deltas compare
 * two equal-length, non-overlapping windows and are computed here, not in the client.
 */

import {
  MAX_CUSTOM_RANGE_DAYS,
  axisBuckets,
  clearRange,
  groupPaths,
  groupReferrers,
  sanitizeTimeZone,
} from "@lg/core";
import type { ClearAnalyticsResponse, LegacyReport, ReportRange } from "@lg/core";
import { ROLLUP_TIME_ZONE, bucketDay, type Store } from "@lg/db";
import type { FastifyInstance } from "fastify";
import type { ServerEnv } from "../env.js";
import { requireAuth } from "../auth/guard.js";
import { badRequest } from "../errors.js";
import { buildReport } from "../analytics/report.js";
import { createReader } from "../analytics/reader.js";
import { rollupRange } from "../analytics/rollup.js";
import { buildWindows, type Windows } from "../analytics/window.js";

const HOUR = 3600_000;
const MAX_LEGACY_ROWS = 20;
const DEFAULT_HOURS = 720;
const MAX_HOURS = 24 * 400;
const HOURS_AS_HOURS = 72;
const LEGACY_LIST_ROWS = 1000;

/**
 * Bounds that sort outside every real bucket, for "clear everything".
 *
 * Buckets are ISO prefixes (`2026-07-17T14`, `2026-07-17`) compared as text, so
 * "before all of them" is any string that sorts below a leading digit-4 year, and
 * "after all of them" any that sorts above. Named because `"0000"` and `"9999"`
 * appearing bare in a DELETE range read like typos.
 */
const BUCKET_MIN = "0000";
const BUCKET_MAX = "9999";

function isoHour(d: Date): string {
  return d.toISOString().slice(0, 13);
}

interface RangeQuery {
  hours?: string;
  tz?: string;
  from?: string;
  to?: string;
}

interface ResolvedRange {
  windows: Windows;
  hours: number;
  timeZone: string;
}

/**
 * The range a request asks for. A custom `from`/`to` span replaces the `hours`
 * presets: whole local calendar days, both sides required together, so a lone
 * `from` or `to` is rejected as a broken request rather than guessed at.
 */
function resolveRange(query: RangeQuery): ResolvedRange {
  const dateShape = /^\d{4}-\d{2}-\d{2}$/;
  const customFrom = dateShape.test(query.from ?? "") ? query.from! : null;
  const customTo = dateShape.test(query.to ?? "") ? query.to! : null;
  if (Boolean(query.from ?? query.to) && !(customFrom && customTo)) {
    throw badRequest("A custom range needs a valid 'from' and 'to' (YYYY-MM-DD), both.");
  }
  if (customFrom && customTo && customFrom > customTo) {
    throw badRequest("'from' must not be after 'to'.");
  }
  const customSpanDays =
    customFrom && customTo
      ? Math.round((Date.parse(`${customTo}T00:00:00Z`) - Date.parse(`${customFrom}T00:00:00Z`)) / HOUR / 24) + 1
      : null;
  if (customSpanDays !== null && customSpanDays > MAX_CUSTOM_RANGE_DAYS) {
    throw badRequest(`A custom range can't exceed ${MAX_CUSTOM_RANGE_DAYS} days.`);
  }

  const hours =
    customSpanDays !== null ? customSpanDays * 24 : Math.min(MAX_HOURS, Math.max(1, Number(query.hours) || DEFAULT_HOURS));
  const unit: "hour" | "day" = customFrom ? "day" : hours <= HOURS_AS_HOURS ? "hour" : "day";
  // Defaults to the owner's zone, not UTC: "yesterday evening" should mean their evening.
  const timeZone = sanitizeTimeZone(query.tz);
  const windows = buildWindows({
    now: new Date(),
    hours,
    unit,
    timeZone,
    custom: customFrom && customTo ? { from: customFrom, to: customTo } : null,
  });
  return { windows, hours, timeZone };
}

export function registerAnalyticsRoutes(app: FastifyInstance, store: Store, env: ServerEnv): void {
  app.get<{ Querystring: RangeQuery }>("/api/cms/analytics", { preHandler: requireAuth(env) }, async (req) => {
    const { windows, hours, timeZone } = resolveRange(req.query);
    return buildReport(store, {
      current: windows.current,
      previous: windows.previous,
      timeZone,
      hours,
      analyticsScript: env.analyticsScript,
    });
  });

  // What was counted before the visit model: requests, under the old definitions.
  app.get<{ Querystring: RangeQuery }>("/api/cms/analytics/legacy", { preHandler: requireAuth(env) }, async (req) => {
    const { windows, hours, timeZone } = resolveRange(req.query);
    const { current, previous } = windows;
    const reader = createReader(store, current.unit, timeZone);
    const byBucket = reader.summaries(current);
    const buckets = axisBuckets(current.from, current.to, current.unit);
    const series = (metric: "pageviews" | "bots" | "probes") => buckets.map((b) => byBucket.get(b)?.[metric] ?? 0);
    const chart = { buckets, pageviews: series("pageviews"), bots: series("bots"), probes: series("probes") };
    const total = (values: number[]) => values.reduce((n, v) => n + v, 0);

    const range: ReportRange = {
      from: current.from,
      to: current.to,
      unit: current.unit,
      timeZone,
      hours,
      previous: { from: previous.from, to: previous.to },
      ...(reader.approximateZone ? { approximateZone: true as const } : {}),
    };
    const report: LegacyReport = {
      range,
      until: store.analytics.visitModelSince(),
      chart,
      totals: { pageviews: total(chart.pageviews), bots: total(chart.bots), probes: total(chart.probes) },
      paths: groupPaths(reader.top("path", current, LEGACY_LIST_ROWS))
        .slice(0, MAX_LEGACY_ROWS)
        .map(({ key, count }) => ({ key, count })),
      referrers: groupReferrers(reader.top("referrer", current, LEGACY_LIST_ROWS), store.content.getReferrerRules()).slice(
        0,
        MAX_LEGACY_ROWS,
      ),
    };
    return report;
  });

  // Clear a range. Fine-grained ranges target engagement (hour-bucketed);
  // "all" also wipes the log-derived day stats.
  //
  // The window comes from CLEAR_RANGES, which the CMS's buttons are built from
  // too. It used to be a switch that re-derived each window by hand (`back(72)`
  // for "3d") beside a client list that said 72 for the same id. Two lists, one
  // meaning, and the failure mode is deleting the wrong window with no undo.
  app.post<{ Body: { range?: string } }>(
    "/api/cms/analytics/clear",
    { preHandler: requireAuth(env) },
    async (req) => {
      const range = clearRange(req.body?.range ?? "");
      if (!range) throw badRequest("Unknown range.");

      const now = new Date();
      const toB = isoHour(now);

      // `hours: null` is the un-windowed one: everything, both tables. The bucket
      // strings are lexicographic, so these bounds sort outside any real bucket.
      const fromB = range.hours === null ? null : isoHour(new Date(now.getTime() - (range.hours - 1) * HOUR));
      const removed =
        fromB === null
          ? store.analytics.clearHourly(BUCKET_MIN, BUCKET_MAX) + store.analytics.clearDaily(BUCKET_MIN, BUCKET_MAX)
          : store.analytics.clearHourly(fromB, toB);

      // The rollups are copies of what was just deleted. Drop them, then re-derive
      // the buckets that still have hourly rows (a day only partly cleared).
      if (fromB === null) {
        store.analytics.clearAllRollups();
      } else {
        store.analytics.clearRollups(fromB, toB);
        rollupRange(store, "hour", fromB, toB, { now });
        rollupRange(store, "day", bucketDay(fromB, ROLLUP_TIME_ZONE), bucketDay(toB, ROLLUP_TIME_ZONE), { now });
      }

      /**
       * Make the deletion durable.
       *
       * The rows are gone, but the access log on the proxy still holds every line
       * that produced them, and this server has no business editing it. The byte
       * offset usually stops a re-read: until the log rotates, the file shrinks,
       * the offset resets and the whole thing is read again. One rotation and the
       * deletion is undone.
       *
       * The watermark only ever moves forward. Clearing a *narrower* range after a
       * wider one must not re-open the older window: the rows there are already
       * gone, and re-ingesting them would look like traffic appearing out of a
       * range the operator deleted.
       */
      const previous = store.analytics.getClearedThrough();
      if (!previous || toB > previous) store.analytics.setClearedThrough(toB);

      const cleared: ClearAnalyticsResponse = { ok: true, removed };
      return cleared;
    },
  );
}
