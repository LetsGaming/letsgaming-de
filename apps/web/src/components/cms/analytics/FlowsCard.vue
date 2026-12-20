<script setup lang="ts">
import { computed, ref } from "vue";
import type { AnalyticsReport } from "@lg/core";
import { formatCount, topFlows } from "../../../lib/analytics-view";
import EstimateTag from "./EstimateTag.vue";

const props = defineProps<{ report: AnalyticsReport }>();

const LIMIT = 8;
const expanded = ref(false);
const all = computed(() => topFlows(props.report.flows, 100));
const rows = computed(() => (expanded.value ? all.value : all.value.slice(0, LIMIT)));
</script>

<template>
  <section class="card" aria-labelledby="flows-heading">
    <h3 id="flows-heading">Journeys <EstimateTag /></h3>
    <p v-if="!all.length" class="muted">No visitor moved from one page to another in this range.</p>
    <ul v-else>
      <li v-for="f in rows" :key="f.from + '>' + f.to">
        <span class="route" :title="`${f.from} to ${f.to}`">
          <span class="p">{{ f.from }}</span>
          <span class="arrow" aria-label="to">→</span>
          <span class="p">{{ f.to }}</span>
        </span>
        <b>{{ formatCount(f.count) }}</b>
      </li>
    </ul>
    <button v-if="all.length > LIMIT" type="button" class="link more" :aria-expanded="expanded" @click="expanded = !expanded">
      {{ expanded ? "Show fewer" : `Show all ${all.length}` }}
    </button>
  </section>
</template>

<style scoped>
ul {
  list-style: none;
  margin: 0;
  padding: 0;
}
li {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--sp-8);
  padding: var(--sp-4) 0;
  border-top: 1px solid var(--line);
  font-size: var(--fs-small);
}
li:first-child {
  border-top: 0;
}
.route {
  display: flex;
  align-items: baseline;
  gap: var(--sp-6);
  min-width: 0;
  font-family: var(--cms-font-value);
}
.p {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.arrow {
  flex: none;
  color: var(--muted);
}
b {
  flex: none;
  font-weight: 500;
  font-family: var(--cms-font-value);
  color: var(--ink-strong);
}
.more {
  align-self: flex-start;
  min-height: 32px;
}
</style>
