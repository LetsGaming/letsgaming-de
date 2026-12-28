/**
 * In-page engagement script.
 *
 * The server measures visits, pages and sources by itself. This adds only what a
 * server cannot see: that someone is actually there (the `visit` signal), how far
 * a page was scrolled, how long it stayed visible, which sections came into view
 * and which named links were clicked. Events are coarse and already bucketed, and
 * they carry no identifier; the server attaches them to the open visit in memory.
 *
 * Nothing is sent when the visitor objects (Do Not Track or the opt-out), in the
 * CMS preview frame, or when the script is switched off for the whole site. An
 * automated browser sends one signal saying so and nothing else.
 */

import {
  AUTOMATION_SIGNAL,
  type ClickAction,
  OPTOUT_COOKIE,
  OPTOUT_COOKIE_VALUE,
  PREVIEW_PARAM,
  type TrackEvent,
  type VisitTrigger,
  HIDDEN_SIGNAL,
  INPUT_SIGNAL,
  WINDOWLESS_SIGNAL,
  VISIT_DWELL_MS,
  dwellBucket,
  dwellKey,
  scrollDepthsReached,
  scrollKey,
  STORAGE_KEY,
  viewportBucket,
  visitTrigger,
} from "@lg/core";
import { apiBase } from "./api";

let enabled = false;
/** Set once at start: the site-wide switch (ANALYTICS_SCRIPT). */
let siteEnabled = true;
let queue: TrackEvent[] = [];

// In-memory state for this page load (gone when the tab closes).
let current = "";
let sessionActiveMs = 0;
let sectionActiveMs = 0;
let lastResume = 0; // 0 = currently hidden/paused
const scrollReached = new Set<string>(); // `${section}|${depth}` already sent
let ended = false;

// One `visit` event at the first real engagement signal.
let visitSent = false;
let maxScrollPct = 0;
let clicked = false;
let dwellTimer: ReturnType<typeof setTimeout> | undefined;

const MODULE_SELECTOR = "section.module-section[id], section.hero[id]";
let moduleObserver: IntersectionObserver | undefined;
const modulesSeen = new Set<string>();

const OPTOUT_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

/** The browser's explicit Do-Not-Track signal. */
export function dntActive(): boolean {
  if (typeof navigator === "undefined") return false;
  const n = navigator as Navigator & { msDoNotTrack?: string };
  const dnt =
    n.doNotTrack ?? (window as unknown as { doNotTrack?: string }).doNotTrack ?? n.msDoNotTrack;
  return dnt === "1" || dnt === "yes";
}

function hasOptoutCookie(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie.split(";").some((part) => part.trim() === `${OPTOUT_COOKIE}=${OPTOUT_COOKIE_VALUE}`);
}

/**
 * The opt-out is a cookie so the server sees it on the page request itself and
 * can leave that request out of visit measurement, also with JavaScript off. It
 * holds a fixed value and no identifier.
 */
function writeOptoutCookie(on: boolean) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  // Removal sets both lifetimes: not every cookie store treats Max-Age=0 as expired.
  const life = on ? `Max-Age=${OPTOUT_MAX_AGE_SECONDS}` : "Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT";
  document.cookie = `${OPTOUT_COOKIE}=${OPTOUT_COOKIE_VALUE}; ${life}; Path=/; SameSite=Lax${secure}`;
}

/** An opt-out made before the cookie existed was kept in localStorage. */
function legacyOptout(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY.analyticsOptout) !== null;
  } catch {
    return false;
  }
}

/** The visitor's own opt-out choice. */
export function isOptedOut(): boolean {
  return hasOptoutCookie() || legacyOptout();
}

/**
 * Preview context: the CMS embeds the site in an iframe with `?preview=1`. The
 * owner's preview traffic is never measured.
 */
export function isPreview(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.self !== window.top) return true;
  } catch {
    return true; // cross-origin framing throws, treat as framed
  }
  return new URLSearchParams(window.location.search).has(PREVIEW_PARAM);
}

/** Playwright, Puppeteer and Selenium set `navigator.webdriver`; people do not. */
export function isAutomated(): boolean {
  return typeof navigator !== "undefined" && navigator.webdriver === true;
}

const INPUT_EVENTS = ["pointerdown", "pointermove", "wheel", "keydown", "touchstart"] as const;
let inputSent = false;

