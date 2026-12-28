import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { cms } from "../../src/lib/cms";
import type {
  AnalyticsReport,
  ReportMetric,
  Localized,
  SiteContent,
  SiteView,
} from "@lg/core";
import { useCms } from "../../src/composables/useCms";
import { NAV_GROUPS } from "../../src/composables/useCmsNav";

/**
 * `useCms` is a composable, so it needs a component to live in (onMounted,
 * watch). This is the smallest one that will hold it.
 *
 * Every mount is tracked and unmounted afterwards, and that is not tidiness: the
 * composable attaches window/document listeners, so a component left mounted keeps
 * reacting to the *next* test's `location.hash = ""`. The first version of this
 * file leaked them and two tests passed off each other's events.
 */
const mounted: { unmount: () => void }[] = [];

/** Autosaves go out on a timer; wait past the zero-delay ones. */
async function settleSaves() {
  await flushPromises();
  await new Promise((r) => setTimeout(r, 30));
  await flushPromises();
}

function mountCms() {
  let api!: ReturnType<typeof useCms>;
  const Host = defineComponent({
    setup() {
      api = useCms();
      return () => h("div");
    },
  });
  mounted.push(mount(Host));
  return { api: () => api };
}

/**
 * Point the URL at a panel *before* anything is listening.
 *
 * Assigning `location.hash` queues a `hashchange`. Set it and mount immediately
 * and that event lands after `onMounted` has attached the listener, so the panel
 * opens via `onHashChange`, the mount-time restore is never exercised, and a test
 * for "reload lands where you were" passes with the restore deleted. It did. This
 * drains the event against a page with no listeners, so what the test measures is
 * the reload path and only that.
 */
async function withHash(value: string) {
  window.location.hash = value;
  await new Promise((r) => setTimeout(r, 0));
}

