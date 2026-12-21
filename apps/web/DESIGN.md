---
name: letsgaming.de
description: A self-updating personal homepage built as a violet room with a lit screen in it. The site behaves like a channel that is on air.
colors:
  shelf-violet: "#c08eff"
  shelf-violet-solid: "#833ac9"
  live-ink: "#d2b3fe"
  alarm-coral: "#f9786a"
  ink: "#ebe5f4"
  ink-strong: "#fbf9ff"
  muted: "#b8a9ce"
  delta-up: "#5ed8a9"
  void-base: "#130820"
  surface-one: "#1c102b"
  surface-two: "#271a37"
  surface-three: "#342646"
  hairline: "#3b2e4e"
  control-line: "#7d6a99"
typography:
  display:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "clamp(2.5rem, 1.6rem + 4vw, 4.25rem)"
    fontWeight: 700
    lineHeight: 1.0
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "clamp(1.5rem, 1.2rem + 1.2vw, 1.875rem)"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "normal"
  title:
    fontFamily: "Atkinson Hyperlegible Next, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "normal"
  body:
    fontFamily: "Atkinson Hyperlegible Next, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: "normal"
  figure:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "clamp(2rem, 1.4rem + 2.5vw, 3rem)"
    fontWeight: 700
    lineHeight: 1.0
    letterSpacing: "normal"
  label:
    fontFamily: "Atkinson Hyperlegible Mono, ui-monospace, monospace"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "normal"
rounded:
  chip: "4px"
  control: "6px"
  card: "10px"
  round: "50%"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "24px"
  "6": "32px"
  "7": "48px"
  "8": "64px"
  "9": "96px"
components:
  button-primary:
    backgroundColor: "{colors.shelf-violet-solid}"
    textColor: "#ffffff"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "12px 20px"
  button-secondary:
    backgroundColor: "{colors.surface-two}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "12px 20px"
  card:
    backgroundColor: "{colors.surface-one}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "{spacing.5}"
  card-hover:
    backgroundColor: "{colors.surface-two}"
    textColor: "{colors.ink}"
  tag:
    backgroundColor: "{colors.surface-two}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.chip}"
    padding: "2px 8px"
---

# Design system: letsgaming.de

Values below are the dark theme unless a light value is given. The light theme and all computed contrast ratios are in the tables. This file is the source of truth for values; `docs/concepts/design-system.md` explains the rules behind them.

Status: this describes the site after the 2026-12-21 rework of the public pages. That rework kept the violet room of the 2026-11-18 redesign and lifted four of its rules, by the owner's decision: the bright violet is no longer reserved for "now", motion goes beyond the button press, light falloff and glow are allowed in named places, and the page is no longer a 1040px column. Findings against the older design are in `DESIGN-AUDIT.md`. Evidence for the earlier choices is in `docs/research/2026-11-18-redesign-research.md`.

## Overview

**Creative north star: "On air"**

The site is a channel that is on air. It shows what is happening, it does not list claims. The room is still purple: an aubergine ground in dark, a pale violet ground in light, violet-tinted lines, so nothing on the page is gray. In that room stands a lit screen: the on-air panel, dark in both themes, which says whether something is happening right now and shows it. Imported color (language colors, game art, album art) is the only other hue.

### Direction contract (2026-12-21)

- **Thesis:** a channel that is on air. It refuses the developer homepage built from stacked modules, where every section is a small heading over small rows.
- **World:** the violet room in both themes; bright violet carries display type, links and one full-width color field per page; violet light falloff appears as lighting on the screen and at the page top; type at poster scale (Archivo condensed). The signature only this site has is the on-air panel with its week grid: the real weekday by hour play data, with the cell for the current hour lit.
- **Story:** within three seconds the visitor sees who this is and what he is doing now or did last, sees that the page is live data, and finds one clear next step per section into Code or Life.
- **First viewport:** two columns on desktop. Left: the statement at poster scale, one paragraph of who, the primary link, the quiet links and the wave. Right: the on-air panel. On a phone the statement comes first and the panel follows directly.
- **Risk:** a quiet week or a failed sync makes the panel thin. "Off air" is therefore a designed state that shows the last game, the last song and the week grid. With no history at all the panel says so, and with presence switched off it is not rendered.

