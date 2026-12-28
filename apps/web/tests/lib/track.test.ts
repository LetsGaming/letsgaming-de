import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RETIRED_ENGAGEMENT_DIMENSIONS, type TrackEvent } from "@lg/core";

vi.mock("../../src/lib/api", () => ({
  apiBase: "http://api.test",
  apiUrl: (p: string) => `http://api.test${p}`,
}));

type Entry = {
  target: Element;
  isIntersecting: boolean;
  intersectionRatio: number;
  intersectionRect: { height: number };
  rootBounds: null;
};

let sent: TrackEvent[][] = [];
let notices = 0;
let pending: Promise<void>[] = [];
let observerCb: ((entries: Entry[]) => void) | undefined;
let visibility = "visible";
let observed: string[] = [];

class FakeObserver {
  constructor(cb: (entries: Entry[]) => void) {
    observerCb = cb;
  }
  observe(el: Element) {
    observed.push(el.id);
  }
  disconnect() {}
}

async function load() {
  vi.resetModules();
  return import("../../src/lib/track");
}

const batches = async () => {
  await Promise.all(pending);
  return sent;
};
const dims = async () => (await batches()).flat().map((e) => e.d);

function show(id: string, ratio = 0.8) {
  const el = document.getElementById(id);
  if (!el) throw new Error(`no #${id}`);
  observerCb?.([
    {
      target: el,
      isIntersecting: ratio > 0,
      intersectionRatio: ratio,
      intersectionRect: { height: 0 },
      rootBounds: null,
    },
  ]);
}

function setVisibility(v: string) {
  visibility = v;
  document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(window, "screen", { configurable: true, value: { width: 1920, height: 1080 } });
  sent = [];
  notices = 0;
  pending = [];
  observerCb = undefined;
  observed = [];
  visibility = "visible";
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
  Object.defineProperty(navigator, "sendBeacon", {
    configurable: true,
    value: (_url: string, blob: Blob) => {
      pending.push(
        blob.text().then((t) => {
          const body = JSON.parse(t) as { events?: TrackEvent[]; objection?: boolean };
          if (body.objection) notices++;
          else sent.push(body.events ?? []);
        }),
      );
      return true;
    },
  });
  Object.defineProperty(navigator, "webdriver", { configurable: true, get: () => false });
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  document.body.innerHTML = `
    <section class="module-section" id="hero"></section>
    <section class="module-section" id="now"></section>`;
});

