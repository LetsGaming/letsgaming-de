/**
 * UI strings, the site's own chrome, as opposed to content.
 *
 * There are two kinds of text on this site and they localize differently.
 * *Content* (headings, bio paragraphs, link labels) is authored in the CMS and
 * stored as `Localized`, so translating it is a content task, that's `i18n.ts`.
 * *Chrome* is the text the components themselves emit: "show 3 more", "Nothing
 * played this day", the footer, the empty states. That has no CMS row to live in,
 * and it was hardcoded English, which is why switching to German left half the
 * page in English.
 *
 * This is the catalog for the second kind. Deliberately a plain typed object and
 * not an i18n framework: `@lg/core` stays runtime-dependency-free, and the whole
 * surface is small enough that the value of a library is outweighed by the weight.
 *
 * The typing is the point. `Messages` is derived from the English catalog, so a
 * German entry that's missing or misspelled is a compile error rather than a
 * string that silently renders in the wrong language. Adding a key forces both
 * translations.
 */

import { DEFAULT_LOCALE, type Locale } from "./i18n.js";

/**
 * Plural forms. English and German both have a simple singular/plural split, so
 * one shape covers both; a locale needing more forms would extend this type and
 * the compiler would demand the extra entries everywhere.
 */
export interface Plural {
  one: string;
  other: string;
}

