/**
 * The resolver (PROJECT.md §2.1).
 *
 * One pure function: `(content, sourceData, nav, modules, locale) -> SiteView`.
 * It localizes every string, folds normalized source data into the modules that
 * need it, pre-computes relative times and heatmap buckets, and emits the exact
 * JSON the frontend renders. Downstream code never sees `Localized` or a raw API
 * shape again, this is the single seam that buys both north stars.
 *
 * It is deliberately pure and store-agnostic: the read API calls it, and a
 * static build could call it too, with identical output.
 */

import type { SiteContent, Project, Link } from "./content.js";
import { bucketHeat, compactNumber, relativeTime } from "./format.js";
import { DEFAULT_LOCALE, localize, type Locale } from "./i18n.js";
import { t as uiText, plural as uiPlural, type MessageKey } from "./ui-messages.js";
import { DEFAULT_FEATURED_SETTINGS, type ModuleDescriptor } from "./modules.js";
import { defaultMusicSettings } from "./music.js";
import { defaultWrappedSettings, wrappedWindow } from "./wrapped.js";
import { defaultPlaytimeSettings } from "./playtime-settings.js";
import { capList } from "./list-settings.js";
import { DEFAULT_ACTIVITY_RANGE, type ActivityRange } from "./activity-range.js";
import { AREA } from "./ia.js";
import { areaHref, collectModuleIds, targetHref, type NavNode, visibleNav } from "./nav.js";
import {
  SOURCE_LABEL,
  type GitHubData,
  type GitHubRepo,
  type GitHubEvent,
  type SourceData,
  type SourceId,
} from "./source.js";
import type { EventView, FreshnessView, PostView, WeekPart, WrappedRankView } from "./view.js";
import { firstParagraph, parsePost, POST_PREFIX } from "./frontmatter.js";
import type { PublicGuestbookEntry } from "./guestbook.js";
import {
  defaultPresenceSettings,
  isHidden,
  playtimeRows,
  gameMetaKey,
  DEFAULT_TIMEZONE,
  type GameMeta,
  type PlaytimeEntry,
  type MusicRankEntry,
  type PlaytimeHeatCell,
} from "./presence.js";
import {
  resolveAsset,
  type ImageAssetView,
  type GifAssetView,
  type ResolvableAsset,
} from "./assets.js";
import type {
  CodingView,
  ContactChannelView,
  GalleryImageView,
  GuestbookEntryView,
  HighlightView,
  LinkView,
  MusicRankView,
  NavView,
  PresenceModuleView,
  ProjectView,
  ResolvedModule,
  SiteView,
  StatView,
} from "./view.js";

export interface ResolveInput {
  content: SiteContent;
  source: SourceData;
  nav: NavNode[];
  modules: ModuleDescriptor[];
  locale?: Locale;
  /** ISO timestamp of the last sync, surfaced to the client. */
  syncedAt?: string;
  /** Last successful sync per source id, and each source's TTL. A missing
   *  `syncedAt` resolves to `never`, no sync has landed yet, which is a real
   *  state and not an error. `ttl` is `SOURCE_TTL`, which is total over SourceId
   *  by construction, so a synced source always has an age to judge. */
  freshness?: {
    syncedAt: Partial<Record<SourceId, string>>;
    ttl: Record<SourceId, number>;
    /** When a source's latest sync attempt failed. The store clears it on the next
     *  success, so a value here means the most recent attempt did not work. */
    failedAt?: Partial<Record<SourceId, string>>;
  };
  /** Approved guestbook entries, newest first (the store filters + orders). */
  guestbook?: PublicGuestbookEntry[];
  /** Observed playtime, accumulated from presence polls (see PresenceSampler).
   *  Not a source: it's the store's own accumulation, so it arrives here already
   *  summed rather than as a snapshot to normalize. */
  playtime?: PlaytimeEntry[];
  /** Cached game metadata (cover art, genre) keyed by `gameMetaKey`, resolved from
   *  RAWG by the server. The resolver attaches it to the recently-played rows so a
   *  Discord-observed name gets a cover and a genre it never carried itself. */
  gameMeta?: ReadonlyMap<string, GameMeta>;
  /** The historical playtime module's data (features 02 + 03): the all-time day
   *  strip and the weekday×hour heatmap, both built server-side from observed
   *  sessions (the ledger is per-day totals, the heatmap groups by weekday×hour) so
   *  the resolver stays pure. */
  playHistory?: {
    ledger: { day: string; minutes: number }[];
    heat: PlaytimeHeatCell[];
    timeZone: string;
    since?: string;
  };
  /** Wrapped's aggregate over the current window's period, pre-computed by the
   *  server so the resolver stays pure. Absent means the module still shows when
   *  the schedule says so, with empty lists. */
  wrappedHistory?: {
    totalMinutesListened: number;
    totalMinutesPlayed: number;
    topSongs: WrappedRankView[];
    topArtists: WrappedRankView[];
    topGames: WrappedRankView[];
    topGenres: WrappedRankView[];
  };
  /** The music module's data: top songs/artists/albums plus a per-day listening
   *  strip, over the window. Pre-computed by the server from `music_plays` (the
   *  resolver stays pure), same as `playHistory`. Absent → an empty module. */
  musicHistory?: {
    topSongs: MusicRankEntry[];
    topArtists: MusicRankEntry[];
    topAlbums: MusicRankEntry[];
    ledger: { day: string; minutes: number }[];
    trackCount: number;
    artistCount: number;
    timeZone: string;
    since?: string;
  };
  /**
   * The window each accumulated-activity module covers, in days.
   *
   * The server has already applied these to whatever it queried with a `since`
   * (the top lists, the music ledger and its distinct counts). They are passed on
   * anyway for two things the resolver alone can do: window the *all-time*
   * playtime ledger it receives, and tell each module which span it is showing so
   * the card can label itself. Absent → each module's CMS default.
   */
  playtimeWindowDays?: ActivityRange;
  musicWindowDays?: ActivityRange;
  /**
   * What the contact module can actually offer, from the host's configuration.
   *
   * Not content, and not derivable from the store, whether SMTP is reachable is a
   * property of the deployment. The resolver stays pure by being *told*; the view
   * builder reads the environment and passes it in, the way it already does for
   * the timezone.
   */
  contact?: { relay: boolean; email?: string };
  /** Newest finished activity per category, for the hero's idle line. Games are a
   *  short newest-first list so hidden names can be skipped; the track is the
   *  newest public listen. */
  recentActivity?: {
    games: { name: string; at: string }[];
    track?: { name: string; at: string };
  };
  /** Global reaction counters. */
  reactions?: { wave: number };
  /** Library assets referenced by content, keyed by id (built by the read route). */
  assets?: Map<string, ResolvableAsset>;
  /** Injectable clock for deterministic relative times (tests). */
  now?: Date;
}

