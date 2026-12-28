# Changelog

All notable changes to this project are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [4.3.0] - 2026-12-27

- **A stricter human count.** A visit counts as human only if a browser showed the page or
  someone used mouse, keyboard or touch. Programs that only copy a browser's headers, headless
  browsers and silent visits from cloud servers now appear as "Unconfirmed", so the figure is
  lower than before. Earlier days keep their old numbers.
- **High confidence means real use.** It no longer counts a page that merely loaded.
- **Visit length** leaves out visits it could not measure instead of calling them short.

## [4.2.1] - 2026-12-21

- **Opting out covers the whole visit.** Turning the statistics off now also drops the visit
  in progress, so pages you saw just before are not counted. Other open tabs stop reporting
  too.

## [4.2.0] - 2026-12-21

- **Your own cover images.** In the admin's page editor, select the Played or Listening block to
  find the "Cover images" card. Choose an image from the library for a game, song or artist, and the site shows it
  everywhere. "Use automatic" removes your choice.
- **Fewer wrong game covers.** A cover from the game database RAWG is used only when the
  game's name matches. Covers found earlier are looked up once more, so a few games may
  switch to their Discord image or an initials tile.

## [4.1.1] - 2026-12-21

- **Top songs** on Home show the listening time they are ranked by, not the play count.
- **German times** write days as "2 Tg." instead of "2 T".
- **The on-air panel** no longer has its own "All games and music" link. The one above
  the lists stays.

## [4.1.0] - 2026-12-21

- **Calmer pages.** The full-width violet band is gone from Home, Code and About. The
  headline on Home is smaller, and all section headings share one size.
- **This week** on Home is two numbers, hours coding and hours playing, each linking to
  its page. The latest GitHub event is no longer repeated there.
- **Games and music** lists games and songs the same way, side by side, and says which
  days it covers.
- **Smaller fixes.** The day names in the play-time grid line up with their rows, the
  wave button reads "Wave hello", and an empty guestbook takes one line instead of a
  headline.

## [4.0.1] - 2026-12-21

- **Wording.** The contact line on About, the guestbook invitation and the message for
  an unreachable Discord are shorter and plainer, in English and German. The German
  label of the plant entry under "Lately" is now "gieße".

## [4.0.0] - 2026-12-21

The public pages have a new look, built around one idea: the site is a channel that
is on air. The violet theme stays. The CMS is unchanged.

### The public site

- **Home opens with a live panel.** Next to the headline, a dark panel says "On air"
  or "Off air", shows the game and the song that are running (or the last ones, with
  their age) and a grid of the hours I usually play, with the current hour lit. With
  no history it says so, and with presence switched off it is not shown.
- **Bigger type and a clear order on every page.** Each section now has one leading
  element: a headline, a cover, a figure or a chart. The page is wider (1240px instead
  of 1040px), and one full-width violet band per page carries the week, the coding
  hours or the contact block.
- **Code** leads with the commits of the year and a full-width contribution chart.
  Projects have large titles, and pinned projects come first.
- **Life**: the presence panel uses the same dark screen, playtime and listening lead
  with one figure, covers are larger, and hobbies are a plain list.
- **About** opens with the first sentence of the bio as a statement. Contact is its
  own band.
- **Forms** show their character limits and their own error messages in English and
  German, including the message for an unreachable server.
- **The light theme has its own design.** It has stronger surfaces and text, and
  keeps the dark panel.
- **Motion**: the first blocks of a page rise in once per load, links and tiles answer
  a hover, and the lit hour in the grid breathes. All of it is off under reduced
  motion.

### Fixed

- **Listening and playtime totals.** A total under 30 minutes was rounded to zero
  hours and shown as "0min". The total is now shown in hours and minutes.
- **Durations** no longer run the hours into the minutes ("7h 28min").
- **German pages** no longer show the English labels of the "Lately" list when the
  stored text has no German version.
- **The API reference** no longer scrolls sideways on a phone.

### Changed for people who edit the design

- The accent is no longer limited to live data. `pnpm lint:design` dropped the
  per-file accent allowance and now rejects a raw gradient outside the token file.
  `apps/web/DESIGN.md` holds the new rules and the measured contrast of the new
  tokens.
- The hero view carries an `onAir` object (last game, last track, the weekday by hour
  play grid). The playtime and music views carry `totalMinutes`.

Analytics now counts human visits instead of requests, and says how sure it is. The
dashboard, the privacy page and the way traffic is collected all changed.

