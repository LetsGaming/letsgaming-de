<script setup lang="ts">
import { computed } from "vue";
import type { AnalyticsReport } from "@lg/core";
import { sourceLabel } from "../../../lib/analytics-view";
import AnalyticsCard from "../AnalyticsCard.vue";
import ReferrerRules from "./ReferrerRules.vue";

const props = defineProps<{ report: AnalyticsReport }>();

const rows = computed(() => props.report.sources.rows.map((r) => ({ key: r.key, count: r.count })));
</script>

<template>
  <AnalyticsCard
    title="Where visitors come from"
    estimate
    :rows="rows"
    :format="sourceLabel"
    :total="report.sources.total"
    empty="No visits with a known source in this range."
  >
    <details class="expand">
      <summary>Referring sites</summary>
      <AnalyticsCard
        bare
        mono
        :rows="report.referrers"
        :initial="8"
        :total="report.sources.total"
        empty="No referring sites in this range. Direct visits have none."
      />
    </details>
    <details class="expand">
      <summary>Name a source</summary>
      <ReferrerRules />
    </details>
  </AnalyticsCard>
</template>

<style scoped>
.expand > summary {
  cursor: pointer;
  min-height: 32px;
  display: flex;
  align-items: center;
  font-family: var(--cms-font-ui);
  font-size: var(--fs-small);
  color: var(--purple-br);
}
</style>
