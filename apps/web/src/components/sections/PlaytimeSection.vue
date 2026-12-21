<script setup lang="ts">
import { useT } from "~/composables/useT";
/**
 * The playtime module, what I've been playing over a chosen window, from observed
 * `presence_sessions`. Built to mirror `MusicSection`: both are the accumulated
 * past, not the live "Right now" card. Header + total, a top-games list, and a
 * per-day drill-in over a contiguous-fortnight heat strip.
 *
 * The mirror is literal now: the strip + drill wiring is `useLedgerStrip`, the row
 * is `RankedRow`, the stat tile `StatTile`, the timeline `HeatStrip`, all shared
 * with Listening. One list rather than two (a play has only the game where a
 * listen has a song and an artist), so the stats are inert tiles, not tabs. Cover
 * art and genre come from RAWG, matched by name, served through the shared media
 * proxy; a monogram stands in where there's no cover.
 */
import { computed, onMounted, ref, watch } from "vue";
import type { ActivityRange, PlaytimeDayResponse, ResolvedModule } from "@lg/core";
import { presenceMediaUrl } from "../../lib/api";
import { weekdayLabels } from "../../lib/calendar";
import { fetchPlaytimeDay } from "../../lib/day-api";
import { useLiveModule } from "../../composables/useLiveModule";
import { useLedgerStrip } from "../../composables/useLedgerStrip";
import { useLimitedList } from "../../composables/useLimitedList";
import ModuleSection from "../ui/ModuleSection.vue";
import ArtTile from "../ui/ArtTile.vue";
import CardHeader from "../ui/CardHeader.vue";
import ListFooter from "../ui/ListFooter.vue";
import RankedRow from "../ui/RankedRow.vue";
import StatTile from "../ui/StatTile.vue";
import Duration from "../ui/Duration.vue";
import HeatStrip from "../ui/HeatStrip.vue";
import HeatGrid, { type HeatCell } from "../ui/HeatGrid.vue";
import DrillPanel from "../ui/DrillPanel.vue";
import SegmentedControl from "../ui/SegmentedControl.vue";
import ActivityRangePicker from "../ui/ActivityRangePicker.vue";

const { t, plural, duration, day, locale } = useT();

/** The formatter's own weekday names, used only to index the grid, see nowMarker. */
const EN_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const props = defineProps<{ module: Extract<ResolvedModule, { kind: "playtime" }> }>();

// Which zone the module is shown in. The backend buckets in a zone and ships it;
// by default that's the owner's (what SSR sent). A visitor can flip to their own
// local time, which re-requests the module bucketed in their zone, exact, not a
// client-side rotation. The owner's zone is captured from the SSR data up front.
const ownerZone = props.module.data.timeZone;
const viewerZone = ref<string | null>(null);
onMounted(() => {
  viewerZone.value = Intl.DateTimeFormat().resolvedOptions().timeZone;
});
const mode = ref<"owner" | "local">("owner");
const requestedZone = computed(() => (mode.value === "local" && viewerZone.value ? viewerZone.value : ownerZone));
// The toggle only earns its place when the viewer's zone differs from the owner's, 
// otherwise both views are identical. Known only after mount, so it appears a beat
// after load (and, for the owner, never).
const showZoneToggle = computed(() => !!viewerZone.value && viewerZone.value !== ownerZone);

// How far back the card looks. Starts at whatever the CMS configured, which is what
// SSR already rendered, so the opening view and the first poll agree. Not
// persisted: a range is a question you ask while reading a card, and storing it
// would mean SSR rendering a fortnight and the client immediately replacing it.
const range = ref<ActivityRange>(props.module.data.windowDays);

// Polls `/api/module/:id` so playtime refreshes in place, starting from SSR data, 
// in `requestedZone` and over `range`, so a flip or a longer window is rebuilt on
// the server rather than re-sliced here.
const { data: liveData, refresh } = useLiveModule(
  props.module.id,
  "playtime",
  props.module.data,
  () => requestedZone.value,
  () => range.value,
);
const d = computed(() => liveData.value);
// Flip owner↔local, or pick a new window: re-fetch straight away rather than
// waiting out the poll interval.
watch([mode, range], () => void refresh());