### Visits, not requests

- **Human visits instead of page views.** The web app reports each answered page
  request to the API server, which groups requests into visits in memory. A visit
  closes after 30 minutes without a request. The access log is no longer read.
- **Five confidence classes.** Every visit is high confidence, likely human, unknown,
  likely automated or automated, with the rule ids that put it there. Estimated
  human traffic is the first two. Unknown is shown on its own. A crawler that names
  itself is checked against the operator's published address ranges (Google, Bing,
  OpenAI) and marked verified, declared or likely.
- **A new dashboard.** Headline tiles (human visits, estimated visitors, pages per
  visit, engaged share), a stacked chart by class, who is visiting and why, sources,
  pages with entries, exits and next pages, journeys, goals (contact, guestbook, wave,
  outbound), devices, a weekday and hour heatmap, and short insights.
- **A legacy view.** Counts from before the first classified visit stay, as requests
  under the old definitions. They are never added to the new figures, and a
  comparison that would cross the cutover is left out.

### Privacy

- **The visitor's address is processed in memory only**, for the length of a visit,
  and is never stored. The grouping key is an HMAC under a random salt that changes
  every Berlin day and at every restart. The API server's request log no longer
  holds client addresses.
- **The opt-out is a cookie** (`lg_optout`, fixed value, no identifier), set only by
  the Settings toggle. Do Not Track and Global Privacy Control are honoured on the
  request itself: such a request is never grouped and is counted in one anonymous
  total.
- **The in-page script sends less.** It reports only what a server cannot see:
  presence, scroll depth, visible time, sections seen, named clicks and the viewport
  class. `ANALYTICS_SCRIPT=off` turns it off.
- **The privacy page is rewritten** to match, and ADR 0019 records the decision.

### Breaking and operational changes