/** boot() calls cms.me(); reject it so every test lands on the gate, no network. */
beforeEach(async () => {
  vi.spyOn(cms, "me").mockRejectedValue(new Error("unauthenticated"));
  await withHash("");
});
afterEach(() => {
  for (const w of mounted.splice(0)) w.unmount();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("which panel is open", () => {
  it("opens the dashboard when the URL says nothing", async () => {
    const { api } = mountCms();
    await flushPromises();
    expect(api().tab.value).toBe("dashboard");
  });

  it("restores the panel named by the URL on load, the reload complaint", async () => {
    await withHash("#posts");
    const { api } = mountCms();
    await flushPromises();
    expect(api().tab.value).toBe("posts");
  });

  it("sends a bookmark to a removed module page to the editor, or to Settings", async () => {
    for (const [hash, view] of [
      ["#hobbies", "editor"],
      ["#music", "editor"],
      ["#gallery", "editor"],
      ["#site", "settings"],
      ["#presence", "settings"],
    ] as const) {
      await withHash(hash);
      const { api } = mountCms();
      await flushPromises();
      expect(api().tab.value, hash).toBe(view);
    }
  });

  it("offers exactly seven sidebar entries", () => {
    expect(NAV_GROUPS.flatMap((g) => g.items.map((i) => i.id))).toEqual([
      "dashboard",
      "editor",
      "posts",
      "library",
      "guestbook",
      "analytics",
      "settings",
    ]);
  });

  it("falls back rather than rendering nothing for a stale or hostile hash", async () => {
    await withHash("#does-not-exist");
    const { api } = mountCms();
    await flushPromises();
    expect(api().tab.value).toBe("dashboard");
  });

  it("writes the panel to the URL, so a reload comes back to it", async () => {
    const { api } = mountCms();
    await flushPromises();
    api().pick("posts");
    expect(window.location.hash).toBe("#posts");
  });

  it("follows back/forward", async () => {
    const { api } = mountCms();
    await flushPromises();
    api().pick("posts");
    expect(api().tab.value).toBe("posts");

    // What the browser does on Back: change the hash, fire the event.
    window.location.hash = "#library";
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    await flushPromises();
    expect(api().tab.value).toBe("library");
  });
});


// ── fixtures ─────────────────────────────────────────────────────────────────
//
// These used to be `{}`. That typechecked because `cms.*` returned `any`, which
// meant every test here proved the composable works against a server returning
// literally anything, including nothing. Now the client declares the shapes from
// @lg/core, so a mock has to be a response the server could actually send. That's
// the point of the exercise: the fixtures were the third place the API shape was
// being asserted without being checked.

const metric = (over: Partial<ReportMetric> = {}): ReportMetric => ({
  total: 0,
  previous: null,
  deltaPct: null,
  series: [],
  ...over,
});

const emptyAnalytics = (): AnalyticsReport => ({
  range: { from: "2026-07-17", to: "2026-07-17", hours: 24, unit: "day", timeZone: "UTC", previous: null },
  since: null,
  definitionSince: null,
  measured: false,
  partial: false,
  headline: { humanVisits: metric(), visitors: metric(), pagesPerVisit: metric(), engagedShare: metric() },
  chart: { buckets: [], high: [], likely: [], unknown: [], automated: [], anomalies: [] },
  traffic: { visits: { high: 0, likely: 0, unknown: 0, likely_auto: 0, auto: 0 }, requests: [] },
  automated: { families: [], reasons: [] },
  evidence: [],
  sources: { total: 0, rows: [] },
  referrers: [],
  referrerRules: [],
  pages: [],
  flows: [],
  goals: [],
  devices: { device: [], browser: [], os: [], viewport: [] },
  visitLength: [],
  visitPages: [],
  when: null,
  script: { enabled: true, clicks: [], projects: [], sections: [] },
  insights: [],
  legacy: { hasData: false },
});

const L = (en: string): Localized => ({ en });

/** A SiteView the canvas could actually render. `{}` used to satisfy this. */
const emptySiteView = (): SiteView => ({
  locale: "en",
  meta: { name: "Domenic", handle: "@LetsGaming", location: "DE", role: "dev" },
  nav: [],
  modules: {},
});

const emptyContent = (): SiteContent => ({
  // Authored meta: location/role are Localized. The *view's* meta is the resolved
  // one, with plain strings, two shapes an `any` mock happily conflated.
  meta: { name: "Domenic", handle: "@LetsGaming", location: L("DE"), role: L("dev") },
  headline: { before: L("a"), highlight: L("b"), after: L("c") },
  lede: L("lede"),
  status: { verb: L("building"), now: L("things") },
  bio: [],
  projects: [],
  hobbies: [],
  links: [],
  now: [],
});

describe("analytics refresh", () => {
  it("polls while the panel is open, and stops when you leave it", async () => {
    vi.useFakeTimers();
    const load = vi.spyOn(cms, "analytics").mockResolvedValue(emptyAnalytics());
    const { api } = mountCms();

    api().pick("analytics");
    await flushPromises();
    const afterOpen = load.mock.calls.length;
    expect(afterOpen).toBeGreaterThan(0); // opening it loads once

    await vi.advanceTimersByTimeAsync(31_000);
    expect(load.mock.calls.length).toBeGreaterThan(afterOpen); // and again on its own

    api().pick("dashboard");
    const afterLeave = load.mock.calls.length;
    await vi.advanceTimersByTimeAsync(90_000);
    expect(load.mock.calls.length).toBe(afterLeave); // a closed panel asks for nothing
  });

  it("does not poll a backgrounded tab", async () => {
    vi.useFakeTimers();
    const load = vi.spyOn(cms, "analytics").mockResolvedValue(emptyAnalytics());
    const { api } = mountCms();
    api().pick("analytics");
    await flushPromises();

    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    const hiddenAt = load.mock.calls.length;

    await vi.advanceTimersByTimeAsync(90_000);
    expect(load.mock.calls.length).toBe(hiddenAt);
  });

  it("stops polling instead of hammering a 401 forever", async () => {
    vi.useFakeTimers();
    const { AuthError } = await import("../../src/lib/cms");
    const load = vi.spyOn(cms, "analytics").mockRejectedValue(new AuthError());
    const { api } = mountCms();

    api().pick("analytics");
    await flushPromises();
    const afterFail = load.mock.calls.length;

    await vi.advanceTimersByTimeAsync(120_000);
    expect(load.mock.calls.length).toBe(afterFail);
  });

  it("a read never invalidates the preview, that's a save's job", async () => {
    vi.spyOn(cms, "analytics").mockResolvedValue(emptyAnalytics());
    const { api } = mountCms();
    await flushPromises();
    const before = api().previewKey.value;

    api().pick("analytics");
    await flushPromises();
    api().refreshAnalytics();
    await flushPromises();
    await flushPromises();

    // Polling through guarded() would have reloaded the preview iframe every 30s.
    expect(api().previewKey.value).toBe(before);
  });
});

describe("analytics window", () => {
  it("remembers the clock picked in Settings across panels", async () => {
    localStorage.removeItem("lg-cms-analytics-zone");
    vi.spyOn(cms, "analytics").mockResolvedValue(emptyAnalytics());
    const { api } = mountCms();
    api().pick("analytics");
    await flushPromises();

    api().setZone("utc");
    await flushPromises();
    expect(localStorage.getItem("lg-cms-analytics-zone")).toBe("utc");
    localStorage.removeItem("lg-cms-analytics-zone");
  });

  it("asks for 30 days by default and never sends the retired filters", async () => {
    const load = vi.spyOn(cms, "analytics").mockResolvedValue(emptyAnalytics());
    const { api } = mountCms();
    api().pick("analytics");
    await flushPromises();

    const first = load.mock.calls[0]?.[0];
    expect(first).toMatchObject({ hours: 720 });
    expect(first).not.toHaveProperty("dim");
    expect(first).not.toHaveProperty("at");
  });

  it("a custom span replaces the hours and a preset brings them back", async () => {
    const load = vi.spyOn(cms, "analytics").mockResolvedValue(emptyAnalytics());
    const { api } = mountCms();
    api().pick("analytics");
    await flushPromises();

    api().setCustomRange("2026-07-01", "2026-07-10");
    await flushPromises();
    expect(load.mock.calls.at(-1)?.[0]).toMatchObject({ from: "2026-07-01", to: "2026-07-10" });
    expect(load.mock.calls.at(-1)?.[0]).not.toHaveProperty("hours");

    api().setRange(168);
    await flushPromises();
    expect(load.mock.calls.at(-1)?.[0]).toMatchObject({ hours: 168 });
    expect(api().customRange.value).toBeNull();
  });

  it("a stale response never overwrites a newer one", async () => {
    const load = vi.spyOn(cms, "analytics");
    let resolveFirst!: (v: AnalyticsReport) => void;
    load.mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)));
    const { api } = mountCms();
    api().pick("analytics");

    const second = { ...emptyAnalytics(), range: { ...emptyAnalytics().range, hours: 999 } };
    load.mockResolvedValueOnce(second);
    api().refreshAnalytics();
    await flushPromises();
    expect(api().analytics.value?.range.hours).toBe(999);

    resolveFirst(emptyAnalytics());
    await flushPromises();
    expect(api().analytics.value?.range.hours).toBe(999);
  });

  it("fetches the old view only once it is opened", async () => {
    vi.spyOn(cms, "analytics").mockResolvedValue(emptyAnalytics());
    const legacy = vi.spyOn(cms, "analyticsLegacy").mockResolvedValue({} as never);
    const { api } = mountCms();
    api().pick("analytics");
    await flushPromises();
    expect(legacy).not.toHaveBeenCalled();

    api().setLegacyOpen(true);
    await flushPromises();
    expect(legacy).toHaveBeenCalledTimes(1);
  });
});

