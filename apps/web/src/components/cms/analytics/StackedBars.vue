<script setup lang="ts">
/**
 * Stacked columns over time, drawn as SVG at the width of its box, so labels stay
 * at a readable size on a phone. The SVG is hidden from assistive technology; the
 * same numbers are in a data table that the toggle shows.
 */
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { buildBars, formatCount, type BarSeries } from "../../../lib/analytics-view";

const props = withDefaults(
  defineProps<{
    buckets: string[];
    series: BarSeries[];
    unit: "hour" | "day";
    /** Index of the first bucket that has data; earlier ones are drawn as "not measured". */
    firstMeasured?: number;
    anomalies?: string[];
    /** Describes the table: what is counted and in which zone. */
    caption: string;
    height?: number;
    /** The word for the unit counted, plural: "visits", "requests". */
    noun?: string;
  }>(),
  { firstMeasured: 0, anomalies: () => [], height: 220, noun: "visits" },
);

const box = ref<HTMLElement | null>(null);
const width = ref(640);
let observer: ResizeObserver | undefined;

onMounted(() => {
  if (!box.value) return;
  width.value = Math.max(240, Math.round(box.value.clientWidth));
  if (typeof ResizeObserver === "undefined") return;
  observer = new ResizeObserver(([entry]) => {
    if (entry) width.value = Math.max(240, Math.round(entry.contentRect.width));
  });
  observer.observe(box.value);
});
onBeforeUnmount(() => observer?.disconnect());

const geo = computed(() =>
  buildBars({
    buckets: props.buckets,
    series: props.series,
    width: width.value,
    height: props.height,
    firstMeasured: props.firstMeasured,
    anomalies: props.anomalies,
  }),
);

const hoveredIndex = ref<number | null>(null);
const hovered = computed(() => geo.value.columns.find((c) => c.index === hoveredIndex.value) ?? null);

function onPointer(e: PointerEvent) {
  const svg = e.currentTarget as SVGSVGElement;
  const rect = svg.getBoundingClientRect();
  const g = geo.value;
  const slot = g.columns[0]?.slotW ?? 0;
  if (!rect.width || !slot) return;
  const x = e.clientX - rect.left;
  hoveredIndex.value = x < g.x0 || x > g.x1 ? null : Math.floor((x - g.x0) / slot);
}

const tipStyle = computed(() => {
  const col = hovered.value;
  if (!col) return {};
  const right = col.cx > width.value * 0.6;
  return { left: `${col.cx}px`, transform: `translateX(${right ? "calc(-100% - 10px)" : "10px"})` };
});

const topOf = (segments: { y: number }[], fallback: number) => (segments.length ? Math.min(...segments.map((s) => s.y)) : fallback);

const showTable = ref(false);
const totals = computed(() =>
  props.series.map((s) => ({
    key: s.key,
    label: s.label,
    color: s.color,
    quiet: s.quiet === true,
    total: s.values.slice(props.firstMeasured).reduce((a, b) => a + b, 0),
  })),
);
const hasAnomaly = computed(() => geo.value.columns.some((c) => c.anomaly));
</script>