- **New environment keys:** `ANALYTICS_INGEST_KEY` (shared key; unset turns visit
  measurement off), `ANALYTICS_EXPECT_CDN` (marks page requests that did not come
  through Cloudflare as automation; keep it off when the proxy replaces its peer
  address with the CDN's client header, for example nginx `real_ip`) and
  `ANALYTICS_SCRIPT`. The web service now needs `ANALYTICS_INGEST_KEY` too.
- **The reverse proxy must pass `X-Forwarded-For` with its peer appended.** Deny
  `/internal` on the public host: `POST /internal/hit` is only for the web container.
- **Removed:** `ACCESS_LOG`, `ACCESS_LOG_DIR` and the `/logs` mount,
  `scripts/ingest-analytics.sh` and its cron entry, and the commands
  `pnpm analytics`, `pnpm analytics:rebuild` and `pnpm analytics:reclassify`
  (`pnpm analytics:rollup` stays). The pair counters and cross-filtering are gone.
  Rebuilding history from a log is no longer possible.
- **The response of `GET /api/cms/analytics` changed** to the visit report. The old
  figures are at `GET /api/cms/analytics/legacy`.
- **Script dimensions retired:** `exit`, `transition`, `session_tabs`,
  `session_dwell`, `theme`, `module_entry`, `module_dwell`, `module_flow`,
  `module_exit` and `session_modules`. The server rejects them. Stored history keeps them.
- **Open visits are counted when they close**, so the dashboard trails real time by up
  to 30 minutes. A restart ends every open visit.
- **Review the classification thresholds against real traffic after deploy.** The
  header rules were written without real traffic to test against.

## [3.0.0] - 2026-11-19

A rework of how the site looks and reads, with Home rebuilt to carry the page. This
is a major release because two module kinds are gone and the Home layout is migrated
on the first boot (see "Home carries the page").

### Home carries the page

- **One scroll, in three beats.** Hero, a "This week" sentence, Featured, games and
  music, the latest GitHub events, then the guestbook. The sentence is built from
  live data in the visitor's language ("I coded for 28.3 hours (46% TypeScript) and
  played for 11.4 hours."), with each number linked on. A clause whose source is
  stale, failed or empty is left out, and the module says why.
- **Breaking: the `teasers` (Areas) and `glance` (At a glance) module kinds are
  removed.** Their facts moved into the new `week`, `playing` and `recent` modules.
  The first boot with this version drops the two from a stored layout and adds the
  three. A Home order customised in the CMS is reset to the new order.
- **The hero leads with the live status**, one primary button, GitHub and Contact as
  quiet links, and the wave as a bordered button. The lede is shorter and no longer
  carries the apprenticeship title (the About bio still does).
- **Contact sits beside the bio on About**, the Code "This week" card puts its summary
  beside the bars, and the Life modules are grouped by meaning.

### A design system that is checked

- **One violet hue in three tiers** (room, data, signal), AA contrast in both themes.
  The signal colour means "now" and nothing else.
- **`pnpm lint:design` runs in the build** and fails on the rules a grep can decide:
  no middle dots, uppercase labels or arrows on links, mono only for synced numbers,
  and the accent held to a per-file allowance. Comment dashes are checked too.
- **Accessibility pass.** Skip link, 24px targets for a pointer and 44px on touch,
  a settings modal that traps and returns focus, and `pnpm --filter web audit:a11y`
  to measure all of it in a real browser.
- **Fonts: Archivo, Atkinson Hyperlegible Next and Atkinson Hyperlegible Mono.**

### Life in three forms

- **Time played is a cover wall**, **Listening is a typographic list**, and **Wrapped
  is a poster**. The weekday by hour heatmap sits behind a disclosure.

### Every data state is real

- **A `failed` state exists and is produced.** The resolver reads `sync_status`, so a
  module whose last sync failed shows the last good copy and says so.
  `scripts/dev-force-state.mjs` forces any state in a dev session.
- **Found and fixed:** the Code feed's "show more" control had stopped rendering
  because of a malformed tag. It has a test now.

### German reads as German

- **Numbers and ages follow the locale** ("28,3 Std.", "vor 2 T"), the coding range
  and event text are translated, and the wave reads "Hallo sagen".

### Measurement that can answer "do visitors leave Home"

- **The hero is tracked** like every other module, and the hero and Areas clicks are
  split per destination. The old `hero-cta` and `teaser` keys stay valid.
- **The CMS analytics panel shows** the share of completed visits that reached a
  second area, where visitors go next, and where visits end. The data was collected
  before and never shown.

### Housekeeping

- Comments, docs and this changelog no longer use em or en dashes.
- `apps/web/DESIGN.md` is the written design system, and `docs/research` holds the
  research, the copy sheet and the critique behind it.

### Earlier work in this release

### Two "see all" links start counting

- **`project-more` and `glance-more` are click actions.** Featured and Glance both
  emitted them, the allow-list held neither, and the ingest validator drops a click
  key it doesn't know, so those two links have been reporting zero the whole time,
  not few. The call sites live in templates, which only `vue-tsc` checks and the
  Nuxt build doesn't run, so the type error sat on `main` without a red build until
  the separate typecheck step ran.
- **The unemitted generic `more` is gone.** Nothing ever sent it, and leaving it in
  is a trap: it typechecks at a call site, ingests fine, and lands in the CMS as a
  bucket that can't say which link earned it. A "see all" link gets its own key.

### The blog editor can create a post, and open one

- **A post's slug is saved.** `PATCH /api/cms/assets/:id` whitelisted the fields it
  would accept and `slug` wasn't among them, so the CMS's rename step was dropped
  and answered `200` with the unchanged asset. Posts kept the slug the *upload* had
  derived from the filename, never picked up the `blog/` prefix that makes them
  posts, and so never appeared in the Blog list, while the editor asked for them
  under the slug it believed it had set and got a 404 that pointed at the reader.
  The accepted fields are now one list in `@lg/core` that both ends import.
- **Renaming onto a taken slug is a `409`**, not a silent suffix and not the `500`
  the UNIQUE column would otherwise produce. Re-saving a post under the slug it
  already owns is not a collision with itself.
- **The editor reads drafts.** It used to fetch the public `/md/<slug>` route, which
  404s a draft without a preview token that nothing mints and the CMS never held,
  and every new post is born a draft, so the editor could only open posts that no
  longer needed editing. It now reads by id over the CMS API
  (`GET /api/cms/assets/:id/content`), which also hands the panel a preview token,
  so the Preview button opens the draft you're looking at. The public read path is
  untouched and exactly as strict as it was.

### Wrapped: a retrospective that shows up on a schedule

- **A periodic look back at what you listened to and played**, in the spirit of
  Spotify Wrapped, built from the plays and sessions already recorded: top songs,
  artists and games over the stretch that just ended, plus the hours behind them.
- **It isn't always there.** The CMS sets a recurring schedule (every N months, for
  M weeks, from an anchor date), and outside that window the module is *absent from
  the resolved view*, not hidden by the client. Same guarantee a draft area gets:
  there's no markup to read in the page source. The schedule is a pure function
  (`wrappedWindow`), so the view builder and the resolver can't disagree about
  whether it's open, and it's testable without a clock.
