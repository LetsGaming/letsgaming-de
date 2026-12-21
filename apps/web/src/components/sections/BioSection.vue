<script setup lang="ts">
import { computed } from "vue";
import type { ResolvedModule } from "@lg/core";
import { mdBold } from "../../lib/text";
import ModuleSection from "../ui/ModuleSection.vue";
import AssetPicture from "../ui/AssetPicture.vue";

const props = defineProps<{
  module: Extract<ResolvedModule, { kind: "bio" }>;
}>();

type Block = Extract<ResolvedModule, { kind: "bio" }>["data"]["blocks"][number];

// The first sentence of the first text block is set as the opener; the rest of
// that block flows into the reading column. Only the typography is split, the
// words are the CMS text as written.
const parts = computed(() => {
  const blocks = props.module.data.blocks;
  const first = blocks.findIndex((b) => b.kind === "text");
  if (first < 0) return { opener: "", body: blocks as Block[] };
  const lead = blocks[first] as Extract<Block, { kind: "text" }>;
  const m = lead.text.match(/^([\s\S]{20,}?[.!?])\s+(?=\S)/);
  const opener = m ? m[1]! : lead.text;
  const remainder = m ? lead.text.slice(m[0].length) : "";
  const body: Block[] = [];
  blocks.forEach((b, i) => {
    if (i !== first) body.push(b);
    else if (remainder) body.push({ ...lead, text: remainder });
  });
  return { opener, body };
});
</script>

<template>
  <ModuleSection :id="module.id" :heading="module.data.heading" :note="module.data.note" class="bio">
    <div class="bio-intro">
      <p v-if="parts.opener" class="bio-opener enter" style="--i: 0" v-html="mdBold(parts.opener)" />
    </div>
    <div v-if="parts.body.length" class="bio-body prose enter" style="--i: 1">
      <template v-for="(b, i) in parts.body" :key="i">
        <p v-if="b.kind === 'text'" v-html="mdBold(b.text)" />
        <figure v-else class="bio-img"><AssetPicture :view="b.image" /></figure>
      </template>
    </div>
  </ModuleSection>
</template>

<style scoped>
/* About is one reading page: the contact band below it is its own full-width
   block, so the two-column aside layout from app.css is switched off here. */
@media (min-width: 1000px) {
  :global(.panel:has(> .module-section[data-kind="bio"] + .module-section[data-kind="contact"])) {
    display: block;
  }
  :global(.panel > .module-section[data-kind="bio"] + .module-section[data-kind="contact"].module-section) {
    margin-top: var(--space-9);
    position: static;
  }
}
.bio :deep(.module-section__title) {
  font-family: var(--f-b);
  font-stretch: 100%;
  font-weight: 600;
  font-size: var(--fs-body);
  letter-spacing: 0;
  color: var(--live-ink);
}
.bio :deep(.module-section__head) {
  margin-bottom: var(--space-4);
}
.bio-opener {
  max-width: 24ch;
  margin: 0;
  font-family: var(--f-d);
  font-stretch: 75%;
  font-weight: 700;
  font-size: clamp(2.25rem, 1.1rem + 4.4vw, 4.75rem);
  line-height: 1.04;
  letter-spacing: -0.01em;
  color: var(--ink-strong);
  text-wrap: balance;
  overflow-wrap: break-word;
  hyphens: auto;
}
.bio-body {
  max-width: var(--w-read);
  margin-top: var(--space-7);
  font-size: var(--fs-lede);
  line-height: 1.55;
}
.bio-body > * + * {
  margin-top: var(--space-5);
}
.bio-body :deep(b),
.bio-body :deep(strong) {
  color: var(--ink-strong);
}
/* The <img> is rendered by the AssetPicture child, so it needs :deep(). */
.bio-img :deep(img) {
  max-width: 100%;
  height: auto;
  border-radius: var(--r-3);
  border: 1px solid var(--line-1);
}
</style>