describe("referrer rules", () => {
  const rule = { match: "steamcommunity.com", label: "Steam" };

  it("loads the stored rules from the report", async () => {
    vi.spyOn(cms, "analytics").mockResolvedValue({ ...emptyAnalytics(), referrerRules: [rule] });
    const { api } = mountCms();
    api().pick("analytics");
    await flushPromises();
    expect(api().referrerRules.value).toEqual([rule]);
  });

  it("saves the whole list, so a new rule never replaces the existing ones", async () => {
    const load = vi.spyOn(cms, "analytics").mockResolvedValue({ ...emptyAnalytics(), referrerRules: [rule] });
    const put = vi.spyOn(cms, "put").mockResolvedValue({} as never);
    const { api } = mountCms();
    api().pick("analytics");
    await flushPromises();
    expect(put).not.toHaveBeenCalled();
    const loads = load.mock.calls.length;

    api().addReferrerRule();
    const added = api().referrerRules.value[1]!;
    added.match = " chatgpt.com ";
    added.label = "ChatGPT";
    await settleSaves();
    await new Promise((r) => setTimeout(r, 1500));
    await flushPromises();

    const call = put.mock.calls.find((c) => c[0] === "referrer-rules");
    expect(call?.[1]).toEqual({ rules: [rule, { match: "chatgpt.com", label: "ChatGPT" }] });
    expect(load.mock.calls.length).toBeGreaterThan(loads);
  });

  it("keeps a half-typed rule local until it has both fields", async () => {
    vi.spyOn(cms, "analytics").mockResolvedValue({ ...emptyAnalytics(), referrerRules: [rule] });
    const put = vi.spyOn(cms, "put").mockResolvedValue({} as never);
    const { api } = mountCms();
    api().pick("analytics");
    await flushPromises();

    api().addReferrerRule();
    api().referrerRules.value[1]!.match = "example.org";
    await new Promise((r) => setTimeout(r, 1500));
    await flushPromises();
    expect(put).not.toHaveBeenCalled();
  });

  it("removing a rule saves the list without it", async () => {
    vi.spyOn(cms, "analytics").mockResolvedValue({ ...emptyAnalytics(), referrerRules: [rule] });
    const put = vi.spyOn(cms, "put").mockResolvedValue({} as never);
    const { api } = mountCms();
    api().pick("analytics");
    await flushPromises();

    api().removeReferrerRule(0);
    await new Promise((r) => setTimeout(r, 1500));
    await flushPromises();
    expect(put.mock.calls.find((c) => c[0] === "referrer-rules")?.[1]).toEqual({ rules: [] });
  });
});

