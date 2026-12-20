# Troubleshooting

The things that go wrong, and what they mean. Most are a missing or misread
environment variable; the full list of those is in
[reference/configuration](../reference/configuration.md).

## The site shows placeholder data

No `GITHUB_TOKEN` is set, so the deterministic mock GitHub source is running. Set
a real classic PAT with `read:user`, then re-sync (`docker compose exec server
node dist/sync/cli.js`). Wakapi is similar but has no mock in production: if its
variables aren't set, its module simply shows nothing. Game covers and genres on
the playtime shelf are the same kind of thing: without `RAWG_API_KEY` the games
show as lettered tiles with no genre, which is expected, not a failure.

## CMS login redirects to GitHub, comes back, still logged out

The session cookie isn't being sent. Two usual causes:

- `WEB_ORIGIN=*`. That disables credentialed CORS, so the browser won't send the
  cookie. Set explicit origin(s).
- The site and the API aren't same-site. In production the cookie is `secure` and
  `sameSite=lax`, so it's dropped across unrelated domains. Put the API on an
  `api.` subdomain of the site domain, and include the site origin in
  `WEB_ORIGIN`. See [SECURITY](../SECURITY.md).

## The server refuses to start, complaining about SESSION_SECRET

The CMS is enabled (`CMS_TOKEN` or `GITHUB_OAUTH_CLIENT_ID` is set) but
`SESSION_SECRET` is empty or still the dev default. That's deliberate: it won't
run with a forgeable cookie secret. Set a long random value, for example
`openssl rand -hex 32`.

## Contact returns 503, "not configured"

`SMTP_HOST` and `CONTACT_TO` aren't both set. The contact endpoint stays disabled
until they are.

## The presence widget always shows offline

One of: `DISCORD_USER_ID` isn't set; no presence category is enabled in the CMS
(Widgets, then Presence); or your Discord presence isn't exposed to Lanyard yet.
For the last one, join the Lanyard Discord once (`discord.gg/lanyard`) so your
presence becomes available.

## No visits are counted

Visit measurement is off unless `ANALYTICS_INGEST_KEY` is set. Check that it is in
`.env`, that both containers got it (`docker compose up -d` recreates them, a
restart won't re-read env), and that the web container can reach `API_URL`. The
server logs a warning at boot when the key is missing. A visit is counted when it
closes, up to 30 minutes after the last request, so a fresh test visit does not
show at once. The full checklist is in
[operations/analytics](./analytics.md#if-no-visits-are-counted).

## Every visit is counted as automated

With `ANALYTICS_EXPECT_CDN=true`, a page request that did not come through
Cloudflare counts as automation. If the reverse proxy replaces its peer address
with the CDN's client header (nginx `real_ip`), every request looks direct. Set
`ANALYTICS_EXPECT_CDN=false`, or stop the proxy from rewriting the peer. See
[operations/analytics](./analytics.md#what-the-reverse-proxy-must-do).

## A startup warning about node:sqlite being experimental

Harmless. `node:sqlite` is marked experimental in Node and prints a warning on
boot. It's stable in practice on the supported Node versions. This is noted in
[ADR-0009](../adr/0009-sqlite-node-sqlite.md).

## pnpm build fails at the nav lint

The nav tree broke a structural gate: too many children on a level, nested too
deep, a branch with one child, an empty leaf, or a module that's registered but
unplaced (or placed but unregistered). The lint prints which. See
[concepts/information-architecture](../concepts/information-architecture.md).

## Typecheck or test fails right after cloning

`@lg/core` isn't built, and everything imports it. Build it once:
`pnpm --filter @lg/core build`. `pnpm build` and CI do this first.
