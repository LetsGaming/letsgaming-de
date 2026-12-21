/**
 * The read API's output shape (PROJECT.md §2.1 "Everything visible is
 * data-driven. The frontend renders normalized JSON; it never knows which API
 * data came from.").
 *
 * `SiteView` is fully *resolved*: strings are already localized for the
 * requested locale (no `Localized` left), source data is already normalized and
 * bucketed, relative times are pre-computed. The frontend is a dumb renderer: it
 * walks `nav`, and for each leaf's module ids it looks up `modules[id]` and
 * switches on `kind`. It never knows a module's data came from GitHub vs. the CMS.
 */

import type { PlaytimeHeatCell, PlaytimeView } from "./presence.js";
import type { Tone } from "./content.js";
import type { Locale } from "./i18n.js";
import type { ActivityRange } from "./activity-range.js";
import type { ImageAssetView, GifAssetView } from "./assets.js";

export interface ProjectView {
  id: string;
  name: string;
  tag: string;
  description: string;
  meta: string[];
  href: string;
  /** Pinned on the owner's GitHub profile. */
  featured: boolean;
  /** Preview image URL, when the source has one. */
  image?: string;
}

export interface LinkView {
  id: string;
  label: string;
  href: string;
  icon?: string;
  /** Inline SVG markup when the icon is an uploaded asset (else use `icon`). */
  iconSvg?: string;
  primary: boolean;
}

export interface HobbyView {
  id: string;
  title: string;
  blurb: string;
  icon?: string;
  tone: Tone;
}

export interface NowView {
  id: string;
  key: string;
  value: string;
}

export interface StatView {
  value: string;
  /** e.g. "d" for a day suffix, rendered smaller. */
  unit?: string;
  label: string;
}

export interface LanguageView {
  name: string;
  pct: number;
}

export interface EventView {
  /** A release is an event. So is a merged PR, and a gist. These were a second
   *  lookalike feed ("Recently shipped") sorted by the same key as this one. */
  type: "commit" | "pr" | "star" | "repo" | "release" | "gist";
  text: string;
  meta?: string;
  /** ISO timestamp (kept for tooltips / machine use). */
  at: string;
  /** Pre-computed short relative time, e.g. "2d", "1w". */
  relative: string;
  /** Where the event points, when it has a destination (releases, PRs, gists). */
  href?: string;
}

/** Contribution heatmap, bucketed server-side to levels 0..4 (5 shades). */
export interface HeatView {
  /** Per-day level 0..4, oldest first. */
  levels: number[];
  /** Per-day calendar date (YYYY-MM-DD), parallel to `levels`. */
  dates: string[];
  /** Per-day raw contribution count, parallel to `levels`, what a tooltip
   *  over one cell shows, since the level alone is a bucketed shade. */
  counts: number[];
  /** Sum of raw contributions in the window, for the "N this year" caption. */
  total: number;
}

/** One blog post, newest first. Posts are markdown assets in the library; the
 *  renderer already exists at /md/[slug]. */
export interface PostView {
  slug: string;
  title: string;
  /** ISO timestamp. */
  at: string;
  relative: string;
  excerpt?: string;
  /** Display only, rendered as chips, not links. */
  tags: string[];
}

/** Internal: a release/PR/gist on the way into the merged event stream. */
export interface HighlightView {
  type: "release" | "pr" | "gist";
  /** Ready-to-read sentence, e.g. "Released plantcare-tracker v1.2.0". */
  text: string;
  /** Optional secondary label (tag, repo, or "N files"). */
  meta?: string;
  href: string;
  /** ISO timestamp (kept for tooltips / machine use). */
  at: string;
  /** Pre-computed short relative time, e.g. "3d". */
  relative: string;
}

/**
 * What a synced module knows about its own age.
 *
 * `stale` is the state that matters here. The brief's failure mode is "it goes
 * stale", so a module that can't tell fresh from old can't fail safely: it just
 * lies quietly. `never` is the true empty (no successful sync yet); `failed`
 * still carries the last-known data, because old-and-labelled beats blank.
 */
export type FreshnessState = "fresh" | "stale" | "empty" | "failed" | "never";

export interface FreshnessView {
  state: FreshnessState;
  /** ISO timestamp of the last successful sync, when there's been one. */
  syncedAt?: string;
  /** Pre-computed short relative age, e.g. "8m", "2d". */
  relative?: string;
  /** Which source this describes, e.g. "github". */
  source: string;
}

/** One approved guestbook entry, as shown publicly. */
export interface GuestbookEntryView {
  id: number;
  name: string;
  message: string;
  /** ISO timestamp (kept for tooltips / machine use). */
  at: string;
  /** Pre-computed short relative time, e.g. "3d". */
  relative: string;
}

