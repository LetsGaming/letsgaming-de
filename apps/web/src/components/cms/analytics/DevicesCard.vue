<script setup lang="ts">
import { computed } from "vue";
import type { AnalyticsReport } from "@lg/core";
import { prettifyId } from "../../../lib/analytics-view";
import AnalyticsCard from "../AnalyticsCard.vue";
import EstimateTag from "./EstimateTag.vue";

const props = defineProps<{ report: AnalyticsReport }>();
const d = computed(() => props.report.devices);
</script>

<template>
  <section class="card" aria-labelledby="devices-heading">
    <h3 id="devices-heading">Devices <EstimateTag /></h3>
    <div class="grid">
      <AnalyticsCard bare title="Device" :rows="d.device" :format="prettifyId" :initial="4" empty="No data yet." />
      <AnalyticsCard bare title="Browser" :rows="d.browser" :initial="4" empty="No data yet." />
      <AnalyticsCard bare title="Operating system" :rows="d.os" :initial="4" empty="No data yet." />
      <AnalyticsCard
        bare
        title="Screen size"
        note="from the page script"
        :rows="d.viewport"
        :format="prettifyId"
        :initial="4"
        empty="No data yet."
      />
    </div>
  </section>
</template>

<style scoped>
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: var(--sp-16) var(--sp-24);
}
</style>
