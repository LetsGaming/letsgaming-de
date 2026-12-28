import assert from "node:assert/strict";
import { test } from "node:test";
import type { HitRecord } from "@lg/core";
import type { HourlyHit } from "@lg/db";
import { createVisitAssembler, dayGrainBucket, type VisitAssemblerOptions } from "../../src/analytics/visits.js";

const CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";
const OLD_SAFARI =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Safari/605.1.15";
const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const MINUTE = 60_000;

/** 2026-12-10 12:00 Berlin (11:00 UTC): far from midnight unless a test moves the clock. */
const T0 = Date.parse("2026-12-10T11:00:00Z");

function setup(over: Partial<VisitAssemblerOptions> = {}) {
  const hits: HourlyHit[] = [];
  let clock = T0;
  const assembler = createVisitAssembler({
    record: (batch) => void hits.push(...batch),
    ownHost: "letsgaming.de",
    now: () => clock,
    ...over,
  });
  // A navigation stands for a real browser here, which renders what it asked for.
  const hit = assembler.hit;
  assembler.hit = (record) => {
    hit(record);
    if (record.fetchMode === "navigate" && !record.soft && !record.objection) assembler.rendered(record.ip, record.ua);
  };
  const count = (dimension: string, key?: string): number =>
    hits.filter((h) => h.dimension === dimension && (key === undefined || h.key === key)).length;
  const keys = (dimension: string): string[] => hits.filter((h) => h.dimension === dimension).map((h) => h.key);
  return { assembler, hits, count, keys, advance: (ms: number) => void (clock += ms), at: (ms: number) => void (clock = ms) };
}

const browser = (over: Partial<HitRecord> = {}): HitRecord => ({
  method: "GET",
  path: "/",
  status: 200,
  ua: CHROME,
  referrer: "",
  ip: "198.51.100.7",
  viaCdn: true,
  fetchMode: "navigate",
  fetchDest: "document",
  prefetch: false,
  acceptLanguage: true,
  objection: false,
  ...over,
});

const script = (over: Partial<HitRecord> = {}): HitRecord =>
  browser({ fetchMode: undefined, fetchDest: undefined, acceptLanguage: false, ...over });

test("a browser navigation that was rendered is likely human, with its pages and source", () => {
  const { assembler, count, keys, advance } = setup();
  assembler.hit(browser({ path: "/?utm_source=discord", referrer: "https://www.google.com/" }));
  advance(MINUTE);
  assembler.hit(browser({ path: "/code", referrer: "https://letsgaming.de/" }));
  assembler.flush();
  assert.equal(count("v_class", "likely"), 1);
  assert.deepEqual(keys("v_entry"), ["/"]);
  assert.deepEqual(keys("v_exit"), ["/code"]);
  assert.deepEqual(keys("v_flow"), ["/>/code"]);
  assert.deepEqual(keys("v_referrer"), ["utm:discord"], "the tag wins over the referrer header");
  assert.deepEqual(keys("v_source"), ["social"]);
  assert.deepEqual(keys("v_browser"), ["Chrome"]);
  assert.equal(count("visitors"), 1);
  assert.equal(count("req", "likely"), 2);
});

test("an objection discards the visit already open for that client, pages included", () => {
  for (const soft of [false, true]) {
    const { assembler, count, hits } = setup();
    assembler.hit(browser());
    assembler.hit(browser({ path: "/code", objection: true, ...(soft ? { soft: true } : {}) }));
    assert.equal(assembler.openCount, 0, `soft=${soft}`);
    assembler.flush();
    assert.equal(count("v_page"), 0);
    assert.equal(count("v_class"), 0);
    assert.equal(hits.filter((h) => h.key !== "objection").length, 0);
  }
});

test("forgetting a client writes nothing and leaves other visits alone", () => {
  const { assembler, hits } = setup();
  assembler.hit(browser());
  assembler.hit(browser({ ip: "198.51.100.8" }));
  assembler.forget("198.51.100.7", CHROME);
  assert.equal(assembler.openCount, 1);
  assert.equal(hits.length, 0);
});