// The clickable fortnight timeline + day drill-in, shared with Listening. The
// strip's window and drill-in run in the data's zone (`d.timeZone`), so a flip
// moves them with the heatmap. The day response is pre-capped to maxCount, with the
// true distinct-game total and the day's real minutes alongside.
const EMPTY_DAY: PlaytimeDayResponse = { day: "", games: [], total: 0, minutes: 0 };
const {
  selected,
  dayData,
  dayLoading,
  dayError,
  dayExpanded,
  strip,
  cells,
  selectedIndex,
  layout,
  onSelect,
  clear,
} = useLedgerStrip<PlaytimeDayResponse>({
  ledger: () => d.value.ledger,
  fetchDay: (iso) => fetchPlaytimeDay(iso, d.value.timeZone),
  emptyDay: EMPTY_DAY,
  title: (iso, min) => `${day(iso)}: ${min ? duration(min) : t("nothingHere")}`,
  // The window the *data* covers, not the one being requested, mid-fetch the
  // strip keeps matching the rows beside it rather than jumping ahead.
  days: () => d.value.windowDays,
  timeZone: () => d.value.timeZone,
});
const stripStart = computed(() => (strip.value[0] ? day(strip.value[0].day) : ""));

// The top-games list. The server caps `recent` at maxCount (the client never sees
// past the cap); gameCount is the true total, for the headline and "and N more".
const games = computed(() => d.value.recent ?? []);
const gameCount = computed(() => d.value.gameCount);
const {
  shown: shownGames,
  expanded: gamesOpen,
  moreCount: gamesMore,
  overflow: gamesOver,
  atCap: gamesAtCap,
} = useLimitedList({
  rows: games,
  initial: () => d.value.initialCount,
  max: () => d.value.maxCount,
  total: gameCount,
});

// The day panel rows, already capped server-side, with the true distinct-game
// total shipped for "and N more". Reuses the strip's expanded ref (resets on day
// change).
const dayRowsAll = computed(() => dayData.value?.games ?? []);
const dayListTotal = computed(() => dayData.value?.total ?? 0);
const {
  shown: shownDayRows,
  moreCount: dayMore,
  overflow: dayOver,
  atCap: dayAtCap,
} = useLimitedList({
  rows: dayRowsAll,
  initial: () => d.value.initialCount,
  max: () => d.value.maxCount,
  total: dayListTotal,
  expanded: dayExpanded,
});
const dayMinutes = computed(() => dayData.value?.minutes ?? 0);
const dayGameCount = computed(() => dayData.value?.total ?? 0);

// `game` lets the server walk its fallback chain (stored image, Discord image,
// letter tile) even when no cover URL was shipped.
const cover = (url: string | undefined, game: string) => presenceMediaUrl({ url, game });

// ── the weekday×hour heatmap ("when I play") ──────────────────────────────────
// A second card, and Playtime's own, Listening has no equivalent. The day strip
// answers "how much, per day"; this answers "at what time of day".
//
// The grid arrives already bucketed in the display zone, the backend aggregated
// it there from the raw sessions (owner's zone by default, the viewer's when the
// module is flipped to local). So it renders straight, no client re-projection:
// what you see is an exact, DST-correct grid for whichever zone `d.timeZone` is.
// Monday-first weekday abbreviations in the page's locale. A hardcoded English
// array before, which put "Mon Tue Wed" down the side of an otherwise German card.
const DAYS = computed(() => weekdayLabels(locale.value));

// Build the 7×24 grid (Mon-first) from the sparse cells. `%w` is Sun=0, rotate to
// Mon=0.
const heatGrid = computed(() => {
  const grid = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const c of d.value.heat) grid[(c.weekday + 6) % 7]![c.hour] = c.minutes;
  return grid;
});
const heatMax = computed(() => Math.max(1, ...d.value.heat.map((c) => c.minutes)));
const heatLevel = (min: number) => (min === 0 ? 0 : Math.min(4, Math.ceil((min / heatMax.value) * 4)));

// "now" in the grid's zone (`d.timeZone`), so the marker lands on the right cell in
// either view. Held back until mount so SSR and the first client render agree.
const nowMarker = computed(() => {
  if (!viewerZone.value) return { day: -1, hour: -1 };
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: d.value.timeZone,
    weekday: "short",
    hour: "numeric",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const wd = parts.find((p) => p.type === "weekday")?.value ?? "";
  // Matched against the English abbreviations the formatter above emits, not the
  // localized labels: this is an index lookup, and it has to be locale-invariant
  // or the "now" marker lands on a different cell per language.
  return { day: EN_DAYS.indexOf(wd), hour: Number(parts.find((p) => p.type === "hour")?.value ?? -1) };
});