- **The numbers are a fixed retrospective, not a rolling count.** Each window sums up
  the cycle that just closed, so they don't drift while the window is open. Month-end
  anchors clamp (Jan 31 + 1 month is Feb 28, not Mar 3), and the period bound is
  exclusive so two consecutive windows can't both claim the same play.
- Hidden activities are left out of the games list, the same as everywhere else,
  filtered before the list is trimmed, so a hidden game can't quietly eat a slot.

### The site is in German as well as English

- **The whole page reads in German, not just the parts stored in the CMS.** Content
  was always `Localized` and translatable in the CMS, but the text the components
  emit themselves ("show 3 more", "Nothing played this day", "last 14 days", the
  footer) was hardcoded English, so switching language left half the page in the
  wrong one. Those strings now come from a typed EN/DE catalog in `@lg/core`
  (`ui-messages.ts`), looked up against the locale the server actually rendered in.
  German plurals get their own forms, because "1 Song / 2 Songs" and
  "1 Künstler:in / 2 Künstler:innen" don't come out of one string.
- **A missing translation is a build error, not a stray English word.** The catalog's
  key set is derived from the English one, so adding a string forces both languages
  and a typo in either fails to compile.
- Content with no German value still falls back to English, so translating headings
  and bio text stays a CMS task rather than a deploy.

### The web app runs on Nuxt 3

- **`apps/web` moved from Astro + Vue islands to Nuxt 3** ([ADR-0015](./docs/adr/0015-nuxt-migration.md)).
  Everything the old setup did well is intact: SSR resolves the `SiteView` per request
  by reading the store directly (no HTTP hop), `/docs` and `/datenschutz` are still
  prerendered, and the API stays a separate service. What's gone is the seam: one
  link component instead of two, no `client:*` directives, and shared state on Nuxt's
  own `useState`. `apps/server` and every package are untouched.

### Under the hood

- **The web app's code moved back under `apps/web/src/`.** The Nuxt migration had
  flattened it to the app root (Nuxt's default); `srcDir` restores the tree the repo
  had before, which keeps diffs against git history readable. `serverDir` is set
  explicitly rather than left to a default that has moved between Nuxt majors: a
  silently-unfound `server/` takes the API routes and the SSR loader with it.
- **The docs were checked against the code and corrected.** A stale path, a module
  list that predated Wrapped, and a "German is a content task later" framing that
  stopped being true once the UI catalog shipped. `concepts/localization.md` is new;
  so is coverage of the Wrapped schedule, its settings column, and the two new API
  routes. Adding a module now documents the `PANEL_FOR_KIND` step people meet as a
  compile error.
- **`wrapped` was missing from `MODULE_KIND`** (the canonical kind list) even
  though the resolver and the view union already knew about it. Found by reading the
  docs against the source, which is the sort of thing that pass is for.

- **Analytics stopped counting asset requests as page views.** The filter that drops
  non-page paths still matched Astro's `/_astro/` bundle prefix; Nuxt serves from
  `/_nuxt/`.
- **Duplication removed where a fix would otherwise have to be made twice:** the music
  and playtime day-clients were the same file with one word changed (now one
  `fetchDay`), both day routes repeated the same timezone resolution (now
  `day-request.ts`), and the CMS panels hand-wrote the same localized-input binding
  fourteen times and the same reorder/delete/save row three times (now `LocalizedField`
  and `ListItemActions`).

### /life: activity in the right timezone

- **The day strips, the "when I play" heatmap, and the per-day drill-in bucket in the
  owner's timezone, exact across DST.** They aggregate from the raw observed sessions
  (stored UTC) in a named zone via `Intl`, so each session is credited to its own local
  day and hour: a summer session at CEST and a winter one at CET land where they
  actually happened, not an hour off. The heatmap also spreads a session across every
  hour it spans, not just the one it started in. The owner's zone is `TZ` (default
  `Europe/Berlin`); rarely changes for one owner, so it's an env var, not a stored
  setting.