/** Wakapi coding time, resolved for display. */
export interface CodingView {
  range: string;
  totalHours: number;
  languages: { name: string; pct: number; hours: number }[];
}

/**
 * What the *client* is allowed to know about presence. Deliberately minimal: no
 * Discord id, no category list, the browser never talks to Lanyard and never
 * learns what was disabled.
 *
 * `enabled` is a pure display decision owned by the CMS: it's true when the owner
 * has left at least one live category visible (the presence allow-list). It says
 * "render the widget and poll `/api/presence`", nothing about whether Discord is
 * configured or currently online. That is the server's concern: the widget polls
 * regardless and shows whatever comes back (a filtered snapshot, or an offline
 * fallback). Deliberately decoupled from any `DISCORD_USER_ID` so the SSR process
 * needs no presence secret to resolve this flag.
 */
export interface PresenceModuleView {
  enabled: boolean;
  /** Owner identity for the Discord-style profile header (from meta). */
  name: string;
  handle: string;
  /** Optional portrait, resolved from meta.avatar (shared with the hero). */
  avatar?: ImageAssetView | GifAssetView;
}

/** One resolved gallery image: a client-ready picture spec plus its caption. */
export interface GalleryImageView {
  id: string;
  image: ImageAssetView | GifAssetView;
  caption: string;
}

/** One block of the bio: a paragraph of text, or an inline image. */
export type BioBlock =
  | { kind: "text"; text: string }
  | { kind: "image"; image: ImageAssetView | GifAssetView };

export interface HeroView {
  headline: { before: string; highlight: string; after: string };
  lede: string;
  status: { verb: string; now: string };
  links: LinkView[];
  /** Optional portrait/avatar, resolved from meta.avatar. */
  avatar?: ImageAssetView | GifAssetView;
  /** True when a Show switch is on, i.e. polling `/api/presence` may show something. */
  presenceEnabled: boolean;
  /** The newest finished activity, shown when nothing is live. Only ever a
   *  category whose Show switch is on and whose name isn't hidden. */
  lastActivity?: { kind: "game" | "music"; name: string; at: string; relative: string };
  /** Global count of waves. */
  waves: number;
  /**
   * What the on-air panel shows next to the live presence: the last game and the
   * last track (each only when its Show switch is on and its name is not hidden),
   * with art where the store has it, and the weekday by hour play grid. Empty
   * members mean there is no history yet.
   */
  onAir: {
    game?: { name: string; relative: string; coverUrl?: string };
    track?: { name: string; relative: string; by?: string; artUrl?: string };
    heat: PlaytimeHeatCell[];
    timeZone: string;
    /** The owner's handle, shown in the panel head. */
    handle: string;
    /** Where the panel's "all games and music" link goes. */
    moreHref: string;
  };
}

/**
 * One run of text in the "this week" sentence. The sentence is assembled in the
 * resolver, in the visitor's language, from the message templates, so word order
 * can differ per locale. A part with an `href` is rendered as a link.
 */
export interface WeekPart {
  text: string;
  href?: string;
  /** Which fact a linked part states, so a click can be counted per fact. */
  role?: "code" | "games" | "event";
}

export interface ActivityView extends SectionMeta {
  stats: StatView[];
  contributions: HeatView;
  languages: LanguageView[];
  events: EventView[];
  /** Source labels feeding this module, e.g. ["GitHub"]. */
  sources: string[];
}

/**
 * One area, as a card on an overview.
 *
 * Everything here already existed: `label` and `description` are CMS-owned on the
 * nav node, and `description` was previously read only by the `<meta>` tag. It's a
 * sentence written to tell a stranger what an area is, which is exactly what a
 * visitor deciding whether to click needs, it just had no on-page reader.
 */
export interface AreaCardView {
  /** The nav node id. */
  id: string;
  label: string;
  /** The area's own sentence. Absent when the CMS hasn't written one. */
  description?: string;
  icon?: string;
  href: string;
  /** How many modules the area holds, a rough "there's more in here" signal. */
  moduleCount: number;
}

export interface SectionMeta {
  /** Present on modules fed by a Source. Absent on CMS-authored ones, local
   *  content can't be stale. */
  freshness?: FreshnessView;
  heading: string;
  note?: string;
}

