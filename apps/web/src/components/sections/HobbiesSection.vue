<script setup lang="ts">
import { useT } from "~/composables/useT";
import type { ResolvedModule } from "@lg/core";
import ModuleSection from "../ui/ModuleSection.vue";

const { t } = useT();

defineProps<{
  module: Extract<ResolvedModule, { kind: "hobbies" }>;
}>();
</script>

<template>
  <ModuleSection :id="module.id" :heading="module.data.heading" :note="module.data.note" gap="group">
    <p v-if="!module.data.hobbies.length" class="sub">{{ t("nothingHere") }}</p>
    <ul v-else class="hobbies">
      <li v-for="h in module.data.hobbies" :key="h.id" class="hobby">
        <h3 class="hobby-title">{{ h.title }}</h3>
        <p class="hobby-blurb">{{ h.blurb }}</p>
      </li>
    </ul>
  </ModuleSection>
</template>

<style scoped>
.hobbies {
  margin: 0;
  padding: 0;
  list-style: none;
  border-bottom: 1px solid var(--line-1);
}
.hobby {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-2);
  padding: var(--space-4) 0;
  border-top: 1px solid var(--line-1);
  min-width: 0;
}
@container (min-width: 720px) {
  .hobby {
    grid-template-columns: minmax(0, 6fr) minmax(0, 5fr);
    gap: var(--space-7);
    align-items: baseline;
    padding: var(--space-5) 0;
  }
}
.hobby-title {
  margin: 0;
  font-family: var(--f-d);
  font-stretch: 75%;
  font-weight: 800;
  font-size: var(--fs-section);
  line-height: 1;
  letter-spacing: -0.01em;
  color: var(--ink-strong);
  overflow-wrap: anywhere;
  transition: color var(--dur-fast) var(--ease-out);
}
.hobby:hover .hobby-title {
  color: var(--live-ink);
}
.hobby-blurb {
  margin: 0;
  font-size: var(--fs-body);
  line-height: 1.45;
  color: var(--muted);
}
</style>
