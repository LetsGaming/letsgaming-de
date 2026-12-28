<script setup lang="ts">
import { computed } from "vue";
import type { AnalyticsReport } from "@lg/core";
import {
  FAMILY_STATUS_HELP,
  FAMILY_STATUS_LABELS,
  MIN_BASE,
  formatCount,
  formatPercent,
  labelRows,
  reasonLabel,
  requestClassLabel,
  visitSplit,
} from "../../../lib/analytics-view";
import AnalyticsCard from "../AnalyticsCard.vue";
import HelpTip from "../HelpTip.vue";
import EstimateTag from "./EstimateTag.vue";

const props = defineProps<{ report: AnalyticsReport }>();

const split = computed(() => visitSplit(props.report.traffic.visits));
const parts = computed(() => [
  { key: "human", label: "Human", count: split.value.human, color: "var(--stack-1)", quiet: false, estimate: true },
  { key: "unknown", label: "Unconfirmed", count: split.value.unknown, color: "var(--stack-7)", quiet: false, estimate: false },
  { key: "automated", label: "Automated", count: split.value.automated, color: "var(--muted)", quiet: true, estimate: false },
]);
const share = (n: number) => (split.value.total >= MIN_BASE ? formatPercent(n / split.value.total) : "");
const summary = computed(() => parts.value.map((p) => `${formatCount(p.count)} ${p.label.toLowerCase()}`).join(", "));
const families = computed(() => [...props.report.automated.families].sort((a, b) => b.count - a.count));
const reasons = computed(() => labelRows(props.report.automated.reasons, reasonLabel));
const evidence = computed(() => labelRows(props.report.evidence, reasonLabel));
const requests = computed(() => labelRows(props.report.traffic.requests, requestClassLabel));
</script>

<template>
  <section class="card" aria-labelledby="who-visiting">
    <h3 id="who-visiting">Who is visiting</h3>
    <p v-if="split.total === 0" class="muted">No visits in this range.</p>
    <template v-else>
      <div class="stack" role="img" :aria-label="`Visits in this range: ${summary}`">
        <i
          v-for="p in parts"
          v-show="p.count > 0"
          :key="p.key"
          :class="{ quiet: p.quiet }"
          :style="{ flexGrow: p.count, background: p.color }"
        />
      </div>
      <ul class="legend">
        <li v-for="p in parts" :key="p.key">
          <i :class="{ quiet: p.quiet }" :style="{ background: p.color }" />
          <span>{{ p.label }}</span>
          <b>{{ formatCount(p.count) }}</b>
          <span v-if="share(p.count)" class="muted">{{ share(p.count) }}</span>
          <EstimateTag v-if="p.estimate" />
        </li>
      </ul>
      <p class="muted line">
        {{ formatCount(split.high) }} high confidence, {{ formatCount(split.likely) }} likely human.
        Unconfirmed visits are not counted as people.
      </p>
    </template>

    <details class="expand">
      <summary>Details</summary>
      <div class="body">
        <section v-if="families.length" aria-labelledby="auto-families">
          <h4 id="auto-families">
            Automated visitors
            <HelpTip text="Programs that come to the site: search engines, AI crawlers, link previews, monitors and scanners." />
          </h4>
          <table class="fam">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">How sure</th>
                <th scope="col" class="r">Visits</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="f in families" :key="f.family + f.status">
                <th scope="row" :title="f.family">{{ f.family }}</th>
                <td :title="FAMILY_STATUS_HELP[f.status]">{{ FAMILY_STATUS_LABELS[f.status] }}</td>
                <td class="r">{{ formatCount(f.count) }}</td>
              </tr>
            </tbody>
          </table>
        </section>
        <AnalyticsCard
          bare
          title="Why visits count as automated"
          :rows="reasons"
          :initial="6"
          empty="No automated visits in this range."
        />
        <AnalyticsCard
          bare
          title="Why visits count as human or unconfirmed"
          :rows="evidence"
          :initial="6"
          empty="Nothing recorded in this range."
        />
        <AnalyticsCard
          bare
          title="Requests"
          note="plain counts, not visits"
          :rows="requests"
          :initial="7"
          empty="No requests in this range."
        />
      </div>
    </details>
  </section>
</template>

<style scoped>
.stack {
  display: flex;
  gap: 2px;
  height: var(--sp-16);
  border-radius: var(--r-xs);
  overflow: hidden;
}
.stack i {
  flex-basis: 0;
  min-width: 3px;
}
.quiet {
  opacity: 0.4;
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
.legend b {
  font-weight: 500;
  font-family: var(--cms-font-value);
  color: var(--ink-strong);
}
.line {
  margin: 0;
}
.expand > summary {
  cursor: pointer;
  min-height: 32px;
  display: flex;
  align-items: center;
  font-family: var(--cms-font-ui);
  font-size: var(--fs-small);
  color: var(--purple-br);
}
.body {
  display: flex;
  flex-direction: column;
  gap: var(--sp-16);
  padding-top: var(--sp-8);
}
.body h4 {
  margin: 0 0 var(--sp-6);
  font-size: var(--fs-small);
}
.fam {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--fs-small);
}
.fam th,
.fam td {
  padding: var(--sp-4) var(--sp-6);
  text-align: left;
  border-top: 1px solid var(--line);
  font-weight: 400;
}
.fam thead th {
  color: var(--muted);
  border-top: 0;
}
.fam th[scope="row"] {
  max-width: 14ch;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fam .r {
  text-align: right;
  font-family: var(--cms-font-value);
}
</style>
