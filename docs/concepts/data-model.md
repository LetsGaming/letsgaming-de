# Data model

Three kinds of data live in one SQLite store, kept strictly separate: CMS-owned
content (owner edits), source-owned data (synced from adapters), and analytics
aggregates. Everything human-authored is `Localized`, a `{ "en": "...", "de"?:
"..." }` JSON object, so translating content is a CMS task rather than a schema
change.

The schema is defined by versioned migrations in `packages/db/src/migrations/` (baseline: `0001_init.sql`); that directory is the source of truth.
The tables below are grouped by which kind of data they hold; for exact columns,
read the schema.

## CMS-owned content

Singletons (one row, `id = 1`) hold the scalars and the structure, because
they're edited rarely and are naturally nested, so JSON documents beat a spread
of columns.

| Table | Holds |
|---|---|
| `site_content` | `meta`, `headline`, `lede`, `status`, `bio`, all as JSON |
| `site_ia` | `nav` (the `NavNode[]` tree) and `modules` (the descriptor list) |
| `site_presence` | `show`: which presence categories the widget may reveal |

List-shaped content is stored relationally so CRUD stays clean.

| Table | Holds |
|---|---|
| `projects` | curated project cards; localized `tag`/`description`/`meta`, plus `href`, `featured`, an optional `repo` link to a synced repo, and `sort` |
| `hobbies` | the "off the clock" tiles; localized `title`/`blurb`, an `icon`, a `tone` (purple, coral, mint, or sun), and `sort` |
| `links` | social and contact buttons; localized `label`, `href`, `icon`, `is_primary`, `sort` |
| `now_items` | the "right now" rows; localized `key`/`value` and `sort` |

The nav tree is JSON inside `site_ia` on purpose: editing a nav label is then a
content edit, not a migration. See
[information-architecture](./information-architecture.md).

## The asset library

A central, reusable set of files referenced from anywhere by id. Identity is the
content hash, so the same bytes are stored once no matter how many times they're
uploaded. Design and rationale are in [the-cms](./the-cms.md); the pipeline (hash,
sanitize, lazy variants, serving) is in the same doc.

| Table | Holds |
|---|---|
| `assets` | one row per file: `hash` (sha256, the dedupe key and `UNIQUE`), `kind` (image, svg, gif, pdf, markdown, file), `mime`, `bytes`, `width`/`height`, an optional `slug` for Markdown pages, and metadata (`alt`, `title`, `caption`, `description`) |
| `asset_variants` | cached derived renditions of an image, one row per (`format`, `width`); `format` is webp or avif |
| `asset_folders` | optional nesting for organisation; `parent_id` self-references |
| `asset_tags` | free-form tags, one row per (`asset_id`, `tag`) |
| `asset_usages` | where each asset is referenced (`context` like `gallery:travel`, `hero`, `link:github`, `md:about`), so the CMS can show "used in" and warn before a delete |
| `gallery` | images placed on the site; each row references a library asset via an `asset:<id>` string, belongs to a gallery `module`, and has a localized `caption` |

Content fields that hold an image (the hero portrait, a link's SVG icon, inline
bio images, gallery entries) store an `asset:<id>` reference string. The read API
resolves those to a rendered `<picture>` (or inline SVG) at request time, so the
stored content stays a stable reference and the rendition details live in the
asset layer.

## Visitor-submitted: the guestbook

| Table | Holds |
|---|---|
| `guestbook` | pre-moderated entries: `name`, `message`, a server-assigned `created_at`, a `status` (`pending`, `approved`, `rejected`), and `flags`/`score` |

Cookieless and minimal: name, message, and a server timestamp only. No IP, no
identifier. Nothing is public until `status = 'approved'`. `flags` and `score`
are auto-computed hints that only sort the moderation queue; a human always
decides. The scoring lives in `packages/core/src/guestbook.ts`.

## Source-owned data

| Table | Holds |
|---|---|
| `source_snapshots` | append-only archive: `source_id`, `synced_at`, and the normalized `data` (JSON). Every sync writes one row. |
| `source_current` | one row per source: the latest snapshot, which is what the site reads |

`source_snapshots` is why the store outgrows the public API over time. It holds
all-time totals and long-range trends that GitHub won't hand you directly. It
can't be re-fetched, so it's the thing you back up (see
[operations/backups](../operations/backups.md)). The normalized shapes per source
are in [sources-and-sync](./sources-and-sync.md).

## Observed activity and game metadata

Distinct from source-owned data: these aren't synced from an external API on a
schedule, they *accumulate* (the presence sampler polls Lanyard and records what
it sees), plus a small metadata cache. They're the "past" behind the playtime and
listening modules.

| Table | Holds |
|---|---|
| `presence_sessions` | one row per observed activity session: `category` (game / streaming / music / watching / custom), the `name` Discord reported, `started_at` / `last_seen_at`, and whether the start was exact. The playtime charts (per-game totals, the day ledger, the weekday×hour heatmap) are all queries over this. |
| `music_plays` | one row per Spotify listen: `track_id`, `song`, `artist` (raw), `album`, when it played, and `kind` (`track` or `episode`; podcast episodes are recorded but excluded from every music aggregate). Drives the Listening module's top songs/artists and its day strip; split artists live in `music_play_artists` for counting. |
| `game_images` | the Discord image per game: the `application_id` and raw `large_image` the sampler saw, the first working `image_url` (activity image, then application icon) and `checked_at` of the last failed attempt, retried after 7 days. Merged into the cover map when RAWG has none. |
| `art_overrides` | the images the owner chose for a game, song or artist (`kind`, normalized `key`, `asset_id`). Wins over every automatic image; deleting the asset removes the row. |
| `game_metadata` | cover art + genre per game, resolved by name from RAWG and cached (`name` normalized, `cover_url`, `genre`, `resolved_at`). Decoration only (a per-name lookup, not a source), attached to the playtime shelf by name. |