const EN = {
  // Shared / shell
  loading: "Loading…",
  lastSynced: "last synced",
  docs: "Docs",
  privacy: "Privacy",
  errorNotFoundTitle: "Page not found",
  errorGenericTitle: "Something went wrong",
  errorNotFoundText: "This address does not exist (any more). It may have moved, or the link has a typo.",
  errorGenericText: "Something unexpected broke. Trying again from this page rarely helps.",
  errorHome: "Back to the homepage",
  backToStart: "← back to the homepage",
  openMenu: "Open menu",
  closeMenu: "Close menu",
  theme: "Theme",
  language: "Language",

  // Settings modal. Every string here was hardcoded English, so the one dialog a
  // German visitor opens to *switch to German* was the loudest untranslated
  // surface on the site.
  settings: "Settings",
  close: "Close",
  appearance: "Appearance",
  themeLight: "Light",
  themeDark: "Dark",
  // The settings group reuses the footer's `privacy`, same word, same meaning,
  // and a second key would be two strings to keep saying the same thing.
  analyticsTitle: "Anonymous usage analytics",
  analyticsDesc:
    "Helps me see which pages are useful. Nothing identifies you and no address is stored: only totals. Turning it off sets one cookie that remembers your choice.",
  analyticsDetails: "Details",
  analyticsDnt: "Turned off automatically. Your browser sends a “Do Not Track” signal, which I respect.",
  languageNote: "Reloads the page in your language. Untranslated bits fall back to English.",

  // Generic empty + error states
  nothingHere: "Nothing here yet.",
  loadDayFailed: "Couldn't load that day.",
  loadPreviewFailed: "Couldn't render the preview.",

  // Section-specific empty states
  emptyActivity: "Nothing synced from GitHub yet.",
  emptyGlance: "Nothing from GitHub yet. Check back shortly.",
  emptyCoding: "No coding time synced yet.",
  emptyFeatured: "Nothing pinned right now.",
  /** Badge on a repo pinned on the owner's GitHub profile. */
  featuredPinned: "Pinned",
  emptyProjects: "No projects to show.",
  emptyGallery: "No pictures yet.",
  emptyGuestbook: "No notes yet. Be the first to sign.",
  emptyPosts: "Nothing published yet.",
  emptyNow: "Nothing written here lately.",
  emptyMusic:
    "Nothing recorded yet. Tracks show up here after the presence sampler catches Spotify playing. Give it a day.",
  emptyPlaytime:
    "Nothing recorded yet. Games show up here after the presence sampler catches you playing. Give it a day.",
  emptyDayPlaytime: "Nothing played this day.",
  emptyDayMusic: "Nothing played this day.",

  // Lists
  showLess: "show less",
  showMore: "show {n} more",
  andMore: "and {n} more",

  // Activity
  contributions: "Contributions",
  contributionsScope: "last 26 weeks, {n} in the window",
  // The contribution heatmap's per-cell tooltip, {noun} is already pluralized
  // via `plural("commit", n)`, so this only places the count and the date.
  commitsOnDay: "{n} {noun} on {date}",
  languages: "Languages",
  languagesScope: "across all public repos",
  recentEvents: "Recent events",
  newestFirst: "newest first",
  fullActivity: "All activity",
  allGamesMusic: "All games and music",

  // Glance stats. These were literals in `resolve.ts`, the numbers are synced,
  // but the words around them are chrome, and chrome belongs here. It's why a
  // German page read "20 public repos · 725 commits this year".
  // Default heading for the `areas` overview, used when the CMS hasn't set one.
  areasHeading: "Where to go next",
  areaModules: "{n} sections",
  areaModulesOne: "1 section",

  statRepos: "public repos",
  statCommitsYear: "commits this year",
  statCommitsAllTime: "commits all-time",
  statLongestStreak: "longest streak",
  repoCount: "{n} public repos",

  // Repo card meta.
  updatedAgo: "updated {age} ago",

  // Activity feed. The verb is chosen from the event type at render time; the
  // repo name is data. Previously `sources/github` baked the whole English
  // sentence into the stored event, which put a string no translation could
  // reach inside the store.
  eventCommit: "Pushed to {repo}",
  eventPr: "Opened a PR in {repo}",
  eventStar: "Starred {repo}",
  eventRepo: "Created {repo}",
  eventRelease: "Released {repo} {name}",
  eventMergedPr: "Merged “{title}” in {repo}",
  eventGist: "Shared a gist",
  eventGistNamed: "Shared a gist: {description}",

  // Projects / featured
  seeAllWork: "All projects",
  allReposGitHub: "All repos on GitHub",

  // Music / playtime
  listening: "Listening",
  played: "Played",
  // The window a module is showing. `lastDays*` is the card's note, it has to
  // stand alone, because the picker scrolls out of view; `range*` is the picker
  // segment itself, abbreviated to fit a card header. One pair per
  // ACTIVITY_RANGES entry; `ACTIVITY_RANGE_LABELS` maps between them, so a new
  // range won't compile until both labels exist in both locales.
  lastDays7: "last 7 days",
  lastDays14: "last 14 days",
  lastDays30: "last 30 days",
  lastDays90: "last 3 months",
  lastDays180: "last 6 months",
  lastDays365: "last year",
  range14: "14d",
  range30: "30d",
  range90: "3m",
  range180: "6m",
  range365: "1y",
  /** Names the range picker for assistive tech. */
  rangeLabel: "Time range",
  topSongs: "Top songs",
  topArtists: "Top artists",
  topGames: "Top games",
  topGenres: "Top genres",
  backToTopSongs: "← back to top songs",
  backToTopArtists: "← back to top artists",
  backToTopGames: "← back to top games",
  whenIPlay: "When I play",
  showWhenIPlay: "Show when I play",
  skipToContent: "Skip to content",
  navLabel: "Sections",
  footerLabel: "Footer",
  heatLess: "less",
  heatMore: "more",
  localTime: "Local",
  /** The owner's clock, when the viewer is in a different zone. `{city}` is the
   *  IANA zone's city ("Berlin"), a name, so it isn't translated, only framed. */
  ownerTime: "{city} time",
  /** Names the owner/local timezone toggle for assistive tech. */
  showTimesIn: "Show times in",
  timeListening: "time listening",
  timePlayed: "time played",
  emptyWrapped: "Nothing to look back on for this period yet.",
  periodRange: "{from} to {to}",
  tracksPlayed: "tracks played",
  differentArtists: "different artists",
  hoursShort: "h",
  minutesShort: "min",

  // Presence, the live Discord widget. Status names and the per-category source
  // lines ("Listening to Spotify") are what Discord itself says, so German keeps
  // the product names and translates only the verb around them.
  presenceOnline: "Online",
  presenceIdle: "Idle",
  presenceDnd: "Do not disturb",
  presenceOffline: "Offline",
  presenceUnreachable: "Can't reach Discord",
  presenceLoading: "· loading…",
  presenceUnknown: "· status unknown",
  presenceOfflineIdle: "Offline right now. Nothing to show.",
  presenceNoActivity: "No activity to display right now",
  presenceNothing: "Nothing to show here right now.",
  presenceSrcMusic: "Listening to Spotify",
  presenceSrcPodcast: "Listening to a podcast",
  presenceSrcGame: "Playing",
  presenceSrcWatching: "Watching",
  presenceSrcStreaming: "Streaming",
  lifePresenceLabel: "Live status",
  lifeStateChecking: "Checking",
  lifeCheckingLine: "Asking Discord.",
  lifeOfflineLine: "Not on Discord right now. What I played and listened to lately is below.",
  lifeOnlineIdleLine: "Online, nothing playing.",
  lifeUnreachableLine: "I cannot see my status right now. The lists below do not depend on it.",
  lifeNowBuilding: "building",
  lifeNowPlaying: "playing",
  lifeNowTinkering: "tinkering",
  lifeNowGrowing: "growing",

  // Heat strip
  minutesPerDay: "minutes per day",
  clickDayToDrill: "click a day to drill in",
  today: "today",

  // Freshness, a synced module's own age. One key per FreshnessState, so the
  // component maps the state to a key instead of branching five ways in its
  // template. `{age}` is the pre-computed short relative ("8m", "2d").
  // Hero live status, call to action and wave. `{parts}` is the live activities
  // joined with a separator; `{age}` is the pre-computed short relative.
  heroRightNow: "Right now: {parts}",
  heroPlaying: "playing {name}",
  heroListening: "listening to {name}",
  heroLastPlayed: "Last played {name} {age} ago",
  heroLastListened: "Last listened to {name} {age} ago",
  heroCtaCode: "See what I'm building",
  onAirOn: "On air",
  onAirOff: "Off air",
  onAirNoSignal: "No signal from Discord",
  onAirLastGame: "Last played, {age} ago",
  onAirLastTrack: "Last listened to, {age} ago",
  onAirGrid: "When I usually play",
  onAirGridNow: "now",
  onAirEmpty: "Nothing recorded yet. This fills up once I play or listen to something.",
  onAirPanelLabel: "What I am doing right now",
  waveButton: "Wave",
  waveLabel: "Wave hello",
  waveCount: "{n} waves",
  waveDone: "Waved",
  waveLimited: "Too many waves for now, try again later.",

  // The "this week" sentence on the home page. `{code}`, `{games}` and `{event}`
  // are linked, so the word order stays inside the template, per language.
  weekHour: "{n} hour",
  weekHours: "{n} hours",
  weekShare: "({pct}% {language})",
  weekBoth: "I coded for {code}{share} and played for {games}.",
  weekCodeOnly: "I coded for {code}{share}.",
  weekGamesOnly: "I played for {games}.",
  weekLatest: "{event}, {age} ago.",

  freshFresh: "synced {age} ago",
  freshStale: "{age} old",
  freshFailed: "sync failed, showing {age} old",
  freshNever: "not synced yet",
  freshEmpty: "nothing synced",
  /** A bare relative age, for a timestamp that isn't a sync (a post's date). */
  ago: "{age} ago",
  /** Shown once, above the module list, when several synced modules are
   *  simultaneously cold, see coldModuleCount in SitePanels.vue. Reframes a
   *  page that would otherwise read as five separate "nothing here"s. */
  coldStart: "Still warming up. A few things haven't synced yet.",

  // Contact. The module offers a form when the relay is configured and a mailto
  // when it isn't, so both paths need copy, the mailto branch is the one an
  // unconfigured deployment actually shows.
  contactEmailMe: "Email me",
  contactFormName: "Name",
  contactFormEmail: "Email",
  contactFormMessage: "Message",
  contactSend: "Send message",
  contactSending: "Sending…",
  contactSent: "Thanks, your message is on its way. I'll get back to you soon.",
  contactUnconfigured: "The contact form isn't set up right now. Try email instead.",
  contactTooMany: "Too many messages just now. Please try again a little later.",

  // Guestbook form (the empty-list copy lives with the section, above).
  guestbookFormName: "Name",
  guestbookFormMessage: "Message",
  guestbookSend: "Sign the guestbook",
  guestbookSending: "Signing…",
  guestbookSent: "Thanks for signing. Your note appears here once I have approved it.",
  guestbookTooMany: "That's a few too many just now. Please try again a little later.",
  guestbookInvite: "Leave a hello or a thought. I read every note before it goes up.",
  // Shared form copy (contact and guestbook forms), About contact lead.
  formCount: "{n} / {max}",
  formLimitSr: "Up to {max} characters",
  formErrRequired: "Please fill this in.",
  formErrEmail: "That does not look like an email address.",
  formCheckFields: "Please check the marked fields.",
  formFailed: "That did not go through. Please try again.",
  formNetwork: "Could not reach the server. Please try again.",
  aboutContactLead: "A question, an idea or just a hello. I read everything myself.",

  // Coding
  codingScope: "{range}, {hours}h tracked",
  codingHoursUnit: "h",
  codingTracked: "of coding time tracked, {range}",
} as const;

