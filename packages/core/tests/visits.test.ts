import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DAY_GRAIN_DIMENSIONS,
  EVIDENCE_REASON,
  classifyVisit,
  emptySummary,
  hasObjection,
  engagedShare,
  humanVisits,
  pagesPerVisit,
  parsePairKey,
  pathKey,
  summarize,
  visitCounters,
  type ClosedVisit,
  type VisitEvidence,
} from "../src/index.js";

const evidence = (over: Partial<VisitEvidence> = {}): VisitEvidence => ({
  botReasons: [],
  navHeaders: false,
  rendered: false,
  windowless: false,
  datacenter: false,
  interacted: false,
  ...over,
});

test("a self-identified crawler is automated, verified only when its address matched", () => {
  const declared = { family: "Search engine", rule: "ua-search-engine" };
  assert.deepEqual(classifyVisit(evidence({ declared, verified: true })), {
    class: "auto",
    reasons: ["ua-search-engine", EVIDENCE_REASON.verified],
    auto: "Search engine:verified",
  });
  assert.equal(classifyVisit(evidence({ declared, verified: null })).auto, "Search engine:declared");
  assert.equal(classifyVisit(evidence({ declared })).class, "auto");
});

test("a crawler name from a foreign address is a spoof, not a crawler and not a person", () => {
  const verdict = classifyVisit(
    evidence({ declared: { family: "Search engine", rule: "ua-search-engine" }, verified: false, navHeaders: true, interacted: true }),
  );
  assert.equal(verdict.class, "likely_auto");
  assert.equal(verdict.reasons[0], EVIDENCE_REASON.spoofed);
});

test("any automation signal outranks human evidence", () => {
  const verdict = classifyVisit(evidence({ botReasons: ["probe-wordpress", "probe-wordpress"], navHeaders: true, interacted: true }));
  assert.equal(verdict.class, "likely_auto");
  assert.deepEqual(verdict.reasons, ["probe-wordpress"]);
});

test("headers alone are not evidence of a person: a program can copy every one of them", () => {
  assert.deepEqual(classifyVisit(evidence({ navHeaders: true })), { class: "unknown", reasons: [EVIDENCE_REASON.navHeaders] });
  assert.deepEqual(classifyVisit(evidence()), { class: "unknown", reasons: [EVIDENCE_REASON.none] });
});

test("a page that was rendered in a real window is likely human", () => {
  assert.equal(classifyVisit(evidence({ rendered: true })).class, "likely");
  assert.deepEqual(classifyVisit(evidence({ rendered: true, navHeaders: true })).reasons, [EVIDENCE_REASON.navHeaders, EVIDENCE_REASON.rendered]);
});

test("a window without a screen or a data-centre address stays unconfirmed until there is input", () => {
  for (const tell of ["windowless", "datacenter"] as const) {
    const quiet = classifyVisit(evidence({ rendered: true, [tell]: true }));
    assert.equal(quiet.class, "unknown", tell);
    assert.deepEqual(quiet.reasons, [EVIDENCE_REASON[tell]]);
    assert.equal(classifyVisit(evidence({ rendered: true, interacted: true, [tell]: true })).class, "high", tell);
  }
});


const visit = (over: Partial<ClosedVisit> = {}): ClosedVisit => ({
  verdict: { class: "likely", reasons: [EVIDENCE_REASON.navHeaders] },
  pages: ["/", "/code", "/code", "/about"],
  pageCount: 4,
  source: "search",
  referrer: "www.google.com",
  device: "desktop",
  browser: "Firefox",
  os: "Linux",
  goals: [],
  durationMs: 70_000,
  ...over,
});

const keysOf = (v: ClosedVisit, dimension: string): string[] =>
  visitCounters(v).filter((c) => c.dimension === dimension).map((c) => c.key);