Decision budget: the first viewport, type and color at page scale, one motion signature (the lit cell, the on-air state, one entrance per page load). Quiet on purpose: controls, forms, reading columns, docs and legal pages.

Purple is the owner's favorite color and an explicit call for this site: the scheme is built around it, not sprinkled on a neutral base. It is built deliberately so it does not read as a template. The rules that make it deliberate are under "Named rules" below.

The feel is warm, plain and personal, with precise numbers underneath. It is one person's homepage that updates itself. It is not a marketing surface.

Keywords: one violet world; a lit screen in the room; poster scale; one color field per page; imported color; freshness is a state; motion with a reason.

## Colors

One hue, OKLCH 303 (amethyst, a step toward magenta from the template-default indigo-violet at 293). Everything is tinted with it, in three tiers of intensity:

- **The room:** surfaces and lines, chroma about 0.05 (dark) or 0.02 to 0.03 (light). Flat steps, no gradient.
- **Data and structure:** the heat ramp and muted text, chroma 0.045 to 0.14. Mid violets.
- **The signal:** `--live*`, chroma 0.19 to 0.21. The LED. Means now.

Ratios use the WCAG 2.x formula and are checked by `pnpm --filter web audit:a11y` on the rendered site in both themes.

| Token | Dark | Light | Job and contrast |
|---|---|---|---|
| `--surf-0` | `#130820` | `#f5effe` | Page ground |
| `--surf-1` | `#1c102b` | `#fcfaff` | Raised: cards, panels |
| `--surf-2` | `#271a37` | `#fefdff` | Hover, selected, inputs |
| `--surf-3` | `#342646` | `#ede5fb` | The one anchor surface per page |
| `--ink` | `#ebe5f4` | `#2c1e3e` | Body text. At least 4.5:1 on every surface |
| `--ink-strong` | `#fbf9ff` | `#1b0f28` | Headings, wordmark |
| `--muted` | `#b8a9ce` | `#63507e` | Secondary text. 6.35:1 minimum (dark), 5.77:1 (light) |
| `--live` | `#c08eff` | `#7d33c2` | Signal for dots, bars and the today cell. Non-text |
| `--live-ink` | `#d2b3fe` | `#6b21aa` | Signal as text and the focus ring. 7.69:1 minimum (dark), 7.1:1 (light) |
| `--live-solid` | `#833ac9` | `#7d33c2` | Primary button fill. White text on it: 6.15:1 (dark), 6.72:1 (light) |
| `--danger` | `#f9786a` | `#af2b25` | Errors only |
| `--delta-up` | `#5ed8a9` | `#036f4f` | Positive change |
| `--line-1` | `#3b2e4e` | `#ded6ec` | Decorative divider. Not a control boundary |
| `--line-2` | `#514167` | `#c3b7d6` | Emphasized divider, card hover edge |
| `--line-control` | `#7d6a99` | `#8975a5` | Input and control borders, at least 3:1 |
| `--heat-0..4` | `#261c33 #402d58 #5b407c #7854a3 #946cc7` | `#e9e3f2 #d1c3e6 #b9a0dd #a27ed1 #8c62c0` | Violet data ramp. Adjacent steps at least 1.32:1; top step on a card 4.51:1 (dark), 4.38:1 (light) |
| `--heat-today` | `--live` | `--live` | The brightest cell: today, when it has activity (1.64:1 against the top step in dark, 1.48:1 in light, plus the hue and chroma jump) |
| `--field` | `#6424a8` | same | The full-width color field. `--on-field` (white) on it: 8.9:1. `--on-field-soft` `#e6d6ff`: 6.54:1 |
| `--screen` | `#1d0d33` | same | The on-air panel ground, dark in both themes. `--screen-ink` `#f1eafb`: 15.46:1. `--screen-muted` `#c2b0dc`: 9.1:1 (7.94:1 on `--screen-2` `#2b1848`). `--screen-live-ink` `#d2b3fe`: 10.04:1. `--screen-control` `#8b74b4`: 4.54:1 |
| `--screen-heat-0..4` | `#2d1b47 #4a2f73 #6a42a3 #8a5bd0 #a97bf0` | same | The week grid ramp on the screen. Adjacent steps 1.43:1 to 1.54:1 |
| `--screen-lit` | `#e2c8ff` | same | The lit cell and the on-air dot, with `--glow-lit` |

