<script setup lang="ts">
/**
 * The on-air panel: the site's proof that it is live. It says whether something
 * is happening right now, shows it with its art, and falls back to the last game
 * and the last song with their age. Under that sits the week grid.
 *
 * The panel is a dark screen in both themes, so it uses the --screen tokens only.
 * Live data comes from the presence relay after mount; the server render already
 * holds the "off air" content, so the panel is complete without script.
 */
import { computed } from "vue";
import type { HeroView, MessageKey } from "@lg/core";
import { presenceMediaUrl } from "../../lib/api";
import { trackClick } from "../../lib/track";
import { usePresence } from "~/composables/usePresence";
import { useT } from "~/composables/useT";
import SmartLink from "./SmartLink.vue";
import WeekGrid from "./WeekGrid.vue";

const props = defineProps<{
  onAir: HeroView["onAir"];
  enabled: boolean;
  handle: string;
}>();

const { t } = useT();
const { view, unreachable } = usePresence(() => props.enabled);

const SOURCE: Record<string, MessageKey> = {
  game: "presenceSrcGame",
  music: "presenceSrcMusic",
  podcast: "presenceSrcPodcast",
  watching: "presenceSrcWatching",
  streaming: "presenceSrcStreaming",
};

interface Row {
  key: string;
  label: string;
  title: string;
  sub?: string;
  art?: string;
  live: boolean;
}

const liveRows = computed<Row[]>(() =>
  (view.value?.cards ?? [])
    .filter((c) => c.category !== "custom" && c.title)
    .slice(0, 2)
    .map((c) => ({
      key: `live-${c.category}-${c.title}`,
      label: SOURCE[c.category] ? t(SOURCE[c.category]!) : "",
      title: c.title!,
      ...(c.subtitle ? { sub: c.subtitle } : {}),
      art: presenceMediaUrl({ url: c.image || undefined, game: c.title! }),
      live: true,
    })),
);

const lastRows = computed<Row[]>(() => {
  const out: Row[] = [];
  const { game, track } = props.onAir;
  if (game) {
    out.push({
      key: "last-game",
      label: t("onAirLastGame", { age: game.relative }),
      title: game.name,
      art: presenceMediaUrl({ url: game.coverUrl, game: game.name }),
      live: false,
    });
  }
  if (track) {
    out.push({
      key: "last-track",
      label: t("onAirLastTrack", { age: track.relative }),
      title: track.name,
      ...(track.by ? { sub: track.by } : {}),
      ...(track.artUrl ? { art: presenceMediaUrl({ url: track.artUrl }) } : {}),
      live: false,
    });
  }
  return out;
});

const on = computed(() => liveRows.value.length > 0);
const rows = computed(() => (on.value ? liveRows.value : lastRows.value));
const state = computed(() => (on.value ? t("onAirOn") : unreachable.value ? t("onAirNoSignal") : t("onAirOff")));
const monogram = (title: string) => title.replace(/[^\p{L}\p{N}]/gu, "").charAt(0).toUpperCase();
</script>

<template>
  <aside class="oa" :class="{ 'is-on': on }" :aria-label="t('onAirPanelLabel')">
    <header class="oa-head">
      <p class="oa-state" aria-live="polite"><span class="oa-dot" />{{ state }}</p>
      <span class="oa-handle">@{{ handle }}</span>
    </header>

    <ul v-if="rows.length" class="oa-rows">
      <li v-for="r in rows" :key="r.key" class="oa-row">
        <span class="oa-art">
          <img v-if="r.art" :src="r.art" alt="" loading="eager" decoding="async" />
          <span v-else class="oa-mono">{{ monogram(r.title) }}</span>
        </span>
        <span class="oa-text">
          <span class="oa-label">{{ r.label }}</span>
          <span class="oa-title">{{ r.title }}</span>
          <span v-if="r.sub" class="oa-sub">{{ r.sub }}</span>
        </span>
      </li>
    </ul>
    <p v-else class="oa-empty">{{ t("onAirEmpty") }}</p>

    <div v-if="onAir.heat.length" class="oa-grid">
      <p class="oa-caption">{{ t("onAirGrid") }}</p>
      <WeekGrid :heat="onAir.heat" :time-zone="onAir.timeZone" :label="t('onAirGrid')" />
    </div>

    <SmartLink class="oa-more" :href="onAir.moreHref" @click="() => trackClick('playing-more')">{{
      t("allGamesMusic")
    }}</SmartLink>
  </aside>
