import assert from "node:assert/strict";
import { test } from "node:test";
import { createCrawlerVerifier, parseAddress, parseRange, rangesOf, type CrawlerOperator } from "../../src/analytics/verify-bots.js";

const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const OPERATORS: CrawlerOperator[] = [
  { id: "google", agent: /googlebot/, lists: ["g1", "g2"] },
  { id: "bing", agent: /bingbot/, lists: ["b1"] },
];
const LISTS: Record<string, unknown> = {
  g1: { prefixes: [{ ipv4Prefix: "66.249.64.0/27" }, { ipv6Prefix: "2001:4860:4801:10::/64" }] },
  g2: { prefixes: [{ ipv4Prefix: "192.178.5.0/27" }] },
};
const fetchJson = async (url: string) => {
  if (!(url in LISTS)) throw new Error("unreachable");
  return LISTS[url];
};

test("addresses and ranges parse in both families", () => {
  assert.equal(parseAddress("66.249.64.1")?.family, 4);
  assert.equal(parseAddress("::ffff:66.249.64.1")?.family, 4, "a mapped address is its IPv4 self");
  assert.equal(parseAddress("2001:4860:4801:10::1")?.family, 6);
  assert.equal(parseAddress("::1")?.value, 1n);
  assert.equal(parseAddress("not-an-address"), null);
  assert.equal(parseAddress("300.1.1.1"), null);
  assert.equal(parseAddress("1:2:3"), null);
  assert.equal(parseRange("10.0.0.0/33"), null);
  assert.equal(rangesOf({ prefixes: [{ ipv4Prefix: "10.0.0.0/8" }, { nonsense: 1 }, "x"] }).length, 1);
  assert.equal(rangesOf(null).length, 0);
});

test("a crawler is verified inside its operator's ranges and a spoof outside them", async () => {
  const verifier = createCrawlerVerifier(OPERATORS, fetchJson);
  assert.equal(verifier.verify(GOOGLEBOT, "66.249.64.5"), null, "nothing is loaded before the first refresh");
  assert.deepEqual(await verifier.refresh(), { loaded: ["google"], failed: ["bing"] });
  assert.equal(verifier.verify(GOOGLEBOT, "66.249.64.5"), true);
  assert.equal(verifier.verify(GOOGLEBOT, "66.249.64.40"), false, "just past the /27");
  assert.equal(verifier.verify(GOOGLEBOT, "192.178.5.9"), true, "every list of the operator counts");
  assert.equal(verifier.verify(GOOGLEBOT, "2001:4860:4801:10::abcd"), true);
  assert.equal(verifier.verify(GOOGLEBOT, "2001:4860:4801:11::1"), false);
  assert.equal(verifier.verify(GOOGLEBOT, "garbage"), false);
});

test("an operator without a loaded list, or no operator at all, is neither verified nor a spoof", async () => {
  const verifier = createCrawlerVerifier(OPERATORS, fetchJson);
  await verifier.refresh();
  assert.equal(verifier.verify("Mozilla/5.0 (compatible; bingbot/2.0)", "157.55.39.1"), null);
  assert.equal(verifier.verify("Mozilla/5.0 (compatible; ClaudeBot/1.0)", "66.249.64.5"), null);
});

test("a failed refresh keeps the ranges it already had", async () => {
  let fail = false;
  const verifier = createCrawlerVerifier(OPERATORS, async (url) => {
    if (fail) throw new Error("down");
    return fetchJson(url);
  });
  await verifier.refresh();
  fail = true;
  assert.deepEqual((await verifier.refresh()).failed, ["google", "bing"]);
  assert.equal(verifier.verify(GOOGLEBOT, "66.249.64.5"), true);
});