test("interaction reported by the page makes the visit high confidence and records goals", () => {
  const { assembler, count, keys } = setup();
  assembler.hit(browser());
  assembler.api({ ip: "198.51.100.7", ua: CHROME, method: "GET", path: "/api/presence", status: 200 });
  assembler.script("198.51.100.7", CHROME, [
    { dimension: "input", key: "trusted" },
    { dimension: "click", key: "github-profile" },
  ]);
  assembler.api({ ip: "198.51.100.7", ua: CHROME, method: "POST", path: "/api/contact", status: 204 });
  assembler.api({ ip: "198.51.100.7", ua: CHROME, method: "POST", path: "/api/guestbook", status: 400 });
  assembler.flush();
  assert.equal(count("v_class", "high"), 1);
  assert.deepEqual(keys("v_goal").sort(), ["contact", "outbound"], "a rejected submit is not a goal");
});

test("a page's own side requests neither count as pages nor taint the visit", () => {
  const { assembler, count, keys } = setup();
  assembler.hit(browser({ path: "/about" }));
  assembler.hit(browser({ path: "/site.webmanifest", fetchMode: "cors", fetchDest: "manifest", referrer: "http://letsgaming.de/about" }));
  assembler.hit(browser({ path: "/md/some-post", fetchMode: "cors", fetchDest: "empty" }));
  assembler.hit(browser({ path: "/embedded", fetchMode: "nested-navigate", fetchDest: "iframe" }));
  assembler.flush();
  assert.equal(count("v_class", "likely"), 1);
  assert.deepEqual(keys("v_page"), ["/about"]);
  assert.equal(count("req", "likely"), 1);
});

test("a probe is a probe whatever the request says it is for", () => {
  const { assembler, count } = setup();
  assembler.hit(browser({ path: "/wp-login.php", status: 404, fetchMode: "cors", fetchDest: "empty" }));
  assembler.flush();
  assert.equal(count("v_class", "likely_auto"), 1);
});

test("a browser without JavaScript still counts", () => {
  const { assembler, count } = setup();
  assembler.hit(browser({ path: "/about" }));
  assembler.flush();
  assert.equal(count("v_class", "likely"), 1);
});

test("an old browser without fetch metadata is unknown, never automated", () => {
  const { assembler, count } = setup();
  assembler.hit(browser({ ua: OLD_SAFARI, fetchMode: undefined, fetchDest: undefined }));
  assembler.flush();
  assert.equal(count("v_class", "unknown"), 1);
  assert.equal(count("v_entry"), 0, "unknown visits describe nobody");
  assert.equal(count("visitors"), 0);
});

test("a modern user agent without browser headers is likely automated", () => {
  const { assembler, count, keys } = setup();
  assembler.hit(script());
  assembler.flush();
  assert.equal(count("v_class", "likely_auto"), 1);
  assert.ok(keys("v_reason").includes("hdr-no-fetch-metadata"));
  assert.ok(keys("v_reason").includes("hdr-no-accept-language"));
  assert.equal(count("v_page"), 0);
});

test("header signals are overridden when the page reports a person", () => {
  const { assembler, count } = setup();
  assembler.hit(browser({ acceptLanguage: false }));
  assembler.script("198.51.100.7", CHROME, [{ dimension: "input", key: "trusted" }]);
  assembler.flush();
  assert.equal(count("v_class", "high"), 1);
});

test("a probe taints the page view from the same client, and only that client", () => {
  const { assembler, count, keys } = setup();
  assembler.hit(browser({ ip: "203.0.113.5" }));
  assembler.hit(browser({ ip: "203.0.113.5", path: "/wp-login.php", status: 404 }));
  assembler.hit(browser({ ip: "198.51.100.7", path: "/code" }));
  assembler.flush();
  assert.equal(count("v_class", "likely_auto"), 1);
  assert.equal(count("v_class", "likely"), 1, "a person visiting during a scan stays a person");
  assert.ok(keys("v_reason").includes("probe-wordpress"));
  assert.deepEqual(keys("v_page"), ["/code"]);
});

