import assert from "node:assert/strict";
import { test } from "node:test";
import type { HitRecord } from "@lg/core";
import type { HourlyHit } from "@lg/db";
import { createVisitAssembler, type VisitAssemblerOptions } from "../../src/analytics/visits.js";

const CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";
const IP = "198.51.100.7";

const page = (over: Partial<HitRecord> = {}): HitRecord => ({
  method: "GET", path: "/", status: 200, ua: CHROME, referrer: "", ip: IP, viaCdn: true,
  fetchMode: "navigate", fetchDest: "document", prefetch: false, acceptLanguage: true, objection: false, ...over,
});

function run(act: (a: ReturnType<typeof createVisitAssembler>) => void, over: Partial<VisitAssemblerOptions> = {}): string {
  const hits: HourlyHit[] = [];
  const assembler = createVisitAssembler({ record: (batch) => void hits.push(...batch), ...over });
  act(assembler);
  assembler.flush();
  return hits.find((h) => h.dimension === "v_class")!.key;
}

test("a request nothing ever rendered is unconfirmed", () => {
  assert.equal(run((a) => a.hit(page())), "unknown");
});

test("the render ping and a script report each show a rendered page", () => {
  assert.equal(run((a) => (a.hit(page()), a.rendered(IP, CHROME))), "likely");
  assert.equal(run((a) => (a.hit(page()), a.script(IP, CHROME, [{ dimension: "tab", key: "home" }]))), "likely");
});

test("a section coming into view is not input; a mouse, key or touch is", () => {
  assert.equal(run((a) => (a.hit(page()), a.script(IP, CHROME, [{ dimension: "visit", key: "section" }]))), "likely");
  assert.equal(run((a) => (a.hit(page()), a.script(IP, CHROME, [{ dimension: "input", key: "trusted" }]))), "high");
});

test("a window without a screen stays unconfirmed", () => {
  assert.equal(run((a) => (a.hit(page()), a.script(IP, CHROME, [{ dimension: "automation", key: "windowless" }]))), "unknown");
});

test("a data-centre address stays unconfirmed when the page renders, and counts with input", () => {
  const datacenter = (ip: string) => ip === IP;
  assert.equal(run((a) => (a.hit(page()), a.rendered(IP, CHROME)), { datacenter }), "unknown");
  assert.equal(run((a) => (a.hit(page()), a.script(IP, CHROME, [{ dimension: "input", key: "trusted" }])), { datacenter }), "high");
});

test("a real browser that runs the script is not called automated over a missing header", () => {
  assert.equal(run((a) => (a.hit(page({ acceptLanguage: false })), a.script(IP, CHROME, [{ dimension: "tab", key: "home" }]))), "likely");
  assert.equal(run((a) => a.hit(page({ acceptLanguage: false }))), "likely_auto");
});

function counters(act: (a: ReturnType<typeof createVisitAssembler>, tick: (ms: number) => void) => void): HourlyHit[] {
  const hits: HourlyHit[] = [];
  let clock = Date.parse("2026-12-10T11:00:00Z");
  const assembler = createVisitAssembler({ record: (batch) => void hits.push(...batch), now: () => clock });
  act(assembler, (ms) => void (clock += ms));
  assembler.flush();
  return hits;
}
const times = (hits: HourlyHit[]) => hits.filter((h) => h.dimension === "v_time").map((h) => h.key);

test("a one-page visit nothing reported back from has no length, not a short one", () => {
  assert.deepEqual(times(counters((a) => (a.hit(page()), a.rendered(IP, CHROME)))), []);
});

test("a page that is put away says how long the visit lasted", () => {
  const hits = counters((a, tick) => {
    a.hit(page());
    a.script(IP, CHROME, [{ dimension: "tab", key: "home" }]);
    tick(40_000);
    a.script(IP, CHROME, [{ dimension: "input", key: "hidden" }]);
  });
  assert.deepEqual(times(hits), ["30-60s"]);
});

test("what a program's page reports is not counted, what a person's page reports is", () => {
  const counted: boolean[] = [];
  counters((a) => {
    a.hit(page());
    counted.push(a.script(IP, CHROME, [{ dimension: "automation", key: "windowless" }, { dimension: "tab", key: "home" }]));
    counted.push(a.script(IP, CHROME, [{ dimension: "input", key: "trusted" }]));
  });
  assert.deepEqual(counted, [false, true]);
});
