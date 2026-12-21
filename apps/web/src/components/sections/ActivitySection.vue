<script setup lang="ts">
import { useT } from "~/composables/useT";
import { DEFAULT_TIMEZONE, type ResolvedModule } from "@lg/core";
import ModuleSection from "../ui/ModuleSection.vue";
import CardHeader from "../ui/CardHeader.vue";
import Freshness from "../ui/Freshness.vue";
import HeatGrid, { type HeatCell } from "../ui/HeatGrid.vue";
import LanguageBars from "../ui/LanguageBars.vue";
import ListFooter from "../ui/ListFooter.vue";
import SmartLink from "../ui/SmartLink.vue";
import { useLimitedList } from "../../composables/useLimitedList";
import { computed } from "vue";

const { t, plural, day, locale } = useT();
const eventDay = (iso: string) =>
  // The owner's zone, fixed, so the server render and the visitor's browser print the same day.
  new Date(iso).toLocaleDateString(locale.value, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: DEFAULT_TIMEZONE,
  });
const props = defineProps<{
  module: Extract<ResolvedModule, { kind: "activity" }>;
}>();

const EVENTS_SHOWN = 5;
const allEvents = computed(() => props.module.data.events);
const {
  shown: events,
  expanded,
  moreCount: hidden,
} = useLimitedList({
  rows: allEvents,
  initial: EVENTS_SHOWN,
  max: () => allEvents.value.length,
});

// The second figure (commits this year) leads; the rest stay small beside it.
const lead = computed(() => props.module.data.stats[1] ?? props.module.data.stats[0]);
const rest = computed(() => props.module.data.stats.filter((s) => s !== lead.value));

// Levels are bucketed on the server. The tooltip reads the raw count and calendar
// date, not the bucketed shade.
const contributionCells = computed<HeatCell[]>(() => {
  const { levels, counts, dates } = props.module.data.contributions;
  return levels.map((level, i) => ({
    level,
    title: t("commitsOnDay", {
      n: counts[i] ?? 0,
      noun: plural("commit", counts[i] ?? 0),
      date: day(dates[i] ?? ""),
    }),
  }));
});
</script>

<template>
  <ModuleSection :id="module.id" :heading="module.data.heading">
    <template #note><Freshness :freshness="module.data.freshness" /></template>
    <div v-if="lead" class="lead enter" style="--i: 0">
      <p class="lead-fig">
        <span class="lead-n">{{ lead.value }}<small v-if="lead.unit">{{ lead.unit }}</small></span>
        <span class="lead-l">{{ lead.label }}</span>
      </p>
      <ul v-if="rest.length" class="rest">
        <li v-for="(s, i) in rest" :key="i">
          <span class="rest-n">{{ s.value }}<small v-if="s.unit">{{ s.unit }}</small></span>
          <span class="rest-l">{{ s.label }}</span>
        </li>
      </ul>
    </div>
    <div class="heat enter" style="--i: 1">
      <HeatGrid :cells="contributionCells" :min-cell="8" :cell-height="16" :label='t("contributions")' legend />
      <p class="heat-scope">{{ t("contributionsScope", { n: module.data.contributions.total }) }}</p>
    </div>
    <div class="dash2">
      <div class="activity-events">
        <CardHeader :title='t("recentEvents")' :note='t("newestFirst")' />
        <p v-if="!module.data.events.length" class="sub">{{ t("emptyActivity") }}</p>
        <ul v-else class="feed">
          <li v-for="(e, i) in events" :key="i">
            <SmartLink :href="e.href" as="div" class="ev" :class="{ 'ev-link': e.href }">
              <span class="ev-when" :title="e.relative">{{ eventDay(e.at) }}</span>
              <span class="ev-text">
                <span class="ev-what">{{ e.text }}</span>
                <span v-if="e.meta" class="ev-meta">{{ e.meta }}</span>
              </span>
            </SmartLink>
          </li>
        </ul>
        <ListFooter :more-count="hidden" :expanded="expanded" @toggle="expanded = !expanded" />
      </div>
      <div class="dash2__side">
        <CardHeader :title='t("languages")' :note='t("languagesScope")' />
        <LanguageBars :languages="module.data.languages" />
      </div>
    </div>
  </ModuleSection>
</template>

<style scoped>
.lead {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-5) var(--space-8);
  margin-bottom: var(--space-5);
}
.lead-fig {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
}
.lead-n {
  font-family: var(--f-d);
  font-stretch: 75%;
  font-weight: 800;
  font-size: var(--fs-figure);
  line-height: 0.9;
  letter-spacing: -0.01em;
  color: var(--live-ink);
  font-variant-numeric: tabular-nums;
}
.lead-n small {
  margin-left: var(--space-2);
  font-size: var(--fs-h2);
  font-weight: 700;
  color: var(--muted);
}
.lead-l {
  font-size: var(--fs-lede);
  color: var(--ink);
}
.rest {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3) var(--space-6);
  margin: 0;
  padding: 0;
  list-style: none;
}
.rest li {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
}
.rest-n {
  font-weight: 700;
  font-size: var(--fs-h3);
  color: var(--ink-strong);
  font-variant-numeric: tabular-nums;
}
.rest-n small {
  margin-left: var(--sp-2);
  font-size: var(--fs-small);
  font-weight: 600;
  color: var(--muted);
}
.rest-l {
  font-size: var(--fs-small);
  color: var(--muted);
}

.heat-scope {
  margin: var(--space-2) 0 0;
  font-size: var(--fs-meta);
  color: var(--muted);
}

.dash2 {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-7);
  margin-top: var(--space-8);
}
@container (min-width: 720px) {
  .dash2 {
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
    gap: var(--space-8);
  }
}

.activity-events {
  min-width: 0;
}
.feed {
  margin: 0;
  padding: 0;
  list-style: none;
}
.feed li + li {
  border-top: 1px solid var(--line-1);
}
.ev {
  display: grid;
  grid-template-columns: 7.5rem minmax(0, 1fr);
  gap: var(--space-4);
  align-items: baseline;
  padding: var(--space-3) 0;
  color: inherit;
  text-decoration: none;
}
.ev-when {
  font-size: var(--fs-small);
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.ev-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.ev-what {
  font-size: var(--fs-body);
  line-height: 1.35;
  color: var(--ink-strong);
  overflow-wrap: anywhere;
  transition: color var(--dur-fast) ease;
}
.ev-meta {
  font-size: var(--fs-meta);
  color: var(--muted);
}
a.ev-link:hover .ev-what,
a.ev-link:focus-visible .ev-what {
  color: var(--live-ink);
}
@media (max-width: 480px) {
  .ev {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
  }
}
</style>