test("a human visit writes entry, exit, pages, flows and its source", () => {
  const v = visit();
  assert.deepEqual(keysOf(v, "v_entry"), ["/"]);
  assert.deepEqual(keysOf(v, "v_exit"), ["/about"]);
  assert.deepEqual(keysOf(v, "v_page"), ["/", "/code", "/code", "/about"]);
  assert.deepEqual(keysOf(v, "v_flow"), ["/>/code", "/code>/about"], "a reload is not a transition");
  assert.deepEqual(keysOf(v, "v_pages"), ["4+"]);
  assert.deepEqual(keysOf(v, "v_time"), ["1-3m"]);
  assert.deepEqual(keysOf(v, "v_x"), ["es|/|search"]);
});

test("goals are counted once per visit and paired with source and entry", () => {
  const v = visit({ goals: ["contact", "contact", "wave"] });
  assert.deepEqual(keysOf(v, "v_goal"), ["contact", "wave"]);
  assert.ok(keysOf(v, "v_x").includes("gs|contact|search"));
  assert.ok(keysOf(v, "v_x").includes("ge|wave|/"));
});

test("automated and unknown visits write nothing that describes a person", () => {
  for (const verdict of [
    { class: "auto" as const, reasons: ["ua-ai-crawler"], auto: "AI crawler:declared" },
    { class: "likely_auto" as const, reasons: ["probe-wordpress"], auto: "Unidentified automation:likely" },
    { class: "unknown" as const, reasons: [EVIDENCE_REASON.none] },
  ]) {
    const dims = new Set(visitCounters(visit({ verdict })).map((c) => c.dimension));
    for (const d of dims) assert.ok(["v_class", "v_reason", "v_auto"].includes(d), d);
  }
});

test("path keys are bounded and cannot carry a key separator", () => {
  assert.equal(pathKey("/code"), "/code");
  assert.equal(pathKey("/a|b"), "(other)");
  assert.equal(pathKey("/a>b"), "(other)");
  assert.equal(pathKey("/" + "x".repeat(200)), "(other)");
  assert.equal(pathKey("code"), "(other)");
  assert.deepEqual(parsePairKey("es|/code|search"), { kind: "es", a: "/code", b: "search" });
  assert.equal(parsePairKey("zz|a|b"), null);
});

test("visit figures come from the class counters; unknown is in neither side", () => {
  const s = summarize([
    { dimension: "v_class", key: "high", count: 2 },
    { dimension: "v_class", key: "likely", count: 6 },
    { dimension: "v_class", key: "unknown", count: 5 },
    { dimension: "v_class", key: "auto", count: 40 },
    { dimension: "v_page", key: "/", count: 12 },
    { dimension: "visitors", key: "all", count: 7 },
  ]);
  assert.equal(humanVisits(s), 8);
  assert.equal(pagesPerVisit(s), 1.5);
  assert.equal(engagedShare(s), 0.25);
  assert.equal(s.visitors, 7);
  assert.equal(pagesPerVisit(emptySummary()), null);
});

test("an objection is DNT, GPC or the opt-out cookie, and nothing else", () => {
  const h = (headers: Record<string, string>) => (name: string) => headers[name];
  assert.equal(hasObjection(h({ dnt: "1" })), true);
  assert.equal(hasObjection(h({ "sec-gpc": "1" })), true);
  assert.equal(hasObjection(h({ cookie: "theme=dark; lg_optout=1" })), true);
  assert.equal(hasObjection(h({ cookie: "lg_optout=0; x_lg_optout=1" })), false);
  assert.equal(hasObjection(h({ dnt: "0" })), false);
  assert.equal(hasObjection(h({})), false);
});

test("every dimension that describes a person is day grain", () => {
  for (const d of ["v_entry", "v_page", "v_referrer", "v_device", "v_browser", "v_os", "v_x", "v_goal"]) {
    assert.ok((DAY_GRAIN_DIMENSIONS as readonly string[]).includes(d), d);
  }
  assert.ok(!(DAY_GRAIN_DIMENSIONS as readonly string[]).includes("v_class"));
});
