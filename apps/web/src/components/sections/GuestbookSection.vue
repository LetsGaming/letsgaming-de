<script setup lang="ts">
import { useT } from "~/composables/useT";
import type { ResolvedModule } from "@lg/core";
import ModuleSection from "../ui/ModuleSection.vue";
import GuestbookForm from "../forms/GuestbookForm.vue";
import ListFooter from "../ui/ListFooter.vue";
import { useLimitedList } from "~/composables/useLimitedList";

const { t } = useT();

const props = defineProps<{
  module: Extract<ResolvedModule, { kind: "guestbook" }>;
}>();

// The API caps approved entries at 100, which is still a wall on a homepage. The
// same useLimitedList/ListFooter pair as the activity modules collapses it small
// and expands to what is on hand. `max` is the fetched length: there is no
// further server page beyond the 100-entry fetch.
const { shown, expanded, moreCount } = useLimitedList({
  rows: () => props.module.data.entries,
  initial: 4,
  max: () => props.module.data.entries.length,
});

// Short notes are set large in the display face; a long one drops to the body face.
const SHORT_NOTE = 140;
</script>

<template>
  <ModuleSection :id="module.id" :heading="module.data.heading" :note="module.data.note" gap="group">
    <div class="gb">
      <div class="gb-main">
        <template v-if="module.data.entries.length">
          <ul class="gb-list">
            <li v-for="e in shown" :key="e.id">
              <figure class="gb-note" :class="{ 'gb-note--long': e.message.length > SHORT_NOTE }">
                <blockquote>{{ e.message }}</blockquote>
                <figcaption>
                  <span class="gb-name">{{ e.name }}</span>
                  <span class="gb-age">{{ e.relative }}</span>
                </figcaption>
              </figure>
            </li>
          </ul>
          <ListFooter :more-count="moreCount" :expanded="expanded" @toggle="expanded = !expanded" />
        </template>
        <p v-else class="gb-empty">{{ t("emptyGuestbook") }}</p>
      </div>
      <div class="gb-side">
        <p class="gb-invite">{{ t("guestbookInvite") }}</p>
        <GuestbookForm />
      </div>
    </div>
  </ModuleSection>
</template>

<style scoped>
/* Notes left, the form beside them once the module (a size container, see
 * ModuleSection) is wide enough; stacked below that. */
.gb {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-7);
  align-items: start;
}
@container (min-width: 760px) {
  .gb {
    grid-template-columns: minmax(0, 1fr) minmax(300px, 380px);
    gap: var(--space-9);
  }
  .gb-side {
    position: sticky;
    top: var(--space-4);
  }
}
.gb-list {
  list-style: none;
  display: grid;
  gap: var(--space-7);
  max-width: 44rem;
  margin-bottom: var(--space-5);
}
.gb-note {
  margin: 0;
}
.gb-note blockquote {
  margin: 0 0 var(--space-3);
  font-family: var(--f-d);
  font-stretch: 75%;
  font-weight: 600;
  font-size: var(--fs-h2);
  line-height: 1.2;
  color: var(--ink-strong);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  text-wrap: pretty;
}
.gb-note--long blockquote {
  font-family: var(--f-b);
  font-stretch: 100%;
  font-weight: 400;
  font-size: var(--fs-lede);
  line-height: 1.45;
}
.gb-note figcaption {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
  font-size: var(--fs-small);
  color: var(--muted);
}
.gb-name {
  font-weight: 600;
  color: var(--ink);
}
.gb-age {
  font-variant-numeric: tabular-nums;
}
.gb-empty {
  max-width: 14ch;
  margin: 0;
  font-family: var(--f-d);
  font-stretch: 75%;
  font-weight: 700;
  font-size: var(--fs-section);
  line-height: 1.05;
  letter-spacing: -0.01em;
  color: var(--ink-strong);
  text-wrap: balance;
}
.gb-side {
  padding: var(--space-5);
  background: var(--surf-1);
  border: 1px solid var(--line-1);
  border-radius: var(--r-3);
  box-shadow: var(--sh-card);
}
.gb-side :deep(.ok) {
  padding: 0;
  background: none;
  border: 0;
}
.gb-invite {
  margin: 0 0 var(--space-5);
  font-size: var(--fs-body);
  line-height: 1.45;
  color: var(--ink);
}
</style>
