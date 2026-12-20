# Glossary

Terms specific to this project that are easy to misread or would otherwise need a
trip through the code. The general project vocabulary (module, node, snapshot,
store, and so on) lives in [concepts/glossary](./concepts/glossary.md); this page
holds the terms for analytics and the dashboard, plus the two navigation words the
analytics events lean on. Background is in
[analytics-and-privacy](./concepts/analytics-and-privacy.md) and
[ADR 0019](./adr/0019-visits-in-memory.md).

## Navigation and content

| Term | Meaning |
|---|---|
| Area | A page of the site: a nav leaf the visitor switches to. The script's `tab`, `dwell` and `scroll` events are per area. Not the same as a module section. |
| Module section | One `<section class="module-section">` on a page, rendering one module. The script watches these with an `IntersectionObserver`; a module counts as seen once at least half of it (or half the viewport) is visible. Several per area. |

## Counting visits

| Term | Meaning |
|---|---|
| Visit | One client's run of page requests with no gap longer than 30 minutes. Held in server memory while open, and turned into counters when it closes. Never stored as a row. |
| Visit key | An HMAC of the client address and user agent under a random salt, used only to group requests of one visit in memory. The salt changes every Berlin day and at every restart. The key is never stored or logged. |
| Visit class | How sure the server is that a person made the visit: `high`, `likely`, `unknown`, `likely_auto` or `auto`. Stored as the `v_class` dimension. |
| High confidence | Class `high`: no automation signal, and the page reported interaction (scroll, click, a section seen, visible time). |
| Likely human | Class `likely`: no automation signal and no interaction report, but a browser navigation or a functional call from the page. |
| Unknown | Class `unknown`: no evidence either way. Shown on its own and added to neither the human nor the automated side. |
| Likely automated | Class `likely_auto`: an automation signal (a probe path, a malformed or inconsistent request, a rate no person reaches), or a crawler name from an address outside the operator's ranges. |
| Automated | Class `auto`: a user agent that says it is a program. Marked `verified` when its address is in the operator's published ranges, `declared` when nobody can check, `likely` when it did not say or lied. |
| Estimated human traffic | Visits in the classes `high` and `likely`. An estimate, not a count of people. |
| Estimated visitors | The sum of the daily distinct visit keys of human visits (`visitors` dimension). A person on two devices counts twice, and a restart can count one visitor twice. Not comparable across days. |
| Reason | The rule id or evidence name stored with a visit's class (`v_reason`): for example `interaction`, `nav-headers`, `script-ran`, `no-evidence`, `crawler-verified`, `spoofed-crawler`, `rate-limit`, `probe-wordpress`. |
| Goal | A site function that counts as an outcome of a human visit: `contact`, `guestbook`, `wave` or `outbound`. |
| Objection | A request with `DNT: 1`, `Sec-GPC: 1` or the opt-out cookie. It is never grouped into a visit. It is counted in one anonymous total (`req`, key `objection`). |
| Request counter | The `req` dimension: every request, by the class of its visit, plus `objection` and `no_page` (a client never served a page). |
| Script event | A small, already-bucketed report from the in-page script: that someone is there (`visit`), scroll depth, visible time, sections seen, named clicks, viewport class. It carries no identifier and attaches to the open visit in memory. |

## Classifying requests

| Term | Meaning |
|---|---|
| Rule table | The ordered list in `classify.ts` that judges one request by its method, path, user agent and referrer. First match wins. Every rule has a stable id. |
| Header signal | A rule on the request headers a browser sends (`hdr-no-fetch-metadata`, `hdr-no-accept-language`, `not-via-cdn`). A real person can trip some of them, so they count only while nothing shows a person. |
| Stale browser rule | The user-agent rule `ua-stale-browser`: a browser older than a floor in `STALE_BROWSER_MIN` (for example Chrome below 120) is treated as a scanner's replayed user-agent pool, not a person. Raise the floors as real browsers move on. |

## Storage and reading

| Term | Meaning |
|---|---|
| Day grain | Counters that describe people (pages, sources, devices, goals) are stored per Berlin day, not per hour. On a quiet site an hourly cell would describe one visit. |
| Hour grain | Counters about classes (`v_class`), requests (`req`) and the script's events keep real UTC hours. |
| Rollup grain | The bucket size of a pre-aggregated row in `analytics_rollup` and `analytics_summary`. `hour` is a UTC hour (`2026-07-17T14`), kept 14 days. `day` is a Europe/Berlin calendar day (`2026-07-17`), 23 to 25 hours long across DST, kept indefinitely. |
| Measured / not measured | A figure is measured only if its window reaches the first classified visit. Before that, the dashboard says "not measured" instead of showing 0. |
| `since` | The UTC hour bucket of the first classified visit, or null if there is none. It decides measured, partial and not comparable for a window. |
| Legacy view | The separate view of counters from before the first classified visit: requests under the old definitions (page views, bots, probes). Never added to the new figures. |
| Approximate zone | A day-unit range read in a time zone other than Europe/Berlin. Day rollups are Berlin days, so these columns are rebuilt from the hourly rows instead: limited to the hourly retention (about 90 days) and flagged `range.approximateZone`. |
