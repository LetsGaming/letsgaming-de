# HTTP API

Everything is JSON unless noted. The base URL is the server (`:8787` in dev). The
routes are registered in `apps/server/src/routes/`; the CMS write bodies are
validated against `apps/server/src/schemas.ts`.

## Conventions

Auth, where required, is a signed session cookie from GitHub OAuth, or an
`Authorization: Bearer <CMS_TOKEN>` header. An unauthenticated write gets `401`;
if the CMS isn't configured at all, `503`. Error bodies are `{ "error":
"message" }`. Successful writes return `{ "ok": true }` unless a different shape
is listed.

Status codes used across the API: `400` validation, `401` unauthenticated, `403`
wrong login, `404` not found, `413`/`415` upload too large or wrong type, `429`
rate limited, `503` feature not configured, `204` accepted with no body.

## Public read

| Endpoint | Returns |
|---|---|
| `GET /api/site?locale=en` | The resolved `SiteView`. `locale` is `en` (default) or `de`. See [concepts/data-model](../concepts/data-model.md). |
| `GET /health` | `{ "status": "ok", "lastSync": "<iso>", "time": "<iso>" }` |

## Public write

These accept input from anyone and store nothing that identifies a person. Each
has a honeypot field and a per-IP rate limit; the IP is used only for the limiter
and is never stored.

`POST /api/contact` relays a message to email and stores nothing. Requires SMTP
configured, otherwise `503`.

```json
{ "name": "Ada", "email": "ada@example.com", "message": "hi", "website": "" }
```

`website` is a honeypot, so real clients leave it empty; a filled honeypot is
silently accepted so bots don't learn. Rate limit is 5 per 10 minutes per IP
(`429` past that). Success is `{ "ok": true }`.

`POST /api/guestbook` submits a guestbook entry. It's stored as pending and is
never public until approved in the CMS, so no id comes back.

```json
{ "name": "Ada", "message": "nice site", "website": "" }
```

Same honeypot behaviour. Rate limit is 3 per 10 minutes per IP. Success is
`{ "ok": true, "pending": true }`.

`POST /api/pulse` is the in-page script's endpoint. The site sends it via
`navigator.sendBeacon`, so the body arrives as `text/plain` (to avoid a CORS
preflight) or JSON:

```json
{ "events": [ { "d": "tab", "k": "work" }, { "d": "dwell", "k": "home|15-30s" } ] }
```

Each event is validated against the shared vocabulary and the live nav; invalid
events, and the dimensions the script no longer sends, are dropped. The server
attaches the valid events to the open visit of the same client, in memory. Rate
limit is 300 per 10 minutes per IP. Returns `204` with no body (`sendBeacon`
ignores the response), also when `ANALYTICS_SCRIPT=off` or the request carries
Do Not Track, Global Privacy Control or the opt-out cookie (nothing is recorded
then). `400` on an unparseable body. See
[concepts/analytics-and-privacy](../concepts/analytics-and-privacy.md).

## Internal

`POST /internal/hit` is called by the web app once for each page request it
answered. It is not for browsers and is only registered when
`ANALYTICS_INGEST_KEY` is set. The caller sends the key in the `x-lg-ingest-key`
header. The body is JSON: the request `method`, `path` (query included), `status`,
`ua`, `referrer`, the connection `peer`, the `forwardedFor` and `cfConnectingIp`
headers as received, the fetch metadata (`fetchMode`, `fetchDest`), and the flags
`prefetch`, `acceptLanguage`, `objection` and `soft`. The server resolves the client
address from the hop that cannot be forged, groups requests in memory, and neither
stores nor logs the address. Returns `204`, `400` for a malformed record, `401` for a
wrong or missing key. Deny `/internal` on the public proxy host; see
[operations/analytics](../operations/analytics.md).

## Presence

`GET /api/presence` returns the presence view the server is willing to expose:
`{ "status": "...", "cards": [ ... ] }`. The server calls Lanyard, applies the
owner's category allow-list, and returns only the permitted result, cached about
15 seconds. If presence isn't configured or every category is disabled, it returns
`{ "status": "offline", "cards": [] }`. The browser never talks to Lanyard and
never learns the Discord id.

## Playtime and listening

Day drill-ins behind the playtime and listening charts: one day's breakdown,
fetched when a column is clicked rather than shipped with the module (the strips
run to hundreds of days and nobody wants every breakdown up front). Both are capped
to the module's `maxCount` **server-side**: the response carries only the rows the
page may show, plus the true totals for the "and N more" note, never the whole day.

| Endpoint | Auth | Purpose |
|---|---|---|
| `GET /api/playtime/day?day=YYYY-MM-DD` | none | That day's per-game minutes, from observed sessions. Returns `{ day, games, total, minutes }`. `games` capped to `maxCount`, `total` the true distinct-game count, `minutes` the day's real total. Hidden activities are filtered out. `400` if `day` isn't `YYYY-MM-DD`. |
| `GET /api/music/day?day=YYYY-MM-DD` | none | That day's listening. Returns `{ day, minutes, trackCount, artistCount, songs, artists }`. `songs` and `artists` each aggregated and capped to `maxCount`; the counts are the true distinct totals. `400` on a malformed date. |

## Media proxy

`GET /api/presence/media?u=<encoded-url>` re-serves an image from a small
allow-list of CDNs (Discord, RAWG, Spotify), so the browser never talks to those
hosts directly and the endpoint can't be turned into an open proxy: a URL off the
allow-list is refused. Presence avatars/art and playtime cover art both load
through it. An optional `&game=<name>` supplies a lettered-tile fallback rendered
server-side when the image is missing.

## Assets

| Endpoint | Auth | Purpose |
|---|---|---|
| `GET /assets/:id` | none | Serve the canonical file, long-cached. |
| `GET /assets/:id/:variant` | none | Serve a specific rendition; generated on first request, then cached to disk. |
| `GET /api/assets/md/:slug` | none | The content of a Markdown asset (used by its `/md/<slug>` page). |

## CMS

All authed. See [concepts/the-cms](../concepts/the-cms.md) for what these back.

Whoami and read-back:

| Endpoint | Returns |
|---|---|
| `GET /api/cms/me` | `{ "login": "LetsGaming" }` |
| `GET /api/cms/content` | `{ content, nav, modules }`, raw and localized, for the editor |

Scalars, each a `PUT` with a validated body:

| Endpoint | Body |
|---|---|
| `/api/cms/meta` | `SiteMeta` |
| `/api/cms/headline` | `Headline` |
| `/api/cms/lede` | `Localized` |
| `/api/cms/status` | `Status` |
| `/api/cms/bio` | `Localized[]` |
| `/api/cms/presence` | `{ show: PresenceCategory[] }` |

List entities, `PUT` to upsert (body is the entity plus an optional `sort`
integer) and `DELETE` to remove:
`/api/cms/projects/:id`, `/api/cms/hobbies/:id`, `/api/cms/links/:id`,
`/api/cms/now/:id`.

Galleries:

| Endpoint | Purpose |
|---|---|
| `PUT /api/cms/gallery/:id` | Upsert an image entry (references an asset, localized caption, `sort`). |
| `DELETE /api/cms/gallery/:id` | Remove an image entry. |
| `POST /api/cms/gallery-module` | Create a new gallery (starts hidden); returns `{ ok, id }`. |
| `DELETE /api/cms/gallery-module/:id` | Delete a gallery; the built-in `gallery` can't be deleted. |

Layout:

`PUT /api/cms/layout` takes the full desired placement and applies it if it passes
the nav lint. A module may sit in at most one area; any registered module left out
of every area is hidden.

```json
{ "order": [ { "area": "home", "modules": ["hero", "featured"] }, { "area": "work", "modules": ["activity", "projects"] } ] }
```

A bad area, an unknown module, a module placed twice, or a result that fails the
lint returns `400` with the reason.

Asset library:

| Endpoint | Purpose |
|---|---|
| `POST /api/cms/assets` | Multipart upload, field `file`. Accepts images, SVG, GIF, PDF, Markdown. Deduped by content hash. |
| `GET /api/cms/assets?folder=&tag=&kind=&q=` | List assets with filters; returns `{ assets, folders, tags }`. |
| `GET /api/cms/assets/:id` | One asset's detail. |
| `PATCH /api/cms/assets/:id` | Update metadata (`filename`, `alt`, `title`, `caption`, `description`, `folderId`). |
| `DELETE /api/cms/assets/:id` | Delete an asset. |
| `POST /api/cms/assets/folders` | Create a folder (`{ name, parentId }`). |
| `PATCH /api/cms/assets/folders/:id` | Rename or move a folder. |
| `DELETE /api/cms/assets/folders/:id` | Delete a folder. |

Guestbook moderation:

| Endpoint | Purpose |
|---|---|
| `GET /api/cms/guestbook` | `{ entries, pending }`; pending first, most suspicious first. |
| `POST /api/cms/guestbook/:id/:action` | `action` is `approve` or `reject`. |
| `DELETE /api/cms/guestbook/:id` | Delete an entry. |

Analytics:

`GET /api/cms/analytics?hours=720&tz=Europe/Berlin` returns the visit report
(`AnalyticsReport` in `packages/core/src/analytics-report.ts`): anonymous
aggregates over the window. Default 720 hours, at most 9,600. The response uses
hourly buckets at or under 72 hours, daily above. Instead of `hours`, a custom span
takes `from` and `to` (both `YYYY-MM-DD`, both required together, at most 400
days).

`tz` is an IANA zone, defaulting to the owner's (`Europe/Berlin`); anything
unrecognised falls back rather than erroring. It decides **where a day starts**,
which is a wall-clock fact and not a display detail: in a zone ahead of UTC the
last hours of a UTC day already belong to the next local day, so day buckets are
grouped in this zone server-side. Hour buckets stay UTC (an hour is an hour)
and only their labels shift client-side.

For day units the window is also snapped to local midnight, so the oldest column
is a whole day. Asking for `hours=168` therefore covers seven *whole local days*,
which can be up to 23 hours more than 168.

```jsonc
{
  "range": { "from": "2026-07-11", "to": "2026-07-17", "unit": "day", "timeZone": "Europe/Berlin", "hours": 720,
             "previous": { "from": "2026-06-11", "to": "2026-07-10" } },  // previous is null when it starts before `since`
  "since": "2026-12-20T09",  // UTC hour of the first classified visit, or null
  "measured": true,          // false: the window ends before `since`
  "partial": false,          // true: the window starts before `since`
  "headline": { "humanVisits": M, "visitors": M, "pagesPerVisit": M, "engagedShare": M },  // M = { total, previous, deltaPct, series }
  "chart": { "buckets": [...], "high": [...], "likely": [...], "unknown": [...], "automated": [...], "anomalies": [...] },
  "traffic": { "visits": { "high": 0, "likely": 0, "unknown": 0, "likely_auto": 0, "auto": 0 }, "requests": [ { "key": "high", "count": 0 } ] },
  "automated": { "families": [ { "family": "Googlebot", "status": "verified", "count": 0 } ], "reasons": [...] },
  "evidence": [...],
  "sources": { "total": 0, "rows": [ { "key": "search", "count": 0, "share": null } ] },
  "referrers": [...], "referrerRules": [ { "match": "steamcommunity.com", "label": "Steam" } ],
  "pages": [ { "path": "/", "views": 0, "entries": 0, "exits": 0, "exitRate": null, "next": [...] } ],
  "flows": [ { "from": "/", "to": "/work", "count": 0 } ],
  "goals": [ { "goal": "contact", "count": 0, "rate": null, "topSource": null, "topEntry": null } ],
  "devices": { "device": [...], "browser": [...], "os": [...], "viewport": [...] },
  "visitLength": [...], "visitPages": [...],
  "when": [[...]],  // human visits by weekday (0 = Monday) and hour, or null past the hourly retention
  "script": { "enabled": true, "clicks": [...], "projects": [...], "sections": [...] },
  "insights": [ { "id": "traffic-change", "text": "..." } ],
  "legacy": { "hasData": true }
}
```

How to read it (definitions are in
[concepts/analytics-and-privacy](../concepts/analytics-and-privacy.md)):

- Every figure that describes people counts visits in the `high` or `likely` class
  and is an estimate. `unknown` is never added to either side. Automated classes
  are counted apart (`chart.automated`, `traffic.visits`).
- `headline.<metric>` is `{ total, previous, deltaPct, series }`. The server
  computes the delta against the equal-length, non-overlapping window before
  (`range.previous`). `total` is null for a ratio with no denominator, `deltaPct`
  is null when either side is missing or zero, and `series` has one value per
  bucket of the range axis. `visitors` is the sum of the daily distinct-visit-key
  estimates.
- Counters that describe people exist at day resolution only, so for an hour-unit
  range the people lists (`pages`, `sources`, `referrers`, `devices`, `goals`) are
  read over the local days the range touches.
- `traffic.requests` counts every request by class key, plus `objection` and
  `no_page`. `automated.reasons` and `evidence` list the rule ids and the evidence
  behind the classes.
- `pages[].script` (area views, median active seconds, scroll depth) is present
  only for pages that are nav areas and have script data.
- For ranges in a zone other than `Europe/Berlin` the day columns come from the
  hourly rows, are limited to the hourly retention, and `range.approximateZone` is
  true.

`GET /api/cms/analytics/legacy` takes the same range parameters and returns the
old request-based figures (`LegacyReport`): `until` (the UTC hour where the old
method ends, or null), a `chart` with `pageviews`, `bots` and `probes` per bucket,
`totals`, and the top `paths` and `referrers`. These numbers use the old
definitions and are never added to the report's figures.

`referrers` is grouped by source before it leaves the server: built-in table
plus the custom rules, which are echoed back in `referrerRules`. Grouping happens
on read, so `PUT /api/cms/referrer-rules` with `{ "rules": [{ "match", "label" }] }`
relabels traffic that arrived before the rule existed.

`POST /api/cms/analytics/clear` with `{ "range": "hour" | "24h" | "3d" | "7d" |
"all" }` clears that range and returns `{ ok, removed }`. `all` also wipes the
rows of the old UTC-day table.

## Auth

| Endpoint | Purpose |
|---|---|
| `PUT /api/cms/wrapped` | Store the Wrapped schedule (`enabled`, `everyMonths`, `forWeeks`, `fromDate`, `topCount`). Sanitized and clamped server-side; a partial body is filled from defaults. |
| `GET /auth/dev/login` | **Development only.** Mints a CMS session cookie without the OAuth round-trip. Not registered when `NODE_ENV=production`, and serves loopback callers only. |
| `GET /auth/github/login` | Redirect to GitHub's consent screen. |
| `GET /auth/github/callback?code=&state=` | Verify the login is `CMS_ALLOWED_LOGIN`, set a signed http-only session cookie, redirect to `WEB_ORIGIN`. A different GitHub user gets `403`. |
| `POST /auth/logout` | Clear the cookie. |

The auth model, cookie flags, and the fail-closed behaviour are in
[SECURITY](../SECURITY.md).
