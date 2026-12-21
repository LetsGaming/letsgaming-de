<script setup lang="ts">
import type { ClickAction, ResolvedModule, WeekFigure } from "@lg/core";
import { useLocale } from "~/composables/useT";
import { trackClick } from "../../lib/track";
import ModuleSection from "../ui/ModuleSection.vue";
import SmartLink from "../ui/SmartLink.vue";
import Freshness from "../ui/Freshness.vue";

defineProps<{
  module: Extract<ResolvedModule, { kind: "week" }>;
}>();

const locale = useLocale();
const show = (n: number) => n.toLocaleString(locale.value, { maximumFractionDigits: 1 });

const ACTION_BY_ROLE: Record<WeekFigure["role"], ClickAction> = { code: "week-code", games: "week-games" };
</script>

<template>
  <ModuleSection :id="module.id" :heading="module.data.heading" gap="tight">
    <template #note>
      <span v-if="module.data.note" class="note">{{ module.data.note }}</span>
      <Freshness :freshness="module.data.freshness" />
    </template>
    <ul class="figs">
      <li v-for="f in module.data.figures" :key="f.role">
        <component
          :is="f.href ? SmartLink : 'span'"
          class="fig"
          :href="f.href"
          @click="f.href && trackClick(ACTION_BY_ROLE[f.role])"
        >
          <span class="n">{{ show(f.value) }}</span>
          <span class="t">
            <span class="l">{{ f.label }}</span>
            <span v-if="f.detail" class="d">{{ f.detail }}</span>
          </span>
        </component>
      </li>
    </ul>
  </ModuleSection>
</template>

<style scoped>
.note {
  font-family: var(--f-b);
  font-size: var(--fs-meta);
  color: var(--muted);
}
.figs {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-5) var(--space-8);
  margin: 0;
  padding: 0;
  list-style: none;
}
.fig {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: 24px;
  color: inherit;
  text-decoration: none;
}
@media (pointer: coarse) {
  .fig {
    min-height: 44px;
  }
}
.n {
  font-family: var(--f-d);
  font-stretch: 75%;
  font-weight: 700;
  font-size: var(--fs-figure);
  font-variant-numeric: tabular-nums;
  line-height: 1;
  color: var(--ink-strong);
}
.t {
  display: flex;
  flex-direction: column;
  line-height: 1.35;
}
.l {
  color: var(--ink);
}
a.fig .l {
  text-decoration: underline;
  text-decoration-color: var(--live);
  text-decoration-thickness: 2px;
  text-underline-offset: 0.25em;
}
a.fig:hover .l,
a.fig:hover .n {
  color: var(--live-ink);
}
.d {
  font-size: var(--fs-meta);
  color: var(--muted);
}
</style>