afterEach(() => {
  window.dispatchEvent(new Event("pagehide"));
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("module observation", () => {
  it("observes the hero, which is a plain section.hero and not a module-section", async () => {
    document.body.innerHTML = `
      <section class="hero" id="hero"></section>
      <section class="module-section" id="featured"></section>
      <section class="elsewhere" id="stray"></section>`;
    const { initTracking } = await load();
    initTracking("home");
    expect(observed.sort()).toEqual(["featured", "hero"]);
    show("hero");
    expect((await batches()).flat()).toContainEqual({ d: "module", k: "hero" });
  });

  it("reports a section once, however often it comes into view", async () => {
    const { initTracking } = await load();
    initTracking("home");
    show("hero");
    show("hero", 0);
    show("hero");
    const seen = (await batches()).flat().filter((e) => e.d === "module");
    expect(seen).toEqual([{ d: "module", k: "hero" }]);
  });
});

describe("opting out", () => {
  const clearCookie = () => void (document.cookie = "lg_optout=1; Max-Age=0; Path=/");
  afterEach(clearCookie);

  it("tells the server to drop the visit and sends nothing afterwards", async () => {
    const { initTracking, setOptedOut, trackSwitch } = await load();
    initTracking("home");
    await batches();
    sent = [];
    setOptedOut(true);
    trackSwitch("code");
    window.dispatchEvent(new Event("pagehide"));
    expect(await batches()).toEqual([]);
    expect(notices).toBe(1);
  });

  it("also silences a tab that was already open when another one opted out", async () => {
    const { initTracking, trackSwitch } = await load();
    initTracking("home");
    await batches();
    sent = [];
    document.cookie = "lg_optout=1; Path=/"; // what the other tab's toggle does
    trackSwitch("code");
    show("hero");
    window.dispatchEvent(new Event("pagehide"));
    expect(await batches()).toEqual([]);
  });
});

describe("visit confirmation", () => {
  it("a bare load sends tab and viewport but no visit", async () => {
    const { initTracking } = await load();
    initTracking("home");
    vi.advanceTimersByTime(4_000);
    const d = await dims();
    expect(d).toEqual(expect.arrayContaining(["tab", "viewport"]));
    expect(d).not.toContain("visit");
  });

  it("sends visit once, at the first trigger", async () => {
    const { initTracking, trackClick } = await load();
    initTracking("home");
    trackClick("nav");
    trackClick("nav");
    show("hero");
    vi.advanceTimersByTime(10_000);
    const visits = (await batches()).flat().filter((e) => e.d === "visit");
    expect(visits).toEqual([{ d: "visit", k: "click" }]);
  });

  it("confirms on the first module seen", async () => {
    const { initTracking } = await load();
    initTracking("home");
    show("hero");
    const events = (await batches()).flat();
    expect(events).toContainEqual({ d: "visit", k: "section" });
    expect(events).toContainEqual({ d: "module", k: "hero" });
  });

  it("counts dwell only while the tab is visible", async () => {
    const { initTracking } = await load();
    initTracking("home");
    vi.advanceTimersByTime(3_000);
    setVisibility("hidden");
    vi.advanceTimersByTime(60_000);
    setVisibility("visible");
    vi.advanceTimersByTime(1_900);
    expect(await dims()).not.toContain("visit");
    vi.advanceTimersByTime(300);
    expect((await batches()).flat()).toContainEqual({ d: "visit", k: "dwell" });
  });
});

describe("evidence about the browser", () => {
  const keys = async () => (await batches()).flat().map((e) => `${e.d}:${e.k}`);

  it("says so when the window has no screen around it", async () => {
    Object.defineProperty(window, "screen", { configurable: true, value: { width: window.innerWidth, height: window.innerHeight } });
    const { initTracking } = await load();
    initTracking("home");
    expect(await keys()).toContain("automation:windowless");
  });

  it("does not say so for a window on a screen", async () => {
    const { initTracking } = await load();
    initTracking("home");
    expect(await keys()).not.toContain("automation:windowless");
  });

  it("takes no event a script made up for input", async () => {
    const { initTracking } = await load();
    initTracking("home");
    for (const type of ["pointerdown", "pointermove", "wheel", "keydown", "touchstart"]) window.dispatchEvent(new Event(type));
    expect(await keys()).not.toContain("input:trusted");
  });
});

describe("what is no longer sent", () => {
  it("never sends the counters the server measures itself", async () => {
    const { initTracking, trackSwitch, trackClick } = await load();
    initTracking("home");
    show("hero");
    show("now");
    trackClick("nav");
    trackSwitch("code");
    window.dispatchEvent(new Event("pagehide"));
    const sentDims = new Set(await dims());
    for (const retired of RETIRED_ENGAGEMENT_DIMENSIONS) expect(sentDims.has(retired), retired).toBe(false);
    expect([...sentDims].sort()).toEqual(["click", "dwell", "module", "tab", "viewport", "visit"]);
  });
});

describe("automation", () => {
  const setWebdriver = (v: boolean) =>
    Object.defineProperty(navigator, "webdriver", { configurable: true, get: () => v });

  afterEach(() => setWebdriver(false));

  it("an automated browser says so once and sends nothing else", async () => {
    setWebdriver(true);
    const { initTracking, analyticsAllowed, trackClick } = await load();
    expect(analyticsAllowed()).toBe(false);
    initTracking("home");
    trackClick("nav");
    show("hero");
    vi.advanceTimersByTime(10_000);
    window.dispatchEvent(new Event("pagehide"));
    expect(await batches()).toEqual([[{ d: "automation", k: "webdriver" }]]);
  });

  it("still tracks when webdriver is false", async () => {
    setWebdriver(false);
    const { initTracking } = await load();
    initTracking("home");
    expect(await dims()).toContain("tab");
  });
});

describe("objection and the site switch", () => {
  const clearCookie = () => {
    document.cookie = "lg_optout=1; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/";
  };
  beforeEach(() => {
    clearCookie();
    localStorage.clear();
  });
  afterEach(clearCookie);

  it("sends nothing when the script is switched off for the site", async () => {
    const { initTracking, trackClick } = await load();
    initTracking("home", false);
    trackClick("nav");
    vi.advanceTimersByTime(10_000);
    expect(await batches()).toEqual([]);
  });

  it("opting out sets the cookie the server reads and stops sending", async () => {
    const { initTracking, setOptedOut, isOptedOut, trackClick } = await load();
    initTracking("home");
    await batches();
    sent = [];
    pending = [];
    setOptedOut(true);
    expect(document.cookie).toContain("lg_optout=1");
    expect(isOptedOut()).toBe(true);
    trackClick("nav");
    vi.advanceTimersByTime(10_000);
    expect(await batches()).toEqual([]);
    setOptedOut(false);
    expect(document.cookie).not.toContain("lg_optout=1");
    expect(await dims()).toContain("tab");
  });

  it("an opt-out stored before the cookie existed becomes the cookie", async () => {
    localStorage.setItem("lg-analytics-optout", "1");
    const { initTracking } = await load();
    initTracking("home");
    vi.advanceTimersByTime(10_000);
    expect(await batches()).toEqual([]);
    expect(document.cookie).toContain("lg_optout=1");
    expect(localStorage.getItem("lg-analytics-optout")).toBeNull();
  });

  it("an automated browser stays silent too when the visitor objects", async () => {
    Object.defineProperty(navigator, "webdriver", { configurable: true, get: () => true });
    document.cookie = "lg_optout=1; Path=/";
    const { initTracking } = await load();
    initTracking("home");
    expect(await batches()).toEqual([]);
    Object.defineProperty(navigator, "webdriver", { configurable: true, get: () => false });
  });
});

describe("pagehide", () => {
  it("puts the closing dwell at the front of a long queue", async () => {
    const { initTracking, trackClick } = await load();
    initTracking("home");
    show("hero");
    sent = [];
    for (let i = 0; i < 100; i++) trackClick("nav");
    window.dispatchEvent(new Event("pagehide"));
    const last = (await batches()).at(-1) ?? [];
    expect(last.length).toBeGreaterThan(80);
    expect(last[0]?.d).toBe("dwell");
  });
});