Like the source archive, `presence_sessions` and `music_plays` can't be re-fetched
(a missed sample is activity that never gets counted), so they're part of what you
back up. `game_metadata` is a rebuildable cache: delete it and the next RAWG sweep
refills it.

## Analytics aggregates

| Table | Holds |
|---|---|
| `analytics_hourly` | `(bucket, dimension, key) -> count`, bucketed by UTC hour. Every dimension lands here first: the visit counters (`v_*`, `visitors`, `req`), the script's events, and the old request dimensions that are no longer written. Counters that describe people are stored under the hour bucket of local noon of their Berlin day. Kept `RETAIN_HOURLY_DAYS` (default 90). |
| `analytics_rollup` | `(grain, bucket, dimension, key) -> count`. The same counters materialized per grain: `hour` buckets are UTC hours, `day` buckets are Europe/Berlin calendar days. What the dashboard's lists and charts read. |
| `analytics_summary` | `(grain, bucket, metric) -> value`. One additive figure per bucket (the five visit classes, visitors, human pages, goals, the script's loads, clicks and sections seen, and the old request figures). Totals, ratios and medians are derived from sums of these. |
| `analytics_rollup_state` | `(grain) -> through, computed_at, approx`. The newest bucket each grain has computed, and whether the day grain holds legacy UTC-day history. |
| `analytics_state` | Unused. It held the access-log byte offset of the old ingest. The table stays in the schema. |
| `analytics_daily` | Legacy. `(day, dimension, key) -> count` by UTC day, for every dimension. No longer written or read. Its history was copied once into the day rollups. |

`analytics_hourly` and the two rollup tables hold every dimension: the visit counters (`v_class`, `v_reason`, `v_auto`, `v_entry`, `v_exit`, `v_page`, `v_flow`, `v_pages`, `v_time`, `v_source`, `v_referrer`, `v_device`, `v_browser`, `v_os`, `v_goal`, `v_x`, `visitors`, `req`), the dimensions the in-page script still sends (`tab`, `dwell`, `scroll`, `click`, `project`, `viewport`, `visit`, `module`), and older rows that are no longer written: the request dimensions (`path`, `referrer`, `browser`, `os`, `device`, `bot`, `probe`, `exclusion`, `traffic`, `source`) and the retired script dimensions (`exit`, `transition`, `session_tabs`, `session_dwell`, `theme`, `module_entry`, `module_exit`, `module_dwell`, `module_flow`, `session_modules`). Key formats, and what each counts, are in
[analytics-and-privacy](./analytics-and-privacy.md#the-counters).

Rollups are derived and recomputable per bucket (`pnpm analytics:rollup`) for as
long as the hourly rows exist. Hour rollups are kept 14 days. Day rollups are kept
indefinitely, and once `analytics_hourly` is pruned they are the only copy of that
history, so they belong in the backup. An hourly row is pruned only after its
Berlin day is stored in the day grain.

No addresses, no identifiers, no per-visitor rows, only counts. How visits are
measured, the visit classes, and the retention are in
[analytics-and-privacy](./analytics-and-privacy.md).

## The content model in code

`packages/core/src/content.ts` defines the shapes the CMS reads and writes.
`SiteContent` gathers `meta`, `headline`, `lede`, `status`, `bio`, `projects`,
`hobbies`, `links`, `now`, `gallery`, and `presence`. The pieces worth naming:

- `SiteMeta`: `{ name, handle, location, role }`, where `location` and `role` are
  `Localized`.
- `Headline`: `{ before, highlight, after }`, each `Localized`; the highlight word
  gets the underline.
- `Status`: `{ verb, now }`, the pulsing "currently building ..." line.
- `Project`: a curated card; its optional `repo` links a synced repo so the card
  can show live stars and freshness.
- `Hobby`, `Link`, `NowItem`, `GalleryItem`: the list entities above.

Prose fields (`lede`, `bio`, project descriptions, "now" values) support a small
safe subset of Markdown, `**bold**` only, rendered without raw HTML, so stored
content can't inject script.

## SiteView: what the frontend actually gets

`resolveSiteView()` in `packages/core/src/resolve.ts` produces `SiteView`
(`packages/core/src/view.ts`), the fully resolved output the read API returns.
Fully resolved means: strings already localized for the requested locale (no
`Localized` left), source data folded in, relative times and heatmap levels
pre-computed, asset references turned into renderable image views. Its shape is
`{ locale, meta, nav, modules, syncedAt }`, where `modules` is a map from id to a
`ResolvedModule` discriminated by `kind`. The kinds match the `ModuleKind` union
(hero, week, areas, featured, playing, recent, activity, coding, projects,
hobbies, now, guestbook, presence, gallery, bio, contact, posts, playtime, music,
wrapped). The frontend walks `nav`, looks up
each leaf's module ids in `modules`, and switches on `kind`. It never learns
where a module's data came from.

## Wrapped settings

`site_content.wrapped` (migration `0010`) is one nullable JSON column on the
singleton content row, the same shape as the music and playtime settings, not its
own table. It holds `{ enabled, everyMonths, forWeeks, fromDate, topCount }`.

NULL reads back as the default (disabled), so the existing row and a fresh install
both work without a data migration.

The retrospective itself is not stored. It's aggregated on read over the closed
period the schedule names (`packages/db/src/wrapped-repo.ts`), so the numbers can't
drift from the plays and sessions they summarize.
