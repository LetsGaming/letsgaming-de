<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import { useCmsContext } from "../../../composables/cmsContext";
import { headlineTiles } from "../../../lib/analytics-view";
import DataNotes from "../analytics/DataNotes.vue";
import DevicesCard from "../analytics/DevicesCard.vue";
import FlowsCard from "../analytics/FlowsCard.vue";
import GoalsCard from "../analytics/GoalsCard.vue";
import HeadlineTiles from "../analytics/HeadlineTiles.vue";
import LegacyView from "../analytics/LegacyView.vue";
import PagesTable from "../analytics/PagesTable.vue";
import RangeBar from "../analytics/RangeBar.vue";
import SourcesCard from "../analytics/SourcesCard.vue";
import VisitsChart from "../analytics/VisitsChart.vue";
import WhenHeatmap from "../analytics/WhenHeatmap.vue";
import WhoVisits from "../analytics/WhoVisits.vue";

// View-only panel. All state and handlers come from the shared CMS context.
const {
  RANGES,
  analytics,
  analyticsAt,
  loadingA,
  pollFailing,
  rangeHours,
  customRange,
  setRange,
  setCustomRange,
  clearCustomRange,
  refreshAnalytics,
  legacy,
  legacyOpen,
  legacyLoading,
  legacyFailed,
  loadLegacy,
  setLegacyOpen,
  pick,
} = useCmsContext();

const tiles = computed(() => (analytics.value ? headlineTiles(analytics.value) : []));

const now = ref(Date.now());
const tick = setInterval(() => (now.value = Date.now()), 10_000);
onBeforeUnmount(() => clearInterval(tick));
const age = computed(() => {
  if (!analyticsAt.value) return "";
  const secs = Math.max(0, Math.round((now.value - analyticsAt.value) / 1000));
  return secs < 60 ? "just now" : `${Math.round(secs / 60)} min ago`;
});
</script>

<template>
  <section class="pane">
    <div class="top">
      <RangeBar
        :ranges="RANGES"
        :hours="rangeHours"
        :custom="customRange"
        @range="setRange"
        @custom="setCustomRange"
        @reset="clearCustomRange"
      />
      <p class="muted status" aria-live="polite">
        <template v-if="pollFailing">
          Could not reach the server, retrying.
          <button type="button" class="link" :disabled="loadingA" @click="refreshAnalytics">Retry now</button>
        </template>
        <template v-else-if="loadingA">Updating...</template>
        <template v-else-if="age">
          Updated {{ age }}.
          <button type="button" class="link" @click="refreshAnalytics">Refresh</button>
        </template>
      </p>
    </div>

    <p v-if="!analytics && !pollFailing" class="muted">Loading...</p>
    <div v-else-if="!analytics" class="card state">
      <h3>Could not load analytics</h3>
      <p class="muted">The server did not answer. This page keeps trying on its own.</p>
      <button type="button" class="btn ghost" :disabled="loadingA" @click="refreshAnalytics">Try again</button>
    </div>

    <template v-else>
      <p v-if="analytics.range.approximateZone" class="muted">
        Day columns for this time zone are rebuilt from hourly data, so they are approximate and only reach back about
        90 days.
      </p>

      <div v-if="!analytics.measured" class="card state">
        <h3>No visits measured in this range</h3>
        <p class="muted">
          Visit measurement starts with the first visit after the update. Until then there is nothing to show here.
        </p>
        <button v-if="analytics.legacy.hasData" type="button" class="btn ghost" @click="setLegacyOpen(true)">
          Show the old request counts
        </button>
      </div>

      <template v-else>
        <ul v-if="analytics.insights.length" class="insights" aria-label="What stands out">
          <li v-for="i in analytics.insights.slice(0, 3)" :key="i.id">{{ i.text }}</li>
        </ul>
        <HeadlineTiles :tiles="tiles" />
        <VisitsChart :report="analytics" />
        <div class="pair">
          <WhoVisits :report="analytics" />
          <SourcesCard :report="analytics" />
        </div>
        <PagesTable :report="analytics" />
        <div class="pair">
          <FlowsCard :report="analytics" />
          <GoalsCard :report="analytics" />
        </div>
        <DevicesCard :report="analytics" />
        <WhenHeatmap :report="analytics" />
      </template>

      <DataNotes :report="analytics" :legacy-open="legacyOpen" @legacy="setLegacyOpen(!legacyOpen)" @settings="pick('settings')" />
      <LegacyView
        v-if="legacyOpen"
        :legacy="legacy"
        :loading="legacyLoading"
        :failed="legacyFailed"
        @retry="loadLegacy"
        @close="setLegacyOpen(false)"
      />
    </template>
  </section>
</template>

<style scoped>
.top {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--sp-8) var(--sp-16);
}
.status {
  margin: 0;
}
.status .link {
  min-height: 32px;
}
.state {
  align-items: flex-start;
}
.insights {
  list-style: none;
  margin: 0;
  padding: var(--sp-8) var(--sp-12);
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
  border-left: 2px solid var(--purple-br);
  background: var(--card);
  border-radius: var(--r-s);
  font-size: var(--fs-body);
}
.pair {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: var(--sp-12);
  align-items: start;
}
@media (max-width: 719.98px) {
  .pair {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