// The card's zone label: "local time" when it is the viewer's (either the toggle is
// hidden because the zones match, or they've flipped to local); otherwise the
// owner's city, so an out-of-zone visitor isn't misled.
const ownerCity = ownerZone.split("/").pop()?.replace(/_/g, " ") ?? ownerZone;
const zoneLabel = computed(() =>
  !showZoneToggle.value || mode.value === "local" ? t("localTime") : t("ownerTime", { city: ownerCity }),
);
// Options for the owner/local toggle. The owner's segment is named for the city
// so an out-of-zone visitor can tell which clock they're reading.
const zoneOptions = computed(() => [
  { value: "owner" as const, label: ownerCity },
  { value: "local" as const, label: t("localTime") },
]);

// Cells for HeatGrid, hour-major: column-flow fills each column top-to-bottom, so
// with 7 rows a column is one hour down the week (Mon→Sun) and the 24 columns are
// the hours. That makes it a true weekday×hour matrix rather than a wrapped
// timeline.
const heatCells = computed<HeatCell[]>(() => {
  const out: HeatCell[] = [];
  for (let hour = 0; hour < 24; hour++) {
    for (let day = 0; day < 7; day++) {
      const min = heatGrid.value[day]?.[hour] ?? 0;
      out.push({
        level: heatLevel(min),
        today: day === nowMarker.value.day && hour === nowMarker.value.hour,
        title: `${DAYS.value[day]} ${String(hour).padStart(2, "0")}:00, ${min ? duration(min) : t("nothingHere")}`,
      });
    }
  }
  return out;
});

const hasData = computed(() => d.value.ledger.length > 0 || games.value.length > 0 || d.value.heat.length > 0);
</script>

<template>
  <ModuleSection :id="module.id" :heading="d.heading" :note="d.note">
    <p v-if="!hasData" class="pt-empty">
      {{ t("emptyPlaytime") }}
    </p>

    <template v-else>
      <div class="pt-top">
        <div class="pt-stats">
          <StatTile size="hero" :label='t("timePlayed")' label-hidden>
            <template #value><Duration :minutes="d.totalMinutes" /></template>
          </StatTile>
          <StatTile size="small" :value="gameCount" :label='plural("game", gameCount)' />
        </div>
        <div class="pt-bar">
          <span v-if="selected" class="pt-scope">{{ day(selected) }}</span>
          <ActivityRangePicker v-else v-model="range" :window-days="d.windowDays" />
        </div>
      </div>

      <HeatStrip
        v-if="d.ledger.length"
        :cells="cells"
        :selected-index="selectedIndex"
        :start-label="stripStart"
        :rows="layout.rows"
        :cell-height="layout.cellHeight"
        @select="onSelect"
      />

      <DrillPanel
        :title='t("topGames")'
        :day-title="selected ? day(selected) : ''"
        :back-label='t("backToTopGames")'
        :selected="selected"
        :loading="dayLoading"
        :error="dayError"
        :has-day="dayGameCount > 0"
        :empty-label='t("emptyDayPlaytime")'
        @back="clear"
      >
        <template #summary>
          <Duration :minutes="dayMinutes" />, {{ dayGameCount }} {{ plural("game", dayGameCount) }}
        </template>

        <template #day>
          <RankedRow
            v-for="(g, i) in shownDayRows"
            :key="g.name"
            :rank="i + 1"
            :name="g.name"
            :subtitle="g.genre"
            :art="cover(g.coverUrl, g.name)"
            :highlight="i === 0"
          >
            <Duration :minutes="g.minutes" /><small v-if="!g.exact"> +</small>
          </RankedRow>
          <ListFooter
            :more-count="dayMore"
            :expanded="dayExpanded"
            :overflow="dayAtCap ? dayOver : 0"
            @toggle="dayExpanded = !dayExpanded"
          />
        </template>

        <ol class="pt-wall">
          <ArtTile
            v-for="(g, i) in shownGames"
            :key="g.name"
            ratio="square"
            :rank="i + 1"
            :name="g.name"
            :subtitle="g.genre"
            :art="cover(g.coverUrl, g.name)"
            :highlight="i === 0"
          >
            <Duration :minutes="g.minutes" /><small v-if="!g.exact"> +</small>
          </ArtTile>
        </ol>
        <ListFooter
          :more-count="gamesMore"
          :expanded="gamesOpen"
          :overflow="gamesAtCap ? gamesOver : 0"
          @toggle="gamesOpen = !gamesOpen"
        />
      </DrillPanel>

      <details v-if="d.heat.length" class="pt-when">
        <summary class="pt-when-sum">{{ t("showWhenIPlay") }}</summary>
        <div class="pt-when-body">
          <CardHeader as="span" :title='t("whenIPlay")'>
            <template #note>
              <span v-if="!showZoneToggle" class="pt-scope">{{ zoneLabel }}</span>
              <SegmentedControl v-else v-model="mode" :options="zoneOptions" :label='t("showTimesIn")' size="sm" />
            </template>
          </CardHeader>
          <div class="pt-heat">
            <div class="pt-heat-days"><span v-for="dl in DAYS" :key="dl">{{ dl }}</span></div>
            <div class="pt-heat-plot">
              <HeatGrid :cells="heatCells" :min-cell="8" :cell-height="18" :label='t("whenIPlay")' legend />
              <div class="pt-heat-axis"><span>00:00</span><span>12:00</span><span>23:00</span></div>
            </div>
          </div>
        </div>
      </details>
    </template>
  </ModuleSection>