/** Discriminated by `kind`; the frontend maps kind -> component. */
export type ResolvedModule =
  | { id: string; kind: "hero"; data: HeroView }
  | { id: string; kind: "week"; data: SectionMeta & { parts: WeekPart[] } }
  | { id: string; kind: "areas"; data: SectionMeta & { areas: AreaCardView[] } }
  | { id: string; kind: "featured"; data: SectionMeta & { projects: ProjectView[]; moreHref: string } }
  | {
      id: string;
      kind: "playing";
      data: SectionMeta & { games: PlaytimeView[]; songs: MusicRankView[]; moreHref: string };
    }
  | { id: string; kind: "recent"; data: SectionMeta & { events: EventView[]; moreHref: string } }
  | { id: string; kind: "activity"; data: ActivityView }
  | { id: string; kind: "posts"; data: SectionMeta & { posts: PostView[] } }
  | { id: string; kind: "coding"; data: SectionMeta & { coding: CodingView | null } }
  | { id: string; kind: "projects"; data: SectionMeta & { projects: ProjectView[]; githubUrl?: string } }
  | { id: string; kind: "hobbies"; data: SectionMeta & { hobbies: HobbyView[] } }
  | { id: string; kind: "now"; data: SectionMeta & { items: NowView[] } }
  | { id: string; kind: "guestbook"; data: SectionMeta & { entries: GuestbookEntryView[] } }
  | { id: string; kind: "presence"; data: SectionMeta & PresenceModuleView }
  | { id: string; kind: "playtime"; data: SectionMeta & PlaytimeModuleView }
  | { id: string; kind: "music"; data: SectionMeta & MusicModuleView }
  | { id: string; kind: "wrapped"; data: SectionMeta & WrappedModuleView }
  | { id: string; kind: "gallery"; data: SectionMeta & { images: GalleryImageView[] } }
  | { id: string; kind: "bio"; data: SectionMeta & { blocks: BioBlock[] } }
  | { id: string; kind: "contact"; data: SectionMeta & { links: LinkView[]; channel: ContactChannelView } };

/**
 * How the contact module invites a reply.
 *
 * Resolved server-side, because only the server knows whether the relay is
 * configured, and the module used to render the form unconditionally and find
 * out on submit, which meant an unconfigured deployment showed a working-looking
 * form that could only ever answer "not configured" *after* someone had typed a
 * message into it. The capability is knowable before the page renders; asking it
 * then is the whole change.
 *
 * A union rather than `{ form: boolean; email?: string }` so the precedence lives
 * in one place. As two independent fields the template has to re-derive "form,
 * else mailto, else nothing" every time it renders one, and the state that means
 * nothing at all (`form: false` with no address) is representable but unnamed.
 */
export type ContactChannelView =
  /** The relay is configured, render the form. */
  | { kind: "form" }
  /** No relay, but a published address, render a mailto. */
  | { kind: "mailto"; email: string }
  /** Neither. The module still renders its links; it just can't offer a reply
   *  path of its own, and says nothing rather than offering a broken one. */
  | { kind: "none" };

/**
 * The historical playtime module (features 02 + 03).
 *
 * Deliberately separate from `PresenceModuleView`, which is present-tense, "Right
 * now", the live dot. This is the *past*: a headline total, a contiguous-fortnight
 * day strip, a top-games list, and a weekday×hour heatmap, all built from
 * accumulated `presence_sessions`, the observed history the present-tense card
 * never reads. Two subjects, two modules.
 *
 * The main card mirrors `MusicModuleView` (total + strip + top-list + drill); one
 * list, not two, since a play has only the game where a listen has a song and an
 * artist. The heatmap is a second card, "when do I play", which the day strip
 * (how much, per day) can't answer.
 *
 * `dayBreakdown` isn't here: it's fetched on demand when a column is clicked
 * (`/api/playtime/day`), so the module ships one day-strip, a list, and a grid
 * rather than a fortnight of breakdowns nobody asked to see.
 */
export interface PlaytimeModuleView {
  /** All-time hours, rounded. Too coarse for a headline under a few hours; use `totalMinutes`. */
  totalHours: number;
  /** Total played minutes over the window, unrounded. The headline figure. */
  totalMinutes: number;
  /** Recently played, most-played first, every game Discord observed over the
   *  window. Cover art and genre (from RAWG, by name) ride along when known. This
   *  is history, which is why it belongs here and not in "Right now". */
  recent: PlaytimeView[];
  /** Distinct games observed over the window, the true total, uncapped, for the
   *  headline and the "and N more" the list cap hides (mirrors the music counts). */
  gameCount: number;
  /** The day strip: minutes observed per day, oldest first. */
  ledger: { day: string; minutes: number }[];
  /** The heatmap: minutes per weekday×hour over all time. Sparse, only cells with
   *  play are present; the view fills the 7×24 grid. */
  heat: { weekday: number; hour: number; minutes: number }[];
  /** The IANA timezone the strip and heatmap are bucketed in (the server's `TZ`).
   *  Shipped so the frontend labels the heatmap honestly and aligns its "now"
   *  marker to the same zone, rather than the viewer's. */
  timeZone: string;
  /** How many days the ledger covers, for "since <date>" copy. */
  since?: string;
  /** Rows shown before "show more", CMS-configured (mirrors the music module). */
  initialCount: number;
  /** Hard cap on rows the list ever shows, in the main list and the day drill-in. */
  maxCount: number;
  /**
   * The window this data covers, in days.
   *
   * The card labels itself from this, the strip sizes its window to it, and the
   * picker shows it as the current selection, so the number the server built the
   * response with is the number the page displays, rather than three places each
   * assuming a fortnight.
   */
  windowDays: ActivityRange;
}

