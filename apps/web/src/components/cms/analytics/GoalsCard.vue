<script setup lang="ts">
import { computed } from "vue";
import type { AnalyticsReport } from "@lg/core";
import { formatCount, goalRows } from "../../../lib/analytics-view";
import EstimateTag from "./EstimateTag.vue";

const props = defineProps<{ report: AnalyticsReport }>();

const rows = computed(() => goalRows(props.report.goals, props.report.headline.humanVisits.total ?? 0));
</script>

<template>
  <section class="card" aria-labelledby="goals-heading">
    <h3 id="goals-heading">Goals <EstimateTag /></h3>
    <ul>
      <li v-for="g in rows" :key="g.goal">
        <div class="top">
          <span>{{ g.label }}</span>
          <span class="nums">
            <b>{{ formatCount(g.count) }}</b>
            <span v-if="g.rate" class="muted">{{ g.rate }} of visits</span>
          </span>
        </div>
        <p v-if="g.count > 0 && (g.topSource || g.topEntry)" class="muted sub">
          <template v-if="g.topSource">Mostly from {{ g.topSource }}</template>
          <template v-if="g.topSource && g.topEntry">, </template>
          <template v-if="g.topEntry">usually after landing on <span class="mono" :title="g.topEntry">{{ g.topEntry }}</span></template>
        </p>
      </li>
    </ul>
  </section>
</template>

<style scoped>
ul {
  list-style: none;
  margin: 0;
  padding: 0;
}
li {
  padding: var(--sp-6) 0;
  border-top: 1px solid var(--line);
  font-size: var(--fs-body);
}
li:first-child {
  border-top: 0;
}
.top {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--sp-4) var(--sp-8);
}
.nums {
  display: inline-flex;
  align-items: baseline;
  gap: var(--sp-8);
  font-size: var(--fs-small);
}
.nums b {
  font-weight: 500;
  font-family: var(--cms-font-value);
  color: var(--ink-strong);
}
.sub {
  margin: var(--sp-2) 0 0;
  overflow-wrap: anywhere;
}
.mono {
  font-family: var(--cms-font-value);
}
</style>
