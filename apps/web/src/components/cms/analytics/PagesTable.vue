<script setup lang="ts">
import { computed, ref } from "vue";
import type { AnalyticsReport } from "@lg/core";
import { formatCount, pageRows } from "../../../lib/analytics-view";
import HelpTip from "../HelpTip.vue";
import EstimateTag from "./EstimateTag.vue";

const props = defineProps<{ report: AnalyticsReport }>();

const LIMIT = 10;
const all = computed(() => pageRows(props.report.pages));
const showAll = ref(false);
const rows = computed(() => (showAll.value ? all.value : all.value.slice(0, LIMIT)));
const open = ref(new Set<string>());
const hasScript = computed(() => all.value.some((r) => r.activeTime !== null));

function toggle(path: string) {
  const next = new Set(open.value);
  if (!next.delete(path)) next.add(path);
  open.value = next;
}
</script>

<template>
  <section class="card" aria-labelledby="pages-heading">
    <h3 id="pages-heading">
      Pages
      <EstimateTag />
      <HelpTip text="Human page views, sorted by views. Entries are visits that started on the page. Exits are visits that ended there. Open a row to see where visitors went next." />
    </h3>
    <p v-if="!all.length" class="muted">No page views in this range.</p>
    <div v-else class="scroller" tabindex="0" role="region" aria-labelledby="pages-heading">
      <table>
        <thead>
          <tr>
            <th scope="col">Page</th>
            <th scope="col" class="n">Views</th>
            <th scope="col" class="n">Entries</th>
            <th scope="col" class="n">Exits</th>
            <th scope="col" class="n">
              Exit rate
            </th>
            <template v-if="hasScript">
              <th scope="col" class="n">Active time <span class="from" title="Reported by the in-page script">script</span></th>
              <th scope="col" class="n">Read to end <span class="from" title="Reported by the in-page script">script</span></th>
            </template>
          </tr>
        </thead>
        <tbody>
          <template v-for="r in rows" :key="r.path">
            <tr>
              <th scope="row">
                <button
                  type="button"
                  class="path"
                  :aria-expanded="open.has(r.path)"
                  :aria-controls="`next-${r.path}`"
                  :title="r.path"
                  @click="toggle(r.path)"
                >
                  <span class="caret" aria-hidden="true">{{ open.has(r.path) ? "▾" : "▸" }}</span>
                  <span class="ptext">{{ r.path }}</span>
                </button>
              </th>
              <td class="n">{{ formatCount(r.views) }}</td>
              <td class="n">{{ formatCount(r.entries) }}</td>
              <td class="n">{{ formatCount(r.exits) }}</td>
              <td class="n">{{ r.exitRate || "none" }}</td>
              <template v-if="hasScript">
                <td class="n">{{ r.activeTime === null ? "" : r.activeTime || "none" }}</td>
                <td class="n">{{ r.readToEnd === null ? "" : r.readToEnd || "none" }}</td>
              </template>
            </tr>
            <tr v-if="open.has(r.path)" :id="`next-${r.path}`" class="next">
              <td :colspan="hasScript ? 7 : 5">
                <p class="nexthead muted">Where visitors went next</p>
                <ul v-if="r.next.length">
                  <li v-for="n in r.next" :key="n.path">
                    <span class="ptext" :title="n.path">{{ n.path }}</span>
                    <b>{{ formatCount(n.count) }}</b>
                  </li>
                </ul>
                <p v-else class="muted">Nobody moved on to another page from here.</p>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
    <button v-if="all.length > LIMIT" type="button" class="link more" @click="showAll = !showAll">
      {{ showAll ? "Show fewer pages" : `Show all ${all.length} pages` }}
    </button>
    <p v-if="hasScript" class="muted foot">Active time and Read to end come from the in-page script and only cover pages it reports on.</p>
  </section>
</template>

<style scoped>
.scroller {
  overflow-x: auto;
  max-width: 100%;
}
table {
  width: 100%;
  min-width: 520px;
  border-collapse: collapse;
  font-size: var(--fs-small);
}
th,
td {
  padding: var(--sp-6) var(--sp-8);
  border-top: 1px solid var(--line);
  text-align: left;
  font-weight: 400;
  vertical-align: top;
}
thead th {
  border-top: 0;
  color: var(--muted);
  font-size: var(--fs-micro);
  white-space: nowrap;
}
.n {
  text-align: right;
  font-family: var(--cms-font-value);
  white-space: nowrap;
}
thead .n {
  font-family: var(--cms-font-ui);
}
tbody th {
  max-width: 0;
  width: 40%;
}
.path {
  display: flex;
  align-items: center;
  gap: var(--sp-6);
  width: 100%;
  min-height: 32px;
  padding: 0;
  background: none;
  border: 0;
  color: var(--ink);
  font-family: var(--cms-font-value);
  font-size: var(--fs-small);
  text-align: left;
  cursor: pointer;
}
.path:hover .ptext {
  color: var(--purple-br);
}
.caret {
  flex: none;
  color: var(--muted);
}
.ptext {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.from {
  display: inline-block;
  padding: 0 var(--sp-4);
  border: 1px solid var(--line);
  border-radius: var(--r-xs);
  font-size: var(--fs-micro);
  font-weight: 400;
}
.next td {
  background: var(--card-2);
  padding: var(--sp-8) var(--sp-12);
}
.nexthead {
  margin: 0 0 var(--sp-4);
}
.next ul {
  list-style: none;
  margin: 0;
  padding: 0;
}
.next li {
  display: flex;
  justify-content: space-between;
  gap: var(--sp-8);
  padding: var(--sp-2) 0;
  font-family: var(--cms-font-value);
}
.more {
  align-self: flex-start;
  min-height: 32px;
}
.foot {
  margin: 0;
}
</style>