/** The key set every locale must provide, derived from English. */
export type MessageKey = keyof typeof EN;
export type Messages = Record<MessageKey, string>;

const DE: Messages = {
  loading: "Lädt…",
  lastSynced: "zuletzt synchronisiert",
  docs: "Doku",
  privacy: "Datenschutz",
  errorNotFoundTitle: "Seite nicht gefunden",
  errorGenericTitle: "Etwas ist schiefgelaufen",
  errorNotFoundText: "Die Adresse existiert nicht (mehr). Vielleicht wurde sie verschoben oder falsch eingegeben.",
  errorGenericText: "Ein unerwarteter Fehler ist aufgetreten. Ein neuer Versuch von dieser Seite aus hilft meistens nicht.",
  errorHome: "Zur Startseite",
  backToStart: "← zurück zur Startseite",
  openMenu: "Menü öffnen",
  closeMenu: "Menü schließen",
  theme: "Design",
  language: "Sprache",

  settings: "Einstellungen",
  close: "Schließen",
  appearance: "Darstellung",
  themeLight: "Hell",
  themeDark: "Dunkel",
  analyticsTitle: "Anonyme Nutzungsstatistik",
  analyticsDesc:
    "Hilft mir zu sehen, welche Seiten nützlich sind. Nichts identifiziert dich und keine Adresse wird gespeichert: nur Summen. Beim Ausschalten merkt sich ein Cookie deine Wahl.",
  analyticsDetails: "Details",
  analyticsDnt:
    "Automatisch deaktiviert. Dein Browser sendet ein „Do Not Track“-Signal, und das respektiere ich.",
  languageNote: "Lädt die Seite in deiner Sprache neu. Nicht Übersetztes fällt auf Englisch zurück.",

  nothingHere: "Hier ist noch nichts.",
  loadDayFailed: "Dieser Tag konnte nicht geladen werden.",
  loadPreviewFailed: "Vorschau konnte nicht erstellt werden.",

  emptyActivity: "Noch nichts von GitHub synchronisiert.",
  emptyGlance: "Noch nichts von GitHub. Schau gleich nochmal vorbei.",
  emptyCoding: "Noch keine Coding-Zeit synchronisiert.",
  emptyFeatured: "Gerade nichts angepinnt.",
  featuredPinned: "Angepinnt",
  emptyProjects: "Keine Projekte vorhanden.",
  emptyGallery: "Noch keine Bilder.",
  emptyGuestbook: "Noch keine Einträge. Trag dich als Erste:r ein.",
  emptyPosts: "Noch nichts veröffentlicht.",
  emptyNow: "Hier steht gerade nichts.",
  emptyMusic:
    "Noch nichts aufgezeichnet. Songs erscheinen hier, sobald der Presence-Sampler Spotify beim Abspielen erwischt. Gib ihm einen Tag.",
  emptyPlaytime:
    "Noch nichts aufgezeichnet. Spiele erscheinen hier, sobald der Presence-Sampler dich beim Spielen erwischt. Gib ihm einen Tag.",
  emptyDayPlaytime: "An diesem Tag nichts gespielt.",
  emptyDayMusic: "An diesem Tag nichts gehört.",

  showLess: "weniger anzeigen",
  showMore: "{n} weitere anzeigen",
  andMore: "und {n} weitere",

  contributions: "Beiträge",
  contributionsScope: "letzte 26 Wochen, {n} im Zeitraum",
  commitsOnDay: "{n} {noun} am {date}",
  languages: "Sprachen",
  languagesScope: "über alle öffentlichen Repos",
  recentEvents: "Letzte Aktivitäten",
  newestFirst: "neueste zuerst",
  fullActivity: "Gesamte Aktivität",
  allGamesMusic: "Alle Spiele und Musik",

  areasHeading: "Wo es weitergeht",
  areaModules: "{n} Bereiche",
  areaModulesOne: "1 Bereich",

  statRepos: "öffentliche Repos",
  statCommitsYear: "Commits dieses Jahr",
  statCommitsAllTime: "Commits insgesamt",
  statLongestStreak: "längste Serie",
  repoCount: "{n} öffentliche Repos",

  updatedAgo: "vor {age} aktualisiert",

  // "Push", "PR" and "Repo" stay English: they're the words used in German dev
  // speech, and translating them ("Zusammenführungsanfrage") would be less
  // legible to the audience, not more.
  eventCommit: "Push nach {repo}",
  eventPr: "PR in {repo} geöffnet",
  eventStar: "{repo} mit Stern markiert",
  eventRepo: "{repo} erstellt",
  eventRelease: "{repo} {name} veröffentlicht",
  eventMergedPr: "„{title}“ in {repo} gemerged",
  eventGist: "Gist geteilt",
  eventGistNamed: "Gist geteilt: {description}",

  seeAllWork: "Alle Projekte",
  allReposGitHub: "Alle Repos auf GitHub",

  listening: "Gehört",
  played: "Gespielt",
  lastDays7: "letzte 7 Tage",
  lastDays14: "letzte 14 Tage",
  lastDays30: "letzte 30 Tage",
  lastDays90: "letzte 3 Monate",
  lastDays180: "letzte 6 Monate",
  lastDays365: "letztes Jahr",
  range14: "14T",
  range30: "30T",
  range90: "3M",
  range180: "6M",
  range365: "1J",
  rangeLabel: "Zeitraum",
  topSongs: "Top-Songs",
  topArtists: "Top-Künstler:innen",
  topGames: "Top-Spiele",
  topGenres: "Top-Genres",
  backToTopSongs: "← zurück zu den Top-Songs",
  backToTopArtists: "← zurück zu den Top-Künstler:innen",
  backToTopGames: "← zurück zu den Top-Spielen",
  whenIPlay: "Wann ich spiele",
  showWhenIPlay: "Zeigen, wann ich spiele",
  skipToContent: "Zum Inhalt springen",
  navLabel: "Hauptnavigation",
  footerLabel: "Fußzeile",
  heatLess: "weniger",
  heatMore: "mehr",
  localTime: "Lokal",
  ownerTime: "Zeit in {city}",
  showTimesIn: "Zeiten anzeigen in",
  timeListening: "Hörzeit",
  timePlayed: "Spielzeit",
  emptyWrapped: "Für diesen Zeitraum gibt es noch nichts zurückzublicken.",
  periodRange: "{from} bis {to}",
  tracksPlayed: "Songs gehört",
  differentArtists: "verschiedene Künstler:innen",
  hoursShort: "Std.",
  minutesShort: "Min",

  presenceOnline: "Online",
  presenceIdle: "Abwesend",
  presenceDnd: "Bitte nicht stören",
  presenceOffline: "Offline",
  presenceUnreachable: "Discord nicht erreichbar",
  presenceLoading: "· lädt…",
  presenceUnknown: "· Status unbekannt",
  presenceOfflineIdle: "Gerade offline. Nichts zu zeigen.",
  presenceNoActivity: "Gerade keine Aktivität",
  presenceNothing: "Hier gibt es gerade nichts zu sehen.",
  presenceSrcMusic: "Hört Spotify",
  presenceSrcPodcast: "Hört einen Podcast",
  presenceSrcGame: "Spielt",
  presenceSrcWatching: "Schaut",
  presenceSrcStreaming: "Streamt",
  lifePresenceLabel: "Live-Status",
  lifeStateChecking: "Ich schaue nach",
  lifeCheckingLine: "Ich frage Discord.",
  lifeOfflineLine: "Gerade nicht auf Discord. Was ich zuletzt gespielt und gehört habe, steht weiter unten.",
  lifeOnlineIdleLine: "Online, spiele und höre gerade nichts.",
  lifeUnreachableLine: "Mein Status ist gerade nicht abrufbar. Die Listen darunter hängen nicht davon ab.",
  lifeNowBuilding: "baue",
  lifeNowPlaying: "spiele",
  lifeNowTinkering: "bastle",
  lifeNowGrowing: "ziehe",

  minutesPerDay: "Minuten pro Tag",
  clickDayToDrill: "Tag anklicken für Details",
  today: "heute",

  heroRightNow: "Gerade jetzt: {parts}",
  heroPlaying: "spielt {name}",
  heroListening: "hört {name}",
  heroLastPlayed: "Zuletzt gespielt: {name} vor {age}",
  heroLastListened: "Zuletzt gehört: {name} vor {age}",
  heroCtaCode: "Das baue ich gerade",
  onAirOn: "Auf Sendung",
  onAirOff: "Sendepause",
  onAirNoSignal: "Kein Signal von Discord",
  onAirLastGame: "Zuletzt gespielt, vor {age}",
  onAirLastTrack: "Zuletzt gehört, vor {age}",
  onAirGrid: "Wann ich meistens spiele",
  onAirGridNow: "jetzt",
  onAirEmpty: "Noch nichts aufgezeichnet. Das füllt sich, sobald ich etwas spiele oder höre.",
  onAirPanelLabel: "Was ich gerade mache",
  waveButton: "Hallo sagen",
  waveLabel: "Hallo sagen",
  waveCount: "{n}-mal Hallo gesagt",
  waveDone: "Hallo gesagt",
  waveLimited: "Gerade zu oft gewinkt, versuch es später erneut.",

  weekHour: "{n} Stunde",
  weekHours: "{n} Stunden",
  weekShare: "({pct} % {language})",
  weekBoth: "Ich habe {code}{share} programmiert und {games} gespielt.",
  weekCodeOnly: "Ich habe {code}{share} programmiert.",
  weekGamesOnly: "Ich habe {games} gespielt.",
  weekLatest: "{event}, vor {age}.",

  freshFresh: "vor {age} synchronisiert",
  freshStale: "{age} alt",
  freshFailed: "Sync fehlgeschlagen, zeige {age} alte Daten",
  freshNever: "noch nicht synchronisiert",
  freshEmpty: "nichts synchronisiert",
  ago: "vor {age}",
  coldStart: "Noch am Warmlaufen. Einiges ist noch nicht synchronisiert.",

  contactEmailMe: "Schreib mir eine E-Mail",
  contactFormName: "Name",
  contactFormEmail: "E-Mail",
  contactFormMessage: "Nachricht",
  contactSend: "Nachricht senden",
  contactSending: "Wird gesendet…",
  contactSent: "Danke, deine Nachricht ist unterwegs. Ich melde mich bald.",
  contactUnconfigured: "Das Kontaktformular ist gerade nicht eingerichtet. Schreib mir stattdessen eine E-Mail.",
  contactTooMany: "Gerade zu viele Nachrichten. Bitte versuch es etwas später noch einmal.",

  guestbookFormName: "Name",
  guestbookFormMessage: "Nachricht",
  guestbookSend: "Ins Gästebuch eintragen",
  guestbookSending: "Wird eingetragen…",
  guestbookSent: "Danke fürs Eintragen. Dein Eintrag erscheint hier, sobald ich ihn freigegeben habe.",
  guestbookTooMany: "Gerade ein bisschen viele. Bitte versuch es etwas später noch einmal.",
  guestbookInvite: "Hinterlass einen Gruß oder einen Gedanken. Ich lese jeden Eintrag, bevor er erscheint.",
  formCount: "{n} / {max}",
  formLimitSr: "Höchstens {max} Zeichen",
  formErrRequired: "Bitte füll das aus.",
  formErrEmail: "Das sieht nicht nach einer E-Mail-Adresse aus.",
  formCheckFields: "Bitte prüf die markierten Felder.",
  formFailed: "Das hat nicht geklappt. Bitte versuch es noch einmal.",
  formNetwork: "Der Server ist nicht erreichbar. Bitte versuch es noch einmal.",
  aboutContactLead: "Eine Frage, eine Idee oder einfach Hallo. Ich lese alles selbst.",

  codingScope: "{range}, {hours} Std. erfasst",
  codingHoursUnit: "Std.",
  codingTracked: "Coding-Zeit erfasst, {range}",
};

