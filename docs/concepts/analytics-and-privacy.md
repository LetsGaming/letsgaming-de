# Analytics and privacy

The rule is privacy by omission: if collecting something risks GDPR liability,
the site doesn't collect it. That shapes both how analytics works and what's
deliberately left out. This is [ADR-0007](../adr/0007-privacy-by-omission.md).
One line was moved on purpose: the visitor's address is now processed in memory
for the length of a visit. It is never stored. The reasons are in
[ADR-0019](../adr/0019-visits-in-memory.md), and the public text is the
[privacy page](../../apps/web/src/pages/datenschutz.vue).

Everything here is general information, not legal advice. Confirm specifics with a
Fachanwalt für IT-Recht.

## What is measured, and how

The site counts **visits**, not requests. A visit is one client's run of page
requests with no gap longer than 30 minutes.

**Collection happens in the application.** The web app reports each answered page
request to the API server over the internal network (`POST /internal/hit`, shared
key). The API server sees its own public requests directly. No log file is read.
Assets, `/api`, `/media`, `/admin`, redirects, prefetches and the CMS preview
frame are not page requests and are not reported or are dropped.

**The API server decides who the client is.** It reads forwarding headers only when
the connection comes from a private address, which is where the site's own proxy
lives. The last `X-Forwarded-For` entry is the address that connected to that
proxy. If it lies inside Cloudflare's published ranges, the request came through
the CDN and the CDN's client header is used. Otherwise that address is the client.
The code is `apps/server/src/analytics/client.ts`.

**Visits are recognised in memory only.** The key is an HMAC of the client address
and user agent under a random salt. The salt lives in the process. It is replaced
every Berlin day and at every restart. A visit closes after 30 minutes without a
request, at the day change, or at shutdown. The key, the address and the user agent
are never written to the store or to a log. The address is processed in memory and
never stored. At most 5,000 visits are open at once; past that the oldest closes
early.

**A closed visit becomes counters.** One function, `visitCounters` in
`packages/core/src/visits.ts`, turns it into counters. It emits only coarse,
allow-listed values, so it is also the privacy filter. No row describes one visit.

**The in-page script reports only what a server cannot see**: that a mouse, key or
touch was used, that the window has no screen around it, scroll depth, visible
time, sections seen, named clicks and the viewport class. It carries no
identifier. The server attaches its events to the open visit by the same key.
`ANALYTICS_SCRIPT=off` turns it off. An automated browser sends one signal that
says so and nothing else.

**Script reports go to the site's own host**, not the API's. The web app passes
them on (`POST /internal/pulse`), so they arrive from the same address as the page
request did. A browser can reach two hosts over two IP families, and the reports
would then miss their visit.

**A rendered page asks for one image** (`/api/seen`, set in the page's
stylesheet), also with JavaScript off. A program that only downloads the page does
not. The request has no query and no identifier.

## The five classes

The server classifies the visit when it closes, and stores the class and the
reasons behind it. The order of the checks matters: the most certain statement
wins. Request headers can all be copied, so they never make a visit human on their
own.

| Class | Evidence |
|---|---|
| `auto` (automated) | The user agent says it is a program. Marked `verified` when the address lies in the operator's published ranges, otherwise `declared`. |
| `likely_auto` | A crawler name from an address outside that operator's ranges (reason `spoofed-crawler`), or any automation signal: a probe path, a malformed or inconsistent request, more than 30 pages in a minute (`rate-limit`), a browser reporting `webdriver`, or a page request that did not come through the CDN when `ANALYTICS_EXPECT_CDN` is on. |
| `high` (human, high confidence) | No automation signal, and a mouse, key or touch event the browser marked as real (`interaction`). |
| `likely` (likely human) | No automation signal, no input, but the page was rendered (`page-rendered`): the image, a script report or a data request from the page arrived. |
| `unknown` (shown as unconfirmed) | Nothing showed a rendered page. Or the window has no screen around it (`no-screen`), or the address belongs to a cloud provider (`datacenter`), and there was no input. |

Estimated human traffic is `high` plus `likely`. `unknown` is shown on its own
and added to neither side. Soft signals that a real person can trip (an old
browser, a privacy tool that strips a header) do not count once there is input, or
a rendered page in a real window. What the script reports from a window without a
screen or a cloud address is not counted either, until there is input.

