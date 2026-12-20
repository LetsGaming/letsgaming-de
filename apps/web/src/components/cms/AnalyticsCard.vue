<script setup lang="ts">
/**
 * One ranked list as horizontal bars: a heading, a label and a count per row, and a
 * thin bar scaled to the largest row. Capped with the same "show more" footer the
 * other lists on the site use.
 */
import { computed } from "vue";
import type { AnalyticsRow } from "@lg/core";
import { useLimitedList } from "../../composables/useLimitedList";
import { MIN_BASE, formatPercent } from "../../lib/analytics-view";
import ListFooter from "../ui/ListFooter.vue";
import EstimateTag from "./analytics/EstimateTag.vue";

const props = withDefaults(
  defineProps<{
    title?: string;
    /** Marks the heading when the rows describe people. */
    estimate?: boolean;
    /** Short quiet text after the heading, such as "from the script". */
    note?: string;
    rows?: AnalyticsRow[];
    /** Display text for a key. The full text stays available on hover. */
    format?: (key: string) => string;
    empty?: string;
    initial?: number;
    /** Show each row's share of this total as a percent, when the total is big enough. */
    total?: number;
    /** Render without the card around it, for use inside another card. */
    bare?: boolean;
    /** Show keys in the value face (paths and host names). */
    mono?: boolean;
  }>(),
  { initial: 5 },
);

const rows = computed(() => props.rows ?? []);
const { shown, expanded, moreCount } = useLimitedList({
  rows,
  initial: () => props.initial,
  max: () => rows.value.length,
});

const peak = computed(() => Math.max(1, ...rows.value.map((r) => r.count)));
const label = (key: string) => props.format?.(key) ?? key;
const share = (count: number) =>
  props.total !== undefined && props.total >= MIN_BASE ? formatPercent(count / props.total) : "";
</script>

<template>
  <div :class="bare ? 'barlist' : 'card barlist'">
    <component :is="bare ? 'h4' : 'h3'" v-if="title" class="heading">
      {{ title }}
      <EstimateTag v-if="estimate" />
      <span v-if="note" class="muted note">{{ note }}</span>
    </component>
    <ul v-if="shown.length">
      <li v-for="r in shown" :key="r.key">
        <div class="line">
          <span class="key" :class="{ mono }" :title="label(r.key)">{{ label(r.key) }}</span>
          <span class="num">
            <b>{{ r.count.toLocaleString("en-US") }}</b>
            <span v-if="share(r.count)" class="pct">{{ share(r.count) }}</span>
          </span>
        </div>
        <div class="track" aria-hidden="true"><i :style="{ width: `${(r.count / peak) * 100}%` }" /></div>
      </li>
    </ul>
    <p v-else-if="empty" class="muted">{{ empty }}</p>
    <ListFooter :more-count="moreCount" :expanded="expanded" @toggle="expanded = !expanded" />
    <slot />
  </div>
</template>

<style scoped>
.barlist ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--sp-8);
}
.barlist li {
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
  padding: 0;
  border: 0;
}
.line {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--sp-8);
  font-size: var(--fs-body);
}
.key {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.key.mono {
  font-family: var(--cms-font-value);
  font-size: var(--fs-small);
}
.num {
  flex: none;
  display: inline-flex;
  align-items: baseline;
  gap: var(--sp-6);
  font-family: var(--cms-font-value);
  font-size: var(--fs-small);
}
.num b {
  font-weight: 500;
  color: var(--ink-strong);
}
.pct {
  min-width: 3ch;
  text-align: right;
  color: var(--muted);
}
.track {
  height: var(--sp-4);
  border-radius: var(--r-xs);
  background: var(--line);
  overflow: hidden;
}
.track i {
  display: block;
  height: 100%;
  background: var(--stack-1);
}
.note {
  font-weight: 400;
}
h4.heading {
  margin: 0;
  font-size: var(--fs-small);
}
</style>
