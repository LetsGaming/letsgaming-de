/**
 * The visit counter names, in a file with no imports so both the engagement
 * vocabulary and the visit model can read it without importing each other.
 */

/**
 * Counters written per closed visit, plus `req` per request.
 *
 * Dimensions in DAY_GRAIN_DIMENSIONS describe people (pages, sources, devices), so
 * they are stored at day resolution only: an hourly cell on a quiet site would
 * describe a single visit.
 */
export const VISIT_DIMENSIONS = [
  "v_class", // every visit            → key: <VisitClass>
  "v_reason", // why it got its class   → key: <reason or rule id>
  "v_auto", // automated family        → key: <family>:<verified|declared|likely>
  "v_entry", // first page              → key: <path>
  "v_exit", // last page               → key: <path>
  "v_page", // every page of the visit → key: <path>
  "v_flow", // page to next page       → key: <from>><to>
  "v_pages", // pages per visit         → key: 1|2|3|4+
  "v_time", // visit length            → key: <DwellBucket>
  "v_source", // source category        → key: search|social|campaign|referral|direct
  "v_referrer", // referring host or tag → key: <host>|utm:<tag>|direct
  "v_device", // coarse form factor      → key: mobile|desktop
  "v_browser", // coarse family          → key: Chrome|Firefox|…
  "v_os", // coarse platform            → key: Windows|macOS|…
  "v_goal", // an outcome happened      → key: <Goal>
  "v_x", // pairs for drill-down        → key: es|<entry>|<source>, gs|<goal>|<source>, ge|<goal>|<entry>
  "visitors", // distinct visit keys/day → key: all
  "req", // every request               → key: <VisitClass>|objection|no_page|visitor_cap
] as const;
export type VisitDimension = (typeof VISIT_DIMENSIONS)[number];

export const HOUR_GRAIN_VISIT_DIMENSIONS: readonly VisitDimension[] = ["v_class", "req"];
export const DAY_GRAIN_DIMENSIONS: readonly VisitDimension[] = VISIT_DIMENSIONS.filter(
  (d) => !HOUR_GRAIN_VISIT_DIMENSIONS.includes(d),
);
