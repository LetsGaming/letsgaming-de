<script setup lang="ts">
import { computed, ref } from "vue";
import type { AnalyticsReport } from "@lg/core";
import { bucketLabel, firstMeasuredIndex, formatSince, visitSeries } from "../../../lib/analytics-view";
import HelpTip from "../HelpTip.vue";
import ToggleSwitch from "../ToggleSwitch.vue";
import EstimateTag from "./EstimateTag.vue";
import StackedBars from "./StackedBars.vue";

const props = defineProps<{ report: AnalyticsReport }>();

const showAutomated = ref(false);
const chart = computed(() => props.report.chart);
const series = computed(() => visitSeries(chart.value, showAutomated.value));
const first = computed(() =>
  props.report.partial
    ? firstMeasuredIndex(chart.value.buckets, props.report.range.unit, props.report.since, props.report.range.timeZone)
    : 0,
);
const caption = computed(() => {
  const b = chart.value.buckets;
  const span = b.length ? ` from ${bucketLabel(b[first.value] ?? b[0] as string)} to ${bucketLabel(b[b.length - 1] as string)}` : "";
  return `Visits per ${props.report.range.unit}${span}, in ${props.report.range.timeZone}.`;
});
</script>

<template>
  <section class="card" aria-labelledby="visits-over-time">
    <div class="head">
      <h3 id="visits-over-time">
        Visits over time
        <EstimateTag />
        <HelpTip text="Human visits are split by how sure we are: high confidence means someone used the mouse, touch or keyboard, likely means a browser rendered the page. Unconfirmed visits showed neither and are not counted as human." />
      </h3>
      <ToggleSwitch v-model="showAutomated">Show automated</ToggleSwitch>
    </div>
    <p v-if="report.partial && report.since" class="muted note">
      Measurement starts {{ formatSince(report.since) }}. Time before that is shown as not measured, not as no visits.
    </p>
    <StackedBars
      :buckets="chart.buckets"
      :series="series"
      :unit="report.range.unit"
      :first-measured="first"
      :anomalies="chart.anomalies"
      :caption="caption"
    />
  </section>
</template>

<style scoped>
.head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-8) var(--sp-16);
}
.head h3 {
  margin: 0;
}
.note {
  margin: 0;
}
</style>
