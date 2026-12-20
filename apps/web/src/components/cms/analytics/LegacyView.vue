<script setup lang="ts">
import { computed } from "vue";
import type { LegacyReport } from "@lg/core";
import { firstMeasuredIndex, formatCount, legacySeries, legacyTitle } from "../../../lib/analytics-view";
import AnalyticsCard from "../AnalyticsCard.vue";
import StackedBars from "./StackedBars.vue";

const props = defineProps<{ legacy: LegacyReport | null; loading: boolean; failed: boolean }>();
const emit = defineEmits<{ retry: []; close: [] }>();

const series = computed(() => (props.legacy ? legacySeries(props.legacy) : []));
const first = computed(() =>
  props.legacy ? firstMeasuredIndex(props.legacy.chart.buckets, props.legacy.range.unit, null, props.legacy.range.timeZone) : 0,
);
</script>

<template>
  <section class="card legacy" aria-labelledby="legacy-heading">
    <div class="head">
      <h3 id="legacy-heading">{{ legacy ? legacyTitle(legacy.until) : "Requests, old method" }}</h3>
      <button type="button" class="link" @click="emit('close')">Hide</button>
    </div>
    <p v-if="loading && !legacy" class="muted">Loading...</p>
    <div v-else-if="failed && !legacy" class="state">
      <p class="muted">Could not load the old figures.</p>
      <button type="button" class="btn ghost" @click="emit('retry')">Try again</button>
    </div>
    <template v-else-if="legacy">
      <p class="muted">
        These numbers counted requests, and most requests did not come from people. They cannot be compared with the
        visit figures above.
      </p>
      <p class="totals">
        <span><b>{{ formatCount(legacy.totals.pageviews) }}</b> page views</span>
        <span><b>{{ formatCount(legacy.totals.bots) }}</b> bots</span>
        <span><b>{{ formatCount(legacy.totals.probes) }}</b> probes</span>
      </p>
      <StackedBars
        :buckets="legacy.chart.buckets"
        :series="series"
        :unit="legacy.range.unit"
        :first-measured="first"
        :height="180"
        noun="requests"
        :caption="`Requests per ${legacy.range.unit} by the old method, in ${legacy.range.timeZone}.`"
      />
      <div class="pair">
        <AnalyticsCard bare mono title="Pages requested" :rows="legacy.paths" :initial="5" empty="No requests in this range." />
        <AnalyticsCard bare mono title="Referrers" :rows="legacy.referrers" :initial="5" empty="No referrers in this range." />
      </div>
    </template>
  </section>
</template>

<style scoped>
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-8);
}
.head h3 {
  margin: 0;
}
.state {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--sp-8);
}
.totals {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-4) var(--sp-16);
  margin: 0;
  font-size: var(--fs-small);
}
.totals b {
  font-family: var(--cms-font-value);
  font-weight: 500;
  color: var(--ink-strong);
}
.pair {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: var(--sp-16) var(--sp-24);
}
</style>
