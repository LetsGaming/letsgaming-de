<script setup lang="ts">
import { computed } from "vue";
import type { AnalyticsReport } from "@lg/core";
import { formatCount, heatView, hourLabel } from "../../../lib/analytics-view";
import EstimateTag from "./EstimateTag.vue";

const props = defineProps<{ report: AnalyticsReport }>();

const heat = computed(() => (props.report.when ? heatView(props.report.when) : null));
const hours = Array.from({ length: 24 }, (_, h) => h);
const levels = [0, 1, 2, 3, 4] as const;
</script>

<template>
  <section class="card" aria-labelledby="when-heading">
    <h3 id="when-heading">When visitors come <EstimateTag /></h3>
    <p v-if="!heat" class="muted">
      The weekday view needs hourly data, which is only kept for a limited time. Pick a shorter range to see it.
    </p>
    <p v-else-if="heat.max === 0" class="muted">No human visits in this range.</p>
    <template v-else>
      <div class="scroller">
        <table class="heat">
          <caption class="visually-hidden">
            Human visits by weekday and hour of day, {{ report.range.timeZone }}. Busiest hour: {{ formatCount(heat.max) }} visits.
          </caption>
          <thead>
            <tr>
              <td />
              <th v-for="h in hours" :key="h" scope="col" :class="{ tick: h % 6 === 0 }">
                <span :class="h % 6 === 0 ? undefined : 'visually-hidden'">{{ h % 6 === 0 ? h : hourLabel(h) }}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in heat.rows" :key="r.day">
              <th scope="row" :title="r.day">{{ r.short }}</th>
              <td
                v-for="c in r.cells"
                :key="c.hour"
                :class="`lvl l${c.level}`"
                :title="`${r.day} ${hourLabel(c.hour)}: ${c.count} ${c.count === 1 ? 'visit' : 'visits'}`"
              >
                <span class="visually-hidden">{{ c.count }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="key">
        <span class="muted">Fewer</span>
        <i v-for="l in levels" :key="l" :class="`lvl l${l}`" aria-hidden="true" />
        <span class="muted">More, up to {{ formatCount(heat.max) }} in one hour</span>
      </div>
      <p class="muted zone">Hours are in {{ report.range.timeZone }}.</p>
    </template>
  </section>
</template>

<style scoped>
.scroller {
  overflow-x: auto;
  max-width: 100%;
}
.heat {
  width: 100%;
  min-width: 340px;
  border-collapse: separate;
  border-spacing: 2px;
  table-layout: fixed;
}
.heat th {
  font-weight: 400;
  font-size: var(--fs-micro);
  color: var(--muted);
  text-align: left;
  white-space: nowrap;
}
.heat thead th {
  text-align: left;
  overflow: visible;
}
.heat tbody th {
  width: 32px;
}
.heat thead td:first-child {
  width: 32px;
}
.heat td {
  height: 18px;
  border-radius: var(--r-1);
}
.l0 {
  background: var(--heat-0);
}
.l1 {
  background: var(--heat-1);
}
.l2 {
  background: var(--heat-2);
}
.l3 {
  background: var(--heat-3);
}
.l4 {
  background: var(--heat-4);
}
.key {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--sp-4);
  font-size: var(--fs-micro);
}
.key i {
  display: inline-block;
  width: 14px;
  height: 14px;
  border-radius: var(--r-1);
}
.key span:first-child {
  margin-right: var(--sp-2);
}
.key span:last-child {
  margin-left: var(--sp-4);
}
.zone {
  margin: 0;
}
</style>