/** The first event the browser marked as real. Events a script makes up are not. */
function onInput(e: Event) {
  if (inputSent || !enabled || !e.isTrusted) return;
  inputSent = true;
  for (const type of INPUT_EVENTS) window.removeEventListener(type, onInput);
  send([{ ...INPUT_SIGNAL }]);
}

/**
 * A headless browser has no screen around its window: the page fills the whole
 * screen exactly, or the window is larger than the screen it claims to be on.
 */
export function isWindowless(): boolean {
  const { width, height } = window.screen;
  if (!width || !height) return false;
  return (window.innerWidth === width && window.innerHeight === height) || window.outerHeight > height + 40;
}

/** Whether anything may be sent at all: no objection, not a preview, script on, API known. */
function mayReport(): boolean {
  return typeof window !== "undefined" && !!apiBase && siteEnabled && !dntActive() && !isOptedOut() && !isPreview();
}

/** May this page load be measured as a person's? */
export function analyticsAllowed(): boolean {
  return mayReport() && !isAutomated();
}

/** Flip the opt-out at runtime (from the settings panel) and persist it. */
export function setOptedOut(optout: boolean) {
  writeOptoutCookie(optout);
  try {
    localStorage.removeItem(STORAGE_KEY.analyticsOptout);
  } catch {
    /* private mode, ignore */
  }
  if (optout) {
    enabled = false;
    queue = [];
    // So the visit the server still holds open is dropped, not counted later.
    if (apiBase && siteEnabled) post({ objection: true });
  } else if (analyticsAllowed()) {
    // Opting back in mid-visit: register the current section so it counts.
    enabled = true;
    if (current) {
      q("tab", current);
      q("viewport", viewportBucket(window.innerWidth));
    }
    flush();
    scheduleDwell();
  }
}

function q(d: TrackEvent["d"], k: string) {
  if (!enabled) return;
  queue.push({ d, k });
}

function send(events: TrackEvent[]) {
  // Asked again at the moment of sending: another tab may have opted out since.
  if (mayReport()) post({ events });
}

function post(payload: { events: TrackEvent[] } | { objection: true }) {
  const body = JSON.stringify(payload);
  // text/plain keeps this a CORS-"simple" request (no preflight for beacons).
  const blob = new Blob([body], { type: "text/plain;charset=UTF-8" });
  // The site's own host, not the API's: the report then comes from the address
  // the page was asked for from.
  const url = "/api/pulse";
  if (navigator.sendBeacon?.(url, blob)) return;
  void fetch(url, { method: "POST", body, keepalive: true }).catch(() => {});
}

function flush() {
  if (!enabled || queue.length === 0) return;
  const events = queue;
  queue = [];
  send(events);
}

function sectionElapsed(): number {
  return sectionActiveMs + (lastResume ? Date.now() - lastResume : 0);
}

function confirmVisit(trigger: VisitTrigger) {
  if (!enabled || ended || visitSent) return;
  visitSent = true;
  clearTimeout(dwellTimer);
  q("visit", trigger);
  flush();
}

function checkVisit() {
  if (visitSent) return;
  const trigger = visitTrigger({
    scrollPct: maxScrollPct,
    modulesSeen: modulesSeen.size,
    visibleMs: sessionActiveMs + sectionElapsed(),
    clicked,
  });
  if (trigger) confirmVisit(trigger);
}

/** Arm a timer for the remaining visible time; it is dropped while the tab is hidden. */
function scheduleDwell() {
  clearTimeout(dwellTimer);
  if (!enabled || ended || visitSent || !lastResume) return;
  const remaining = Math.max(0, VISIT_DWELL_MS - (sessionActiveMs + sectionElapsed()));
  dwellTimer = setTimeout(() => {
    checkVisit();
    scheduleDwell();
  }, remaining);
}

function isVisibleEnough(e: IntersectionObserverEntry): boolean {
  if (!e.isIntersecting) return false;
  if (e.intersectionRatio >= 0.5) return true;
  const vh = e.rootBounds?.height ?? 0;
  return vh > 0 && e.intersectionRect.height >= vh * 0.5;
}

function onModules(entries: IntersectionObserverEntry[]) {
  for (const e of entries) {
    const id = (e.target as HTMLElement).id;
    if (!isVisibleEnough(e) || modulesSeen.has(id)) continue;
    modulesSeen.add(id);
    q("module", id);
  }
  checkVisit();
}

