<script setup lang="ts">
/**
 * A project as one table row: name, description, language, updated. The whole row
 * is the link. Pinned rows also carry a small screenshot thumbnail.
 *
 * It takes the resolved `ProjectView` whole, so a field added to the contract lands
 * here without touching the caller.
 */
import { computed, ref } from "vue";
import type { ClickAction, ProjectView } from "@lg/core";
import { langColor } from "../../lib/icons";
import { presenceMediaUrl } from "../../lib/api";
import { ownPreview } from "../../lib/repoPreview";
import { trackClick, trackProject } from "../../lib/track";
import { useT } from "~/composables/useT";
import SmartLink from "./SmartLink.vue";

const { t } = useT();

interface Props {
  project: ProjectView;
  /** Analytics label for the click ("project" / "featured"). */
  event: ClickAction;
}
const props = defineProps<Props>();

const broken = ref(false);

/** Through the server's media proxy, so the visitor's browser never contacts GitHub's CDN. */
const shot = (url: string) => presenceMediaUrl({ url });
const preview = computed(() => ownPreview(props.project.image));

function onClick() {
  trackClick(props.event);
  trackProject(props.project.name);
}
</script>

<template>
  <SmartLink class="prow" :class="{ pinned: project.featured }" :href="project.href" @click="onClick">
    <span v-if="preview && !broken" class="p-shot" aria-hidden="true">
      <img :src="shot(preview)" alt="" loading="lazy" decoding="async" @error="broken = true" />
    </span>
    <span class="p-main">
      <span class="p-head">
        <span class="p-link">{{ project.name }}</span>
        <span v-if="project.featured" class="p-pin">{{ t("featuredPinned") }}</span>
      </span>
      <span class="p-desc">{{ project.description }}</span>
    </span>
    <span class="p-lang">
      <template v-if="project.tag">
        <span class="p-dot" :style="{ background: langColor(project.tag) }" />{{ project.tag }}
      </template>
    </span>
    <span class="p-meta"><span v-for="(m, i) in project.meta" :key="i">{{ m }}</span></span>
  </SmartLink>
</template>

<style scoped>
.prow {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-2) var(--space-5);
  align-items: center;
  margin-inline: calc(var(--space-3) * -1);
  padding: var(--space-4) var(--space-3);
  border-top: 1px solid var(--line-1);
  border-radius: var(--r-2);
  color: inherit;
  text-decoration: none;
  transition: background-color var(--dur-fast) ease;
}
.prow:hover,
.prow:focus-visible {
  background: var(--surf-1);
}
.p-shot {
  position: relative;
  width: 100%;
  aspect-ratio: 2 / 1;
  overflow: hidden;
  border-radius: var(--r-2);
  background: var(--surf-2);
}
.p-shot img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.p-main {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}
.p-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-1) var(--space-3);
}
.p-link {
  font-family: var(--f-d);
  font-stretch: 75%;
  font-weight: 700;
  font-size: var(--fs-h2);
  line-height: 1.05;
  letter-spacing: -0.005em;
  color: var(--ink-strong);
  overflow-wrap: anywhere;
  transition: color var(--dur-fast) ease;
}
.prow:hover .p-link,
.prow:focus-visible .p-link {
  color: var(--live-ink);
}
.p-pin {
  font-size: var(--fs-meta);
  font-weight: 600;
  color: var(--live-ink);
}
/* Repo descriptions are synced, up to 350 chars: clamp so one long text cannot
   stretch its row. */
.p-desc {
  max-width: 62ch;
  color: var(--ink);
  font-size: var(--fs-body);
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.p-desc:empty,
.p-lang:empty,
.p-meta:empty {
  display: none;
}
.p-lang {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--fs-small);
  color: var(--ink);
}
.p-dot {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: var(--r-round);
}
.p-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-3);
  font-variant-numeric: tabular-nums;
  font-size: var(--fs-meta);
  color: var(--muted);
}

/* Pinned projects lead: bigger title, a cover when there is one. */
.pinned {
  padding-block: var(--space-5);
}
.pinned .p-link {
  font-size: var(--fs-section);
}

@container (min-width: 720px) {
  .prow {
    grid-template-columns: minmax(0, 1fr) 9rem 11rem;
    column-gap: var(--space-6);
  }
  .prow:has(.p-shot) {
    grid-template-columns: 11rem minmax(0, 1fr) 9rem 11rem;
  }
  .p-meta {
    justify-content: flex-end;
    text-align: right;
  }
}
</style>