- **"When I play" can be read in the owner's time or the visitor's own.** A toggle in
  the card header re-requests the heatmap bucketed in the chosen zone, and hides itself
  when the visitor is already in the owner's zone (so the owner never sees it). The
  module and day endpoints take an optional `?tz=`, off the same raw-row aggregation,
  so the zone is a parameter end to end and both views are exact, not a rotation of a
  pre-collapsed grid.

### CMS

- **Rearranging modules in the sidebar updates the preview.** The canvas renders a
  server-resolved snapshot, and only the canvas's own drags asked for a fresh one, so
  a sidebar drag, the ↑/↓ buttons and the area dropdown all changed the layout while
  the preview kept showing the old one. The refresh now hangs off the single layout
  primitive every one of those paths already went through.
- **A one-click sign-in for local development.** Looking at the editor on localhost no
  longer needs a GitHub OAuth round-trip. The route isn't registered when
  `NODE_ENV=production`, answers loopback callers only, and the button is compiled out
  of production builds: three independent guards, because an auth bypass should be
  impossible to reach rather than merely hidden.
- **Played has its own list-limit widget, separate from Listening.** The two modules
  no longer share a single limit: each carries its own "always show" / "show at most"
  under Widgets, so their lists can differ. The cap is enforced server-side (the client
  never receives rows past it); the "games played" headline stays the true total even
  when the list is trimmed.
- **The Presence panel reads at a glance.** The two look-alike category grids (show
  live, record to history) are now one table: a row per category with a *Show* and a
  *Record* switch, so the two independent axes are obvious instead of easy to confuse.
- **"Keep history for" has finer choices**: Forever, 2 years, 1 year, 6 months, 3
  months, 1 month, so a short trail is a real option, not just "keep it all or a year".
- **"Hidden games" is now "Hidden activities" and applies to more than games.** A hidden
  name is dropped from the live widget *and* the playtime charts whatever its category
  (a game, a stream, a show), matched case-insensitively. (Placeholder is a concrete
  example now, e.g. `R6`.)
- **The layout editor's drag-and-drop moves the module you actually grabbed, and can
  hide one.** SortableJS reported drop indices that counted each area's non-draggable
  header row, so every drag landed one position off: it moved the wrong module, and
  dragging onto Unplaced silently did nothing. Indices are now counted among the
  draggable rows only.
- **The move rail shows every page, including the one open on the canvas** (marked
  *editing*, rather than hidden), and each module carries a dropdown to send it to
  another page or hide it. This is the reliable path on touch, where dragging between lists is
  fiddly.

### Refactors

- **Music and Playtime share their strip, timeline, and heatmap wiring** instead of
  mirroring it: the fortnight day-strip and day drill-in are one composable, and the
  ranked row, stat tile, and heat strip one component apiece.
- **Every capped list (the top songs/artists list, the top-games list, and both
  per-day drill-ins) shares one "show N, expand to the cap, then say how many the
  limit hid" composable**, so a change to that behaviour happens in one place instead
  of being reimplemented per section.

### Fixes

- The heatmap grid lines up with its day labels and hour axis; hobby cards reflow to two
  columns on a narrow screen.
- **Drilling into a day on Listening or Played now respects the list's cap.** The day
  panels used to expand to every track or game for that day, ignoring the limit; they
  now show at most `maxCount` with an "and N more" note for the rest. Like the
  headline lists, the cap is enforced **server-side**, so the browser is never sent the
  rows the limit hides. The day endpoints return the top-N (aggregated per view) plus
  the true totals for the note, never the whole day.

## [2.0.0] - 2026-07-19

A ground-up rework. The design is decided rather than inherited, the areas became
real routes, `/life` gained self-tracked playtime and listening, the data sources
moved off Steam, and the load-bearing seams (SSR, the API boundary, the CMS) were
rebuilt with enforcement so they can't quietly rot again.

### Design and information architecture

- **Areas are routes**: `/`, `/code`, `/life`, `/about`, not hash tabs. Each page
  ships only its own HTML, per-area OG cards work, and navigation is real (crawlable,
  middle-clickable); client-side transitions keep it from reloading the shell.
- **The design system is decided, not ported from the prototype**, and enforced so it
  stays that way. Purple means *now* (live data, the one primary action, the focus
  ring) and nothing else (145 references in `app.css` → 3 selectors). Colour is
  imported from real data, never invented; a card is one subject; elevation on dark is
  surface lightness, not shadow. Rationale in `docs/concepts/design-system.md`.
