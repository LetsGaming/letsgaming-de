# Analytics operations

The site counts visits, not requests. The web container reports each answered page
request to the API container, and the API container groups requests into visits in
memory. Nothing is read from a log file. See
[concepts/analytics-and-privacy](../concepts/analytics-and-privacy.md) for what is
measured and [ADR-0019](../adr/0019-visits-in-memory.md) for why.

## Turn visit measurement on

Set these in `.env` (see `.env.example` and `docker-compose.yml`):

```dotenv
ANALYTICS_INGEST_KEY=<a long random string>   # openssl rand -hex 24
ANALYTICS_EXPECT_CDN=true                     # only when Cloudflare is in front
ANALYTICS_SCRIPT=on                           # off stops the in-page script
ANALYTICS_OWN_HOST=letsgaming.de              # optional; keeps your domain out of referrers
```

- `ANALYTICS_INGEST_KEY` is the shared key. The web container presents it with each
  report, and the API container checks it. Compose passes the same value to both.
  When it is unset, visit measurement is off and the server logs
  `[analytics] ANALYTICS_INGEST_KEY is not set: visits are not measured.`
- `ANALYTICS_EXPECT_CDN=true` marks a page request that did not come through
  Cloudflare as automation (`not-via-cdn`). Leave it `false` when no CDN is in front,
  and leave it off when the reverse proxy replaces its peer address with the CDN's
  client header (see below).
- `ANALYTICS_SCRIPT=off` stops the server from recording the in-page script's
  events. The web container gets the same value as `NUXT_PUBLIC_ANALYTICS_SCRIPT`,
  which stops the script from sending.
- Recreate the containers after a change (`docker compose up -d`). A plain restart
  does not re-read `.env`.

## What the reverse proxy must do

The API container decides who the client is from the connection it receives. It
trusts forwarding headers only when the connection comes from a private address
(the proxy) and `TRUST_PROXY` is on (compose sets it to `true`).

- The proxy must pass `X-Forwarded-For` with **its own peer address appended** (the
  usual behaviour). The last entry is the address that connected to the proxy.
- If that address is inside Cloudflare's published ranges, the CDN's
  `CF-Connecting-IP` header is used as the client. Otherwise the address is the
  client.
- With `ANALYTICS_EXPECT_CDN=true`, the proxy must **not** rewrite the peer address.
  A proxy that replaces it with the CDN's client header (nginx `real_ip`, for
  example) makes every request look as if it bypassed the CDN, and every visit is
  classed as automated. Keep `ANALYTICS_EXPECT_CDN` off in that setup.
- Deny the path `/internal` on the public proxy host. The route `POST /internal/hit`
  is only for the web container, which reaches it over the internal network. The
  shared key already refuses other callers, but the route has no reason to be
  reachable from outside.

The Cloudflare ranges are compiled into the server (`apps/server/src/analytics/client.ts`).
Update them there when Cloudflare changes its published list.

## Crawler ranges

At boot and once a day (03:41) the server fetches the published address ranges of
Google, Bing and OpenAI. It uses them to mark a crawler that names itself as
verified. The log line is:

```
[analytics] crawler ranges loaded: google, bing, openai
```

A list that failed is named after `failed:`. Until a list has loaded, its crawlers
count as declared, not verified. Nothing about visitors leaves the server.

## Open visits are counted when they close

A visit is written to the store when it closes: after 30 minutes without a request,
at the Berlin day change, or at shutdown. The dashboard therefore trails real time
by up to about half an hour. A restart ends every open visit early, so a visitor
can be counted twice on that day. The server flushes open visits on a clean
shutdown.

`ANALYTICS_VISIT_IDLE_MS` shortens the idle time (1000 ms or more). It exists for
development sessions. Do not set it in production.

## Rollups

The dashboard reads pre-aggregated rows, not live sums. The sync worker keeps them
current, with nothing to configure:

