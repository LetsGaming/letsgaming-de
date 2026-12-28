/**
 * Labelled clients against a running dev stack, to check what visit measurement
 * counts as a person.
 *
 *   ANALYTICS_VISIT_IDLE_MS=3000 node scripts/dev-up.mjs --id matrix
 *   pnpm --filter=@lg/web matrix matrix
 *   node scripts/dev-down.mjs --id matrix
 *
 * Every row is one visit. The script waits until it is closed, then reads which
 * counters moved in that session's database. Visible rows open a browser window.
 */
import { readFileSync } from "node:fs";
import { request } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import { chromium, type Browser, type BrowserContextOptions, type Page } from "playwright-core";

const id = process.argv[2] ?? "matrix";
const session = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../../..", "data", `agent-${id}`, "dev-session.json"), "utf8"),
) as { webPort: number; dbPath: string };
const site = `http://localhost:${session.webPort}`;
const db = new DatabaseSync(session.dbPath, { readOnly: true });
const only = process.argv[3];

/** What the headline should make of a client. */
type Expected = "human" | "not-human" | "objection";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const CLOSE_MS = 7000;

const counters = (): Map<string, number> =>
  new Map(
    db
      .prepare("SELECT dimension || ' ' || key AS k, SUM(count) AS n FROM analytics_hourly WHERE dimension IN ('v_class','req') GROUP BY 1")
      .all()
      .map((r) => [String(r.k), Number(r.n)]),
  );

const launch = (headless: boolean, args: string[] = []): Promise<Browser> =>
  chromium.launch({ channel: "msedge", headless, args, ignoreDefaultArgs: ["--enable-automation"] });

const HIDE = ["--disable-blink-features=AutomationControlled"];

async function browse(
  opts: { headless: boolean; hide: boolean; context?: BrowserContextOptions; block?: RegExp },
  act: (page: Page) => Promise<void>,
): Promise<void> {
  const browser = await launch(opts.headless, opts.hide ? HIDE : []);
  try {
    const context = await browser.newContext({
      ...(opts.headless ? {} : { viewport: null }),
      locale: "de-DE",
      ...opts.context,
    });
    if (opts.block) await context.route(opts.block, (route) => route.abort());
    const page = await context.newPage();
    await act(page);
    await page.close({ runBeforeUnload: true });
    await sleep(500);
  } finally {
    await browser.close();
  }
}

/** A headless browser's user agent with the word that gives it away removed. */
async function disguisedAgent(): Promise<string> {
  const browser = await launch(true);
  const page = await browser.newPage();
  const ua = await page.evaluate(() => navigator.userAgent);
  await browser.close();
  return ua.replace("HeadlessChrome", "Chrome");
}

const visit = async (page: Page, path = "/", waitMs = 2000) => {
  await page.goto(site + path, { waitUntil: "load" });
  await sleep(waitMs);
};
const visible = { headless: false, hide: true };
// Not fetch(): it sets its own sec-fetch headers over the ones a row asks for.
const get = (path: string, headers: Record<string, string>) =>
  new Promise<void>((done, fail) => {
    request(site + path, { headers }, (res) => res.resume().on("end", () => done()))
      .on("error", fail)
      .end();
  });

const ua = await disguisedAgent();
const copied = {
  "user-agent": ua,
  accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "accept-language": "de-DE,de;q=0.9,en;q=0.8",
  "sec-fetch-mode": "navigate",
  "sec-fetch-dest": "document",
  "sec-fetch-site": "none",
  "sec-fetch-user": "?1",
  "upgrade-insecure-requests": "1",
};