<template>
  <div class="sb">
    <div ref="box" class="plot" @pointerleave="hoveredIndex = null">
      <svg
        v-if="geo.total > 0 || geo.unmeasuredWidth > 0"
        class="svg"
        :width="width"
        :height="height"
        :viewBox="`0 0 ${width} ${height}`"
        aria-hidden="true"
        @pointermove="onPointer"
        @pointerdown="onPointer"
      >
        <line v-for="t in geo.yTicks" :key="'g' + t.value" class="grid" :x1="geo.x0" :x2="geo.x1" :y1="t.y" :y2="t.y" />
        <text v-for="t in geo.yTicks" :key="'y' + t.value" class="ylabel" :x="geo.x0 - 6" :y="t.y">{{ t.label }}</text>
        <g v-if="geo.unmeasuredWidth > 0">
          <rect class="unmeasured" :x="geo.x0" :y="geo.y0" :width="geo.unmeasuredWidth" :height="geo.y1 - geo.y0" />
          <text v-if="geo.unmeasuredWidth > 84" class="nolabel" :x="geo.x0 + geo.unmeasuredWidth / 2" :y="(geo.y0 + geo.y1) / 2">
            not measured
          </text>
        </g>
        <rect
          v-if="hovered"
          class="hover"
          :x="hovered.slotX"
          :y="geo.y0"
          :width="hovered.slotW"
          :height="geo.y1 - geo.y0"
        />
        <g v-for="c in geo.columns" :key="c.bucket">
          <rect
            v-for="s in c.segments"
            :key="s.key"
            :x="c.x"
            :y="s.y"
            :width="c.w"
            :height="s.h"
            :fill="s.color"
            :fill-opacity="s.quiet ? 0.4 : 1"
            :stroke="c.w >= 4 ? 'var(--card)' : 'none'"
            stroke-width="1"
          />
          <path
            v-if="c.anomaly"
            class="flag"
            :d="`M${c.cx - 4} ${topOf(c.segments, geo.y1) - 9} h8 l-4 6 z`"
          />
        </g>
        <line class="axis" :x1="geo.x0" :x2="geo.x1" :y1="geo.y1" :y2="geo.y1" />
        <text
          v-for="(t, i) in geo.xTicks"
          :key="'x' + i"
          class="xlabel"
          :x="t.x"
          :y="geo.y1 + 15"
          :text-anchor="t.anchor"
        >{{ t.label }}</text>
      </svg>
      <p v-else class="muted empty">No {{ noun }} in this range.</p>
      <div v-if="hovered" class="tip" :style="tipStyle">
        <div class="tiphead">
          <span>{{ hovered.label }}</span>
          <b>{{ formatCount(hovered.total) }}</b>
        </div>
        <div v-for="v in hovered.values" :key="v.key" class="tiprow">
          <i :style="{ background: v.color }" />
          <span class="tipkey">{{ v.label }}</span>
          <b>{{ formatCount(v.count) }}</b>
        </div>
        <div v-if="hovered.anomaly" class="tiprow muted">Unusually busy</div>
      </div>
    </div>

    <ul class="legend" aria-label="Chart legend">
      <li v-for="t in totals" :key="t.key">
        <i :class="{ quiet: t.quiet }" :style="{ background: t.color }" />
        {{ t.label }}
        <b>{{ formatCount(t.total) }}</b>
      </li>
      <li v-if="hasAnomaly">
        <svg class="flagkey" width="10" height="8" viewBox="0 0 10 8" aria-hidden="true"><path d="M1 1 h8 l-4 6 z" /></svg>
        Unusually busy
      </li>
    </ul>

    <div v-if="geo.total > 0" class="tablewrap">
      <button type="button" class="link tbtn" :aria-expanded="showTable" @click="showTable = !showTable">
        {{ showTable ? "Hide" : "Show" }} data table
      </button>
      <div :class="showTable ? 'datatable' : 'visually-hidden'">
        <table>
          <caption>{{ caption }}</caption>
          <thead>
            <tr>
              <th scope="col">{{ unit === "hour" ? "Hour" : "Day" }}</th>
              <th v-for="s in series" :key="s.key" scope="col">{{ s.label }}</th>
              <th scope="col">Total</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="c in geo.columns" :key="c.bucket">
              <th scope="row">{{ c.label }}<span v-if="c.anomaly"> (unusually busy)</span></th>
              <td v-for="v in c.values" :key="v.key">{{ v.count }}</td>
              <td>{{ c.total }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

<style scoped>
.sb {
  display: flex;
  flex-direction: column;
  gap: var(--sp-8);
  min-width: 0;
}
.plot {
  position: relative;
  min-width: 0;
}
.svg {
  display: block;
  max-width: 100%;
  touch-action: pan-y;
}
.grid {
  stroke: var(--line);
  stroke-width: 1;
}
.axis {
  stroke: var(--muted);
  stroke-width: 1;
  opacity: 0.6;
}
.ylabel,
.xlabel,
.nolabel {
  fill: var(--muted);
  font-family: var(--cms-font-value);
  font-size: var(--fs-micro);
}
.ylabel {
  text-anchor: end;
  dominant-baseline: middle;
}
.nolabel {
  text-anchor: middle;
  dominant-baseline: middle;
}
.unmeasured {
  fill: var(--line);
  fill-opacity: 0.45;
  stroke: var(--line-control);
  stroke-dasharray: 3 3;
  stroke-width: 1;
}
.hover {
  fill: var(--ink);
  fill-opacity: 0.07;
}
.flag {
  fill: var(--ink-strong);
}
.empty {
  padding: var(--sp-24) 0;
  text-align: center;
}
.tip {
  position: absolute;
  top: var(--sp-8);
  z-index: 2;
  min-width: 140px;
  padding: var(--sp-8) var(--sp-10);
  background: var(--card);
  border: 1px solid var(--line-control);
  border-radius: var(--r-s);
  box-shadow: var(--sh-2);
  font-family: var(--cms-font-value);
  font-size: var(--fs-micro);
  color: var(--ink);
  pointer-events: none;
}
.tiphead {
  display: flex;
  justify-content: space-between;
  gap: var(--sp-10);
  padding-bottom: var(--sp-4);
  margin-bottom: var(--sp-4);
  border-bottom: 1px solid var(--line);
  color: var(--muted);
}
.tiphead b {
  color: var(--ink);
}
.tiprow {
  display: flex;
  align-items: center;
  gap: var(--sp-6);
  line-height: 1.7;
}
.tiprow i {
  width: 8px;
  height: 8px;
  border-radius: 2px;
  flex: none;
}
.tipkey {
  flex: 1;
}
.legend {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-6) var(--sp-16);
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: var(--fs-small);
}
.legend li {
  display: inline-flex;
  align-items: center;
  gap: var(--sp-6);
}
.legend i {
  width: 10px;
  height: 10px;
  border-radius: 3px;
}
.legend i.quiet {
  opacity: 0.4;
}
.legend b {
  font-weight: 500;
  color: var(--muted);
  font-family: var(--cms-font-value);
}
.flagkey path {
  fill: var(--ink-strong);
}
.tbtn {
  min-height: 32px;
}
.tbtn:focus-visible {
  outline: 2px solid var(--live-ink);
  outline-offset: 2px;
}
</style>