function observeModules() {
  moduleObserver?.disconnect();
  moduleObserver = undefined;
  if (typeof IntersectionObserver === "undefined") return;
  const els = document.querySelectorAll(MODULE_SELECTOR);
  if (els.length === 0) return;
  moduleObserver = new IntersectionObserver(onModules, { threshold: [0, 0.25, 0.5, 0.75, 1] });
  for (const el of els) moduleObserver.observe(el);
}

function enterSection(id: string) {
  current = id;
  sectionActiveMs = 0;
  lastResume = document.visibilityState === "visible" ? Date.now() : 0;
}

function onVisibility() {
  if (document.visibilityState === "hidden") {
    if (lastResume) {
      sectionActiveMs += Date.now() - lastResume;
      lastResume = 0;
    }
    clearTimeout(dwellTimer);
    if (enabled && !ended) queue.push({ ...HIDDEN_SIGNAL });
    flush(); // good moment to ship what we have
  } else {
    lastResume = Date.now();
    scheduleDwell();
  }
}

let scrollScheduled = false;
function onScroll() {
  if (scrollScheduled) return;
  scrollScheduled = true;
  requestAnimationFrame(() => {
    scrollScheduled = false;
    const el = document.scrollingElement ?? document.documentElement;
    const max = el.scrollHeight - el.clientHeight;
    const pct = max <= 0 ? 100 : Math.min(100, Math.round((el.scrollTop / max) * 100));
    maxScrollPct = Math.max(maxScrollPct, pct);
    for (const depth of scrollDepthsReached(pct)) {
      const key = scrollKey(current, depth);
      if (!scrollReached.has(key)) {
        scrollReached.add(key);
        q("scroll", key);
      }
    }
    checkVisit();
  });
}

/** Report the visible time on the last section, exactly once, when the page goes away. */
function end() {
  if (!enabled || ended) return;
  ended = true;
  moduleObserver?.disconnect();
  moduleObserver = undefined;
  clearTimeout(dwellTimer);
  const dwell = sectionElapsed();
  sessionActiveMs += dwell;
  // First in the batch: the server keeps only the head of an over-long one.
  queue = [{ d: "dwell", k: dwellKey(current, dwellBucket(dwell)) }, ...queue];
  flush();
}

/**
 * Start measuring this page load. Safe to call once, client-side only.
 * `scriptEnabled` is the site-wide switch; false means nothing is ever sent.
 */
export function initTracking(initialSection: string, scriptEnabled = true) {
  if (typeof window === "undefined" || !apiBase) return;
  siteEnabled = scriptEnabled;
  // An opt-out stored the old way becomes the cookie the server can see.
  if (legacyOptout() && !hasOptoutCookie()) setOptedOut(true);

  // Listeners are always attached so the settings toggle can start and stop
  // measuring live; whether anything is sent is gated on `enabled`.
  enterSection(initialSection);
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("scroll", onScroll, { passive: true });
  // pagehide is the reliable "leaving" signal (covers close, nav, bfcache).
  window.addEventListener("pagehide", end);
  for (const type of INPUT_EVENTS) window.addEventListener(type, onInput, { passive: true });

  if (mayReport() && isAutomated()) {
    send([{ ...AUTOMATION_SIGNAL }]);
    return;
  }

  enabled = analyticsAllowed();
  if (enabled) {
    q("tab", initialSection);
    q("viewport", viewportBucket(window.innerWidth));
    if (isWindowless()) queue.push({ ...WINDOWLESS_SIGNAL });
    flush();
    scheduleDwell();
  }
  observeModules();
}

/** Record a move to another section: visible time on the old one, then the new one. */
export function trackSwitch(to: string) {
  if (!enabled || to === current) return;
  const dwell = sectionElapsed();
  sessionActiveMs += dwell;
  q("dwell", dwellKey(current, dwellBucket(dwell)));
  q("tab", to);
  enterSection(to);
  flush();
  scheduleDwell();
  // The next area renders its modules after this call.
  requestAnimationFrame(observeModules);
}

/** Record a named, allow-listed interaction. */
export function trackClick(action: ClickAction) {
  q("click", action);
  if (!enabled) return;
  clicked = true;
  checkVisit();
  // clicks ship on the next flush (visibility/switch/end) to avoid a beacon per tap
}

/** Record which project (repo) card was opened. Repo names are public data. */
export function trackProject(name: string) {
  q("project", name);
}
