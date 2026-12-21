<script setup lang="ts">
import { computed } from "vue";
import { useT } from "~/composables/useT";
import type { ResolvedModule } from "@lg/core";
import ModuleSection from "../ui/ModuleSection.vue";
import Freshness from "../ui/Freshness.vue";
import LanguageBars from "../ui/LanguageBars.vue";

const { t, locale } = useT();
const props = defineProps<{
  module: Extract<ResolvedModule, { kind: "coding" }>;
}>();

const hours = computed(() =>
  props.module.data.coding
    ? props.module.data.coding.totalHours.toLocaleString(locale.value, { maximumFractionDigits: 1 })
    : "",
);
</script>

<template>
  <ModuleSection :id="module.id" class="coding-band bleed" :heading="module.data.heading">
    <template #note><Freshness :freshness="module.data.freshness" /></template>
    <div v-if="module.data.coding" class="coding">
      <p class="coding-fig">
        <span class="coding-n">{{ hours }}<small>{{ t("codingHoursUnit") }}</small></span>
        <span class="coding-l">{{ t("codingTracked", { range: module.data.coding.range }) }}</span>
      </p>
      <LanguageBars class="coding-langs" :languages="module.data.coding.languages" on-field />
    </div>
    <p v-else class="sub coding-empty">{{ t("emptyCoding") }}</p>
  </ModuleSection>
</template>

<style scoped>
.coding-band {
  padding-top: var(--space-7);
  padding-bottom: var(--space-7);
  --bleed: var(--field);
  color: var(--on-field);
}
.coding-band :deep(.module-section__title) {
  font-family: var(--f-b);
  font-stretch: 100%;
  font-weight: 600;
  font-size: var(--fs-body);
  letter-spacing: 0;
  color: var(--on-field-soft);
}
.coding-band :deep(.module-section__head) {
  margin-bottom: var(--space-4);
}
.coding-band :deep(.fresh) {
  font-family: var(--f-b);
  font-size: var(--fs-meta);
  color: var(--on-field-soft);
}
.coding-band :deep(:focus-visible) {
  outline-color: var(--on-field);
}
.coding {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-6);
  align-items: end;
}
.coding-fig {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
}
.coding-n {
  font-family: var(--f-d);
  font-stretch: 75%;
  font-weight: 800;
  font-size: var(--fs-figure-xl);
  line-height: 0.9;
  letter-spacing: -0.01em;
  color: var(--on-field);
  font-variant-numeric: tabular-nums;
}
.coding-n small {
  margin-left: var(--space-2);
  font-size: var(--fs-h2);
  font-weight: 700;
  color: var(--on-field-soft);
}
.coding-l {
  font-size: var(--fs-lede);
  color: var(--on-field-soft);
}
.coding-empty {
  color: var(--on-field-soft);
}
@container (min-width: 720px) {
  .coding {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
    gap: var(--space-8);
  }
}
</style>