/** One row of a music "top" list, ready to render. */
export interface MusicRankView {
  name: string;
  minutes: number;
  plays: number;
  /** Artist(s), for a song/album row. */
  by?: string;
  /** Album cover URL; absent → the row shows a monogram. */
  artUrl?: string;
}

/**
 * The music module, a fortnight of Spotify listening, sliced three ways plus a
 * timeline. Sibling to `PlaytimeModuleView`: same "accumulated past" shape (top
 * lists + a per-day strip), driven by `music_plays` the way playtime is driven by
 * `presence_sessions`.
 *
 * Like playtime, the per-day breakdown isn't shipped here, it's fetched on demand
 * when a timeline column is clicked (`/api/music/day`), so the module carries one
 * strip and three short lists, not fourteen days of tracks.
 *
 * Genre and podcast-vs-music are absent by construction: Discord's Spotify
 * presence exposes neither, so the module doesn't pretend to.
 */
export interface MusicModuleView {
  /** Total listening hours over the window, rounded. A short window rounds to 0; use `totalMinutes`. */
  totalHours: number;
  /** Total listened minutes over the window, unrounded. The headline figure. */
  totalMinutes: number;
  /** Distinct tracks played over the window (the "tracks played" stat). */
  trackCount: number;
  /** Distinct artists over the window (the "different artists" stat). */
  artistCount: number;
  topSongs: MusicRankView[];
  topArtists: MusicRankView[];
  topAlbums: MusicRankView[];
  /** Minutes listened per day, oldest first, the clickable timeline. */
  ledger: { day: string; minutes: number }[];
  /** The IANA zone the ledger is bucketed in (see PlaytimeModuleView.timeZone). */
  timeZone: string;
  /** First day in the ledger, for "since <date>" copy. */
  since?: string;
  /** Rows to show before "show more" (CMS-configured display count). */
  initialCount: number;
  /** The most list rows shown, the lists are already capped to this server-side,
   *  so this is the expand target, not a client-side filter. */
  maxCount: number;
  /** The window this data covers, in days (see PlaytimeModuleView.windowDays). */
  windowDays: ActivityRange;
}

/** A nav node with its label already localized (children/modules preserved). */
export interface NavView {
  id: string;
  label: string;
  /** The area's meta description, localized. Absent when the CMS hasn't set one. */
  description?: string;
  icon?: string;
  children?: NavView[];
  modules?: string[];
}

export interface SiteView {
  locale: Locale;
  meta: { name: string; handle: string; location: string; role: string };
  /** The nav tree, labels localized. */
  nav: NavView[];
  /** Every resolved module referenced anywhere in the nav, keyed by id. */
  modules: Record<string, ResolvedModule>;
  /** ISO timestamp of the last source sync, if any data has been synced. */
  syncedAt?: string;
  /** Pre-computed short relative age of `syncedAt` (e.g. "8m", "2d"), the
   *  frontend is a dumb renderer, so this is computed here, not in Vue, the
   *  same convention every other timestamp in this file follows. */
  syncedRelative?: string;
}

/**
 * The Wrapped retrospective, as resolved for display.
 *
 * Only ever present when the schedule says so, the resolver omits the module
 * entirely outside a window, so there is no "hidden" state for a client to leak.
 * The period is shipped as ISO bounds, not a formatted label: the section renders
 * the range with `Intl` in the locale the page was resolved in, which a
 * server-formatted string couldn't do without duplicating the locale decision.
 */
export interface WrappedRankView {
  name: string;
  detail?: string;
  minutes: number;
  plays: number;
  artUrl?: string;
}

export interface WrappedModuleView {
  /** ISO bounds of the summarized period, for anyone who wants exactness. */
  periodStart: string;
  periodEnd: string;
  /** When this window stops showing, lets the UI say "here until X". */
  windowEnd: string;
  totalMinutesListened: number;
  totalMinutesPlayed: number;
  topSongs: WrappedRankView[];
  topArtists: WrappedRankView[];
  topGames: WrappedRankView[];
  /** Time by RAWG genre over the same period, the long tail, not just the top games. */
  topGenres: WrappedRankView[];
}