</template>

<style scoped>
.pt-empty {
  color: var(--muted);
  font-size: var(--fs-body);
}
.pt-top {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  margin-bottom: var(--space-5);
}
.pt-stats {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-4) var(--space-7);
}
.pt-stats :deep(.st--small) {
  min-width: 7rem;
}
.pt-bar {
  display: flex;
  justify-content: flex-start;
}
@container (min-width: 720px) {
  .pt-top {
    flex-direction: row;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--space-5);
  }
  .pt-bar {
    justify-content: flex-end;
  }
}
.pt-wall {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-5) var(--space-4);
  align-items: start;
  margin: 0;
  padding: 0;
}
.pt-wall :deep(.at-1) {
  grid-column: 1 / -1;
}
.pt-wall :deep(.at-1 .at-name) {
  font-family: var(--f-d);
  font-stretch: 75%;
  font-weight: 700;
  font-size: var(--fs-h2);
  line-height: 1.05;
}
.pt-wall :deep(.at-1 .at-val),
.pt-wall :deep(.at-1 .at-by) {
  font-size: var(--fs-body);
}
@container (min-width: 720px) {
  .pt-wall {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .pt-wall :deep(.at-1) {
    grid-column: span 2;
    grid-row: span 2;
  }
}
.pt-when {
  margin-top: var(--space-3);
  border-top: 1px solid var(--line-1);
}
.pt-when-sum {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 44px;
  cursor: pointer;
  list-style: none;
  font-family: var(--f-b);
  font-size: var(--fs-small);
  font-weight: 600;
  color: var(--live-ink);
}
.pt-when-sum::-webkit-details-marker {
  display: none;
}
.pt-when-sum::before {
  content: "";
  width: var(--space-2);
  height: var(--space-2);
  border-right: 2px solid currentColor;
  border-bottom: 2px solid currentColor;
  transform: rotate(-45deg);
  transition: transform var(--dur-fast) var(--ease-out);
}
.pt-when[open] > .pt-when-sum::before {
  transform: rotate(45deg);
}
.pt-when-sum:hover {
  color: var(--ink-strong);
}
.pt-when-body {
  padding-top: var(--space-2);
}
.pt-scope {
  font-family: var(--f-b);
  font-size: var(--fs-meta);
  color: var(--muted);
}

/* Fixed 18px rows and a 3px gap mirror the grid's fixed-height cells
   (:cell-height="18"), so the seven weekday labels line up with the seven rows. */
.pt-heat {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: var(--space-2);
  align-items: start;
}
.pt-heat-days {
  display: grid;
  grid-template-rows: repeat(7, 18px);
  gap: 3px;
  padding: var(--space-1) 0;
  font-family: var(--f-b);
  font-size: var(--fs-meta);
  line-height: 1;
  color: var(--muted);
}
.pt-heat-days span {
  display: flex;
  align-items: center;
  justify-content: flex-end;
}
.pt-heat-axis {
  display: flex;
  justify-content: space-between;
  font-family: var(--f-m);
  font-size: var(--fs-meta);
  color: var(--muted);
  margin-top: var(--space-2);
  padding: 0 var(--space-1);
}
</style>
