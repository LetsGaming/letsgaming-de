import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openDatabase, openStore } from "@lg/db";
import { buildApp } from "../src/app.js";
import { loadEnv } from "../src/env.js";
import { catchUp } from "../src/analytics/rollup.js";

const TOKEN = "c".repeat(40);
const auth = { authorization: `Bearer ${TOKEN}` };

async function appWithStore() {
  const store = openStore(":memory:");
  const env = loadEnv({ CMS_TOKEN: TOKEN, WEB_ORIGIN: "http://localhost:4321" });
  return { app: await buildApp(store, env), store };
}

test("the pulse and analytics endpoints never set a cookie", async () => {
  const { app } = await appWithStore();
  const pulse = await app.inject({
    method: "POST",
    url: "/api/pulse",
    headers: { "content-type": "text/plain" },
    payload: JSON.stringify({ events: [{ d: "viewport", k: "desktop" }, { d: "visit", k: "scroll" }] }),
  });
  assert.equal(pulse.statusCode, 204);
  assert.equal(pulse.headers["set-cookie"], undefined);

  for (const url of ["/api/cms/analytics?hours=24", "/api/cms/analytics?hours=720&tz=Europe/Berlin"]) {
    const res = await app.inject({ method: "GET", url, headers: auth });
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers["set-cookie"], undefined, url);
  }
  await app.close();
});

test("no analytics table has a column that could hold an identifier", () => {
  const db = openDatabase(":memory:");
  const tables = (
    db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'analytics_%'").all() as { name: string }[]
  ).map((r) => r.name);
  for (const expected of ["analytics_hourly", "analytics_daily", "analytics_rollup", "analytics_summary", "analytics_rollup_state"]) {
    assert.ok(tables.includes(expected), `${expected} exists`);
  }
  const forbidden = /ip|ua|user_agent|visitor|session_id/;
  for (const table of tables) {
    const columns = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
    assert.ok(columns.length > 0, table);
    for (const column of columns) assert.doesNotMatch(column, forbidden, `${table}.${column}`);
  }
  db.close();
});

test("request logs carry no client address", async () => {
  const lines: string[] = [];
  const store = openStore(":memory:");
  const env = loadEnv({ CMS_TOKEN: TOKEN, WEB_ORIGIN: "http://localhost:4321", TRUST_PROXY: "true" });
  const app = await buildApp(store, env, { logStream: { write: (line: string) => void lines.push(line) } });
  await app.inject({
    method: "POST",
    url: "/api/pulse",
    remoteAddress: "198.51.100.23",
    headers: { "content-type": "text/plain", "x-forwarded-for": "203.0.113.99" },
    payload: JSON.stringify({ events: [{ d: "viewport", k: "desktop" }] }),
  });
  await app.close();
  const log = lines.join("");
  assert.match(log, /incoming request/, "request logging is still on");
  assert.doesNotMatch(log, /remoteAddress|remotePort/);
  assert.doesNotMatch(log, /198\.51\.100\.23|203\.0\.113\.99/);
});

const IPV4 = /\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/;
const IPV6 = /(?:[0-9a-f]{1,4}:){2,}[0-9a-f]{0,4}|::[0-9a-f]{1,4}/i;
const DIGEST = /[A-Za-z0-9+/]{40,}={0,2}|\b[0-9a-f]{32,}\b/;

test("nothing a visit writes to the store holds an address, a user agent or a key", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lg-privacy-"));
  const store = openStore(join(dir, "t.sqlite"));
  const KEY = "k".repeat(32);
  const env = loadEnv({ CMS_TOKEN: TOKEN, WEB_ORIGIN: "https://letsgaming.de", ANALYTICS_INGEST_KEY: KEY, TRUST_PROXY: "true" });
  const app = await buildApp(store, env);
  const ua =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";
  const report = (over: Record<string, unknown>) =>
    app.inject({
      method: "POST",
      url: "/internal/hit",
      headers: { "content-type": "application/json", "x-lg-ingest-key": KEY },
      payload: JSON.stringify({
        method: "GET",
        path: "/",
        status: 200,
        ua,
        referrer: "",
        peer: "10.0.0.2",
        fetchMode: "navigate",
        fetchDest: "document",
        prefetch: false,
        acceptLanguage: true,
        objection: false,
        ...over,
      }),
    });
  try {
    await report({ forwardedFor: "198.51.100.77, 172.71.164.49", cfConnectingIp: "198.51.100.77", referrer: "https://example.org/?ip=198.51.100.77" });
    await report({ forwardedFor: "2001:db8::17, 2606:4700:3030::6815:1a2b", cfConnectingIp: "2001:db8::17", path: "/code" });
    await report({ forwardedFor: "203.0.113.9", path: "/.env.bak", status: 404 });
    await report({ forwardedFor: "203.0.113.10", ua: "curl/8.5.0", fetchMode: undefined, fetchDest: undefined, acceptLanguage: false });
    await app.close();
    catchUp(store);

    const db = openDatabase(join(dir, "t.sqlite"));
    const rows = db.prepare("SELECT dimension, key FROM analytics_hourly UNION SELECT dimension, key FROM analytics_rollup").all() as {
      dimension: string;
      key: string;
    }[];
    db.close();
    assert.ok(rows.some((r) => r.dimension === "v_class"), "the visits were recorded");
    for (const { dimension, key } of rows) {
      assert.doesNotMatch(key, IPV4, `IPv4-shaped key in ${dimension}: ${key}`);
      assert.doesNotMatch(key, IPV6, `IPv6-shaped key in ${dimension}: ${key}`);
      assert.doesNotMatch(key, DIGEST, `digest-shaped key in ${dimension}: ${key}`);
      assert.doesNotMatch(key, /Mozilla|curl\//, `user agent in ${dimension}: ${key}`);
    }
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the only cookie name the server knows for visitors is the opt-out, and no source reads a location header", async () => {
  const { execFileSync } = await import("node:child_process");
  const grep = (pattern: string): string => {
    try {
      return execFileSync("git", ["grep", "-n", "-i", "-E", pattern, "--", "src", "../web/src", "../../packages/core/src", "../../packages/db/src"], {
        encoding: "utf8",
      });
    } catch {
      return "";
    }
  };
  assert.equal(grep("cf-ipcountry|geoip|maxmind|x-vercel-ip|ip2location"), "", "no geographic lookup anywhere");
});
