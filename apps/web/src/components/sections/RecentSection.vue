<script setup lang="ts">
import type { ResolvedModule } from "@lg/core";
import { useT } from "~/composables/useT";
import { trackClick } from "../../lib/track";
import ModuleSection from "../ui/ModuleSection.vue";
import Freshness from "../ui/Freshness.vue";
import EventRow from "../ui/EventRow.vue";
import SmartLink from "../ui/SmartLink.vue";

defineProps<{
  module: Extract<ResolvedModule, { kind: "recent" }>;
}>();

const { t } = useT();
</script>

<template>
  <ModuleSection :id="module.id" :heading="module.data.heading">
    <template #note>
      <span v-if="module.data.note" class="note">{{ module.data.note }}</span>
      <Freshness :freshness="module.data.freshness" />
      <SmartLink class="more" :href="module.data.moreHref" @click="() => trackClick('recent-more')">{{ t("fullActivity") }}</SmartLink>
    </template>
    <ul v-if="module.data.events.length" class="feed">
      <li v-for="(e, i) in module.data.events" :key="i">
        <EventRow :event="e" />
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
.feed {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0 var(--space-8);
  margin: 0;
  padding: 0;
  list-style: none;
}
@container (min-width: 900px) {
  .feed {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@container (max-width: 899px) {
  .feed {
    max-width: 48rem;
  }
}
/* The newest event leads the feed at display size. */
.feed li:first-child {
  grid-column: 1 / -1;
  padding-bottom: var(--space-3);
  margin-bottom: var(--space-3);
  border-bottom: 1px solid var(--line-1);
}
.feed li:first-child :deep(.et) {
  font-family: var(--f-d);
  font-stretch: 75%;
  font-weight: 700;
  font-size: var(--fs-h1);
  line-height: 1.05;
  color: var(--ink-strong);
}
.feed li:first-child :deep(.ev) {
  align-items: start;
}
</style>
