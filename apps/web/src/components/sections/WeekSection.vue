<script setup lang="ts">
import { computed } from "vue";
import type { ClickAction, ResolvedModule, WeekPart } from "@lg/core";
import { trackClick } from "../../lib/track";
import ModuleSection from "../ui/ModuleSection.vue";
import SmartLink from "../ui/SmartLink.vue";
import Freshness from "../ui/Freshness.vue";

const props = defineProps<{
  module: Extract<ResolvedModule, { kind: "week" }>;
}>();

const split = computed(() => {
  const parts = props.module.data.parts;
  const at = parts.findIndex((p) => p.role === "event");
  return at < 0 ? { lead: parts, tail: [] as WeekPart[] } : { lead: parts.slice(0, at), tail: parts.slice(at) };
});

const ACTION_BY_ROLE: Record<NonNullable<WeekPart["role"]>, ClickAction> = {
  code: "week-code",
  games: "week-games",
  event: "week-event",
};
const track = (role: WeekPart["role"]) => {
  if (role) trackClick(ACTION_BY_ROLE[role]);
};
</script>

<template>
  <ModuleSection :id="module.id" class="week-band bleed" :heading="module.data.heading">
    <template #note>
      <span v-if="module.data.note" class="note">{{ module.data.note }}</span>
      <Freshness :freshness="module.data.freshness" />
    </template>
    <p v-if="split.lead.length" class="week">
      <template v-for="(p, i) in split.lead" :key="i">
        <SmartLink v-if="p.href" class="week-link" :href="p.href" @click="track(p.role)">{{ p.text }}</SmartLink>
        <template v-else>{{ p.text }}</template>
      </template>
    </p>
    <p v-if="split.tail.length" class="week-tail" :class="{ alone: !split.lead.length }">
      <template v-for="(p, i) in split.tail" :key="i">
        <SmartLink v-if="p.href" class="week-link" :href="p.href" @click="track(p.role)">{{ p.text }}</SmartLink>
        <template v-else>{{ p.text }}</template>
      </template>
    </p>
  </ModuleSection>
</template>

<style scoped>
/* The page's one colour field: a full-width violet band that carries the week in
   one sentence. Everything on it uses the on-field tokens. */
.week-band {
  padding-top: var(--space-7);
  padding-bottom: var(--space-7);
  --bleed: var(--field);
  color: var(--on-field);
}
.week-band :deep(.module-section__title) {
  font-family: var(--f-b);
  font-stretch: 100%;
  font-weight: 600;
  font-size: var(--fs-body);
  letter-spacing: 0;
  color: var(--on-field-soft);
}
.week-band :deep(.module-section__head) {
  margin-bottom: var(--space-3);
}
.week-band :deep(.fresh),
.note {
  font-family: var(--f-b);
  font-size: var(--fs-meta);
  color: var(--on-field-soft);
}
.week {
  max-width: 24ch;
  margin: 0;
  font-family: var(--f-d);
  font-stretch: 75%;
  font-weight: 700;
  font-size: clamp(1.875rem, 1rem + 3.6vw, 4rem);
  line-height: 1.05;
  letter-spacing: -0.01em;
  color: var(--on-field);
  text-wrap: balance;
  overflow-wrap: break-word;
  hyphens: auto;
}
.week-tail {
  max-width: 48ch;
  margin: var(--space-5) 0 0;
  font-size: var(--fs-lede);
  line-height: 1.4;
  color: var(--on-field-soft);
}
.week-tail.alone {
  margin-top: 0;
  font-family: var(--f-d);
  font-stretch: 75%;
  font-weight: 700;
  font-size: var(--fs-section);
  color: var(--on-field);
}
.week-link {
  color: inherit;
  text-decoration: underline;
  text-decoration-color: var(--on-field-soft);
  text-decoration-thickness: 0.07em;
  text-underline-offset: 0.16em;
  transition: text-decoration-color var(--dur-fast) ease;
}
.week-tail .week-link {
  color: var(--on-field);
}
.week-link:hover,
.week-link:focus-visible {
  text-decoration-color: var(--on-field);
  text-decoration-thickness: 0.12em;
}
.week-band :deep(:focus-visible) {
  outline-color: var(--on-field);
}
</style>