Declared crawlers are checked against published address ranges for Google, Bing
and OpenAI (`verify-bots.ts`), and every visitor address against the ranges of
AWS, Google Cloud, Oracle Cloud and DigitalOcean (`datacenter.ts`). The server
fetches those public lists at boot and once a day. The address being checked is
never stored, and no visitor data leaves the server. Until a list has loaded it
matches nothing.

### What this cannot tell apart

A headless browser that hides the automation flag and fakes a screen size sends
the same headers as a real one. From a home connection it counts as likely human,
and as high confidence if it also fakes mouse movement.
`apps/web/scripts/analytics-matrix.ts` runs both, along with the other clients,
against a dev stack. The other way round, a person who blocks images and scripts,
or who opens the site over a cloud VPN and touches nothing, is shown as
unconfirmed.

## What an objection does

A request with `DNT: 1`, `Sec-GPC: 1` or the opt-out cookie `lg_optout=1` is never
grouped into a visit. It is counted in one anonymous total (`req`, key
`objection`), or as automation when it says or shows that it is. The script's
events from such a request are discarded. An objection also drops the visit that is
still open for that client, so the pages seen before opting out are not counted
either. The Settings toggle tells the server at once (`{"objection": true}` on
`/api/pulse`), and the script checks the choice again before every send. The cookie is the only cookie the site
sets. Only the Settings toggle sets it. It holds a fixed value and no identifier.

## The counters

Everything stored is a `(bucket, dimension, key) -> count` row. The vocabulary is
in `packages/core/src/visit-dimensions.ts` and `engagement.ts`.

| Dimension | Key | Written for | Grain |
|---|---|---|---|
| `v_class` | the class | every visit | hour |
| `v_reason` | the reason or rule id behind the class | every visit | day |
| `v_auto` | `<family>:<verified\|declared\|likely>` | automated visits | day |
| `v_entry` | first page path | human visits | day |
| `v_exit` | last page path | human visits | day |
| `v_page` | every page path of the visit | human visits | day |
| `v_flow` | `<from>><to>`, page to next page | human visits | day |
| `v_pages` | pages per visit: `1`, `2`, `3`, `4+` | human visits | day |
| `v_time` | visit length, a dwell bucket | human visits | day |
| `v_source` | `search`, `social`, `campaign`, `referral`, `direct` | human visits | day |
| `v_referrer` | a host, `utm:<tag>` or `direct` | human visits | day |
| `v_device`, `v_browser`, `v_os` | a coarse family, no versions | human visits | day |
| `v_goal` | `contact`, `guestbook`, `wave`, `outbound` | human visits with that outcome | day |
| `v_x` | pairs for drill-down: `es\|<entry>\|<source>`, `gs\|<goal>\|<source>`, `ge\|<goal>\|<entry>` | human visits | day |
| `visitors` | `all` | first human visit of a visit key that day | day |
| `req` | the class of the visit, or `objection`, `no_page`, or `visitor_cap` | every request | hour |

A path longer than 120 characters, or one that holds whitespace, `|` or `>`, is
stored as `(other)`. A visit keeps at most 50 pages for flows, and later pages still count
in `v_pages`. `no_page` counts requests from a client that was never served a
page (a dead link, a stray file). `visitor_cap` counts visits whose visitor was
not added to the daily visitor estimate, because that day's set of visitors had
reached its size limit.

The script still writes these dimensions, at hour grain: `tab` (an area became
active), `dwell` (`<area>|<dwell bucket>`), `scroll` (`<area>|<25, 50, 75 or 100>`),
`click` (a named action from a fixed list), `project` (a public repo name),
`viewport` (`mobile`, `tablet`, `desktop`), `visit` (the trigger: `scroll`,
`section`, `dwell`, `click`; it shows that a page was looked at, not that someone used it) and `module` (a module id, once per load). The
server rejects an event whose dimension or key is outside the vocabulary.

The script no longer sends `exit`, `transition`, `session_tabs`,
`session_dwell`, `theme`, `module_entry`, `module_dwell`, `module_flow`,
`module_exit` and `session_modules`, and the server drops them. The server
measures those things itself now. Stored history can still hold them.

