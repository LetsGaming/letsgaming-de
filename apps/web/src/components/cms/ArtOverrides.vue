<script setup lang="ts">
/**
 * The images of played games, songs or artists, with the owner's own choice where
 * the automatic one is wrong. Each change saves at once.
 */
import { computed, ref, watch } from "vue";
import type { ArtOverrideKind } from "@lg/core";
import { useCmsContext } from "../../composables/cmsContext";
import { presenceMediaUrl } from "../../lib/api";
import type { ArtRow } from "../../lib/cms";

const props = defineProps<{ kinds: readonly ArtOverrideKind[] }>();

const COPY: Record<ArtOverrideKind, { tab: string; search: string; empty: string }> = {
  game: { tab: "Games", search: "Search games", empty: "No games recorded yet." },
  song: { tab: "Songs", search: "Search songs or artists", empty: "No songs recorded yet." },
  artist: { tab: "Artists", search: "Search artists", empty: "No artists recorded yet." },
};
const PAGE = 20;

const { cms, openPicker, refreshCanvas } = useCmsContext();

const kind = ref<ArtOverrideKind>(props.kinds[0]!);
const rows = ref<ArtRow[]>([]);
const state = ref<"loading" | "ready" | "failed">("loading");
const saveError = ref("");
const query = ref("");
const limit = ref(PAGE);

let latest = 0;
async function load(quiet = false) {
  const request = ++latest;
  if (!quiet) state.value = "loading";
  try {
    const res = await cms.artOverrides(kind.value);
    if (request !== latest) return;
    rows.value = res.rows;
    state.value = "ready";
  } catch {
    if (request === latest) state.value = "failed";
  }
}
watch(
  kind,
  () => {
    query.value = "";
    limit.value = PAGE;
    saveError.value = "";
    void load();
  },
  { immediate: true },
);
watch(query, () => (limit.value = PAGE));

const matches = computed(() => {
  const q = query.value.trim().toLowerCase();
  return q ? rows.value.filter((r) => `${r.name} ${r.by ?? ""}`.toLowerCase().includes(q)) : rows.value;
});
const thumb = (r: ArtRow) =>
  presenceMediaUrl({ url: r.image, ...(kind.value === "game" ? { game: r.name } : {}) });
const label = (r: ArtRow) => (r.by ? `${r.name} by ${r.by}` : r.name);
const target = (r: ArtRow) => ({ kind: kind.value, name: r.name, ...(r.by ? { by: r.by } : {}) });

async function save(change: Promise<unknown>) {
  saveError.value = "";
  try {
    await change;
  } catch (e) {
    saveError.value = `Not saved: ${e instanceof Error ? e.message : String(e)}. Try again.`;
  }
  await Promise.all([load(true), refreshCanvas()]);
}
function choose(r: ArtRow) {
  const chosen = target(r);
  openPicker((assetId) => void save(cms.setArtOverride(chosen, assetId)), "image");
}
const reset = (r: ArtRow) => save(cms.removeArtOverride(target(r)));
</script>

<template>
  <div class="card art">
    <h3>Cover images</h3>
    <p class="help">Replace an image that is wrong or missing. Your choice shows everywhere on the site.</p>

    <div v-if="kinds.length > 1" class="seg" role="group" aria-label="What to show">
      <button v-for="k in kinds" :key="k" type="button" :class="{ on: kind === k }" :aria-pressed="kind === k" @click="kind = k">
        {{ COPY[k].tab }}
      </button>
    </div>

    <p v-if="state === 'loading'" class="help" role="status">Loading…</p>
    <div v-else-if="state === 'failed'" role="alert">
      <p class="help">The list did not load.</p>
      <button type="button" class="btn ghost" @click="load()">Try again</button>
    </div>
    <p v-else-if="!rows.length" class="help">{{ COPY[kind].empty }}</p>
    <template v-else>
      <input v-model="query" type="search" :placeholder="COPY[kind].search" :aria-label="COPY[kind].search" />
      <p v-if="saveError" class="help err" role="alert">{{ saveError }}</p>
      <p v-if="!matches.length" class="help">Nothing matches “{{ query }}”.</p>
      <ul v-else class="artlist">
        <li v-for="r in matches.slice(0, limit)" :key="`${r.name}|${r.by ?? ''}`">
          <img v-if="thumb(r)" :src="thumb(r)" alt="" width="48" height="48" loading="lazy" />
          <span v-else class="noart" aria-hidden="true"></span>
          <span class="artname">
            <b>{{ r.name }}</b>
            <span v-if="r.by" class="muted">{{ r.by }}</span>
            <span v-if="r.assetId" class="own">Your image</span>
          </span>
          <span class="artacts">
            <button type="button" class="btn ghost" :aria-label="`Change image of ${label(r)}`" @click="choose(r)">
              Change image
            </button>
            <button v-if="r.assetId" type="button" class="link" :aria-label="`Use automatic image for ${label(r)}`" @click="reset(r)">
              Use automatic
            </button>
          </span>
        </li>
      </ul>
      <button v-if="matches.length > limit" type="button" class="btn ghost" @click="limit += PAGE">
        Show more ({{ matches.length - limit }} left)
      </button>
    </template>
  </div>
</template>

<style scoped>
.artlist {
  list-style: none;
  display: flex;
  flex-direction: column;
}
.artlist li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-10);
  padding: var(--sp-8) 0;
}
.artlist li + li {
  border-top: 1px solid var(--line);
}
.artlist img,
.noart {
  width: 48px;
  height: 48px;
  flex: none;
  object-fit: cover;
  border-radius: var(--r-s);
  background: var(--card-2);
  border: 1px solid var(--line);
}
.artname {
  display: flex;
  flex-direction: column;
  flex: 1 1 10rem;
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 13px;
}
.own {
  color: var(--purple-br);
  font-size: var(--fs-micro);
}
.artacts {
  display: flex;
  align-items: center;
  gap: var(--sp-10);
}
.artacts button {
  min-height: 44px;
}
.err {
  color: var(--coral);
}
</style>
