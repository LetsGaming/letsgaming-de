# 0019: Visits are assembled in memory, in the application

**Status:** Accepted · 2026-12-20 · supersedes [0013](./0013-in-process-log-ingest.md) and the reconciliation model of [0018](./0018-visit-model.md); narrows [0007](./0007-privacy-by-omission.md); changes what the script of [0012](./0012-engagement-analytics.md) sends

## Context

The dashboard read 913 page views for 30 days of production traffic. In the same
30 days the in-page script ran 6 times. Of the 913, 905 had no referrer, 905 were
"desktop" and 408 claimed Linux: automation with a browser user agent, after the
classifier had already removed more than 4,000 requests.

The cause was structural. A log line and a script event could not be joined
([0018](./0018-visit-model.md) ruled out any key), so every figure that describes
people (pages, sources, devices) came from the log, the side that cannot tell a
person from a forged user agent. The script, which can, carried no page or source.
A combined-format log also has none of the request headers that separate a browser
from a program, and the transport (scp, cron, file mode, mount, byte offset) had a
long history of silent failures.

Two more findings came out of the audit: the API server's request log held client
addresses, and the copied access log on the host was never rotated.

## Decision

**Collect in the application.** The web app reports every answered page request to
the API server over the internal network (`POST /internal/hit`, shared key). The API
server sees its own public requests directly. No log file is read.

**Group requests into a visit in memory only.** The key is an HMAC of the client
address and user agent under a random salt that lives in the process and is
replaced every Berlin day and at every restart. A visit closes after 30 minutes
without a request. The key, the address and the user agent are never written to
the store or to a log. A closed visit becomes counters through one function
(`visitCounters` in `@lg/core`), which emits only coarse, allow-listed values.

**Resolve the client from the hop that cannot be forged.** Forwarding headers are
read only when the connection comes from a private address (the site's proxy). The
last X-Forwarded-For entry is the address that connected to that proxy. If it is
inside Cloudflare's published ranges, the request came through the CDN and the
CDN's client header is used; otherwise that address is the client.

**Classify the visit, not the request, and say how sure.** Five classes: human
with high confidence (the page reported interaction), likely human (a browser
navigation with no automation signal), unknown, likely automated (a probe, a
malformed or inconsistent request, a rate no person reaches), and automated
(a user agent that says so, marked verified when its address is in the operator's
published ranges). Estimated human traffic is the first two. Unknown is shown on
its own and added to neither side. Every class stores the rule ids behind it.

**Store what describes people per day, not per hour.** Pages, sources, devices and
goals are written at day resolution. On a site with a few visits a day, an hourly
cell would describe one visit.

**The script reports only what a server cannot see**: that someone is there,
scroll depth, visible time, sections seen, named clicks, viewport class. It carries
no identifier; the server attaches its events to the open visit by the same key.
`ANALYTICS_SCRIPT=off` turns it off.

**An objection is honoured on the request itself.** `DNT: 1`, `Sec-GPC: 1` or the
opt-out cookie (`lg_optout=1`, set only by the Settings toggle, no identifier)
means the request is never grouped. It is counted in one anonymous total.

**Old data stays and is kept apart.** Counters from before the first classified
visit are served by a separate legacy view as requests under the old definitions.
They are never added to the new figures, and a comparison that would cross the
cutover is omitted.

## Consequences

- Visits, entry and exit pages, page-to-page moves, goals and a daily visitor
  estimate exist without JavaScript and without a cookie.
- The address is processed, in memory, for the length of a visit. That is
  processing of personal data under GDPR (Art. 6(1)(f)), and the privacy page says
  so. This is the line [0007](./0007-privacy-by-omission.md) and
  [0018](./0018-visit-model.md) did not cross; it is crossed here deliberately and
  only in memory.
- Visitor numbers are estimates: people who share an address and a browser are one
  visit, one person on two devices is two, a restart ends every open visit and can
  count a visitor twice that day. Returning visitors across days cannot be measured.
- A page changed inside an open page (client-side navigation) is seen through the
  script and through the site's own data request. The site makes that request only
  once per page load, so with the script off or blocked, only the first move inside
  a visit is seen and the pages after it are missing from that visit.
- The web app reports a request from two places: after a response, and when a
  request ends in an error. A page that does not exist and a scanner's probe take
  the second path.
- Rebuilding history from a log is gone. A rule change applies to new traffic.
- The header rules were written without real traffic to test against, because the
  old log never held those headers. Reasons are stored per rule so the thresholds
  can be checked against live numbers.
- The script remains the part a strict reading of § 25 TDDDG may place under
  consent. It is kept as a documented risk acceptance.

## Alternatives rejected

- **Keep the log and add fields to the proxy's log format.** Grouping would need
  the real client address on disk, the fragile transport stays, and the format has
  to be maintained on another host.
- **A stored daily hash** (the Plausible and Umami approach). It gives the same
  numbers and survives a restart, at the price of a pseudonymous identifier in the
  database. Memory is enough for a visit.
- **A per-page token in a pixel or stylesheet URL** to prove a browser rendered
  the page without JavaScript. It is a tracking pixel by another name.
- **A hosted or self-hosted analytics product.** Another service and database for a
  handful of visits a day, and none classifies by this site's own routes.