The old request dimensions (`path`, `referrer`, `browser`, `os`, `device`,
`bot`, `probe`, `exclusion`, `traffic`, `source`) are not written any more. They
stay in the store and feed the [legacy view](#the-legacy-view).

Dwell buckets are `<5s`, `5-15s`, `15-30s`, `30-60s`, `1-3m`, `3-10m`, `10m+`.

## Day grain and hour grain

Counters that describe people (pages, sources, devices, goals) are stored at day
resolution, in the Berlin day. On a site with a few visits a day, an hourly cell
would describe one visit. Counters about classes and requests (`v_class`, `req`)
and the script's counters keep real hours, because they say nothing about a
person.

A day-grain counter is written into the hourly table under the hour bucket of local
noon of its Berlin day, so rollups and retention treat it like any other row. For
an hour-unit range, the dashboard reads the people lists over the local days that
range touches.

## Two ways to not be a person

The rule table has two parts that matter most, and the order is fixed: the probe
check runs **before** the agent check. The path is the harder signal to forge:
production logs showed secret sweeps arriving as "Googlebot" and "Applebot" asking
for `/.env.bak` and `/api/config`, and a real Googlebot does not do that.

`agent.ts` asks whether a request **claims** to be automated. That catches most of
the volume (Googlebot, uptime pings, `curl`) and misses anything that lies.

`probe.ts` asks whether what it requested **could have been asked for by a person
on this site**. Scanners send a real browser user-agent. There is no PHP,
WordPress or CGI in a Nuxt application, so `/wp-login.php`, `/.env` and
`/wso.php` are not typos: those paths have never existed here. That makes the rule
a statement about this server's routes rather than a guess about intent.

Both checks, and the rest, live in one ordered rule table (`classify.ts`), first
match wins. Every rule has a stable id, and the ids behind a visit's class are
stored as `v_reason`. Beyond the two checks above the table covers:

- headless and automation markers, HTTP-library agents and link-preview fetchers,
- `HEAD` and write methods against a page,
- user agents with no platform, a malformed engine or version, an embedded URL or
  an unknown trailing product,
- the stale browser rule: a browser older than a floor in `STALE_BROWSER_MIN` is a
  scanner replaying an old user-agent pool, because real browsers auto-update,
- a plain-http `Referer` naming this site and listed spam referrers.

`signals.ts` adds the request headers the old log never held: `Sec-Fetch-*`
metadata, `Accept-Language` and whether the request came through the CDN. The rule
ids are `hdr-no-fetch-metadata`, `hdr-no-accept-language` and `not-via-cdn`. A
request that a browser marks as something other than a navigation to a document
(a manifest, an icon, a fetch from a page) is not a page request: it is ignored,
unless it asks for a probe path. These header rules were written without real traffic to test
against. Review the thresholds against the reasons on the dashboard after a few
weeks.

A rule change applies to new traffic only. Counters already stored keep the class
they were given, and history is not rebuilt.

## Naming referrer sources

A visit's referrer is stored as a bare hostname. `out.reddit.com`,
`www.reddit.com` and `old.reddit.com` are three rows and one answer, and `t.co`
doesn't obviously say "X". So hosts are stored raw and grouped when the dashboard
is **read**, against a built-in table (ChatGPT, Claude, Steam, Discord, Reddit,
GitHub, search engines, …) plus any custom rules from the CMS.

Sources come from two places, tag first:

1. **`?utm_source=` on the link** (also `ref`, `from`, `source`). This is the one
   that survives. Native apps (the Discord desktop client, the Steam client, most
   messengers) hand a URL to the browser as a fresh navigation with no previous
   page, so those visits arrive header-less and indistinguishable from someone
   typing the address. A tag answers anyway. The value is attacker-controlled, so
   it is capped to 32 characters of `[a-z0-9._-]` before it becomes a row. The
   query string is read to find the tag and is never stored.
2. **The `Referer` header**, when there's no tag.

Both resolve through the same table, so `?utm_source=discord` and a real referral
from `discord.com` land on one line rather than two. Grouping on read relabels
everything that ever arrived. Unmatched hosts fall through to themselves: an
unrecognised referrer sending real traffic is worth noticing, and it is the prompt
to name it.

## Storage and retention

Counters are written to `analytics_hourly`, keyed by **UTC** hour, so recent data
has hourly resolution and one storage zone. A closed visit is written when it
closes. `analytics_daily`, the old UTC-day table, is no longer written. See
[data-model](./data-model.md) for the table shapes.

The dashboard does not sum `analytics_hourly` live. Jobs in the sync worker
materialize it into two grains in `analytics_rollup` (every dimension and key)
and `analytics_summary` (one additive figure per bucket: the visit classes,
visitors, human pages, goals, the script's counters and the old request figures):

| Grain | Bucket | Kept | Recomputed |
|---|---|---|---|
| `hour` | a UTC hour, `2026-07-17T14` | 14 days | hourly at :05 (current hour and the two before), and 48 hours at the daily job |
| `day` | a Europe/Berlin day, `2026-07-17` | indefinitely | daily at 04:10 Berlin (yesterday and today), and a catch-up at boot |

Every job recomputes whole buckets (delete, then insert, in one transaction), so
it is idempotent and can be re-run by hand with `pnpm analytics:rollup`.
`analytics_rollup_state` records the newest bucket each grain has computed, so a
reader knows what to trust and recomputes the still-open bucket from
`analytics_hourly`.

Retention: hourly rows are kept `RETAIN_HOURLY_DAYS` (default 90). The nightly
maintenance pass (`rollupAndPrune`) drops an hourly row only once its Berlin day is
safely materialized in the day grain, and never half-prunes a day, so history past
90 days survives at day resolution and a 1y range reads real data. Hour rollups
older than 14 days are deleted. The weekday-and-hour heatmap needs hourly rows, so
it is empty for a window that reaches past the hourly retention.

Read path: hour-unit ranges read the hour grain; day-unit ranges read the day grain
when the reader's zone is Europe/Berlin. A day range in any other zone rebuilds
its days from the hourly rows instead, which is limited to the hourly retention
and flagged `range.approximateZone`.

## Which clock the dashboard reads in

Rows are stored in UTC; the dashboard reads them in the owner's zone by default,
with a UTC toggle ([ADR-0016](../adr/0016-analytics-timezone.md)). That split is
not cosmetic:

- **Hour buckets stay UTC.** An hour is an hour in any zone, so only the *label*
  moves. This is done client-side.
- **Day buckets are grouped in the reader's zone, on the server.** A day boundary
  is a wall-clock fact: in Berlin the 22:00 and 23:00 UTC hours already belong to
  the next local day. `substr(bucket, 1, 10)` would file them in the wrong column
  and no relabelling could fix it, so the regrouping is done in JS with
  `zonedParts` (`@lg/db/tz.ts`), the same DST-exact helper the playtime heatmap
  buckets with, applied per instant rather than as a fixed offset.
- **Day windows snap to local midnight**, so the oldest column is a whole day.
  This was a real bug: the window used an *hour* bound while grouping by day, so
  the first day silently lost every hour before the current hour-of-day, up to
  23/24 of itself, varying with the time of day the dashboard happened to be
  open, while the chart drew it as complete.

- **Berlin day buckets are stored, not recomputed per request.** The day grain is
  cut in Europe/Berlin, so a day is 23, 24 or 25 hours long across the DST
  changes, and each hour is bucketed by its own offset rather than a fixed one.
  Readers in Berlin use those rows directly; any other zone falls back to the
  hourly rows and is marked approximate (see
  [Storage and retention](#storage-and-retention)).

The dashboard also compares each headline metric against the window immediately
before it: the same number of buckets, ending exactly where the current window
starts, so the two never overlap. The server computes the delta
(`headline.<metric>.deltaPct`); the client only displays it. When the earlier
window predates the first classified visit (`since`), the comparison is omitted
rather than zeroed, so a new install reads "no earlier data to compare" instead
of −100%.

## What the dashboard shows

The Analytics screen in the CMS reads one report, `GET /api/cms/analytics`
(contract: `packages/core/src/analytics-report.ts`):

- **Headline:** human visits, estimated visitors, pages per visit and the share of
  human visits with interaction, each with its delta and a sparkline.
- **Chart:** visits per bucket by class (high, likely, unknown, automated), with
  buckets that stand far above the rest of the window marked.
- **Who visits:** the split into human, unknown and automated, the requests by
  class (including `objection` and `no_page`), the automated families with their
  verified, declared or likely status, and the reasons and evidence behind the
  classes.
- **Sources and referrers:** by category and by referring site (human visits).
- **Pages and journeys:** per page: views, entries, exits, exit rate and the next
  pages. Then the most frequent page-to-page moves. From the script, pages that are
  nav areas also show area views, median active time and scroll depth.
- **Goals:** contact, guestbook, wave and outbound clicks, each with a rate, the
  top source and the top entry page.
- **Devices:** device, browser, OS and viewport; visit length and pages per visit;
  a weekday-and-hour heatmap.
- **Script:** named clicks, opened projects and sections seen.
- **Insights:** short sentences for a traffic change, a new referrer, a page spike,
  an exit-heavy page and an automation surge.
- **Data notes:** whether the window is measured, partial or not comparable.

See [reference/http-api](../reference/http-api.md) for the response.

## What the numbers cannot tell

- Visitor numbers are estimates. People who share an address and a browser are one
  visit. One person on two devices is two visits.
- A restart ends every open visit. A visitor can be counted twice on that day.
- A visit cannot span midnight (Berlin). A new day starts a new visit.
- Returning visitors across days cannot be measured, because no key outlives its
  day.
- A move to another page inside an open page is seen through the site's own data
  request and through the script. With JavaScript on and the script off, the data
  request alone carries it.
- Open visits are counted when they close, so the dashboard trails real time by up
  to the idle time of 30 minutes.
- The classes are judgements, not facts. The header rules have not been checked
  against real traffic yet.

## The legacy view

Counters from before the first classified visit were counted under the old method:
requests, parsed from the reverse-proxy access log, with the old definitions of page
views, bots and probes. `GET /api/cms/analytics/legacy` serves them as a separate
view with a chart, totals and the top paths and referrers. They are never added to
the new figures. A comparison that would cross the cutover is omitted. The
`legacy.hasData` field of the report tells the dashboard whether to offer the view.
Rebuilding history from a log is gone: the old data is kept as it is.

## Reading it without a mouse

The chart is an SVG with `aria-hidden`, paired with a real `<table>` carrying the
same per-bucket numbers, hidden visually, present in the accessibility tree, and
revealable with a toggle. It used to carry `role="img"`, which makes assistive
tech treat the whole plot as one opaque image and ignore anything inside it, so
the values were mouse-only by construction.

The dashboard in the CMS reads these aggregates over a chosen time window and can
clear a range (which reports how many rows it removed). It's read-only over
anonymous counts. How to turn visit measurement on in production is in
[operations/analytics](../operations/analytics.md).

## What still holds

- **No tracking cookie.** No analytics endpoint sets a cookie. The only cookie is the
  visitor's own opt-out, `lg_optout`, which holds a fixed value.
- **No address, user agent or visit key is stored or logged.** The address is
  processed in memory for the length of a visit and dropped. The API server's
  request log carries no client address.
- **No per-visitor row.** No session id, no stored hash and no analytics table with
  a column that could hold an identifier.
- **The script is silent when it should be.** It sends nothing when Do Not Track is
  set, when the visitor opted out in Settings, in the CMS preview frame, or when the
  site switched it off. The server also discards events from a request with an
  objection.

`apps/server/tests/privacy.test.ts` holds these: no analytics endpoint sets a
cookie, no analytics table has a column that could hold an identifier, request logs
carry no client address, nothing a visit writes holds an address, a user agent or a
key, and the only visitor cookie name is the opt-out.

## The rest of the privacy posture

Contact relays to email and stores nothing. There's no message archive, so
there's little to no personal-data processing. It has a honeypot field and a rate
limit, and it strips CR/LF from the name and email so they can't inject extra mail
headers.

Fonts are self-hosted (Fontsource), so no request leaves the visitor's browser to
a third party. No IP leak, no consent burden.

A short static Datenschutzerklärung ships at `/datenschutz`.

## The Impressum decision

There is deliberately no Impressum. This is a documented, eyes-open risk
acceptance, not an oversight, and it's part of
[ADR-0007](../adr/0007-privacy-by-omission.md).

The reasoning: for a private individual, the Impressumspflicht runs against the
spirit of the DSGVO. It would force publishing a real name plus a ladungsfähige
Anschrift (a P.O. box does not satisfy it) to every visitor and scraper. The owner
prioritises not exposing that data. The acknowledged risk is that a developer
homepage showing work sits close to the geschäftsmäßig line, so the
purely-private exemption under § 5 DDG is not guaranteed to hold, and a missing
Impressum is a known German Abmahnung target. The fallback, if it ever bites or if
the site turns commercial, is to add an Impressum then, ideally with a
Zustellungsbevollmächtigter or c/o address so the home address stays private.