Light theme values changed on 2026-12-21 so that light is no longer a pale copy of dark: `--surf-0` `#f1e9fc`, `--surf-1` `#faf6ff`, `--surf-2` `#ffffff`, `--surf-3` `#e3d6f8`, `--muted` `#5b4876` (6.76:1 on `--surf-0`, 5.79:1 on `--surf-3`), `--line-1` `#d5c8ea`, `--line-2` `#b9a8d3`, `--line-control` `#806c9d` (3.91:1 on `--surf-0`, 3.35:1 on `--surf-3`). `--live-ink` `#6b21aa` is 7.7:1 on `--surf-0` and 6.29:1 on `--surf-3`. The CMS keeps the earlier light values (scoped under `[data-theme="light"] .cms`). Where the table above still lists an earlier light value, this paragraph wins.

Theme-independent and imported (never retuned): Spotify, YouTube, Twitch and Discord brand colors; GitHub language colors; game and album art. CMS chart colors (`--stack-*`) stay inside the CMS.

There is no "faint" text token. Every candidate failed 4.5:1 on raised surfaces.

### Named rules

**The room is violet.** Surfaces, lines, ink and the data ramp all carry the hue. No gray ground, no gray text. A new neutral is a violet at low chroma, never a true gray.

**Bright violet carries the page; "now" has its own marker.** Until 2026-12-21 the brightest violet (`--live`, `--live-ink`, `--live-solid`) was reserved for live data, the one primary action and the focus ring. The owner lifted that rule. It may now carry display type, links, hover states and the color field. Because color alone no longer says "now", live data is marked by the on-air marker (the lit dot with `--glow-lit`, pulsing) together with a word ("On air", a source label), never by color alone.

**One color field per page.** A full-width band in `--field` (class `bleed`, `--bleed: var(--field)`) owns one section. More than one per page turns the device into a pattern.

**The screen is for observed activity.** The `--screen` surface is used by the on-air panel and by presence. It is not a general dark card.

**Deliberate, not default.** These are what keep a purple scheme from reading as a template:
- The hue is 303, not the 293 that Tailwind's violet and most generated pages sit on.
- Flat tonal steps, with two exceptions that are tokens: `--light-falloff` on a screen surface and `--light-page` at the top of the page. No other gradient (the design lint rejects a raw gradient in a component), no glass or blur.
- Chroma is spent by tier (room about 0.05, data 0.045 to 0.14, signal 0.19), not applied evenly to everything.
- Depth comes from surface steps and hard offsets (the keycap edge, a deeper violet), not from soft shadows or glows.
- Purple on every card edge, icon tile or heading is not a design; the room carries it, and the signal appears sparingly.

**Imported color.** Violet is the only color this palette invents. Everything else comes from data (language colors, game and album art). Invented per-topic tints (the old hobby tiles) are out.

**Control boundaries get 3:1.** A control whose border is its only edge uses `--line-control`, never `--line-1`.
## Typography

Three faces, self-hosted through `@fontsource`. Availability of the Atkinson packages is checked in plan Step 2 before any change; the plan stops there if a package or tabular figures are missing.

| Role | Face | Why |
|---|---|---|
| Display: wordmark, page H1, section H2, big figures | Archivo (variable, width and weight axes) | The width axis fits long German words and large stat numbers without shrinking the size. A heavy grotesque echoes scoreboard type, which suits a gaming handle without a costume font. |
| Body and UI | Atkinson Hyperlegible Next | Built for legibility (distinct I, l, 1, 0, O). The site is mostly scanned stats and lists. Covers German. |
| Synced numbers and timestamps | Atkinson Hyperlegible Mono | Same skeleton as the body. Mono marks a number as synced; it is not used for labels. |

### Scale (public density)