/**
 * Plural-sensitive strings, kept apart from the flat catalog because they need a
 * count to resolve. German and English disagree here in ways a single string
 * can't express (one "Song" vs several "Songs", one "Spiel" vs "Spiele").
 */
const PLURALS: Record<Locale, Record<"track" | "artist" | "game" | "file" | "commit", Plural>> = {
  en: {
    track: { one: "track", other: "tracks" },
    artist: { one: "artist", other: "artists" },
    game: { one: "game", other: "games" },
    file: { one: "file", other: "files" },
    commit: { one: "commit", other: "commits" },
  },
  de: {
    track: { one: "Song", other: "Songs" },
    artist: { one: "Künstler:in", other: "Künstler:innen" },
    game: { one: "Spiel", other: "Spiele" },
    file: { one: "Datei", other: "Dateien" },
    // "Commit" is an established loanword in German dev usage; there's no
    // native equivalent worth substituting.
    commit: { one: "Commit", other: "Commits" },
  },
};

const CATALOG: Record<Locale, Messages> = { en: EN, de: DE };

/**
 * Look up a UI string, substituting `{name}` placeholders.
 *
 * Falls back to English for an unknown locale rather than rendering a key, a
 * visitor seeing English is a much smaller failure than one seeing `showMore`.
 */
export function t(
  key: MessageKey,
  locale: Locale = DEFAULT_LOCALE,
  vars?: Record<string, string | number>,
): string {
  const message = (CATALOG[locale] ?? CATALOG[DEFAULT_LOCALE])[key];
  if (!vars) return message;
  // A fractional number follows the locale ("11,4" in German); whole numbers stay plain.
  const show = (v: string | number): string =>
    typeof v === "number" && !Number.isInteger(v) ? new Intl.NumberFormat(locale).format(v) : String(v);
  return message.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? show(vars[name] as string | number) : whole));
}

/** The correct plural form of a countable noun for the locale. */
export function plural(
  noun: "track" | "artist" | "game" | "file" | "commit",
  count: number,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const forms = (PLURALS[locale] ?? PLURALS[DEFAULT_LOCALE])[noun];
  return count === 1 ? forms.one : forms.other;
}