| Job | When | Recomputes |
|---|---|---|
| Hourly | every hour at :05 | the current UTC hour and the two before it |
| Daily | 04:10 Europe/Berlin | the last two Berlin days, plus the last 48 hours of hour buckets |
| Catch-up | at server boot | both grains, from where each stopped (from the oldest hourly row on a fresh store) |

Each job recomputes whole buckets, so running one twice, or overlapping a range,
changes nothing. A failure is logged as `[maint] analytics ... rollup FAILED` and
the next run retries. To backfill or repair by hand, run `pnpm analytics:rollup`
(optionally `--from YYYY-MM-DD --to YYYY-MM-DD` for those Berlin days). In Docker
that is `node dist/analytics/rollup-cli.js`:

```bash
docker compose exec server node dist/analytics/rollup-cli.js
```

Hourly rows are kept `RETAIN_HOURLY_DAYS` days (default 90). Older days survive at
day resolution. The schema change behind the rollups (migration `0021`) is
reversible: stop the server, copy the database, then
`pnpm db:migrate:down --to <version>`.

## Reading the dashboard

The Analytics screen in the CMS shows visits by class. Read it like this:

- **Human** is high confidence plus likely human. It is an estimate.
- **Unknown** is a visit with no evidence either way. It is added to neither side.
- **Automated** is likely automated plus automated. The families list says whether a
  crawler is `verified` (its address is in the operator's published ranges),
  `declared` (it says what it is, and nobody can check) or `likely` (it did not say,
  or it lied).
- The **reasons** list shows the rule ids behind each class: for automated visits
  (`probe-wordpress`, `ua-headless`, `hdr-no-fetch-metadata`, `rate-limit`,
  `spoofed-crawler`, and so on) and for human or unknown visits (`interaction`,
  `nav-headers`, `script-ran`, `no-evidence`). A rule that is suddenly large is the
  thing to look at.
- The **requests** list counts every request by class, plus `objection` (a request
  with Do Not Track, Global Privacy Control or the opt-out cookie, never grouped)
  and `no_page` (a client that was never served a page).

The header rules were written without real traffic to test against. After the first
weeks of data, compare the reasons with what you know about your own visits and
adjust the thresholds in `apps/server/src/analytics/signals.ts` if people land in
the automated classes.

The dashboard shows "not measured" for a window that ends before the first
classified visit. That is expected right after the deploy. Counts from before it are
in the legacy view, as requests under the old definitions. They are never added to
the new figures.

## If no visits are counted

Work through these in order.

1. **The key is set in both containers.** `ANALYTICS_INGEST_KEY` must be in `.env`
   and the containers must have been recreated (`docker compose up -d`):

   ```bash
   docker compose exec server sh -c 'test -n "$ANALYTICS_INGEST_KEY" && echo server ok'
   docker compose exec web sh -c 'test -n "$ANALYTICS_INGEST_KEY" && echo web ok'
   ```

   The two values must be equal. The server logs a warning at boot when its key is
   missing.
2. **`API_URL` is reachable from the web container.** Compose sets it to
   `http://server:8787`. A failed report is dropped silently on the web side
   (fire-and-forget, 2 second timeout), so test the route from inside the web
   container: a request without the key must answer `401`, not time out.
3. **The server log shows the crawler-range line** (see above). It appears at boot
   only when the key is set, so a missing line means the server runs with
   measurement off.
4. **The CMS status row "Visit measurement"** shows configured when the key is set,
   and `ok` once the first visit has been classified. `never` with traffic arriving
   means no visit has closed yet. Wait up to 30 minutes after the last request.
5. **The proxy keeps the peer address.** With `ANALYTICS_EXPECT_CDN=true` and a proxy
   that rewrites the peer, every visit is automated. Check the reasons list for a
   large `not-via-cdn`.
6. **The visitor is not objecting.** A browser with Do Not Track or Global Privacy
   Control on, or the opt-out set in Settings, is counted only as `objection`.

## Clearing

Clearing a range from the CMS deletes the counter rows of that range and re-derives
the rollups that remain. Clearing "all" also removes the rows of the old UTC-day table (`analytics_daily`). There is
no log to replay, so a clear cannot come back.
