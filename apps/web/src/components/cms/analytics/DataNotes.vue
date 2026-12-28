<script setup lang="ts">
import { computed } from "vue";
import type { AnalyticsReport } from "@lg/core";
import { bucketRows, dwellLabel, formatCount, formatDate, pagesLabel, prettifyId } from "../../../lib/analytics-view";
import AnalyticsCard from "../AnalyticsCard.vue";

const props = defineProps<{ report: AnalyticsReport; legacyOpen: boolean }>();
const emit = defineEmits<{ legacy: []; settings: [] }>();

const length = computed(() => bucketRows(props.report.visitLength, (r) => r.bucket, dwellLabel));
const pages = computed(() => bucketRows(props.report.visitPages, (r) => r.bucket, pagesLabel));
const clicks = computed(() => props.report.script.clicks);
const projects = computed(() => props.report.script.projects);
const sections = computed(() =>
  props.report.script.sections.map((s) => ({
    key: s.area ? `${prettifyId(s.area)}: ${prettifyId(s.id)}` : prettifyId(s.id),
    count: s.seen,
  })),
);
const objections = computed(() => props.report.traffic.requests.find((r) => r.key === "objection")?.count ?? 0);
</script>

<template>
  <details class="card notes">
    <summary>Data notes</summary>
    <div class="body">
      <p>
        <b>What "estimate" means.</b>
        Visits are counted without cookies or stored identifiers and judged by how they behaved. A few people are missed
        or counted twice, and a program built to imitate a person can pass. Plain counts, such as requests and automated visits, are exact.
        Visit length covers only visits where it could be measured.
      </p>
      <p v-if="report.definitionSince">
        <b>Changed definition.</b>
        Since {{ formatDate(report.definitionSince) }} a visit counts as human only if a browser rendered the page or
        someone used it. Earlier days also counted requests that only looked like a browser.
      </p>

      <div class="pair">
        <AnalyticsCard bare title="Visit length" :rows="length" :initial="7" empty="No visit lengths recorded." />
        <AnalyticsCard bare title="Pages per visit" :rows="pages" :initial="4" empty="No visits recorded." />
      </div>

      <section aria-labelledby="script-heading">
        <h4 id="script-heading">In-page script</h4>
        <p class="muted">
          {{
            report.script.enabled
              ? "On. The page reports mouse, touch and keyboard use, which is what separates high confidence visits from likely ones, plus scrolling, clicks and time on page."
              : "Off. Scroll, click and time figures stay empty, and no visit can reach high confidence."
          }}
        </p>
        <div v-if="report.script.enabled" class="pair">
          <AnalyticsCard bare title="Clicks" :rows="clicks" :format="prettifyId" :initial="5" empty="No clicks recorded." />
          <AnalyticsCard bare title="Projects opened" :rows="projects" :initial="5" empty="No projects opened." />
          <AnalyticsCard bare title="Sections seen" :rows="sections" :initial="5" empty="No sections seen." />
        </div>
      </section>

      <p>
        <b>Asked not to be measured.</b>
        {{ formatCount(objections) }}
        {{ objections === 1 ? "request" : "requests" }}
        came from visitors who asked not to be measured. They are counted once and never grouped.
      </p>

      <p class="actions">
        <button v-if="report.legacy.hasData" type="button" class="link" :aria-expanded="legacyOpen" @click="emit('legacy')">
          {{ legacyOpen ? "Hide the old request counts" : "Show the old request counts" }}
        </button>
        <button type="button" class="link" @click="emit('settings')">Delete recorded analytics in Settings</button>
      </p>
    </div>
  </details>
</template>

<style scoped>
.notes > summary {
  cursor: pointer;
  min-height: 32px;
  display: flex;
  align-items: center;
  font-family: var(--f-d);
  font-size: var(--fs-h3);
  color: var(--ink-strong);
}
.body {
  display: flex;
  flex-direction: column;
  gap: var(--sp-16);
  padding-top: var(--sp-8);
}
.body p {
  margin: 0;
  font-size: var(--fs-body);
  line-height: 1.5;
}
.body h4 {
  margin: 0 0 var(--sp-4);
  font-size: var(--fs-small);
}
.pair {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: var(--sp-16) var(--sp-24);
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-8) var(--sp-16);
}
.actions .link {
  min-height: 32px;
  padding: 0;
}
</style>