/** `limit` marks a disguise nothing here can tell from a person on a home connection. */
const ROWS: { name: string; expected: Expected; limit?: true; run: () => Promise<unknown> }[] = [
  { name: "curl", expected: "not-human", run: () => get("/", { "user-agent": "curl/8.5.0" }) },
  { name: "curl with copied browser headers", expected: "not-human", run: () => get("/", copied) },
  { name: "headless, plain", expected: "not-human", run: () => browse({ headless: true, hide: false }, (p) => visit(p, "/", 6000)) },
  {
    name: "headless, disguised, leaves at once",
    expected: "not-human",
    run: () => browse({ headless: true, hide: true, context: { userAgent: ua } }, (p) => visit(p, "/", 1500)),
  },
  {
    name: "headless, disguised, waits and scrolls by script",
    expected: "not-human",
    run: () =>
      browse({ headless: true, hide: true, context: { userAgent: ua } }, async (p) => {
        await visit(p, "/", 6000);
        await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await sleep(500);
      }),
  },
  {
    name: "headless, disguised, screen faked too",
    expected: "not-human",
    limit: true,
    run: () => browse({ headless: true, hide: true, context: { userAgent: ua, viewport: { width: 1280, height: 720 }, screen: { width: 1920, height: 1080 } } }, (p) => visit(p, "/", 3000)),
  },
  {
    name: "headless, disguised, screen and mouse faked",
    expected: "not-human",
    limit: true,
    run: () =>
      browse({ headless: true, hide: true, context: { userAgent: ua, viewport: { width: 1280, height: 720 }, screen: { width: 1920, height: 1080 } } }, async (p) => {
        await visit(p);
        await p.mouse.move(100, 100);
        await p.mouse.move(400, 300, { steps: 10 });
        await sleep(1000);
      }),
  },
  { name: "browser, leaves under 5 s", expected: "human", run: () => browse(visible, (p) => visit(p, "/", 1500)) },
  { name: "browser, reads", expected: "human", run: () => browse(visible, (p) => visit(p, "/", 7000)) },
  {
    name: "browser, scrolls with the wheel",
    expected: "human",
    run: () =>
      browse(visible, async (p) => {
        await visit(p);
        await p.mouse.move(300, 300);
        await p.mouse.wheel(0, 2000);
        await sleep(1000);
      }),
  },
  {
    name: "browser, moves inside the site",
    expected: "human",
    run: () =>
      browse(visible, async (p) => {
        await visit(p);
        await p.locator('a[href="/code"]').first().click();
        await sleep(1500);
      }),
  },
  { name: "browser, script reports blocked", expected: "human", run: () => browse({ ...visible, block: /\/api\/pulse$/ }, (p) => visit(p)) },
  { name: "browser, JavaScript off", expected: "human", run: () => browse({ ...visible, context: { javaScriptEnabled: false } }, (p) => visit(p)) },
  { name: "browser, Do Not Track", expected: "objection", run: () => browse({ ...visible, context: { extraHTTPHeaders: { DNT: "1" } } }, (p) => visit(p)) },
  { name: "browser, Global Privacy Control", expected: "objection", run: () => browse({ ...visible, context: { extraHTTPHeaders: { "Sec-GPC": "1" } } }, (p) => visit(p)) },
  { name: "opt-out cookie", expected: "objection", run: () => get("/", { ...copied, cookie: "lg_optout=1" }) },
  { name: "declared crawler", expected: "not-human", run: () => get("/", { "user-agent": "Mozilla/5.0 (compatible; YandexBot/3.0; +http://yandex.com/bots)" }) },
  { name: "faked Googlebot", expected: "not-human", run: () => get("/", { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" }) },
  {
    name: "path scanner with a browser name",
    expected: "not-human",
    run: async () => {
      await get("/", copied);
      await get("/.env", copied);
    },
  },
];

let right = 0;
let total = 0;
let unexpected = 0;
for (const row of ROWS) {
  if (only && !row.name.includes(only)) continue;
  const before = counters();
  await row.run();
  await sleep(CLOSE_MS);
  const moved = [...counters()].filter(([k, n]) => n > (before.get(k) ?? 0)).map(([k]) => k);
  const human = moved.some((k) => k === "v_class high" || k === "v_class likely");
  const got: Expected = human ? "human" : moved.includes("req objection") ? "objection" : "not-human";
  total++;
  if (got === row.expected) right++;
  else if (!row.limit) unexpected++;
  console.log(`${got === row.expected ? "ok  " : row.limit ? "LIMIT" : "FAIL"} ${row.name}: expected ${row.expected}, got ${got} [${moved.join(", ")}]`);
}
console.log(`${right}/${total}`);
process.exit(unexpected === 0 ? 0 : 1);