/**
 * What an href is allowed to be: http(s), mailto, a site-relative path, or an
 * in-page target, and nothing else, so a `javascript:`/`data:` URL from stored
 * content or a future source can't become a clickable script sink (SEC-04).
 *
 * `#` belongs here and was excluded by accident, not by design. A fragment has no
 * scheme, so it can't execute anything, it was never the threat this pattern
 * exists for. Meanwhile the CMS's own seed ships `href: "#contact"` on the hero's
 * primary CTA, so `safeHref` rewrote it to `"#"`, and the button did nothing. Not
 * visibly: `HeroSection` intercepted the click and handed the *stripped* target to
 * `goAnchor`, which asked the nav for `""` and got `"#"` back. A rule too narrow in
 * the file that also holds the click handler papering over it.
 *
 * One pattern, two gates. The CMS write schema uses this string to refuse a bad
 * href at the boundary; `safeHref` below applies it again at read time, because
 * content predates schemas and a source isn't the CMS. They were two hand-written
 * copies of one rule and had already drifted apart on case-sensitivity, which is
 * what two copies of a rule do, and why the *security* one is a bad place for it.
 */
export const HREF_PATTERN = "^(https?://|mailto:|/|#)[^\\s]*$";

/** The read-time gate. Case-insensitive on purpose: `HTTPS://` is a real URL and
 *  a scheme is case-insensitive per RFC 3986, so refusing one would be pedantry
 *  rather than defence. The write schema stays exact, Ajv compiles patterns
 *  without flags, and the CMS has a keyboard. */
const SAFE_HREF_RE = new RegExp(HREF_PATTERN, "i");

export function safeHref(href: string | undefined): string {
  const value = (href ?? "").trim();
  return SAFE_HREF_RE.test(value) ? value : "#";
}

/**
 * How much of each list reaches the page.
 *
 * Editorial, not technical, the adapters already cap what they *fetch*; these
 * cap what a section *shows*. Named because `slice(-182)` in a switch case is a
 * number whose meaning lives in a comment.
 */
const FEED = {
  /**
   * 26 weeks of contribution days. A full GitHub year crams ~53 columns into the
   * card. Must stay a multiple of DAYS_PER_WEEK: `.heat` in app.css is
   * `grid-auto-flow: column` over `repeat(7, 1fr)` rows, so a remainder leaves
   * the last column half-height, which renders wrong without erroring anywhere.
   */
  heatDays: 26 * 7,
  /** Repo cards on Projects. */
  projects: 12,
  /** Merged commit/release/PR/gist events on Recent. */
  events: 12,
  /** Events in the short feed on Home. */
  recentEvents: 4,
  /** Cover tiles and song rows in the Home games and music module. */
  playingGames: 4,
  playingSongs: 4,
  /**
   * CTAs in the hero. Unlike Contact (the "how to reach you" section, which
   * renders every link in `content.links` on purpose), the hero is a first-paint
   * decision point, the design system's own cognitive-load rule caps a decision
   * at ≤4 visible options, same as the nav tree's `MAX_CHILDREN`. `content.links`
   * has no structural limit (it's the CMS's one shared link list, reused by both
   * sections), so the cap has to live at whichever call site actually needs it.
   */
  heroLinks: 4,
} as const;

/**
 * Trim an all-time day ledger to the last `days` days.
 *
 * Inclusive of today, so `days = 14` is a fortnight ending now, the same window
 * the strip draws and the same one the server queried the top lists with. Days are
 * `YYYY-MM-DD` and compare correctly as strings, which is the whole reason the
 * store emits them that way; no Date parsing per row.
 *
 * The cutoff is computed in UTC while the ledger is bucketed in the display zone,
 * so the boundary day can be off by one either side of midnight. That's deliberate:
 * the alternative is threading the zone into a pure function to move one edge cell
 * of a fourteen-cell strip, and the cell in question is the one furthest from
 * anything anybody is reading.
 */
