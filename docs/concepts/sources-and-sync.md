# Sources and sync

A source is any external integration that feeds the site through one contract.
There are two today: GitHub and Wakapi. They sit behind one interface, so adding a
third is an adapter plus one line in the registry, and nothing downstream changes.
(Game metadata also comes from an external API, RAWG, but it isn't a source. See
[Game metadata](#game-metadata-not-a-source) below.)

## The contract

Every source implements `Source<Raw, Normalized>` from
`packages/core/src/source.ts`:

```ts
interface Source<Raw, Normalized> {
  id: SourceId;                      // "github": the store key, the SourceData field
  schedule: string;                  // cron-ish interval the worker reads
  ttl: number;                       // how long the answer stays true (from SOURCE_TTL)
  fetch(): Promise<Result<Raw>>;     // hit the external API; a typed failure, never a throw
  normalize(raw: Raw): Normalized;   // map to the common shape stored in the DB
  enrich?(n: Normalized): Promise<Normalized>;  // optional async pass (see ADR 0005)
}
```

`targetArea?: string` used to sit in this list. Nothing ever read it, and by the
time it was removed two of the three adapters still declared `targetArea: "work"`,
an area renamed to `code` months earlier. That it could be wrong for that long
without anything noticing is the argument for deleting it: a field nothing reads
is a comment, and this one had gone stale like one. Placement is the nav tree's
job anyway (a leaf's `modules`), which is why a module descriptor carries no area
of its own either.

Two properties earn their keep. `fetch` and `normalize` are split so normalization
stays pure and unit-testable, and so a mock can reuse the same `normalize`. And
only the normalized shape ever crosses the store, the API, and the frontend. A raw
API response never leaks past `normalize()`. This is
[ADR-0005](../adr/0005-source-contract.md).

## Real versus mock

The registry (`packages/sources/src/registry.ts`) picks adapters by
configuration, and both the real adapter and its mock emit the same normalized
shape, so the rest of the system can't tell them apart.

- GitHub registers the real GraphQL adapter when `GITHUB_TOKEN` is set, and the
  deterministic mock otherwise, so the site renders end to end offline with zero
  config.
- Wakapi registers the real adapter only when its credentials are set. In
  development (`NODE_ENV` is not `production`) an unconfigured source falls back to
  its mock; in production an unconfigured source is simply absent, and its module
  shows nothing.

Which variables activate which source is in
[reference/configuration](../reference/configuration.md).

## The normalized shapes

These are the only shapes anything downstream sees. Fields are described here;
the exact types are in `packages/core/src/source.ts`.

GitHub (`GitHubData`): headline `stats` (repo count, commits this year, all-time
commits, longest streak), `languages` by percentage, a per-day `contributions`
array accumulated over time, an `events` feed, and optional `repos`, `pinned`,
`releases`, `mergedPrs`, and `gists`. All-time commits are summed across every
contribution year because GitHub exposes no lifetime total. The `repos` list
drives the Projects section directly (pinned first, then most recently updated)
and enriches curated cards.

Wakapi (`WakapiData`): a human `range` label, `totalSeconds` tracked in that
range, and coding time by `language` as seconds plus percentages. Wakapi is
LAN-only; the worker reaches it over the local network, so nothing is exposed to
the internet.

## Game metadata (not a source)

The playtime module's recently-played games show cover art and a genre, resolved
by name from RAWG (a cross-platform game database). RAWG is deliberately **not** a
`Source`: a source produces one whole-integration snapshot per poll, but game
metadata is a per-name lookup: resolve "Palworld" once, cache it, reuse it. So it
sits beside the contract rather than inside it: a small adapter
(`packages/sources/src/rawg/`), a cache keyed by normalized game name
(`game_metadata`), and an hourly server-side sweep that resolves the shelf's names
it hasn't seen yet. Cover art is re-served through the media proxy, so the browser
never talks to RAWG directly. It's optional: `RAWG_API_KEY` turns it on; without
it the shelf shows monograms and no genre.

A RAWG result counts only when its name matches the game's (case, accents,
punctuation and trademark signs aside). Without a match the game keeps its Discord
image or a tile. The owner can replace any game, song or artist image in the CMS,
and that choice wins over every automatic one.

Playtime itself needs no key: the games, their minutes, the day-by-day ledger, and
the heatmap all come from Lanyard-observed sessions (the presence sampler), not
from any source. RAWG only supplies the decoration.

## The sync worker

The worker (`apps/server/src/sync/runner.ts`) runs in the same process as the
API. On start it runs every registered source once, then schedules each on its
own interval:

| Source | Interval |
|---|---|
| GitHub | every 6 hours |
| Wakapi | every 30 minutes |

Each run is fetch, normalize, persist: append a snapshot to `source_snapshots`
(the archive) and upsert `source_current` (what the site reads). A run never
throws; a failed source is logged and the others carry on, and the site keeps
serving the last good snapshot.

Nothing is fetched on page load. The site only ever reads what a prior sync wrote,
which is what keeps it fresh when nobody touches it for months. To trigger a sync
by hand, see [reference/commands](../reference/commands.md).

## Snapshot versus current

`source_current` is today's snapshot, one row per source, and it's what a page
render reads. `source_snapshots` is the full history, one row per sync. The public
API of a service like GitHub only ever gives you "now", so the archive is how the
site ends up able to say "commits all-time" or "what I was into in 2024". It
accrues from day one onward and can't be reconstructed after the fact, so it's the
thing to back up (see [operations/backups](../operations/backups.md)).

The worker also runs a maintenance pass that rolls old hourly analytics into daily
rows and prunes them, which keeps storage flat over time. That's covered in
[analytics-and-privacy](./analytics-and-privacy.md).