- **IA:** Work → Code (every repo there is a hobby), highlights folded into activity, a
  hidden markdown-backed Blog (`/md/blog/<post>`), and **staleness as a first-class
  state** (`fresh | stale | empty | failed | never`) on every source-fed module, with
  an empty state for every section, not just some.
- **Motion pared to what earns it**: tilt, staggered entrances, and the mobile drawer
  removed; four labels always fit at 380px.

### /life: self-tracked history

- **"Right now" is present-tense only**: the live dot, identity, current activity. The
  accumulated history split off into its own modules.
- **Playtime**: a fortnight day-strip, a top-games list, a per-day drill-in, and a
  weekday×hour "when I play" heatmap, all from **observed Discord sessions**. A sampler
  records sessions idempotently (keyed by `started_at`, so retries and overlaps can't
  inflate a total). This is accumulated history, not a re-fetchable source, so it lives
  with analytics, not the sync worker. It covers games Steam never sees.
- **Listening**: the same shape for Spotify: top songs, artists, and albums plus a
  per-day timeline, from the Discord Spotify presence. Album art through the media proxy;
  a lettered monogram where there's none. Honest about what Discord can't give: no
  genre, no podcast-vs-music split, no columns pretending otherwise.

### Data sources

- **Steam dropped and parked.** Playtime is Lanyard-observed now: one consistent
  measurement across every game, covering the non-Steam titles Steam never knew. The
  Steam client stays buildable and under test, but off the registry and the request
  path, revivable from a known-good base.
- **Game cover art and genre from RAWG** (cross-platform, matched by name), resolved on
  an hourly sweep, cached, and re-served through the media proxy. Optional:
  `RAWG_API_KEY` turns it on; without it, monograms and no genre.

### Architecture and correctness

- **SSR reads the store directly.** The per-render `fetch` to the API is gone; the web
  app opens SQLite **read-only** and builds the view in-process with the same
  `buildSiteView` the API uses. WAL keeps the reader live as the sync worker writes.
- **The API boundary has a contract.** `@lg/core/api.ts` describes every endpoint; both
  ends import it and the server's routes are typed to return it, so drift fails the
  typecheck. API-boundary casts 8 → 0, string-to-domain casts 6 → 0.
- **Vocabularies are values, not just unions** (`ASSET_KINDS` + `isAssetKind`, …), so
  every boundary that needs to *check* one has a predicate rather than a cast.
- **Content has history.** Every CMS write archives into `site_content_revisions` inside
  the caller's transaction: a rewritten bio can no longer exist nowhere else. Restore
  writes forward and is itself archived.
- **CMS operations are named for what they do**: one `moveModuleTo` primitive backs the
  ↑/↓ buttons, the area dropdown, and a **drag-and-drop visual editor** that renders the
  real sections and edits a module in place (keyboard path kept). The old cross-document
  iframe canvas and its postMessage protocol are gone.
- **Modules refresh in place**: playtime and music poll like presence via a single
  `GET /api/module/:id` that resolves the same SiteView, so there's no parallel slice to
  drift.
- **One visual language for activity**: the daily timelines and the contribution /
  weekday-hour grids all draw from one `HeatGrid` (with an optional selectable mode); the
  bespoke bar-strip CSS is gone.

### Refactors

- **`useCms` split 1264 → 635 lines** into four focused composables
  (`usePresenceSettings`, `useGuestbookMod`, `useAnalytics`, `useLayoutEditor`), each
  owning its own lifecycle; the existing test suite passed unchanged, which is the proof
  behaviour held.
- **Section styles scoped**: section-specific rules moved out of the 1200-line global
  `app.css` (down to 861) into each component's `<style scoped>`, ending the specificity
  war the deleted iframe once existed to escape.
- **Shared UI extracted**: `HeatGrid`, `RankedRow`, `StatTile`, `HeatStrip`,
  `LanguageBars`, `useDayDrill`, `useLedgerStrip`; Listening and Playtime are built from
  the same pieces.

### Privacy

- **All third-party images are proxied server-side**: Discord avatars/art, RAWG covers,
  Spotify covers, so a visitor's IP never reaches those CDNs. The proxy fetches only
  from a fixed https allow-list, refuses redirects, and caps size (SSRF-safe); an
  art-less game gets a generated labelled tile.
- **Analytics count people, not bots**, cookieless and PII-free: the IP is dropped at
  parse time, self-identifying non-humans are bucketed out of the real stats, and page
  views (a ceiling) are separated from confirmed JS visits (a floor) with no join.

### Tooling and enforcement