describe("analytics window in the URL", () => {
  it("a deep link restores the range on the very first load", async () => {
    await withHash("#analytics?hours=168");
    const load = vi.spyOn(cms, "analytics").mockResolvedValue(emptyAnalytics());
    const { api } = mountCms();
    await flushPromises();

    expect(api().rangeHours.value).toBe(168);
    expect(load.mock.calls[0]?.[0]).toMatchObject({ hours: 168 });
  });

  it("choosing a range writes it into the hash, and the default stays bare", async () => {
    vi.spyOn(cms, "analytics").mockResolvedValue(emptyAnalytics());
    const { api } = mountCms();
    api().pick("analytics");
    await flushPromises();

    api().setRange(168);
    await flushPromises();
    expect(window.location.hash).toContain("hours=168");
    api().setRange(720);
    await flushPromises();
    expect(window.location.hash).not.toContain("hours=");
  });

  it("a malformed custom span in the hash is ignored", async () => {
    await withHash("#analytics?from=yesterday&to=today");
    vi.spyOn(cms, "analytics").mockResolvedValue(emptyAnalytics());
    const { api } = mountCms();
    await flushPromises();
    expect(api().customRange.value).toBeNull();
  });
});

/**
 * Seed the layout + gallery state the way boot() would, so the reorder tests
 * exercise the real handlers rather than a fixture of their own.
 */
function seedContent() {
  vi.spyOn(cms, "me").mockResolvedValue({ login: "LetsGaming" });
  vi.spyOn(cms, "content").mockResolvedValue({
    content: {
      ...emptyContent(),
      gallery: [
        { id: "img1", module: "gallery", asset: "asset:a", caption: L("a") },
        { id: "img2", module: "gallery", asset: "asset:b", caption: L("b") },
        { id: "img3", module: "gallery", asset: "asset:c", caption: L("c") },
        { id: "img4", module: "gallery", asset: "asset:d", caption: L("d") },
      ],
    },
    modules: [
      { id: "hero", kind: "hero" },
      { id: "projects", kind: "projects" },
      { id: "activity", kind: "activity" },
      { id: "gallery", kind: "gallery" },
      { id: "guestbook", kind: "guestbook" },
    ],
    nav: [
      { id: "home", label: { en: "Home" }, modules: ["hero", "projects"] },
      { id: "code", label: { en: "Code" }, modules: ["activity"] },
    ],
  });
}

