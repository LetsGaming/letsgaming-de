import assert from "node:assert/strict";
import { test } from "node:test";
import { openStore } from "@lg/db";
import { buildApp } from "../../src/app.js";
import { parsePulseReport } from "../../src/routes/track.js";
import { loadEnv } from "../../src/env.js";

const TOKEN = "c".repeat(40);
const KEY = "k".repeat(32);
const CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";

async function setup(extra: Record<string, string> = {}) {
  const store = openStore(":memory:");
  const env = loadEnv({ CMS_TOKEN: TOKEN, WEB_ORIGIN: "https://letsgaming.de", ANALYTICS_INGEST_KEY: KEY, ...extra });
  const app = await buildApp(store, env);
  const classes = () => store.analytics.topHourly("v_class", "0000", "9999", 10);
  return { app, store, classes };
}

const record = (over: Record<string, unknown> = {}) => ({
  method: "GET",
  path: "/",
  status: 200,
  ua: CHROME,
  referrer: "",
  peer: "127.0.0.1",
  fetchMode: "navigate",
  fetchDest: "document",
  prefetch: false,
  acceptLanguage: true,
  objection: false,
  ...over,
});

const post = (app: Awaited<ReturnType<typeof setup>>["app"], body: unknown, key: string | null = KEY) =>
  app.inject({
    method: "POST",
    url: "/internal/hit",
    headers: { "content-type": "application/json", ...(key ? { "x-lg-ingest-key": key } : {}) },
    payload: JSON.stringify(body),
  });

test("a reported page request becomes a visit when the app closes", async () => {
  const { app, classes } = await setup();
  assert.equal((await post(app, record())).statusCode, 204);
  assert.deepEqual(classes(), [], "an open visit is not stored");
  await app.close();
  assert.deepEqual(classes(), [{ key: "unknown", count: 1 }], "headers alone prove nothing");
});

test("the page's own API call and script events join the visit by address and user agent", async () => {
  const { app, store, classes } = await setup();
  await post(app, record());
  await app.inject({
    method: "POST",
    url: "/api/pulse",
    remoteAddress: "127.0.0.1",
    headers: { "content-type": "text/plain", "user-agent": CHROME },
    payload: JSON.stringify({ events: [{ d: "input", k: "trusted" }, { d: "click", k: "github-profile" }] }),
  });
  await app.close();
  assert.deepEqual(classes(), [{ key: "high", count: 1 }]);
  assert.deepEqual(store.analytics.topHourly("v_goal", "0000", "9999", 10), [{ key: "outbound", count: 1 }]);
});

test("reports the web app passes on join the visit of the client that sent them", async () => {
  const { app, store, classes } = await setup();
  const pass = (body: Record<string, unknown>, key = KEY) =>
    app.inject({
      method: "POST",
      url: "/internal/pulse",
      headers: { "content-type": "application/json", "x-lg-ingest-key": key },
      payload: JSON.stringify({ peer: "127.0.0.1", ua: CHROME, objection: false, ...body }),
    });
  await post(app, record());
  assert.equal((await pass({}, "wrong")).statusCode, 401);
  assert.equal((await pass({})).statusCode, 204, "the render ping");
  assert.equal((await pass({ payload: JSON.stringify({ events: [{ d: "input", k: "trusted" }, { d: "click", k: "nav" }] }) })).statusCode, 204);
  await app.close();
  assert.deepEqual(classes(), [{ key: "high", count: 1 }]);
  assert.deepEqual(store.analytics.topHourly("click", "0000", "9999", 10), [{ key: "nav", count: 1 }]);
});

test("a long forwarded list keeps its trusted end in a passed-on report", () => {
  const report = parsePulseReport({ peer: "10.0.0.2", ua: CHROME, forwardedFor: `${"x".repeat(2000)}, 198.51.100.7` });
  assert.ok(report?.forwardedFor?.endsWith("198.51.100.7"));
});