| Token | Value | Use |
|---|---|---|
| `--fs-meta` | 0.9375rem (15px) | Timestamps, captions, form labels. Same size as `--fs-small`; the floor for informational text |
| `--fs-small` | 0.9375rem (15px) | Secondary lines in lists |
| `--fs-body` | 1.0625rem (17px) | Body |
| `--fs-h3` | 1.25rem (20px) | Card and row titles |
| `--fs-h2` | clamp(1.5rem, 1.2rem + 1.2vw, 1.875rem) | Section headings |
| `--fs-h1` | clamp(2.25rem, 1.5rem + 3vw, 3.25rem) | Area page title |
| `--fs-display` | clamp(2.5rem, 1.6rem + 4vw, 4.25rem) | Home hero only; Archivo width 75, weight 700 |
| `--fs-figure` | clamp(2rem, 1.4rem + 2.5vw, 3rem) | Big stat numbers; Archivo, tabular figures |
| `--fs-poster` | clamp(3rem, 1.1rem + 7.4vw, 7.25rem) | The Home statement; Archivo width 68, weight 700 |
| `--fs-figure-xl` | clamp(3.25rem, 2rem + 5.2vw, 6rem) | The one leading figure or title of a section |
| `--fs-section` | clamp(1.75rem, 1.25rem + 2.1vw, 2.875rem) | Section headings (`ModuleSection`); Archivo width 75, weight 700 |
| `--fs-lede` | clamp(1.1875rem, 1.05rem + 0.5vw, 1.4375rem) | Lede paragraphs and leading descriptions |

Line height: display 1.0, headings 1.15, body 1.55. Measure: prose at most 66ch. Tracking: none on body; display -0.01em. The body size stays at or above 16px.

No uppercase, letter-spaced labels on the public site. The CMS keeps a smaller density remap (the `.cms` block in `tokens.css`).

## Spacing

A 4px-based scale with large steps between groups: 4, 8, 12, 16, 24, 32, 48, 64, 96 (`--space-1` to `--space-9`). Related items sit close; unrelated groups sit far. Two section gaps on purpose: 48px between related modules, 96px before an unrelated group.

Containers: `.wrap` is `--w-page` (1240px) with `--pad-page` side padding. Reading text uses a 66ch column (`--w-read`). A section may span the viewport with the `bleed` class: the color is a clipped spread shadow, so the band adds no width.

During migration the old `--sp-*` tokens stay as aliases. Plan Step 10 removes them.

## Radii

| Token | Value | Use |
|---|---|---|
| `--r-1` | 4px | Chips, tags, heat cells, inputs |
| `--r-2` | 6px | Buttons, controls, images |
| `--r-3` | 10px | Cards, the presence widget, the modal |
| `--r-round` | 50% | Avatars and the live dot only |

No pills. The settings switch track and its knob are the only other fully round shapes, because a switch is read by its shape. A radius that is a large part of its object (the old 24px on a small avatar, 15px on buttons) is a drift, not a style.

## Breakpoints

Two for the public site: 560px (phone) and 720px (tablet). Container queries inside a module may use their own widths. The docs layout also breaks at 720px.

## Elevation and borders

Declare elevation once.

- Dark: surface step plus `--line-1`. No shadow.
- Light: resting cards use `--line-1` only. No shadow.
- Light, floating things only (modal, settings popover): `0 2px 6px rgb(18 16 26 / .08), 0 12px 32px rgb(18 16 26 / .10)`.
- Controls: `--line-control`.
- No colored `border-left` or `border-top` accents. State is shown with text or an icon.

**One anchor.** `--surf-3` appears at most once per page. Cards are never nested.

## Motion

Tokens: `--dur-fast` 120ms, `--dur-press` 100ms, `--dur-pulse` 2.4s, `--ease-out` cubic-bezier(.2, .8, .25, 1).

Further tokens: `--dur-enter` 560ms, `--stagger` 70ms, `--ease-enter` cubic-bezier(.16, 1, .3, 1), `--dur-lit` 3.2s.

Five jobs:

1. **The keycap press** on both button variants. It answers a touch.
2. **The on-air marker**: the pulsing dot of the panel, only while something is live.
3. **The lit cell**: the current hour in the week grid breathes slowly.
4. **One entrance per page load**: the first blocks of a page rise in once, staggered (class `enter`, order through `--i`). It is CSS only, so content is in the document without script.
5. **Hover responses** on links, rows and tiles: a color change to `--live-ink`, the tab underline growing, at most a 1.02 scale on cover art.

There is no scroll-triggered animation. Reduced motion keeps color and opacity transitions and removes every animation and movement.

## Glow

Glow marks "now": the on-air dot and the lit cell (`--glow-lit`), and the older live dot (`--glow-live`). Light falloff is lighting on the screen and at the page top, through the two tokens. Depth is never faked with a colored bloom on a card.

## States

Every synced module renders its real state: `fresh`, `stale`, `empty`, `failed`, `never`. Old data never pretends to be current. Details are in `docs/concepts/design-system.md`.