function windowLedger(
  ledger: { day: string; minutes: number }[],
  days: number,
  now: Date,
): { day: string; minutes: number }[] {
  const from = new Date(now.getTime() - (days - 1) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return ledger.filter((d) => d.day >= from);
}

/**
 * Pick the contact channel from what the deployment supports.
 *
 * The relay wins when it exists, because a form keeps the address off the page.
 * A published address is the fallback, not a supplement: offering both puts two
 * ways to do one thing under one heading, and the mailto is the worse of them
 * whenever the form works.
 *
 * A blank or whitespace-only address is treated as absent, Docker Compose passes
 * an unset `${VAR:-}` through as `""`, so trusting truthiness alone would publish
 * a `mailto:` with nothing after the colon.
 *
 * Exported because the web app's fallback path picks a channel too, from the live
 * environment rather than the frozen fixture. Written twice, that precedence would
 * be one edit away from an outage page offering a different contact route than the
 * live one.
 */
export function contactChannel(config: ResolveInput["contact"]): ContactChannelView {
  if (config?.relay) return { kind: "form" };
  const email = config?.email?.trim();
  return email ? { kind: "mailto", email } : { kind: "none" };
}

export function resolveSiteView(input: ResolveInput): SiteView {
  const locale = input.locale ?? DEFAULT_LOCALE;
  const now = input.now ?? new Date();
  const L = (v: Parameters<typeof localize>[0]) => localize(v, locale);
  // Stores seeded before German existed hold the "Lately" labels as English only.
  // For the four labels the seed ships, the catalog supplies the missing German
  // (matched on the English text, so a renamed id still works); an edited label
  // or one that already has the locale is left alone.
  const NOW_KEYS: Record<string, MessageKey> = {
    building: "lifeNowBuilding",
    playing: "lifeNowPlaying",
    tinkering: "lifeNowTinkering",
    growing: "lifeNowGrowing",
  };
  const nowKey = (v: Parameters<typeof localize>[0]) => {
    const known = v[locale] === undefined ? NOW_KEYS[v.en.trim().toLowerCase()] : undefined;
    return known ? uiText(known, locale) : L(v);
  };
  /**
   * Chrome text, in the resolved locale. `L` localizes *content* (CMS-authored,
   * stored as `Localized`); `T` localizes the words this resolver itself emits, 
   * stat labels, repo meta, activity verbs. Those were English literals here,
   * which is why a German page still said "public repos" and "updated 3w ago".
   */
  const T = (key: MessageKey, vars?: Record<string, string | number>) =>
    uiText(key, locale, vars);
  const { content, source } = input;
  const assets = input.assets ?? new Map<string, ResolvableAsset>();

  const descriptorById = new Map(input.modules.map((m) => [m.id, m]));
  const gh = source.github;
  const repoByName = new Map((gh?.repos ?? []).map((r) => [r.name.toLowerCase(), r]));

  const localizeNav = (nodes: NavNode[]): NavView[] =>
    nodes.map((n) => ({
      id: n.id,
      label: L(n.label),
      // Omitted rather than empty-stringed when unset, so `areaMeta` can tell
      // "no description authored" from "authored as blank".
      ...(n.description ? { description: L(n.description) } : {}),
      icon: n.icon,
      ...(n.children ? { children: localizeNav(n.children) } : {}),
      ...(n.modules ? { modules: n.modules } : {}),
    }));

  /**
   * The nav a visitor can actually reach, used for two things: the view's own
   * `nav`, and turning `#target` links into URLs. Computed once, up here, because
   * `resolveLink` needs it, links used to resolve without it, which is why an
   * in-page target had nowhere to go and got flattened to `"#"`.
   *
   * `visibleNav` first: a link into a draft area shouldn't resolve to a URL that
   * 404s. It falls through to `#target` instead, which is inert and honest.
   */
  const navView = localizeNav(visibleNav(input.nav));

  const resolveLink = (link: Link): LinkView => {
    const raw = safeHref(link.href);
    const view: LinkView = {
      id: link.id,
      label: L(link.label),
      // `#contact` is a module id, not a URL. The resolver knows where that module
      // lives, so it answers with `/about#contact`, a real link, which the browser
      // can follow with no JavaScript at all, and which middle-click, ctrl-click and
      // "copy link address" all work on. The site used to answer this with a click
      // handler, which is an <a href> with the useful parts taken out.
      href: raw.startsWith("#") && raw.length > 1 ? targetHref(navView, raw.slice(1)) : raw,
      icon: link.icon,
      primary: Boolean(link.primary),
    };
    // An icon may be an uploaded SVG asset (asset:<id>) instead of a built-in name.
    const asset = resolveAsset(link.icon, assets);
    if (asset && asset.kind === "svg") {
      view.iconSvg = asset.svg;
      delete view.icon;
    }
    return view;
  };

  /**
   * The meta line under a repo card: freshness, and a star count only when there
   * is one to report.
   *
   * `★ 0` used to render on every card. A star count is social proof, and printing
   * it at zero repeats "nobody has starred this" once per card, twelve times on
   * /code. Omitted below one, the line still carries the useful half.
   */
  const repoMeta = (stars: number, pushedAt: string | undefined): string[] => [
    ...(stars > 0 ? [`★ ${stars}`] : []),
    ...(pushedAt ? [T("updatedAgo", { age: relativeTime(pushedAt, now, locale) })] : []),
  ];

  const resolveProject = (p: Project): ProjectView => {
    // Enrich meta from synced repo data when a repo link resolves; otherwise use
    // the authored meta verbatim. Keeps stars/freshness honest without a rebuild.
    const repo = p.repo ? repoByName.get(p.repo.toLowerCase()) : undefined;
    const meta = repo ? repoMeta(repo.stars, repo.pushedAt) : p.meta.map(L);
    return {
      id: p.id,
      name: p.name,
      tag: L(p.tag),
      description: L(p.description),
      meta,
      href: safeHref(p.href),
      featured: Boolean(p.featured),
    };
  };

  /** Pinned repos in profile order. Reads the per-repo `pinnedOrder`, falling back
   *  to the name list older snapshots carry. */
  const pinnedRepos = (): GitHubRepo[] => {
    const legacy = (gh?.pinned ?? []).map((n) => n.toLowerCase());
    return (gh?.repos ?? [])
      .map((r) => ({ r, order: r.pinnedOrder ?? legacy.indexOf(r.name.toLowerCase()) }))
      .filter((x) => x.order >= 0)
      .sort((a, b) => a.order - b.order)
      .map((x) => x.r);
  };

  const repoProjectView = (r: GitHubRepo, pinned: boolean): ProjectView => ({
    id: r.name,
    name: r.name,
    tag: r.language ?? "",
    description: r.description ?? "",
    meta: repoMeta(r.stars, r.pushedAt),
    href: r.url,
    featured: pinned,
    ...(r.image ? { image: r.image } : {}),
  });

  /** Projects straight from GitHub: pinned first, then most-recently-updated. */
  const githubProjectViews = (): ProjectView[] => {
    const repos = gh?.repos ?? [];
    if (repos.length === 0) return [];
    const pinned = pinnedRepos();
    const pinnedNames = new Set(pinned.map((r) => r.name));
    const recent = repos.filter((r) => !pinnedNames.has(r.name)); // already push-desc
    return [...pinned, ...recent]
      .slice(0, FEED.projects)
      .map((r) => repoProjectView(r, pinnedNames.has(r.name)));
  };

  // GitHub is the source of truth for projects; fall back to any CMS-authored
  // projects only when there's no synced GitHub data yet.
  const projectList: ProjectView[] = (() => {
    const fromGitHub = githubProjectViews();
    return fromGitHub.length > 0 ? fromGitHub : content.projects.map(resolveProject);
  })();
  const githubUrl = `https://github.com/${content.meta.handle}`;

  const statViews = (): StatView[] => {
    if (!gh) return [];
    const s = gh.stats;
    return [
      { value: compactNumber(s.repos, locale), label: T("statRepos") },
      { value: compactNumber(s.commitsYear, locale), label: T("statCommitsYear") },
      { value: compactNumber(s.commitsAllTime, locale), label: T("statCommitsAllTime") },
      { value: compactNumber(s.longestStreakDays, locale), unit: "d", label: T("statLongestStreak") },
    ];
  };

  /**
   * Phrase a GitHub event in the reader's language.
   *
   * The adapter stores what happened (`type`) and to what (`repo`); the sentence
   * is built here. `text` is the pre-localization fallback for events still in the
   * store from before the change, see `GitHubEvent.text`.
   */
  const EVENT_MESSAGE: Record<GitHubEvent["type"], MessageKey> = {
    commit: "eventCommit",
    pr: "eventPr",
    star: "eventStar",
    repo: "eventRepo",
  };
  const eventText = (e: GitHubEvent): string =>
    e.repo ? T(EVENT_MESSAGE[e.type], { repo: e.repo }) : (e.text ?? "");

  /** Merge GitHub releases, merged PRs, and gists into one newest-first feed. */
  const highlightViews = (data: GitHubData): HighlightView[] => {
    const rel = (iso: string) => relativeTime(iso, now, locale);
    const releases: HighlightView[] = (data.releases ?? []).map((r) => ({
      type: "release",
      text: T("eventRelease", { repo: r.repo, name: r.name || r.tagName }),
      meta: r.tagName,
      href: safeHref(r.url),
      at: r.publishedAt,
      relative: rel(r.publishedAt),
    }));
    const prs: HighlightView[] = (data.mergedPrs ?? []).map((p) => ({
      type: "pr",
      text: T("eventMergedPr", { title: p.title, repo: p.repo }),
      href: safeHref(p.url),
      at: p.mergedAt,
      relative: rel(p.mergedAt),
    }));
    const gists: HighlightView[] = (data.gists ?? []).map((g) => ({
      type: "gist",
      text: g.description ? T("eventGistNamed", { description: g.description }) : T("eventGist"),
      meta: `${g.files} ${uiPlural("file", g.files, locale)}`,
      href: safeHref(g.url),
      at: g.updatedAt,
      relative: rel(g.updatedAt),
    }));
    // ISO timestamps sort lexicographically == chronologically; newest first.
    return [...releases, ...prs, ...gists];
  };

  /**
   * A module's own age, per source. `stale` exists because the brief's failure
   * mode is going stale: a module that can't tell fresh from old renders old
   * data as current, which makes the site lie about the one thing it promises.
   */
  const freshnessOf = (sourceId: SourceId, hasData: boolean): FreshnessView => {
    const at = input.freshness?.syncedAt[sourceId];
    if (!at) return { state: "never", source: sourceId };
    const ttl = input.freshness?.ttl[sourceId];
    const age = now.getTime() - new Date(at).getTime();
    const relative = relativeTime(at, now, locale);
    if (!hasData) return { state: "empty", syncedAt: at, relative, source: sourceId };
    // The last attempt failed, so what is shown is the last good copy. It says so
    // instead of aging quietly into "stale", which would blame the clock.
    const failedAt = input.freshness?.failedAt?.[sourceId];
    if (failedAt && new Date(failedAt).getTime() > new Date(at).getTime()) {
      return { state: "failed", syncedAt: at, relative, source: sourceId };
    }
    const state = ttl !== undefined && age > ttl ? "stale" : "fresh";
    return { state, syncedAt: at, relative, source: sourceId };
  };

  const activeSources = (): string[] =>
    (Object.keys(source) as SourceId[]).filter((id) => source[id]).map((id) => SOURCE_LABEL[id]);

  /**
   * Posts are markdown assets with a public slug. Their metadata lives in the
   * file, so building the index is: parse each one, drop the drafts, newest first.
   * Drafts are absent here *and* 404 at the route; the index is not the access
   * control.
   */
  const postViews = (): PostView[] =>
    [...assets.values()]
      .filter((a) => a.kind === "markdown" && a.slug?.startsWith(POST_PREFIX) && a.markdown)
      .map((a) => {
        const { frontmatter: fm, body } = parsePost(a.markdown!, a.slug!);
        return { fm, body, slug: a.slug! };
      })
      .filter(({ fm }) => !fm.draft)
      .map(({ fm, body, slug }) => ({
        slug,
        title: fm.title,
        at: fm.date,
        relative: relativeTime(fm.date, now, locale),
        // Always give OG something to quote: an explicit excerpt, else the
        // opening paragraph.
        excerpt: fm.excerpt ?? firstParagraph(body),
        tags: fm.tags,
      }))
      .sort((a, b) => b.at.localeCompare(a.at));

  /**
   * One preview card per area, each only when the area is reachable and has
   * something to say. Blog stays out until there is a post, and Life's figures
   * respect the same Show switches the live widget does.
   */
  const eventFeed = (): EventView[] =>
    gh
      ? [
          ...gh.events.map((e) => ({
            type: e.type,
            text: eventText(e),
            meta: e.meta,
            at: e.at,
            relative: relativeTime(e.at, now, locale),
          })),
          ...highlightViews(gh),
        ].sort((a, b) => b.at.localeCompare(a.at))
      : [];

  const rankView = (e: MusicRankEntry): MusicRankView => ({
    name: e.name,
    minutes: e.minutes,
    plays: e.plays,
    ...(e.by ? { by: e.by } : {}),
    ...(e.artUrl ? { artUrl: e.artUrl } : {}),
  });

  const linked = (key: MessageKey, vars: Record<string, string | WeekPart>): WeekPart[] => {
    const out: WeekPart[] = [];
    for (const piece of uiText(key, locale).split(/(\{\w+\})/)) {
      if (!piece) continue;
      const name = /^\{(\w+)\}$/.exec(piece)?.[1];
      const v = name ? vars[name] : undefined;
      if (v === undefined) out.push({ text: piece });
      else if (typeof v === "string") {
        if (v) out.push({ text: v });
      } else out.push(v);
    }
    return out;
  };
  /** Resolve one module, or `null` when it shouldn't appear at all (currently
   *  only Wrapped, which is visible on a schedule). A null is dropped from the
   *  view entirely, so an out-of-window module is absent rather than hidden. */
  function resolveModule(descriptor: ModuleDescriptor): ResolvedModule | null {
    const heading = descriptor.heading ? L(descriptor.heading) : "";
    const note = descriptor.note ? L(descriptor.note) : undefined;

    switch (descriptor.kind) {
      /**
       * The site's own table of contents.
       *
       * Home previewed one area. `glance` and `featured` are both GitHub, so a
       * visitor who landed on it learned "developer with repos" and was never told
       * /life existed, the half of the site with the plant sensors and the LED
       * shelf, and the half that sounds like a person. The nav bar was the only
       * thing saying otherwise, and a nav bar is wayfinding, not an invitation.
       *
       * Built entirely from the nav tree, so it can't drift: add an area in the CMS
       * and it appears here. Branch nodes are included as themselves, you can't
       * preview a tab group, but you can point at it.
       *
       * The module's own area is skipped. A card on Home linking to Home is furniture.
       */
      case "areas": {
        const self = navView.find((a) => (a.modules ?? []).includes(descriptor.id));
        return {
          id: descriptor.id,
          kind: "areas",
          data: {
            heading: heading || T("areasHeading"),
            note,
            areas: navView
              .filter((a) => a.id !== self?.id)
              .map((a) => ({
                id: a.id,
                label: a.label,
                ...(a.description ? { description: a.description } : {}),
                ...(a.icon ? { icon: a.icon } : {}),
                href: areaHref(navView, a.id),
                moduleCount: a.children
                  ? a.children.reduce((n, c) => n + (c.modules?.length ?? 0), 0)
                  : (a.modules?.length ?? 0),
              })),
          },
        };
      }
      case "hero": {
        const avatar = resolveAsset(content.meta.avatar, assets);
        const show = content.presence?.show ?? defaultPresenceSettings().show;
        const hidden = content.presence?.hidden ?? [];
        const candidates: { kind: "game" | "music"; name: string; at: string }[] = [];
        const lastGame = show.includes("game")
          ? input.recentActivity?.games.find((g) => !isHidden(g.name, hidden))
          : undefined;
        if (lastGame) candidates.push({ kind: "game", ...lastGame });
        const lastTrack = input.recentActivity?.track;
        if (lastTrack && show.includes("music") && !isHidden(lastTrack.name, hidden)) {
          candidates.push({ kind: "music", ...lastTrack });
        }
        const last = [...candidates].sort((a, b) => b.at.localeCompare(a.at))[0];
        const shownGame = candidates.find((c) => c.kind === "game");
        const shownTrack = candidates.find((c) => c.kind === "music");
        const cover = shownGame ? input.gameMeta?.get(gameMetaKey(shownGame.name))?.coverUrl : undefined;
        const song = shownTrack
          ? input.musicHistory?.topSongs.find((s) => s.name === shownTrack.name)
          : undefined;
        const onAir = {
          ...(shownGame
            ? {
                game: {
                  name: shownGame.name,
                  relative: relativeTime(shownGame.at, now, locale),
                  ...(cover ? { coverUrl: cover } : {}),
                },
              }
            : {}),
          ...(shownTrack
            ? {
                track: {
                  name: shownTrack.name,
                  relative: relativeTime(shownTrack.at, now, locale),
                  ...(song?.by ? { by: song.by } : {}),
                  ...(song?.artUrl ? { artUrl: song.artUrl } : {}),
                },
              }
            : {}),
          heat: show.includes("game") ? (input.playHistory?.heat ?? []) : [],
          timeZone: input.playHistory?.timeZone ?? DEFAULT_TIMEZONE,
          handle: content.meta.handle,
          moreHref: targetHref(navView, AREA.life),
        };

        // The first-paint decision is "where do I go next", so an internal primary
        // CTA leads and everything the CMS authored (GitHub, contact) steps back to
        // secondary. Skipped when the CMS already points a link at Code or Life.
        const links = content.links.map(resolveLink);
        const codeHref = navView.some((a) => a.id === AREA.code) ? areaHref(navView, AREA.code) : undefined;
        const hasAreaCta = links.some(
          (x) => x.href === codeHref || x.href === areaHref(navView, AREA.life),
        );
        const injectCta = Boolean(codeHref) && !hasAreaCta;
        const heroLinks: LinkView[] = injectCta
          ? [
              { id: "hero-explore", label: T("heroCtaCode"), href: codeHref!, primary: true },
              ...links.map((x) => ({ ...x, primary: false })),
            ]
          : links;
        // The injected CTA does not count against the authored-link cap.
        const heroLinkCap = FEED.heroLinks + (injectCta ? 1 : 0);
        return {
          id: descriptor.id,
          kind: "hero",
          data: {
            headline: {
              before: L(content.headline.before),
              highlight: L(content.headline.highlight),
              after: L(content.headline.after),
            },
            lede: L(content.lede),
            status: { verb: L(content.status.verb), now: L(content.status.now) },
            links: heroLinks.slice(0, heroLinkCap),
            presenceEnabled: show.length > 0,
            ...(last ? { lastActivity: { ...last, relative: relativeTime(last.at, now, locale) } } : {}),
            waves: input.reactions?.wave ?? 0,
            onAir,
            ...(avatar && (avatar.kind === "image" || avatar.kind === "gif")
              ? { avatar }
              : {}),
          },
        };
      }
      case "week": {
        const codeHref = targetHref(navView, AREA.code);
        const lifeHref = targetHref(navView, AREA.life);
        const w = source.wakapi;
        const wakapi = freshnessOf("wakapi", Boolean(w));
        const github = freshnessOf("github", Boolean(gh));
        const weekOfCode = w && wakapi.state === "fresh" && /^last[ _]7[ _]days$/i.test(w.range.trim());
        const codeHours = weekOfCode ? Math.round(w.totalSeconds / 360) / 10 : 0;
        const topLanguage = weekOfCode ? w.languages[0] : undefined;
        const showsGames = (content.presence?.show ?? defaultPresenceSettings().show).includes("game");
        const gameMinutes = showsGames
          ? windowLedger(input.playHistory?.ledger ?? [], 7, now).reduce((sum, d) => sum + d.minutes, 0)
          : 0;
        const gameHours = Math.round(gameMinutes / 6) / 10;
        const hours = (n: number) => T(n === 1 ? "weekHour" : "weekHours", { n });
        const share =
          codeHours > 0 && topLanguage
            ? ` ${T("weekShare", { pct: Math.round(topLanguage.pct), language: topLanguage.name })}`
            : "";
        const code: WeekPart | undefined =
          codeHours > 0 ? { text: hours(codeHours), href: codeHref, role: "code" } : undefined;
        const games: WeekPart | undefined =
          gameHours > 0 ? { text: hours(gameHours), href: lifeHref, role: "games" } : undefined;
        const body = code && games
          ? linked("weekBoth", { code, share, games })
          : code
            ? linked("weekCodeOnly", { code, share })
            : games
              ? linked("weekGamesOnly", { games })
              : [];
        const latest = github.state === "fresh" ? eventFeed()[0] : undefined;
        const tail = latest
          ? linked("weekLatest", {
              event: { text: latest.text, href: codeHref, role: "event" },
              age: relativeTime(latest.at, now, locale),
            })
          : [];
        const parts = [...body, ...(body.length > 0 && tail.length > 0 ? [{ text: " " }] : []), ...tail];
        if (parts.length === 0) return null;
        const untrusted = [wakapi, github].find((f) => f.state === "stale" || f.state === "failed");
        return {
          id: descriptor.id,
          kind: "week",
          data: { heading, note, parts, ...(untrusted ? { freshness: untrusted } : {}) },
        };
      }
      case "playing": {
        const pShow = content.presence?.show ?? defaultPresenceSettings().show;
        const games = pShow.includes("game")
          ? playtimeRows(input.playtime ?? [], input.gameMeta)
              .filter((g) => !isHidden(g.name, content.presence?.hidden ?? []))
              .slice(0, FEED.playingGames)
          : [];
        const songs = pShow.includes("music")
          ? (input.musicHistory?.topSongs ?? []).slice(0, FEED.playingSongs).map(rankView)
          : [];
        if (games.length === 0 && songs.length === 0) return null;
        return {
          id: descriptor.id,
          kind: "playing",
          data: { heading, note, games, songs, moreHref: targetHref(navView, AREA.life) },
        };
      }
      case "recent": {
        const events = eventFeed().slice(0, FEED.recentEvents);
        if (events.length === 0) return null;
        return {
          id: descriptor.id,
          kind: "recent",
          data: {
            heading,
            note,
            freshness: freshnessOf("github", Boolean(gh)),
            events,
            moreHref: targetHref(navView, AREA.code),
          },
        };
      }
      case "featured": {
        const settings = descriptor.settings ?? DEFAULT_FEATURED_SETTINGS;
        const pinnedNames = new Set(pinnedRepos().map((r) => r.name));
        const byName = new Map((gh?.repos ?? []).map((r) => [r.name.toLowerCase(), r]));
        // Manual picks that no longer exist are skipped; none left means auto.
        const manual =
          settings.mode === "manual"
            ? settings.repos.flatMap((n) => byName.get(n.toLowerCase()) ?? [])
            : [];
        const featured =
          manual.length > 0
            ? manual.slice(0, settings.count).map((r) => repoProjectView(r, pinnedNames.has(r.name)))
            : (projectList.some((p) => p.featured)
                ? projectList.filter((p) => p.featured)
                : projectList
              ).slice(0, settings.count);
        return {
          id: descriptor.id,
          kind: "featured",
          // A real URL the resolver already knows, so the "see all" affordance is
          // an <a href>, middle-clickable, crawlable, not a JS-only button that
          // calls window.location. Same `targetHref` the hero's links use.
          data: { heading, note, projects: featured, moreHref: targetHref(navView, AREA.code) },
        };
      }
      case "activity": {
        // The last 26 weeks, so the calendar stays readable (see FEED.heatDays, 
        // .heat in app.css sizes its grid to the same number).
        const windowed = gh ? gh.contributions.slice(-FEED.heatDays) : [];
        const heat = gh ? bucketHeat(windowed) : { levels: [], dates: [], counts: [], total: 0 };
        return {
          id: descriptor.id,
          kind: "activity",
          data: {
            heading,
            note,
            freshness: freshnessOf("github", Boolean(gh)),
            stats: statViews(),
            contributions: heat,
            languages: gh ? gh.languages.map((l) => ({ name: l.name, pct: l.pct })) : [],
            events: eventFeed().slice(0, FEED.events),
            sources: activeSources(),
          },
        };
      }
      case "posts": {
        return { id: descriptor.id, kind: "posts", data: { heading, note, posts: postViews() } };
      }
      case "coding": {
        const w = source.wakapi;
        const coding: CodingView | null = w
          ? {
              range: /^last[ _]7[ _]days$/i.test(w.range.trim()) ? T("lastDays7") : w.range,
              totalHours: Math.round((w.totalSeconds / 3600) * 10) / 10,
              languages: w.languages.map((l) => ({
                name: l.name,
                pct: l.pct,
                hours: Math.round((l.seconds / 3600) * 10) / 10,
              })),
            }
          : null;
        return {
          id: descriptor.id,
          kind: "coding",
          data: { heading, note, freshness: freshnessOf("wakapi", Boolean(w)), coding },
        };
      }
      case "projects": {
        const repoCount = gh?.stats.repos;
        return {
          id: descriptor.id,
          kind: "projects",
          data: {
            heading,
            note:
              note ??
              (repoCount != null ? T("repoCount", { n: compactNumber(repoCount, locale) }) : undefined),
            freshness: freshnessOf("github", projectList.length > 0),
            projects: projectList,
            githubUrl,
          },
        };
      }
      case "hobbies":
        return {
          id: descriptor.id,
          kind: "hobbies",
          data: {
            heading,
            note,
            hobbies: content.hobbies.map((h) => ({
              id: h.id,
              title: L(h.title),
              blurb: L(h.blurb),
              icon: h.icon,
              tone: h.tone,
            })),
          },
        };
      case "now":
        return {
          id: descriptor.id,
          kind: "now",
          data: {
            heading,
            note,
            items: content.now.map((n) => ({ id: n.id, key: nowKey(n.key), value: L(n.value) })),
          },
        };
      case "guestbook": {
        const entries: GuestbookEntryView[] = (input.guestbook ?? []).map((e) => ({
          id: e.id,
          name: e.name,
          message: e.message,
          at: e.createdAt,
          relative: relativeTime(e.createdAt, now, locale),
        }));
        return { id: descriptor.id, kind: "guestbook", data: { heading, note, entries } };
      }
      case "presence": {
        // Enablement is purely the owner's CMS allow-list: is any category still
        // shown? No env, no Discord id here, the widget polls the server-filtered
        // /api/presence and the *server* owns whether Discord is configured and
        // online. Keeping this env-free is the point: the SSR process resolves this
        // flag without any presence secret.
        const show = content.presence?.show ?? defaultPresenceSettings().show;
        const enabled = show.length > 0;
        const avatar = resolveAsset(content.meta.avatar, assets);

        // "Right now" is present-tense only, and entirely live: the Discord socket
        // fills it client-side. History (recently played, the ledger) lives in the
        // playtime module, where it belongs.
        const data: PresenceModuleView = {
          enabled,
          name: content.meta.name,
          handle: content.meta.handle,
          ...(avatar && (avatar.kind === "image" || avatar.kind === "gif") ? { avatar } : {}),
        };
        return {
          id: descriptor.id,
          kind: "presence",
          // `enabled` is a display toggle (a category is shown), it says nothing
          // about whether Discord answered; the widget reports its own live state.
          data: { heading, note, ...data },
        };
      }
      case "playtime": {
        // Shaped from the server's pre-computed observed history; the resolver
        // stays pure. Absent history is an empty module, not an error, a fresh
        // install has recorded no sessions yet.
        const hist = input.playHistory ?? { ledger: [], heat: [], timeZone: DEFAULT_TIMEZONE };
        const settings = content.playtime ?? defaultPlaytimeSettings();
        const windowDays = input.playtimeWindowDays ?? settings.defaultRange;
        // The ledger arrives all-time, the strip windows it client-side, and the
        // weekday×hour heatmap beside it is all-time by design. The headline total
        // is not: it sits under a note that names a window, so summing the whole
        // ledger into it made "44h · last 14 days" report every hour ever observed.
        // Window it here, where the range is known, so the figure and its label
        // can't disagree.
        const ledger = windowLedger(hist.ledger, windowDays, now);
        const totalMinutes = ledger.reduce((sum, d) => sum + d.minutes, 0);

        // "Recently played", every game Discord observed over the window,
        // most-played first. Gated on the same `game` allow-list and hidden-games
        // filter as the presence card, so nothing the owner hid surfaces here.
        // Display counts are CMS-owned; the list is capped to maxCount here (the
        // client never sees past the cap), while gameCount stays the true total so
        // the headline and "and N more" are honest.
        const pShow = content.presence?.show ?? defaultPresenceSettings().show;
        const allRecent = pShow.includes("game")
          ? playtimeRows(input.playtime ?? [], input.gameMeta).filter(
              (g) => !isHidden(g.name, content.presence?.hidden ?? []),
            )
          : [];
        const { rows: recent, total: gameCount } = capList(allRecent, settings.maxCount);

        return {
          id: descriptor.id,
          kind: "playtime",
          data: {
            heading,
            note,
            totalHours: Math.round(totalMinutes / 60),
            totalMinutes,
            recent,
            gameCount,
            ledger,
            heat: hist.heat,
            timeZone: hist.timeZone,
            ...(hist.since ? { since: hist.since } : {}),
            initialCount: settings.initialCount,
            maxCount: settings.maxCount,
            windowDays,
          },
        };
      }
      case "wrapped": {
        // The schedule *is* the visibility rule, enforced by omission: outside a
        // window this returns null and the module never reaches the client, no
        // hidden state to leak, the same guarantee a draft area gets. `now` is the
        // resolver's injected clock, so this stays pure and testable.
        const wrappedSettings = content.wrapped ?? defaultWrappedSettings();
        const win = wrappedWindow(wrappedSettings, now);
        if (!win) return null;
        const h = input.wrappedHistory;
        const top = (rows: WrappedRankView[] | undefined) =>
          (rows ?? []).slice(0, wrappedSettings.topCount);
        return {
          id: descriptor.id,
          kind: "wrapped",
          data: {
            heading,
            note,
            periodStart: win.periodStart,
            periodEnd: win.periodEnd,
            windowEnd: win.windowEnd,
            totalMinutesListened: h?.totalMinutesListened ?? 0,
            totalMinutesPlayed: h?.totalMinutesPlayed ?? 0,
            topSongs: top(h?.topSongs),
            topArtists: top(h?.topArtists),
            topGames: top(h?.topGames),
            topGenres: top(h?.topGenres),
          },
        };
      }
      case "music": {
        // Same shape as playtime: pre-computed by the server, shaped here. Absent
        // history is an empty module, a fresh install has recorded no plays yet.
        const m = input.musicHistory;
        const ledger = m?.ledger ?? [];
        const totalMinutes = ledger.reduce((sum, d) => sum + d.minutes, 0);
        // Display counts are CMS-owned; the lists themselves are already capped to
        // maxCount server-side (the query LIMIT), so this only carries the numbers
        // the frontend needs to collapse/expand, never uncapped data.
        const musicSettings = content.music ?? defaultMusicSettings();
        return {
          id: descriptor.id,
          kind: "music",
          data: {
            heading,
            note,
            totalHours: Math.round(totalMinutes / 60),
            totalMinutes,
            trackCount: m?.trackCount ?? 0,
            artistCount: m?.artistCount ?? 0,
            topSongs: (m?.topSongs ?? []).map(rankView),
            topArtists: (m?.topArtists ?? []).map(rankView),
            topAlbums: (m?.topAlbums ?? []).map(rankView),
            ledger,
            timeZone: m?.timeZone ?? DEFAULT_TIMEZONE,
            ...(m?.since ? { since: m.since } : {}),
            initialCount: musicSettings.initialCount,
            maxCount: musicSettings.maxCount,
            // Already applied server-side (the ledger and the counts are queried
            // with this `since`); carried so the card can name its own window.
            windowDays: input.musicWindowDays ?? musicSettings.defaultRange,
          },
        };
      }
      case "gallery": {
        const images: GalleryImageView[] = (content.gallery ?? [])
          .filter((g) => g.module === descriptor.id)
          .map((g) => {
            const caption = L(g.caption);
            const view = resolveAsset(g.asset, assets, caption);
            if (!view || (view.kind !== "image" && view.kind !== "gif")) return null;
            return { id: g.id, image: view as ImageAssetView | GifAssetView, caption };
          })
          .filter((x): x is GalleryImageView => x !== null);
        return { id: descriptor.id, kind: "gallery", data: { heading, note, images } };
      }
      case "bio":
        return {
          id: descriptor.id,
          kind: "bio",
          data: {
            heading,
            note,
            blocks: content.bio.map((p) => {
              const text = L(p);
              const view = resolveAsset(text, assets);
              return view && (view.kind === "image" || view.kind === "gif")
                ? ({ kind: "image", image: view } as const)
                : ({ kind: "text", text } as const);
            }),
          },
        };
      case "contact":
        return {
          id: descriptor.id,
          kind: "contact",
          data: {
            heading,
            note,
            links: content.links.map(resolveLink),
            // Decided here, once, rather than left for the template: a configured
            // relay wins, a published address is the fallback, and neither is a
            // named state instead of an accident.
            channel: contactChannel(input.contact),
          },
        };
    }
  }

  // Resolve exactly the modules the nav actually places (lint guarantees they exist).
  const modules: Record<string, ResolvedModule> = {};
  for (const id of collectModuleIds(input.nav)) {
    const descriptor = descriptorById.get(id);
    if (!descriptor) continue;
    const resolved = resolveModule(descriptor);
    if (resolved) modules[id] = resolved;
  }

  return {
    locale,
    meta: {
      name: content.meta.name,
      handle: content.meta.handle,
      location: L(content.meta.location),
      role: L(content.meta.role),
    },
    // Drafts never reach the public view: not rendered, not routable, not in
    // the SSR'd HTML. `hidden` is only a guarantee if the resolver enforces it.
    nav: localizeNav(visibleNav(input.nav)),
    modules,
    syncedAt: input.syncedAt,
    syncedRelative: input.syncedAt ? relativeTime(input.syncedAt, now, locale) : undefined,
  };
}
