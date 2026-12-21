<script setup lang="ts">
import { useT } from "~/composables/useT";
import { reactive } from "vue";
import type { ResolvedModule } from "@lg/core";
import SmartLink from "../ui/SmartLink.vue";
import ModuleSection from "../ui/ModuleSection.vue";
import Freshness from "../ui/Freshness.vue";
import { langColor } from "../../lib/icons";
import { presenceMediaUrl } from "../../lib/api";
import { ownPreview } from "../../lib/repoPreview";
import { trackClick, trackProject } from "../../lib/track";

const { t } = useT();
defineProps<{
  module: Extract<ResolvedModule, { kind: "featured" }>;
}>();

/** Repos whose preview image failed to load; they fall back to the placeholder. */
const broken = reactive(new Set<string>());

/** Through the server's media proxy, so the visitor's browser never contacts GitHub's
 *  CDN directly and the server's cache serves the image. */
const shot = (url: string) => presenceMediaUrl({ url });

const hasShot = (p: { id: string; image?: string }) => Boolean(ownPreview(p.image)) && !broken.has(p.id);

function open(name: string) {
  trackClick("featured");
  trackProject(name);
}
</script>

<template>
  <ModuleSection :id="module.id" :heading="module.data.heading" gap="group">
    <template #note>
      <Freshness :freshness="module.data.freshness" />
      <SmartLink class="more" :href="module.data.moreHref" @click="() => trackClick('project-more')">{{ t("seeAllWork") }}</SmartLink>
    </template>
    <div
      v-if="module.data.projects.length"
      class="feat"
      :class="{ split: module.data.projects.length > 1 && !hasShot(module.data.projects[0]!) }"
    >
      <template v-for="(p, i) in module.data.projects" :key="p.id">
        <SmartLink v-if="i === 0" class="lead" :class="{ 'lead-type': !hasShot(p) }" :href="p.href" @click="open(p.name)">
          <div v-if="hasShot(p)" class="shot">
            <img :src="shot(ownPreview(p.image)!)" alt="" loading="lazy" decoding="async" @error="broken.add(p.id)" />
          </div>
          <div class="body">
            <h3 class="name" :title="p.name">{{ p.name }}</h3>
            <p v-if="p.tag" class="facts">
              <span class="lang"><span class="ldot" :style="{ background: langColor(p.tag) }" />{{ p.tag }}</span>
            </p>
            <p v-if="p.description" class="desc">{{ p.description }}</p>
            <p v-if="p.meta.length" class="meta"><span v-for="(m, j) in p.meta" :key="j">{{ m }}</span></p>
          </div>
        </SmartLink>
      </template>
      <ul v-if="module.data.projects.length > 1" class="rows">
        <li v-for="p in module.data.projects.slice(1)" :key="p.id">
          <SmartLink class="prow" :href="p.href" @click="open(p.name)">
            <span class="prow-name" :title="p.name">{{ p.name }}</span>
            <span v-if="p.tag" class="lang"><span class="ldot" :style="{ background: langColor(p.tag) }" />{{ p.tag }}</span>
            <span v-if="p.description" class="prow-desc">{{ p.description }}</span>
          </SmartLink>
        </li>
      </ul>
    </div>
    <p v-else class="sub">{{ t("emptyFeatured") }}</p>
  </ModuleSection>
</template>

<style scoped>
@container (min-width: 800px) {
  .feat.split {
    display: grid;
    grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
    gap: var(--space-8);
    align-items: start;
  }
  .feat.split .rows {
    grid-template-columns: minmax(0, 1fr);
    margin-top: 0;
  }
}
.lead {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-4);
  color: inherit;
  text-decoration: none;
}
@container (min-width: 720px) {
  .lead {
    grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
    gap: var(--space-6);
    align-items: end;
  }
}
.shot {
  position: relative;
  aspect-ratio: 2 / 1;
  overflow: hidden;
  border-radius: var(--r-2);
  background: var(--surf-2);
}
.shot img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.lead-type {
  grid-template-columns: minmax(0, 1fr);
  max-width: var(--w-read);
}
.lead-type .desc {
  font-size: var(--fs-lede);
}
.body {
  min-width: 0;
}
.name {
  margin: 0;
  font-family: var(--f-d);
  font-stretch: 75%;
  font-weight: 700;
  font-size: var(--fs-h1);
  line-height: 1.1;
  color: var(--ink-strong);
  overflow-wrap: anywhere;
}
.name,
.prow-name {
  transition: color var(--dur-fast) ease;
}
.lead:hover .name,
.lead:focus-visible .name,
.prow:hover .prow-name,
.prow:focus-visible .prow-name {
  color: var(--live-ink);
}
.facts,
.meta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
  margin: var(--space-2) 0 0;
  font-size: var(--fs-small);
  color: var(--muted);
}
.lang {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}
.ldot {
  flex: none;
  width: 9px;
  height: 9px;
  border-radius: var(--r-round);
}
.desc {
  margin: var(--space-3) 0 0;
  color: var(--ink);
  overflow-wrap: anywhere;
}
.meta {
  font-size: var(--fs-meta);
}

.rows {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
  gap: var(--space-5) var(--space-7);
  margin: var(--space-6) 0 0;
  padding: 0;
  list-style: none;
}
.prow {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: var(--space-3);
  row-gap: var(--space-1);
  min-height: 24px;
  padding: var(--space-1) 0;
  color: inherit;
  text-decoration: none;
  font-size: var(--fs-small);
}
.prow-name {
  font-family: var(--f-d);
  font-stretch: 75%;
  font-size: var(--fs-h3);
  font-weight: 700;
  color: var(--ink-strong);
  overflow-wrap: anywhere;
}
.prow .lang {
  color: var(--muted);
}
.prow-desc {
  flex: 1 0 100%;
  min-width: 0;
  color: var(--muted);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
</style>
