<script setup lang="ts">
import { useT } from "~/composables/useT";
import type { ResolvedModule } from "@lg/core";
import SmartLink from "../ui/SmartLink.vue";
import ModuleSection from "../ui/ModuleSection.vue";

const { t } = useT();
defineProps<{
  module: Extract<ResolvedModule, { kind: "posts" }>;
}>();
</script>

<template>
  <ModuleSection :id="module.id" :heading="module.data.heading">
    <ul v-if="module.data.posts.length" class="posts">
      <li v-for="p in module.data.posts" :key="p.slug" class="post">
        <SmartLink :href="`/md/${p.slug}`" class="post-t">{{ p.title }}</SmartLink>
        <p v-if="p.excerpt" class="post-x">{{ p.excerpt }}</p>
        <p class="post-m">
          <time :datetime="p.at">{{ t("ago", { age: p.relative }) }}</time>
          <!-- Tags are display-only: chips, not links. Tag pages would need
               routes and an area, and the nav is at its breadth cap. -->
          <span v-for="t in p.tags" :key="t" class="post-tag">{{ t }}</span>
        </p>
      </li>
    </ul>
    <p v-else class="sub">{{ t("emptyPosts") }}</p>
  </ModuleSection>
</template>

<style scoped>
/* Post list, scoped. `.sub` stays global. */
.posts {
  list-style: none;
  margin: 0;
  padding: 0;
  max-width: var(--w-read);
}
.post {
  padding: var(--space-5) 0;
  border-bottom: 1px solid var(--line-1);
}
.post:first-child {
  padding-top: 0;
}
.post:last-child {
  border-bottom: 0;
  padding-bottom: 0;
}
.post-t {
  font-family: var(--f-d);
  font-stretch: 75%;
  font-weight: 700;
  font-size: var(--fs-section);
  line-height: 1.05;
  color: var(--ink-strong);
  text-decoration: none;
  transition: color var(--dur-fast) ease;
}
.post-t:hover {
  color: var(--live-ink);
}
.post-x {
  color: var(--ink);
  margin: var(--space-2) 0 var(--space-3);
}
.post-m {
  font-size: var(--fs-meta);
  color: var(--muted);
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-1) var(--space-3);
}
.post-m time {
  font-variant-numeric: tabular-nums;
}
.post-tag {
  padding: 0 var(--space-2);
  border: 1px solid var(--line-2);
  border-radius: var(--r-1);
}
</style>