</template>

<style scoped>
.oa {
  display: grid;
  gap: var(--space-5);
  padding: var(--space-5);
  color: var(--screen-ink);
  background: var(--light-falloff), var(--screen);
  border: 1px solid var(--screen-line);
  border-radius: var(--r-3);
  container-type: inline-size;
}
@container (min-width: 420px) {
  .oa {
    padding: var(--space-6);
  }
}
.oa-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}
.oa-state {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  font-family: var(--f-d);
  font-stretch: 75%;
  font-weight: 700;
  font-size: var(--fs-h3);
  line-height: 1;
  color: var(--screen-muted);
}
.is-on .oa-state {
  color: var(--screen-live-ink);
}
.oa-dot {
  width: 10px;
  height: 10px;
  border-radius: var(--r-round);
  border: 2px solid var(--screen-control);
}
.is-on .oa-dot {
  border-color: var(--screen-lit);
  background: var(--screen-lit);
  box-shadow: var(--glow-lit);
  animation: pulse var(--dur-pulse) ease-in-out infinite;
}
.oa-handle {
  font-size: var(--fs-small);
  color: var(--screen-muted);
}
.oa-rows {
  display: grid;
  gap: var(--space-4);
  margin: 0;
  padding: 0;
  list-style: none;
}
.oa-row {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr);
  gap: var(--space-4);
  align-items: center;
}
.oa-row:first-child {
  grid-template-columns: 104px minmax(0, 1fr);
}
.oa-art {
  display: block;
  aspect-ratio: 1;
  overflow: hidden;
  border-radius: var(--r-2);
  background: var(--screen-2);
}
.oa-art img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.oa-mono {
  display: grid;
  place-items: center;
  height: 100%;
  font-family: var(--f-d);
  font-weight: 700;
  font-size: var(--fs-h2);
  color: var(--screen-muted);
}
.oa-text {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
}
.oa-label {
  font-size: var(--fs-small);
  line-height: 1.3;
  color: var(--screen-muted);
}
.is-on .oa-label {
  color: var(--screen-live-ink);
}
.oa-title {
  font-family: var(--f-d);
  font-stretch: 75%;
  font-weight: 700;
  font-size: var(--fs-h2);
  line-height: 1.05;
  color: var(--screen-ink);
  overflow-wrap: anywhere;
}
.oa-row:first-child .oa-title {
  font-size: clamp(1.75rem, 1.3rem + 1.6vw, 2.5rem);
}
.oa-sub {
  font-size: var(--fs-small);
  color: var(--screen-muted);
  overflow-wrap: anywhere;
}
.oa-empty {
  margin: 0;
  color: var(--screen-muted);
}
.oa-grid {
  display: grid;
  gap: var(--space-3);
  padding-top: var(--space-5);
  border-top: 1px solid var(--screen-line);
}
.oa-caption {
  margin: 0;
  font-size: var(--fs-small);
  color: var(--screen-muted);
}
.oa-more {
  justify-self: start;
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  font-size: var(--fs-small);
  font-weight: 600;
  color: var(--screen-live-ink);
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-underline-offset: 0.25em;
}
.oa-more:hover {
  color: var(--screen-ink);
  text-decoration-thickness: 2px;
}
.oa-more:focus-visible {
  outline-color: var(--screen-lit);
}
@media (pointer: coarse) {
  .oa-more {
    min-height: 44px;
  }
}
</style>
