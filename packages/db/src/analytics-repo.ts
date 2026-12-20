import type { AnalyticsDimension } from "@lg/core";
import { rollupRepo } from "./analytics-rollup-repo.js";
import type { DB } from "./database.js";
import { asNumber, asText, mapRows, transact, type Row } from "./row-mapper.js";

export type { AnalyticsDimension } from "@lg/core";

/** One counter increment, bucketed by UTC hour ("YYYY-MM-DDTHH"). */
export interface HourlyHit {
  bucket: string;
  dimension: AnalyticsDimension;
  key: string;
}

export interface AnalyticsRow {
  key: string;
  count: number;
}

/** A stacked series point: how many of `key` happened in `bucket`. */
export interface SeriesRow {
  bucket: string;
  key: string;
  count: number;
}

const toAnalyticsRow = (r: Row): AnalyticsRow => ({ key: asText(r.key), count: asNumber(r.count) });
const toSeriesRow = (r: Row): SeriesRow => ({
  bucket: asText(r.bucket),
  key: asText(r.key),
  count: asNumber(r.count),
});

/** Repository for anonymous aggregate analytics. Never stores anything personal. */
export function analyticsRepo(db: DB) {
  const bumpHour = db.prepare(
    `INSERT INTO analytics_hourly (bucket, dimension, key, count) VALUES (?, ?, ?, 1)
     ON CONFLICT(bucket, dimension, key) DO UPDATE SET count = count + 1`,
  );

  const rollup = rollupRepo(db);

  return {
    ...rollup,

    /** Apply a batch of hour-bucketed counter increments atomically. */
    recordHourly(hits: HourlyHit[]) {
      transact(db, () => {
        for (const h of hits) bumpHour.run(h.bucket, h.dimension, h.key);
      });
    },

    /** Exact total of a dimension over an inclusive hour-bucket range (no top-N cut-off). */
    sumHourly(dimension: AnalyticsDimension, fromB: string, toB: string): number {
      const row = db
        .prepare(
          `SELECT COALESCE(SUM(count), 0) AS total FROM analytics_hourly
           WHERE dimension = ? AND bucket BETWEEN ? AND ?`,
        )
        .get(dimension, fromB, toB) as { total: number | bigint };
      return Number(row.total);
    },

    /**
     * Top keys of a dimension over an inclusive hour-bucket range. `keys`, when
     * given, narrows to exactly those stored keys; an empty list means "no keys
     * matched" and returns nothing instead of running an empty `IN ()`.
     */
    topHourly(
      dimension: AnalyticsDimension,
      fromB: string,
      toB: string,
      limit = 20,
      keys?: readonly string[],
    ): AnalyticsRow[] {
      if (keys && keys.length === 0) return [];
      const inClause = keys?.length ? ` AND key IN (${keys.map(() => "?").join(",")})` : "";
      return mapRows(
        db.prepare(
          `SELECT key, SUM(count) AS count FROM analytics_hourly
           WHERE dimension = ? AND bucket BETWEEN ? AND ?${inClause}
           GROUP BY key ORDER BY count DESC LIMIT ?`,
        ),
        toAnalyticsRow,
        dimension,
        fromB,
        toB,
        ...(keys ?? []),
        limit,
      );
    },

    /**
     * Per-time-bucket, per-key counts of a dimension. `unit` picks hourly
     * ("YYYY-MM-DDTHH") or UTC-daily ("YYYY-MM-DD") buckets. `keys` narrows to
     * those stored keys; see `topHourly`.
     */
    seriesHourly(
      dimension: AnalyticsDimension,
      fromB: string,
      toB: string,
      unit: "hour" | "day",
      keys?: readonly string[],
    ): SeriesRow[] {
      if (keys && keys.length === 0) return [];
      const bucketExpr = unit === "day" ? "substr(bucket, 1, 10)" : "bucket";
      const inClause = keys?.length ? ` AND key IN (${keys.map(() => "?").join(",")})` : "";
      return mapRows(
        db.prepare(
          `SELECT ${bucketExpr} AS bucket, key, SUM(count) AS count FROM analytics_hourly
           WHERE dimension = ? AND bucket BETWEEN ? AND ?${inClause}
           GROUP BY ${bucketExpr}, key ORDER BY bucket ASC`,
        ),
        toSeriesRow,
        dimension,
        fromB,
        toB,
        ...(keys ?? []),
      );
    },

    /** Delete counter rows in an inclusive hour-bucket range. Returns rows removed. */
    clearHourly(fromB: string, toB: string): number {
      return Number(
        db.prepare(`DELETE FROM analytics_hourly WHERE bucket BETWEEN ? AND ?`).run(fromB, toB).changes,
      );
    },

    /**
     * Delete rows of the legacy UTC-day table in an inclusive day range. Nothing
     * writes that table any more; "clear everything" still empties what an older
     * version left in it.
     */
    clearDaily(fromD: string, toD: string): number {
      return Number(
        db.prepare(`DELETE FROM analytics_daily WHERE day BETWEEN ? AND ?`).run(fromD, toD).changes,
      );
    },
  };
}

export type AnalyticsRepo = ReturnType<typeof analyticsRepo>;
