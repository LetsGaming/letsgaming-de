# Configuration

All configuration is environment variables. The server reads and validates them
once at boot in `apps/server/src/env.ts`; the web app reads a couple at build and
runtime. `.env.example` is the copy-paste starting point and lists the same set
with inline notes. Nothing secret is ever logged.

An empty value counts as unset. Docker Compose passes an unset variable as `""`
rather than leaving it out, and `env.ts` treats a whitespace-only string as
absent so the defaults and fallbacks still apply.

## Server

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8787` | HTTP port. |
| `HOST` | `0.0.0.0` | Bind address. |
| `LOG_LEVEL` | `info` | Fastify log level. |
| `DB_PATH` | `./data/letsgaming.sqlite` | SQLite file. This is the archive; back it up. |
| `MEDIA_DIR` | `./data/media` | Uploaded assets and cached variants. Back it up. |
| `WEB_ORIGIN` | `http://localhost:4321` | Allowed CORS origin(s), comma-separated. `*` means public read-only and disables credentialed CORS, so the CMS cookie won't be sent. |
| `TRUST_PROXY` | `false` | Trust `X-Forwarded-*` so `req.ip` is the real client. Set `true` only behind a trusted reverse proxy. Visit measurement also reads forwarding headers only when this is on. Compose sets it to `true`. |
| `RETAIN_HOURLY_DAYS` | `90` | Days of hourly analytics kept before rollup into daily rows. |
| `GITHUB_USERNAME` | `LetsGaming` | The account the GitHub source reads. |
| `GITHUB_TOKEN` | unset | Classic PAT with `read:user`. Absent means the GitHub mock source is used. |
| `SESSION_SECRET` | see below | Signs the CMS session cookie. |
| `CMS_TOKEN` | unset | Bearer token accepted by the CMS API alongside OAuth. |
| `CMS_ALLOWED_LOGIN` | `GITHUB_USERNAME` | The single GitHub login allowed into the CMS. |
| `GITHUB_OAUTH_CLIENT_ID` / `_SECRET` | unset | GitHub OAuth app for CMS login. |
| `SMTP_HOST` | unset | Contact relay host. Absent means the contact endpoint reports "not configured". |
| `SMTP_PORT` | `587` | SMTP port. `465` switches to implicit TLS. |
| `SMTP_USER` / `SMTP_PASS` | unset | SMTP auth, optional. |
| `CONTACT_FROM` | `SMTP_USER`, else `no-reply@letsgaming.de` | Envelope From. |
| `CONTACT_TO` | unset | Where messages are relayed. Required to enable contact. |
| `DISCORD_USER_ID` | unset | Discord user id for the Lanyard presence widget. Public, not a secret. Absent means presence is offline. |
| `ANALYTICS_INGEST_KEY` | unset | Shared key the web app presents when it reports page requests to `POST /internal/hit`. Unset turns visit measurement off. Set the same value for the web service. |
| `ANALYTICS_EXPECT_CDN` | `false` | `true` marks a page request that did not come through Cloudflare as automation. Keep it off when the reverse proxy replaces its peer address with the CDN's client header (for example nginx `real_ip`). |
| `ANALYTICS_SCRIPT` | `on` | `off` stops recording the in-page engagement script. The web service gets it as `NUXT_PUBLIC_ANALYTICS_SCRIPT`. |
| `ANALYTICS_VISIT_IDLE_MS` | 30 minutes | Idle time that ends a visit, in ms (1000 or more). For development sessions. |
| `ANALYTICS_OWN_HOST` | derived from `WEB_ORIGIN` | Your own host, so self-referrals are dropped from the referrer list. |
| `WAKAPI_URL` / `WAKAPI_KEY` | unset | Self-hosted Wakapi (coding time). Both required to activate. |
| `RAWG_API_KEY` | unset | RAWG game database: resolves game names to cover art + genre for the playtime module. Optional. |

`SESSION_SECRET` falls back to `CMS_TOKEN` and then to a dev default, but when the
CMS is enabled the server refuses to start on an empty or default secret. Set a
long random value in production (`openssl rand -hex 32`). See
[SECURITY](../SECURITY.md).

## Web

| Variable | Scope | Purpose |
|---|---|---|
| `API_URL` | runtime, server-side | Where SSR reads the `SiteView`. In Docker this is the internal URL. |
| `PUBLIC_API_URL` | build-time, client | Where the browser reaches the API; baked into the CMS and client bundle. |
| `PUBLIC_SITE_URL` | build-time, both | The site's canonical origin (default `https://letsgaming.de`). |
| `HOST` / `PORT` | runtime | Bind for the SSR Node server (`0.0.0.0` and `4321` in the image). |
| `ANALYTICS_INGEST_KEY` | runtime, server-side | The shared key the SSR process presents when it reports each page request to the API. Without it and `API_URL`, nothing is reported. |
| `NUXT_PUBLIC_ANALYTICS_SCRIPT` | runtime, client | `off` stops the in-page engagement script. Compose passes `ANALYTICS_SCRIPT` here. |

There are two API URLs because the SSR process and the browser reach the API by
different routes. In Docker: `API_URL=http://server:8787` (internal),
`PUBLIC_API_URL` is the public API URL.

`PUBLIC_SITE_URL` is more load-bearing than it looks. It is the single origin
behind every canonical URL, `hreflang` alternate, `og:url`, JSON-LD `url`, the
`Sitemap:` line in `robots.txt` and every `<loc>` in the sitemap, and it's what
`SmartLink` uses to tell an internal link from an external one. Set it wrong and
the site will still render perfectly while telling search engines that every page
lives somewhere else. Change it in one place; nothing else hardcodes the domain.

## What enables each optional feature

- CMS writes: enabled when `CMS_TOKEN` or `GITHUB_OAUTH_CLIENT_ID` is set,
  otherwise every write fails closed with `503`. A request is authenticated with
  a valid signed session cookie or a matching `CMS_TOKEN`.
- GitHub data: real with `GITHUB_TOKEN` (needed for the contribution calendar),
  the deterministic mock without it, so the site renders in dev with zero config.
- Wakapi: real when both its variables are set. In development an unconfigured
  source falls back to a mock; in production it's simply absent.
- Game metadata (RAWG): optional. With `RAWG_API_KEY` the playtime module's
  recently-played games get cover art and a genre, resolved by name on an hourly
  sweep; without it the shelf shows monograms and no genre. Playtime itself is
  Lanyard-observed and needs no key.
- Contact: enabled when `SMTP_HOST` and `CONTACT_TO` are both set.
- Presence: enabled when `DISCORD_USER_ID` is set and at least one presence
  category is turned on in the CMS.
- Visit analytics: enabled when `ANALYTICS_INGEST_KEY` is set (for both the server and the web app). See [operations/analytics](../operations/analytics.md).

## Where values come from

- Local dev: a root `.env` (git-ignored) is the usual source.
- Docker: Compose `environment:` and build `args:` read your shell or `.env` (see
  `docker-compose.yml`).
- `PUBLIC_API_URL` is inlined into the client bundle at build (`vite.define` in
  `nuxt.config.ts`). `DOCS_DIR` and `OPENAPI_PATH` override where the docs and the
  OpenAPI spec are read from at runtime.
