<script setup lang="ts">
/**
 * The weekday by hour grid of the on-air panel: seven rows, 24 columns, one cell
 * per hour. Intensity is observed play time; the cell for the current hour is lit.
 *
 * "Now" is computed after mount, in the owner's time zone, so the server render
 * and the first client render agree and the lit cell matches the data's clock.
 */
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import type { PlaytimeHeatCell } from "@lg/core";
import { weekdayLabels } from "../../lib/calendar";
import { useLocale, useT } from "~/composables/useT";

const props = defineProps<{
  heat: PlaytimeHeatCell[];
  timeZone: string;
  label: string;
}>();

const { t } = useT();
const locale = useLocale();
const days = computed(() => weekdayLabels(locale.value));

const EN_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const now = ref({ day: -1, hour: -1 });
const readNow = () => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: props.timeZone,
    weekday: "short",
    hour: "numeric",
    hourCycle: "h23",
  }).formatToParts(new Date());
  now.value = {
    day: EN_DAYS.indexOf(parts.find((p) => p.type === "weekday")?.value ?? ""),
    hour: Number(parts.find((p) => p.type === "hour")?.value ?? -1),
  };
};
let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  readNow();
  timer = setInterval(readNow, 60_000);
});
onBeforeUnmount(() => clearInterval(timer));

const max = computed(() => Math.max(1, ...props.heat.map((c) => c.minutes)));
const rows = computed(() => {
  const grid = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  // The store counts Sunday as 0; the grid starts on Monday.
  for (const c of props.heat) grid[(c.weekday + 6) % 7]![c.hour] = c.minutes;
  return grid.map((hours) => hours.map((min) => (min === 0 ? 0 : Math.min(4, Math.ceil((min / max.value) * 4)))));
});
</script>

<template>
  <div class="wg">
    <div class="wg-days" aria-hidden="true">
      <span v-for="d in days" :key="d">{{ d }}</span>
    </div>
    <div class="wg-plot">
      <div class="wg-grid" role="img" :aria-label="label">
        <template v-for="(hours, day) in rows" :key="day">
          <i
            v-for="(level, hour) in hours"
            :key="hour"
            :data-l="level || undefined"
            :class="{ lit: day === now.day && hour === now.hour }"
          />
        </template>
      </div>
      <div class="wg-axis" aria-hidden="true">
        <span>00</span><span>06</span><span>12</span><span>18</span><span>23</span>
      </div>
    </div>
    <p class="wg-key" aria-hidden="true"><i class="lit" />{{ t("onAirGridNow") }}</p>
  </div>
</template>

<style scoped>
.wg {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  column-gap: var(--space-2);
  row-gap: var(--space-1);
}
.wg-days {
  display: grid;
  grid-template-rows: repeat(7, 1fr);
  font-size: 0.6875rem;
  line-height: 1;
  color: var(--screen-muted);
}
.wg-days span {
  display: flex;
  align-items: center;
}
.wg-grid {
  display: grid;
  grid-template-columns: repeat(24, minmax(0, 1fr));
  gap: var(--sp-2);
}
.wg-grid i,
.wg-key i {
  display: block;
  aspect-ratio: 1;
  border-radius: 2px;
  background: var(--screen-heat-0);
}
.wg-grid i[data-l="1"] {
  background: var(--screen-heat-1);
}
.wg-grid i[data-l="2"] {
  background: var(--screen-heat-2);
}
.wg-grid i[data-l="3"] {
  background: var(--screen-heat-3);
}
.wg-grid i[data-l="4"] {
  background: var(--screen-heat-4);
}
.wg-grid i.lit,
.wg-key i.lit {
  background: var(--screen-lit);
  box-shadow: var(--glow-lit);
}
.wg-grid i.lit {
  position: relative;
  z-index: 1;
  animation: lit var(--dur-lit) ease-in-out infinite;
}
@keyframes lit {
  50% {
    box-shadow: 0 0 4px 0 rgba(192, 142, 255, 0.35);
    transform: scale(0.86);
  }
}
.wg-axis {
  display: flex;
  justify-content: space-between;
  margin-top: var(--space-1);
  font-size: 0.6875rem;
  font-variant-numeric: tabular-nums;
  color: var(--screen-muted);
}
.wg-key {
  grid-column: 2;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-2);
  margin: 0;
  font-size: 0.6875rem;
  color: var(--screen-muted);
}
.wg-key i {
  width: 9px;
}
</style>