Every interactive element has hover, active, focus-visible, and disabled states. Only controls look clickable.

## Components

The site needs these and nothing more.

- **Shell:** `AreaPage` (header, footer with the name, the areas and the sync age), `SiteChrome` (tabs, settings), `SettingsModal`. A site-wide 28 day activity strip was built and dropped in review (`docs/research/2026-11-19-live-strip-brief.md`). The wordmark is the name set in Archivo. The selected tab has ink-strong text and a violet underline.
- **On air:** `OnAirPanel` (state word, the live or last game and song with art, the week grid, a link into Life) and `WeekGrid` (seven rows of 24 hours, the current hour lit).
- **Text:** page title; section heading (`ModuleSection` with two variants, `plain` and `ruled`); global `.prose` for Bio, posts, legal, and docs.
- **Data:** figure (number plus label); ranked row; heat grid and strip; language bars; event row; table row (a CSS pattern, not a component library); segmented control; drill panel; freshness marker.
- **Media:** project screenshot; gallery tile; cover art.
- **Forms:** `BaseForm` inputs, primary and secondary buttons, contact form, guestbook form. Labels sit above inputs.
- **Containers:** `ModuleCard`, used by at most two modules per page; the presence widget.

Removed: hobby gradient tile, teaser box, round arrow badge, pill-shaped "Pinned" badge.

### Buttons

- Radius `--r-2`. Padding 12px 20px.
- Primary: `--live-solid` fill, white text. One per view.
- Secondary: `--surf-2` fill, ink text.
- Both: keycap press.

### Cards

- Radius `--r-3`. `--surf-1` at rest, `--surf-2` on hover (dark and light).
- Border `--line-1`. No shadow at rest.
- Padding 24px.

### Chips and tags

`--surf-2` fill, ink text, `--r-1`, mono label size, 2px 8px padding. Language chips show the language color as a dot.

## Layout

Layout differs between pages on purpose, so no single arrangement becomes the identity.

- **Home:** the statement beside the on-air panel, the week as one sentence on the color field, one leading project at poster scale, a cover wall led by the most played game, a dated feed, the guestbook.
- **Code:** dense data in a wide container: figure row, full-width heatmap, dated list, table rows, one card.
- **Life:** imported color leads; one anchor widget; a poster-style Wrapped; a varied gallery.
- **About and posts:** one reading column, no containers.

A layout family appears at most once per page. At most two `ModuleCard` per page.

## Copy

- Plain functional labels. One label per intent ("Contact", not three phrasings).
- No em or en dashes. Sentence case. No stock adverbs ("quietly", "genuinely"), no buzzwords (leverage, foster, seamless, elevate, unlock).
- Every fact in the copy is a true fact about the owner. Nothing is invented.
- German and English are written separately, not translated word for word.

## Do's and don'ts

### Do

- Give every section one leading element (a figure, a title, a cover, a chart) and make the rest clearly secondary.
- Mark live data with the on-air marker and a word.
- Express elevation as a surface step on dark, and keep shadows for floating things on light.
- Render a synced module's real freshness state.
- Source color from real data wherever the page has real data.
- Use tokens for every size, radius, and color.

### Don't

- Don't open a section with a row of equal figure and caption tiles, and don't build icon, title and tagline grids.
- Don't use a second color field on one page, and don't use the screen surface as a general card.
- Don't write a raw gradient in a component, and don't fake depth with a glow.
- Don't add uppercase tracked labels, middle-dot meta strings, or `→` on link text.
- Don't give two sections on one page the same layout family.
- Don't animate on scroll. One entrance per page load is the limit.
- Don't invent a palette color. If a need cannot be met from data or the existing scale, it needs a reason first.

## Enforcement

`pnpm lint:design` (part of `pnpm build`, so CI runs it) checks what a grep can decide: no middle-dot separators, no arrow glyphs on link text, no uppercase or letter-spaced labels, no raw gradient outside the token file, mono (`--f-m`) uses held to a per-file allowance in `apps/web/scripts/lint-design.ts`, and no new em or en dashes in comments (`dash-baseline.json` allows the existing ones and shrinks as files are touched). Raising an allowance is a reviewable edit to that file. Rules a grep cannot decide (layout variety, "does this read as generated") stay in the critique.