test("a declared crawler is automated; verified only when its address matches", () => {
  for (const [verified, expected] of [
    [true, "Search engine:verified"],
    [null, "Search engine:declared"],
  ] as const) {
    const { assembler, count, keys } = setup({ verify: () => verified });
    assembler.hit(script({ ua: GOOGLEBOT }));
    assembler.flush();
    assert.equal(count("v_class", "auto"), 1);
    assert.deepEqual(keys("v_auto"), [expected]);
  }
});

test("a crawler name from a foreign address is a spoof", () => {
  const { assembler, count, keys } = setup({ verify: () => false });
  assembler.hit(browser({ ua: GOOGLEBOT }));
  assembler.flush();
  assert.equal(count("v_class", "likely_auto"), 1);
  assert.ok(keys("v_reason").includes("spoofed-crawler"));
});

test("more page requests in a minute than a person makes is automation", () => {
  const { assembler, count, keys, advance } = setup();
  for (let i = 0; i < 35; i++) {
    assembler.hit(browser({ path: `/docs/page-${i}` }));
    advance(500);
  }
  assembler.flush();
  assert.equal(count("v_class", "likely_auto"), 1);
  assert.ok(keys("v_reason").includes("rate-limit"));
});

test("a request that bypassed the CDN is automation when a CDN is expected", () => {
  const { assembler, count } = setup({ expectCdn: true });
  assembler.hit(browser({ viaCdn: false }));
  assembler.flush();
  assert.equal(count("v_class", "likely_auto"), 1);
});

test("an objection is never grouped: one anonymous count, no visit", () => {
  const { assembler, count, hits } = setup();
  assembler.hit(browser({ objection: true }));
  assembler.hit(browser({ objection: true, path: "/code" }));
  assembler.hit(script({ objection: true, ua: GOOGLEBOT }));
  assert.equal(assembler.openCount, 0);
  assembler.flush();
  assert.equal(count("req", "objection"), 2);
  assert.equal(count("req", "auto"), 1, "a declared bot is still counted as one");
  assert.ok(hits.every((h) => h.dimension === "req"));
});

test("assets, the API, previews and prefetches are not visits", () => {
  const { assembler, hits } = setup();
  assembler.hit(browser({ path: "/_nuxt/entry.js" }));
  assembler.hit(browser({ path: "/admin" }));
  assembler.hit(browser({ path: "/?preview=1" }));
  assembler.hit(browser({ prefetch: true }));
  assembler.hit(browser({ status: 301 }));
  assembler.flush();
  assert.equal(hits.length, 0);
});

test("a dead link alone is requests, not a visit", () => {
  const { assembler, count } = setup();
  assembler.hit(browser({ path: "/gone", status: 404 }));
  assembler.flush();
  assert.equal(count("v_class"), 0);
  assert.equal(count("req", "no_page"), 1);
});

test("29 minutes idle continues the visit, 31 starts a new one", () => {
  const { assembler, count, keys, advance } = setup();
  assembler.hit(browser());
  advance(29 * MINUTE);
  assembler.hit(browser({ path: "/code" }));
  advance(31 * MINUTE);
  assembler.hit(browser({ path: "/life" }));
  assembler.flush();
  assert.equal(count("v_class", "likely"), 2);
  assert.deepEqual(keys("v_entry"), ["/", "/life"]);
  assert.equal(count("visitors"), 1, "the same client on the same day is one visitor");
});

