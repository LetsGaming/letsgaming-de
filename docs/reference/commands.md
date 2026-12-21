# Commands

Requires Node 22.13 or newer and pnpm (via `corepack enable`; the version is
pinned in `package.json` under `packageManager`). Run these from the repo root.

## pnpm scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Build the workspace packages, then run the server and the web app (SSR) in parallel. API on `:8787`, site on `:4321`. The build step is what makes a fresh clone work: `@lg/core` and `@lg/db` resolve through `dist/`, which isn't committed. |
| `pnpm dev:server` / `pnpm dev:web` | Run just one of them. |
| `pnpm dev:up` / `pnpm dev:down` | Start/stop an isolated backend+web dev session with its own free ports, its own disposable SQLite database, seeded with mock data. For agents and anyone who wants to poke at the site without touching the shared default database. `--id <name>` namespaces it; see [`CLAUDE.md`](../../CLAUDE.md) and `scripts/dev-up.mjs`. |
| `node scripts/dev-force-state.mjs --id <name> --source github --state stale\|failed\|never\|empty\|fresh` | Force a freshness state on a dev session's database so every state a synced module can show can be looked at. Edits only `data/agent-<name>/`. Wait about 15 seconds before reloading. See the script header. |
| `pnpm --filter web audit:a11y http://localhost:PORT` | Audit a running site in a real browser: touch targets (24px pointer, 44px touch), contrast, overflow, headings, skip link and focus, in English and German, light and dark, at 1280px and 390px. Needs Edge or Chrome. |
| `pnpm --filter web gen:fallback` | Regenerate the SSR fallback fixture from the seed. |
| `pnpm --filter web gen:og` | Regenerate the social preview card. See [`og-image.md`](./og-image.md). |
| `pnpm sync` | Run every source once (fetch, normalize, persist) and exit. Uses the mock GitHub source without a token. |
| `pnpm --filter @lg/server sync:game-images [--retry-misses]` | Look up Discord images for games now instead of at the next 5-minute sweep, and print what each game has (pending, found, or no image). `--retry-misses` first forgets recorded "no image" answers. In Docker: `docker compose exec server node dist/sync/game-images-cli.js`. |
| `pnpm db:migrate:down --to <version> [--db <path>]` | Revert applied migrations newer than `<version>` using their `.down.sql` files. Aborts untouched if one has no down file. Stop the server and copy the database first. See `packages/db/src/migrations/README.md`. |
| `pnpm analytics:rollup [--from YYYY-MM-DD --to YYYY-MM-DD]` | Rebuild the materialized analytics rollups from the hourly counters. No range: catch both grains up. With a range (both flags): recompute those Europe/Berlin days. Idempotent. In Docker: `docker compose run --rm server node dist/analytics/rollup-cli.js`. |
| `pnpm lint:nav` | Fail if the nav breaks an information-architecture gate. |
| `pnpm lint:tokens` | Fail if a `var(--x)` resolves to nothing, or a raw value duplicates a spacing or type token. |
| `pnpm lint:design` | Fail on the design rules a grep can decide (no middle dots, arrows on links, uppercase labels; mono held to a per-file allowance; gradients only from tokens; no new em or en dashes in comments). See `apps/web/DESIGN.md`, "Enforcement". |
| `pnpm typecheck` | Typecheck every package, including `vue-tsc` for the web app. |
| `pnpm test` | Unit and integration tests. |
| `pnpm build` | Nav, token and design lint, then build the packages, then the server, then the web app. |

`@lg/core` is imported by everything else, so `pnpm build` and CI build it first.
For a fresh clone, build core once before typechecking or testing the rest:
`pnpm --filter @lg/core build`.

## The CLIs

`pnpm sync` wraps this. In a production Docker image the
dev dependencies are pruned, so `pnpm` isn't available and you invoke the built
CLIs directly:

```bash
# Run one sync inside the running server container
docker compose exec server node dist/sync/cli.js

# Recompute the analytics rollups
docker compose exec server node dist/analytics/rollup-cli.js
```

See [operations/analytics](../operations/analytics.md).