const areaIds = (api: ReturnType<typeof useCms>, id: string) =>
  api.layoutAreas.value.find((a) => a.id === id)?.modules;

describe("layout: one move, three ways to ask for it", () => {
  beforeEach(seedContent);

  it("seeds areas and puts unplaced modules in Hidden", async () => {
    const { api } = mountCms();
    await flushPromises();
    expect(areaIds(api(), "home")).toEqual(["hero", "projects"]);
    expect(areaIds(api(), "code")).toEqual(["activity"]);
    expect(api().hiddenModules.value).toEqual(["gallery", "guestbook"]);
  });

  it("drags a module across areas, landing where it was dropped", async () => {
    const { api } = mountCms();
    await flushPromises();
    // "activity" from code[0] into home at index 1, between hero and projects.
    api().dropModule({ from: "code", to: "home", oldIndex: 0, newIndex: 1 });
    expect(areaIds(api(), "home")).toEqual(["hero", "activity", "projects"]);
    expect(areaIds(api(), "code")).toEqual([]);
  });

  it("drags within an area, over a distance ↑/↓ can't express", async () => {
    const { api } = mountCms();
    await flushPromises();
    api().dropModule({ from: "hidden", to: "home", oldIndex: 0, newIndex: 0 });
    expect(areaIds(api(), "home")).toEqual(["gallery", "hero", "projects"]);

    // last → first, in one go. A swap would have moved it one step.
    api().dropModule({ from: "home", to: "home", oldIndex: 2, newIndex: 0 });
    expect(areaIds(api(), "home")).toEqual(["projects", "gallery", "hero"]);
  });

  it("drags into Hidden, that's what taking it off the site is", async () => {
    const { api } = mountCms();
    await flushPromises();
    api().dropModule({ from: "home", to: "hidden", oldIndex: 0, newIndex: 0 });
    expect(areaIds(api(), "home")).toEqual(["projects"]);
    expect(api().hiddenModules.value).toEqual(["hero", "gallery", "guestbook"]);
  });

  it("↑/↓ still does exactly what it did, same list, one step", async () => {
    const { api } = mountCms();
    await flushPromises();
    api().moveModule(0, 1, -1);
    expect(areaIds(api(), "home")).toEqual(["projects", "hero"]);
    api().moveModule(0, 0, 1);
    expect(areaIds(api(), "home")).toEqual(["hero", "projects"]);
  });

  it("↑/↓ refuses to run off either end", async () => {
    const { api } = mountCms();
    await flushPromises();
    api().moveModule(0, 0, -1);
    api().moveModule(0, 1, 1);
    expect(areaIds(api(), "home")).toEqual(["hero", "projects"]);
  });

  it("the dropdown still appends, because a <select> names an area not a slot", async () => {
    const { api } = mountCms();
    await flushPromises();
    api().setModuleArea("activity", "home");
    expect(areaIds(api(), "home")).toEqual(["hero", "projects", "activity"]);
    expect(areaIds(api(), "code")).toEqual([]);
  });
});

describe("gallery reorder", () => {
  beforeEach(seedContent);

  it("sends the whole order in one request, not a PUT per image", async () => {
    const put = vi.spyOn(cms, "put").mockResolvedValue({ ok: true });
    const { api } = mountCms();
    await flushPromises();

    api().dropGallery({ from: "gallery", to: "gallery", oldIndex: 3, newIndex: 0 });
    await settleSaves();

    expect(put).toHaveBeenCalledTimes(1);
    expect(put).toHaveBeenCalledWith(
      "gallery-order",
      { module: "gallery", ids: ["img4", "img1", "img2", "img3"] },
      expect.anything(),
    );
  });

  it("renumbers sort to the position, so it can't drift from the list", async () => {
    vi.spyOn(cms, "put").mockResolvedValue({ ok: true });
    const { api } = mountCms();
    await flushPromises();

    api().dropGallery({ from: "gallery", to: "gallery", oldIndex: 0, newIndex: 2 });
    await flushPromises();

    expect(api().activeGalleryItems.value.map((g) => g.id)).toEqual([
      "img2", "img3", "img1", "img4",
    ]);
    expect(api().activeGalleryItems.value.map((g) => g.sort)).toEqual([0, 1, 2, 3]);
  });

  it("↑/↓ goes through the same path", async () => {
    const put = vi.spyOn(cms, "put").mockResolvedValue({ ok: true });
    const { api } = mountCms();
    await flushPromises();

    api().moveGallery(0, 1);
    await settleSaves();
    expect(put).toHaveBeenCalledWith(
      "gallery-order",
      { module: "gallery", ids: ["img2", "img1", "img3", "img4"] },
      expect.anything(),
    );
  });
});