- **Two new build gates**, same argument as the existing nav lint: `lint:tokens` fails
  the build on any `var(--x)` that resolves to nothing (CSS never errors on its own), and
  `vue-tsc` typechecks the `.vue` files `astro check` never did, which immediately caught
  two latent null derefs.
- **`canPublish(nav, id)`**: one implementation behind both the build-time nav lint and
  the runtime CMS visibility toggle.
- **A hand-authored OpenAPI 3.1 spec** (`openapi.yml`), parsed at build and rendered as
  an in-site `/docs/api` page, with no Swagger CDN, no client-side spec fetch.
- **Dockerfiles rebuilt** multi-stage around `pnpm fetch` + prune-to-`/prod`, for
  dev-dependency-free runtime images.
- **Versioned, forward-only migrations** (`schema_migrations`, per-migration
  transactions, checksum verification) replaced the re-exec'd `schema.sql`; `busy_timeout`
  and `synchronous=NORMAL` added at open, and every DB read is mapped through a checked
  reader (zero force-casts in `@lg/db`).

### Dependencies

- Added: **`vue-tsc`** (typecheck `.vue`), **`sharp`** (image processing), **`nanostores`
  + `@nanostores/vue`** (cross-island state), **`sortablejs`** (drag-drop, admin chunk
  only), and **`yaml`** (dev, build-time OpenAPI parse).


## [1.1.0] - 2026-07-11

Content & CMS expansion: a central asset library, a sectioned admin with live
preview, new sources and sections, a guestbook, on-site docs, and bilingual content,
all still self-updating with no rebuild.

### Features

- **Central asset library** (replaces the flat "Media" model). Upload images, SVGs,
  GIFs, PDFs and Markdown once, deduped by content hash, with responsive WebP/AVIF
  variants generated lazily and cached, then reference them anywhere. Folders, tags,
  search, alt/caption metadata, and "where used" (delete warns first). SVGs are
  sanitized and inlined for `currentColor`; Markdown publishes at `/md/<slug>`, PDFs
  get a download link. Link icons, the hero portrait, and inline bio images all draw
  from it, and galleries pick from it (usage tracked). Drag-and-drop upload and a
  type-scoped picker (`asset:<id>` references resolved server-side, `/assets/<id>`
  serving).
- **Multiple named galleries**: create/delete gallery instances (positioned via
  Layout, the built-in one protected), images scoped per gallery with an alt-text
  field distinct from the caption.
- **Sectioned CMS admin** (WordPress/Typo3-shaped). A grouped left-hand module menu
  replaces the flat tab row; the catch-all Content tab splits into Site identity /
  Home intro / About / Presence. A **Dashboard** shows at-a-glance counts + a "needs
  attention" note, and a **live preview beside the editor** reloads on save and
  follows the area you're editing. Layout can move a module to another area or hide
  it (nav-lint keeps an area non-empty). Preview traffic stays out of analytics.
- **Discord presence widget** (Lanyard + Steam hybrid). The server applies the
  owner's category allow-list and exposes only the permitted result at
  `/api/presence`. The browser never receives the Discord id, the category list, or
  any disabled activity. Categories are toggled in the CMS (no redeploy).
- **Wakapi source** (coding time by language, LAN-only) and **GitHub "Recently
  shipped"** (releases / merged PRs / gists as one newest-first feed), both standard
  source adapters (fetch → normalize → store → SiteView) with deterministic dev
  mocks, placed via idempotent IA reconciliation.
- **Guestbook** (cookieless, pre-moderated). Honeypot + per-IP rate limit, stored
  minimally (name, message, server timestamp, no IP), with a tested auto-flag
  heuristic that only *sorts* the CMS moderation queue. Approved entries render above
  the signing form.
- **On-site documentation at `/docs`**: the repo's markdown, prerendered with a
  sidebar nav tree, Shiki-highlighted code, and the site's design tokens; adds no
  runtime JS. Intra-doc links rewritten to `/docs/<slug>`.
- **Language switch (English / Deutsch).** Cookieless; SSR picks the locale from
  `?lang` → `Accept-Language` → English, the read API localizes the whole SiteView,
  and untranslated fields fall back to English per-field.
- **Self-populating traffic analytics.** Top paths / referrers / browsers / OS /
  devices are ingested from a configured `ACCESS_LOG` in-process every 5 minutes
  (incremental, idempotent, IP never stored) and bucketed by UTC hour; a nightly job
  rolls buckets older than `RETAIN_HOURLY_DAYS` (default 90) into daily rows and
  prunes the raw hourly. Dashboard gains a **Page views** metric.