test("moves inside an open page extend the visit, once each, and never start one", () => {
  const { assembler, keys, count, advance } = setup();
  assembler.hit(browser({ path: "/code", soft: true }));
  assert.equal(assembler.openCount, 0, "a move without a page load opens nothing");
  assembler.hit(browser());
  assembler.script("198.51.100.7", CHROME, [{ dimension: "tab", key: "home" }]);
  advance(MINUTE);
  assembler.hit(browser({ path: "/code", soft: true }));
  assembler.script("198.51.100.7", CHROME, [{ dimension: "tab", key: "code" }]);
  advance(MINUTE);
  assembler.script("198.51.100.7", CHROME, [{ dimension: "tab", key: "life" }]);
  assembler.flush();
  assert.deepEqual(keys("v_page"), ["/", "/code", "/life"]);
  assert.deepEqual(keys("v_flow"), ["/>/code", "/code>/life"]);
  assert.deepEqual(keys("v_pages"), ["3"]);
  assert.equal(count("v_class"), 1);
});

test("the per-day visitor set is bounded", () => {
  const { assembler, count } = setup({ maxCountedVisitors: 2 });
  for (const ip of ["198.51.100.1", "198.51.100.2", "198.51.100.3", "198.51.100.4"]) assembler.hit(browser({ ip }));
  assembler.flush();
  assert.equal(count("v_class", "likely"), 4, "every visit is still counted");
  assert.equal(count("visitors"), 2);
  assert.equal(count("req", "visitor_cap"), 2, "what was not counted is recorded");
});

test("sweep closes only idle visits", () => {
  const { assembler, count, advance } = setup();
  assembler.hit(browser());
  advance(20 * MINUTE);
  assembler.hit(browser({ ip: "198.51.100.8" }));
  advance(15 * MINUTE);
  assembler.sweep();
  assert.equal(count("v_class"), 1);
  assert.equal(assembler.openCount, 1);
});

test("the day change closes open visits and forgets every key", () => {
  const { assembler, count, at } = setup();
  at(Date.parse("2026-12-10T22:50:00Z")); // 23:50 Berlin
  assembler.hit(browser());
  at(Date.parse("2026-12-10T23:05:00Z")); // 00:05 Berlin, next day
  assembler.hit(browser({ path: "/code" }));
  assembler.flush();
  assert.equal(count("v_class", "likely"), 2);
  assert.equal(count("visitors"), 2, "no key links the two days");
});

test("API calls and script events never open a visit", () => {
  const { assembler, hits } = setup();
  assembler.api({ ip: "10.0.0.2", ua: "node", method: "GET", path: "/api/presence", status: 200 });
  assembler.script("10.0.0.2", "node", [{ dimension: "visit", key: "scroll" }]);
  assert.equal(assembler.openCount, 0);
  assembler.flush();
  assert.equal(hits.length, 0);
});

test("counters carry no address, user agent or key", () => {
  const { assembler, hits } = setup();
  assembler.hit(browser({ ip: "198.51.100.77", referrer: "https://example.org/?ip=198.51.100.77" }));
  assembler.hit(script({ ip: "2001:db8::17", ua: "curl/8.5.0" }));
  assembler.flush();
  const text = JSON.stringify(hits);
  assert.doesNotMatch(text, /198\.51\.100\.77|2001:db8/);
  assert.doesNotMatch(text, /Mozilla|curl\//);
  assert.doesNotMatch(text, /[A-Za-z0-9+/]{40,}={0,2}/, "nothing shaped like a digest");
});

test("person-describing counters use the day bucket, class counters the hour", () => {
  const { assembler, hits } = setup();
  assembler.hit(browser());
  assembler.flush();
  const bucketOf = (d: string) => hits.find((h) => h.dimension === d)!.bucket;
  assert.equal(bucketOf("v_class"), "2026-12-10T11");
  assert.equal(bucketOf("v_entry"), dayGrainBucket(T0));
  assert.equal(dayGrainBucket(T0), "2026-12-10T11", "Berlin noon in winter is 11:00 UTC");
  assert.equal(dayGrainBucket(Date.parse("2026-07-01T22:30:00Z")), "2026-07-02T10", "00:30 Berlin belongs to the next day");
});