describe("editor canvas", () => {
  beforeEach(seedContent);

  it("resolves the pending order server-side without saving it", async () => {
    const preview = vi.spyOn(cms, "preview").mockResolvedValue(emptySiteView());
    const put = vi.spyOn(cms, "put").mockResolvedValue({ ok: true });
    const { api } = mountCms();
    await flushPromises();

    api().dropModule({ from: "code", to: "home", oldIndex: 0, newIndex: 0 });
    await api().refreshCanvas();

    // The order it sends is the pending one, what you dragged, not what's saved.
    expect(preview).toHaveBeenCalledWith(
      [
        { area: "home", modules: ["activity", "hero", "projects"] },
        { area: "code", modules: [] },
      ],
      "en",
    );
    // And nothing was written. The canvas is a mirror; Save layout is the gate.
    expect(put).not.toHaveBeenCalled();
  });

  it("a canvas drag goes through the same primitive as everything else", async () => {
    vi.spyOn(cms, "preview").mockResolvedValue(emptySiteView());
    const { api } = mountCms();
    await flushPromises();

    api().canvasMove("home", 0, 1);
    expect(areaIds(api(), "home")).toEqual(["projects", "hero"]);
  });

  it("clicking a module selects it and names the panel that edits it", async () => {
    // It used to `pick(panel)`, switch the CMS's tab behind the full-screen
    // editor, so the only thing clicking a module did was leave the editor. Now it
    // records the selection and the rail renders that panel beside the page.
    const { api } = mountCms();
    await flushPromises();

    api().canvasSelect("hero");
    expect(api().canvasSelected.value).toBe("hero");
    expect(api().selectedPanel.value).toBe("home");
    // and it did NOT navigate
    expect(api().tab.value).not.toBe("home");
  });

  it("clicking the same module again deselects it", async () => {
    const { api } = mountCms();
    await flushPromises();

    api().canvasSelect("hero");
    api().canvasSelect("hero");
    expect(api().canvasSelected.value).toBeUndefined();
    expect(api().selectedPanel.value).toBeNull();
  });

  it("a synced module selects, but has no panel to offer", async () => {
    // `projects` renders GitHub data. There's nothing to type at it, so the rail
    // says so rather than opening an empty form.
    const { api } = mountCms();
    await flushPromises();

    api().canvasSelect("projects");
    expect(api().canvasSelected.value).toBe("projects");
    expect(api().selectedPanel.value).toBeNull();
  });
});

describe("the canvas is a component now", () => {
  beforeEach(seedContent);

  /**
   * What used to be here: a `structuredClone` regression for `DataCloneError`, and
   * a `canvas:ready` handshake test. Both were tests *of the boundary*, not of the
   * editor, postMessage can't clone a Vue proxy, and a parent can't know when a
   * `client:only` island inside an iframe has mounted. Neither failure exists once
   * the canvas is a component holding a prop, so the tests go with the boundary
   * rather than outliving it as decoration.
   */
  it("hands the canvas the pending view, and nothing serializes", async () => {
    vi.spyOn(cms, "preview").mockResolvedValue(emptySiteView());
    const { api } = mountCms();
    await flushPromises();

    await api().refreshCanvas();
    // A prop. Not a message, not a clone, the same object the fetch returned.
    expect(api().canvasSite.value).not.toBeNull();
    expect(api().canvasSite.value?.locale).toBe("en");
  });

  it("opens and closes as a mode", async () => {
    vi.spyOn(cms, "preview").mockResolvedValue(emptySiteView());
    const { api } = mountCms();
    await flushPromises();

    expect(api().editorOpen.value).toBe(false);
    api().editorOpen.value = true;
    expect(api().editorOpen.value).toBe(true);
  });
});