### Dependencies & build

- **`pnpm audit` is now clean** (was 2 critical · 4 high · 8 moderate · 2 low):
  happy-dom 15→20, vitest 2→3, nodemailer 7→9, node-cron 3→4, plus a pnpm override
  forcing patched esbuild (≥0.28.1).
- **Prod-pruned runtime images** via `pnpm deploy --prod`: dev tooling (and its
  advisories) no longer ship; the server image drops from ~304 MB to a ~35 MB prod
  tree.

### Fixes

- **Sync runner:** import `ScheduledTask` as a named type (node-cron 4 no longer
  exposes it under the `cron` namespace).
- **CMS:** new hobby/link/now rows get a unique (timestamp-suffixed) id, fixing a
  primary-key collision when adding two rows before renaming either.

## [1.0.0] - 2026-07-08

First stable release. The full vertical slice (GitHub + CMS → store → resolve → read API →
SSR site) runs in production behind Cloudflare + a reverse proxy, self-updating with no rebuild.

### Content & front end
- **Projects are GitHub-driven**: pinned repos first, then most-recently-updated (forks/archived
  excluded), each linking to its real repo. Replaced the hard-coded seed projects.
- **Working contact**: the hero "Get in touch" jumps to a real contact form that posts to the
  no-store email relay; section-to-section navigation for internal anchors.
- Favicon, expanded social-icon set (x, linkedin, mastodon, youtube, discord, instagram, bluesky,
  globe), a "view all repos on GitHub" link, dimmed the purple glow, fixed the contributions
  calendar sizing, removed dev placeholder copy.
- **Settings modal** (replaces the bare theme toggle) with theme selection and a privacy/analytics
  opt-out, extensible for future settings (e.g. language).
- Light-theme accent colours (`purple-br`, `coral`) darkened to meet **WCAG AA** for link/error text.

### Analytics
- Cookieless, identifier-free **engagement analytics** (beacon → `/api/pulse`): section views,
  transitions, dwell (bucketed), scroll depth, named clicks, project opens, coarse viewport,
  visit length, theme, stored **hourly**.
- CMS dashboard: **stacked composition chart** with metric switcher (sections/clicks/visit length),
  hourly/daily resolution, range presets (24h/3d/7d/30d), and **clear-by-range** (last hour … all).
- Honors **Do-Not-Track**; visitor opt-out persists locally. Log-based analytics unchanged
  (day-bucketed, IP dropped at parse).

### CMS
- Removed the redundant projects editor (GitHub-driven); added an in-app guidance note.
- **Fixed delete** (was crashing on a ref/array mix-up, so deletion never worked) and added **↑/↓
  reorder** for links, hobbies, and now-rows.
- Bearer token moved to `sessionStorage`.

### Security & dependencies
- Boot-time config validation refuses an empty/default cookie secret when the CMS is enabled;
  empty-string-aware env reader; CORS never reflects an arbitrary origin with credentials; OAuth
  `state` CSRF protection; render-time `href` scheme guard; security headers; contact rate-limiter
  keyed on the real client IP with bounded memory.
- Upgraded **astro 5 → 6**, **@astrojs/node 9 → 10**, **nodemailer 6 → 7** (clears the known
  advisories); Dockerfiles use `--frozen-lockfile`, run as non-root, and copy with `--chown` to
  avoid a heavy extra layer.

### Ops & quality
- **Automated backups** (`scripts/backup.sh`) and the **analytics ingest** (`scripts/ingest-analytics.sh`)
  are now committed and documented.
- Cloudflare named as a processor in the Datenschutzerklärung (IP processing, EU-US DPF transfer).
- Tests: server routes (auth, CORS, media traversal, contact, tracking, clear), engagement
  vocabulary, and a **web render smoke test** (vitest + happy-dom) that catches blank-page / render
  regressions. ~50 tests, typecheck + nav-lint green.

### Known deferrals (post-1.0)
- **Impressum**: deliberately omitted for now (note: legally required for a public German site).
- Nav-label editing in the CMS (data layer supports it; deemed non-essential, labels are stable).
- Playwright end-to-end / hydration test (the smoke test covers component rendering, not full
  SSR-hydration).
- CI actions pinned to SHAs (Dependabot covers action updates weekly).