test("an automated browser that reports itself is not a person", async () => {
  const { app, store, classes } = await setup();
  await post(app, record());
  await app.inject({
    method: "POST",
    url: "/api/pulse",
    remoteAddress: "127.0.0.1",
    headers: { "content-type": "text/plain", "user-agent": CHROME },
    payload: JSON.stringify({ events: [{ d: "automation", k: "webdriver" }] }),
  });
  await app.close();
  assert.deepEqual(classes(), [{ key: "likely_auto", count: 1 }]);
  assert.equal(store.analytics.topHourly("v_reason", "0000", "9999", 10)[0]?.key, "script-webdriver");
});

test("a forwarded address the visitor made up does not become the client", async () => {
  const { app, store } = await setup({ TRUST_PROXY: "true", ANALYTICS_EXPECT_CDN: "true" });
  // Reached the origin directly, claiming to be a CDN edge forwarding a Google address.
  await post(app, record({ peer: "10.0.0.2", forwardedFor: "66.249.64.5, 172.71.164.49, 203.0.113.50", cfConnectingIp: "66.249.64.5" }));
  await app.close();
  assert.deepEqual(store.analytics.topHourly("v_class", "0000", "9999", 10), [{ key: "likely_auto", count: 1 }]);
  assert.ok(store.analytics.topHourly("v_reason", "0000", "9999", 10).some((r) => r.key === "not-via-cdn"));
});

test("an over-long forwarded list keeps its trusted right end", async () => {
  const { app, store } = await setup({ TRUST_PROXY: "true", ANALYTICS_EXPECT_CDN: "true" });
  const padding = Array.from({ length: 80 }, () => "66.249.64.5").join(", ");
  // The proxy appended a direct client last; the padding must not push it out.
  await post(app, record({ peer: "10.0.0.2", forwardedFor: `${padding}, 203.0.113.50`, cfConnectingIp: "66.249.64.5" }));
  await app.close();
  assert.ok(store.analytics.topHourly("v_reason", "0000", "9999", 10).some((r) => r.key === "not-via-cdn"));
});

test("a caller without the key is refused, and a malformed record is rejected", async () => {
  const { app, classes } = await setup();
  assert.equal((await post(app, record(), null)).statusCode, 401);
  assert.equal((await post(app, record(), "wrong")).statusCode, 401);
  assert.equal((await post(app, { path: "/" })).statusCode, 400);
  assert.equal((await post(app, record({ status: "200" }))).statusCode, 400);
  await app.close();
  assert.deepEqual(classes(), []);
});

test("without an ingest key the route does not exist", async () => {
  const store = openStore(":memory:");
  const app = await buildApp(store, loadEnv({ CMS_TOKEN: TOKEN, WEB_ORIGIN: "https://letsgaming.de" }));
  assert.equal((await post(app, record())).statusCode, 404);
  await app.close();
});

test("script events are dropped under an objection or when the script is switched off", async () => {
  const pulse = (app: Awaited<ReturnType<typeof setup>>["app"], headers: Record<string, string>) =>
    app.inject({
      method: "POST",
      url: "/api/pulse",
      headers: { "content-type": "text/plain", ...headers },
      payload: JSON.stringify({ events: [{ d: "viewport", k: "desktop" }] }),
    });
  const on = await setup();
  for (const headers of [{ dnt: "1" }, { "sec-gpc": "1" }, { cookie: "lg_optout=1" }]) {
    assert.equal((await pulse(on.app, headers)).statusCode, 204);
  }
  assert.deepEqual(on.store.analytics.topHourly("viewport", "0000", "9999", 10), []);
  assert.equal((await pulse(on.app, {})).statusCode, 204);
  assert.equal(on.store.analytics.topHourly("viewport", "0000", "9999", 10)[0]?.count, 1);
  await on.app.close();

  const off = await setup({ ANALYTICS_SCRIPT: "off" });
  await pulse(off.app, {});
  assert.deepEqual(off.store.analytics.topHourly("viewport", "0000", "9999", 10), []);
  await off.app.close();
});
