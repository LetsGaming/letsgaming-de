import { computed, onMounted, onUnmounted, ref, watch, type Ref } from "vue";
import { AuthError } from "../lib/cms";
import { type Autosave, bindAutosave } from "./useAutosave";
import {
  CLEAR_RANGES,
  VIEW_RANGES,
  type AnalyticsReport,
  type ClearRangeId,
  type LegacyReport,
  type ReferrerRule,
} from "@lg/core";

/**
 * The analytics screen's data: which window is showing, the report for it, and the
 * old request-based view when the owner opens it.
 *
 * The report refreshes itself while the panel is open and the tab is in front. The
 * panel stays mounted once rendered (it is shown with v-show), so the poll follows
 * the shared `tab` ref, not mount and unmount.
 */

const ZONE_STORAGE_KEY = "lg-cms-analytics-zone";
const DEFAULT_HOURS = 720;
const ANALYTICS_POLL_MS = 30_000;

/** The clock the reader last picked in Settings, so it outlives the per-panel hash. */
function storedZone(): "local" | "utc" {
  try {
    return localStorage.getItem(ZONE_STORAGE_KEY) === "utc" ? "utc" : "local";
  } catch {
    return "local";
  }
}

/** What the hash's query string holds: the window and the clock. */
interface UrlState {
  rangeHours: number;
  customRange: { from: string; to: string } | null;
  zone: "local" | "utc";
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Invalid values fall back to the default, so a hand-typed link shows the closest sane view. */
function decodeUrlState(p: URLSearchParams): UrlState {
  const from = p.get("from");
  const to = p.get("to");
  const customRange = from && to && DAY.test(from) && DAY.test(to) ? { from, to } : null;
  const hoursRaw = Number(p.get("hours"));
  const rangeHours = !customRange && Number.isFinite(hoursRaw) && hoursRaw > 0 ? hoursRaw : DEFAULT_HOURS;
  const zoneRaw = p.get("zone");
  const zone = zoneRaw === "utc" || zoneRaw === "local" ? zoneRaw : storedZone();
  return { rangeHours, customRange, zone };
}

/** Omits anything at its default, so the common case stays a bare `#analytics`. */
function encodeUrlState(s: UrlState): URLSearchParams {
  const p = new URLSearchParams();
  if (s.customRange) {
    p.set("from", s.customRange.from);
    p.set("to", s.customRange.to);
  } else if (s.rangeHours !== DEFAULT_HOURS) {
    p.set("hours", String(s.rangeHours));
  }
  if (s.zone !== storedZone()) p.set("zone", s.zone);
  return p;
}

const sameUrlState = (a: UrlState, b: UrlState): boolean =>
  a.rangeHours === b.rangeHours &&
  a.zone === b.zone &&
  (a.customRange?.from ?? null) === (b.customRange?.from ?? null) &&
  (a.customRange?.to ?? null) === (b.customRange?.to ?? null);

interface WindowArgs {
  hours?: number;
  tz?: string;
  from?: string;
  to?: string;
}

export interface AnalyticsDeps {
  /** Which panel is open; the poll runs only while this is "analytics". */
  tab: Ref<string>;
  cms: {
    analytics: (opts: WindowArgs) => Promise<AnalyticsReport>;
    analyticsLegacy: (opts: WindowArgs) => Promise<LegacyReport>;
    clearAnalytics: (range: ClearRangeId) => Promise<unknown>;
  };
  authed: { value: boolean };
  flash: (msg: string) => void;
  guarded: (fn: () => Promise<unknown>, ok?: string) => Promise<void>;
  autosave: Autosave;
  /** The CMS hash's query string, and how to write it. */
  params: Ref<URLSearchParams>;
  setParams: (next: URLSearchParams, push?: boolean) => void;
}

export function useAnalytics({ tab, cms, authed, flash, guarded, autosave, params, setParams }: AnalyticsDeps) {
  const analytics = ref<AnalyticsReport | null>(null);

  // Decoded synchronously: the first load fires from useCmsNav's onMounted, which
  // runs before any onMounted registered here, so the refs must already hold the
  // restored window by then.
  const restored = decodeUrlState(params.value);
  const rangeHours = ref(restored.rangeHours);
  /** A from/to span replaces the presets while set; picking a preset clears it. */
  const customRange = ref<{ from: string; to: string } | null>(restored.customRange);
  /** `local` is the browser's zone, `utc` the storage zone. Day buckets follow it. */
  const zone = ref<"local" | "utc">(restored.zone);
  const browserZone =
    typeof Intl !== "undefined" ? (Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC") : "UTC";
  const activeZone = computed(() => (zone.value === "utc" ? "UTC" : browserZone));

  const loadingA = ref(false);
  const clearing = ref(false);
  /** When the numbers on screen were fetched. */
  const analyticsAt = ref(0);
  /** True while the fetch to the analytics endpoint is failing, quiet polls included. */
  const pollFailing = ref(false);

  let analyticsPoll: ReturnType<typeof setInterval> | undefined;
  /** A response is applied only if it is still the latest request when it lands. */
  let reqId = 0;

  function windowArgs(): WindowArgs {
    return {
      ...(customRange.value ? { from: customRange.value.from, to: customRange.value.to } : { hours: rangeHours.value }),
      tz: activeZone.value,
    };
  }

  const currentUrlState = (): UrlState => ({
    rangeHours: rangeHours.value,
    customRange: customRange.value,
    zone: zone.value,
  });

  /** Range and clock changes replace the history entry: they are knob twiddles, not places. */
  const syncUrl = () => setParams(encodeUrlState(currentUrlState()), false);

  /**
   * A read, so deliberately not via `guarded()`: that bumps the preview key on
   * success, which would reload the preview iframe for a query that changed nothing.
   * `quiet` is for the poll: no spinner, no toast. It still surfaces an expired session.
   */
  async function loadAnalytics(opts: { quiet?: boolean } = {}) {
    if (!opts.quiet) loadingA.value = true;
    const id = ++reqId;
    try {
      const result = await cms.analytics(windowArgs());
      if (id !== reqId) return;
      analytics.value = result;
      pollFailing.value = false;
      // Load the stored rules into the editor unless the owner is mid-edit: a background
      // poll must not clobber half-typed rules, and a save must never start from a partial list.
      if (!autosave.hasUnsaved() && !referrerRules.value.some((r) => !r.match || !r.label)) {
        referrerRules.value = result.referrerRules.map((r) => ({ ...r }));
        confirmRules();
      }
      analyticsAt.value = Date.now();
    } catch (e) {
      if (id !== reqId) return;
      if (e instanceof AuthError) {
        authed.value = false;
        stopAnalyticsPoll();
        flash("Session expired. Sign in again.");
      } else {
        pollFailing.value = true;
        if (!opts.quiet) flash((e as Error).message || "Couldn't load analytics.");
      }
    } finally {
      if (id === reqId && !opts.quiet) loadingA.value = false;
    }
  }

  /**
   * The owner's custom referrer rules, edited next to the sources they rename.
   * Saving refetches the report: the grouping happens on the server at read time,
   * so a new rule also relabels traffic that arrived before it existed.
   */
  const referrerRules = ref<ReferrerRule[]>([]);

  /** Only complete rules are sent; a half-typed row stays local until it has both fields. */
  const confirmRules = bindAutosave(autosave, {
    path: "referrer-rules",
    label: "Edit referrer rules",
    source: () => ({
      rules: referrerRules.value
        .filter((r) => r.match.trim() && r.label.trim())
        .map((r) => ({ match: r.match.trim(), label: r.label.trim() })),
    }),
    after: () => void loadAnalytics({ quiet: true }),
  });

  function addReferrerRule() {
    referrerRules.value.push({ match: "", label: "" });
  }
  function removeReferrerRule(i: number) {
    referrerRules.value.splice(i, 1);
  }

  // The old request-based view. Fetched only while open, never polled.
  const legacy = ref<LegacyReport | null>(null);
  const legacyOpen = ref(false);
  const legacyLoading = ref(false);
  const legacyFailed = ref(false);
  let legacyReqId = 0;

  async function loadLegacy() {
    const id = ++legacyReqId;
    legacyLoading.value = true;
    legacyFailed.value = false;
    try {
      const result = await cms.analyticsLegacy(windowArgs());
      if (id !== legacyReqId) return;
      legacy.value = result;
    } catch (e) {
      if (id !== legacyReqId) return;
      if (e instanceof AuthError) authed.value = false;
      else legacyFailed.value = true;
    } finally {
      if (id === legacyReqId) legacyLoading.value = false;
    }
  }

  function setLegacyOpen(open: boolean) {
    legacyOpen.value = open;
    if (open) void loadLegacy();
  }

  function stopAnalyticsPoll() {
    if (analyticsPoll !== undefined) clearInterval(analyticsPoll);
    analyticsPoll = undefined;
  }

  /** Poll only while the panel is open and the tab is in front. */
  function syncAnalyticsPoll() {
    const wanted = tab.value === "analytics" && typeof document !== "undefined" && !document.hidden;
    if (!wanted) return stopAnalyticsPoll();
    if (analyticsPoll !== undefined) return;
    analyticsPoll = setInterval(() => void loadAnalytics({ quiet: true }), ANALYTICS_POLL_MS);
  }

  function onVisibility() {
    if (typeof document === "undefined") return;
    if (!document.hidden && tab.value === "analytics") void loadAnalytics({ quiet: true });
    syncAnalyticsPoll();
  }

  /** The manual one. Restarts the interval so an explicit refresh buys a full period. */
  function refreshAnalytics() {
    stopAnalyticsPoll();
    void loadAnalytics().then(syncAnalyticsPoll);
    if (legacyOpen.value) void loadLegacy();
  }

  function setRange(h: number) {
    rangeHours.value = h;
    customRange.value = null;
    syncUrl();
    refreshAnalytics();
  }

  /** The server is the real authority on the maximum span and rejects a wider one. */
  function setCustomRange(from: string, to: string) {
    if (!from || !to || from > to) {
      flash("Pick a start date on or before the end date.");
      return;
    }
    customRange.value = { from, to };
    syncUrl();
    refreshAnalytics();
  }

  /** Back to the presets; `rangeHours` was never touched, so the last preset returns. */
  function clearCustomRange() {
    customRange.value = null;
    syncUrl();
    refreshAnalytics();
  }

  /** Switching clocks re-groups day columns server-side, so it is a refetch. */
  function setZone(z: "local" | "utc") {
    if (z === zone.value) return;
    zone.value = z;
    try {
      localStorage.setItem(ZONE_STORAGE_KEY, z);
    } catch {
      /* storage blocked: the choice still holds for this session */
    }
    syncUrl();
    refreshAnalytics();
  }

  async function clearRange(range: ClearRangeId, label: string) {
    clearing.value = true;
    let removed = 0;
    await guarded(async () => {
      const res = (await cms.clearAnalytics(range)) as { removed?: number };
      removed = res?.removed ?? 0;
      await loadAnalytics();
    }, "");
    clearing.value = false;
    flash(removed ? `Cleared ${removed} rows (${label}).` : `Nothing to clear for ${label}.`);
  }

  /** The hash changing from outside this composable: Back and Forward, or a typed address. */
  watch(params, (p) => {
    const decoded = decodeUrlState(p);
    if (sameUrlState(decoded, currentUrlState())) return;
    rangeHours.value = decoded.rangeHours;
    customRange.value = decoded.customRange;
    zone.value = decoded.zone;
    refreshAnalytics();
  });

  watch(tab, syncAnalyticsPoll);
  onMounted(() => {
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisibility);
  });
  onUnmounted(() => {
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisibility);
    stopAnalyticsPoll();
  });

  return {
    RANGES: VIEW_RANGES,
    CLEARS: CLEAR_RANGES,
    analytics,
    rangeHours,
    customRange,
    setCustomRange,
    clearCustomRange,
    pollFailing,
    loadingA,
    clearing,
    analyticsAt,
    loadAnalytics,
    refreshAnalytics,
    setRange,
    clearRange,
    zone,
    activeZone,
    setZone,
    legacy,
    legacyOpen,
    legacyLoading,
    legacyFailed,
    loadLegacy,
    setLegacyOpen,
    referrerRules,
    addReferrerRule,
    removeReferrerRule,
  };
}
