<script setup lang="ts">
import type { GifAssetView, ImageAssetView, MessageKey } from "@lg/core";
import { computed } from "vue";
import AssetPicture from "../ui/AssetPicture.vue";
import { presenceMediaUrl } from "../../lib/api";
import { usePresence } from "../../composables/usePresence";
import { useT } from "~/composables/useT";

// The client only ever knows whether presence is enabled (a CMS display toggle)
// and the owner identity for the profile header. It never receives the Discord
// id, the category list, any disabled activity, or the playtime history, the
// server filters before this, and history lives in the playtime module now.
const props = defineProps<{
  enabled: boolean;
  name: string;
  handle: string;
  avatar?: ImageAssetView | GifAssetView;
}>();

// Fetching + the poll loop live in the composable (a component doesn't fetch);
// this component only renders whatever the server returns. `unreachable` stays an
// honest "couldn't reach the relay, never had a snapshot", a successful *offline*
// response is a real fact and renders as its own state below.
const { view, loaded, unreachable } = usePresence(() => props.enabled);

// ── Discord half ────────────────────────────────────────────────────────────
const { t } = useT();

const status = computed(() => view.value?.status ?? "offline");
const stateWord = computed(() =>
  !loaded.value
    ? t("lifeStateChecking")
    : unreachable.value
      ? t("presenceUnreachable")
      : t(STATUS_LABEL[status.value] ?? "presenceOffline"),
);
// Keys, not English. This widget was the last untranslated public surface: a
// dozen strings, several of them the only thing shown while the relay is down.
const STATUS_LABEL: Record<string, MessageKey> = {
  online: "presenceOnline",
  idle: "presenceIdle",
  dnd: "presenceDnd",
  offline: "presenceOffline",
};

const cards = computed(() => view.value?.cards ?? []);
const customStatus = computed(
  () => cards.value.find((c) => c.category === "custom")?.title ?? "",
);
const activityCards = computed(() =>
  cards.value.filter((c) => c.category !== "custom" && c.title),
);

// Per-category source label + themed motion + accent (currentColor for the motif).
// Every colour is a token, the three vendor marks are `--brand-*` in tokens.css.
// They were raw hex here, alongside a `var(--live-ink)`, so the widget owned half
// a palette that no stylesheet could see.
const CAT: Record<string, { src: MessageKey; motif: string; color: string }> = {
  music: { src: "presenceSrcMusic", motif: "music", color: "var(--brand-spotify)" },
  podcast: { src: "presenceSrcPodcast", motif: "music", color: "var(--brand-spotify)" },
  game: { src: "presenceSrcGame", motif: "game", color: "var(--live-ink)" },
  watching: { src: "presenceSrcWatching", motif: "watch", color: "var(--brand-youtube)" },
  streaming: { src: "presenceSrcStreaming", motif: "stream", color: "var(--brand-twitch)" },
};

const activities = computed(() => {
  const cs = activityCards.value;
  if (!cs) return null;
  const cats = cs.map((c) => CAT[c.category] ?? null).filter(Boolean);
  return cs.map((c, i) => ({
    title: c.title!,
    sub: c.subtitle ?? "",
    // Proxied through our server (privacy); falls back to a labelled tile when
    // the activity has no art (e.g. Valorant).
    art: presenceMediaUrl({ url: c.image || undefined, game: c.title }),
    src: cats[i] ? t(cats[i]!.src) : "",
    motif: cats[i]?.motif ?? "",
    color: cats[i]?.color ?? "",
  }));
});

// Prefer the live Discord avatar; fall back to the site portrait, then initials.
const discordAvatar = computed(() => view.value?.avatar);
const discordAvatarSrc = computed(() => presenceMediaUrl({ url: discordAvatar.value }));

const initials = computed(() => {
  const h = props.handle.replace(/^@/, "");
  const caps = h.match(/[A-Z0-9]/g);
  if (caps && caps.length >= 2) return caps.slice(0, 2).join("");
  return (props.name || h).slice(0, 2).toUpperCase();
});

// Reachable, loaded, and nothing playing: a real "quiet right now" state. Distinct
// from `unreachable`, which says the relay could not be asked at all.
const idle = computed(
  () => loaded.value && !unreachable.value && !activities.value?.length,
);
const quietLine = computed(() =>
  !loaded.value
    ? t("lifeCheckingLine")
    : unreachable.value
      ? t("lifeUnreachableLine")
      : status.value === "offline"
        ? t("lifeOfflineLine")
        : t("lifeOnlineIdleLine"),
);
const handleLabel = computed(() => (props.handle.startsWith("@") ? props.handle : `@${props.handle}`));
const monogram = (title: string) => title.replace(/[^\p{L}\p{N}]/gu, "").charAt(0).toUpperCase();
</script>

<template>
  <!-- Every class is pw-namespaced so the site's global rules can't leak in. Rendered
       whenever presence is enabled in the CMS; the server decides what (if anything)
       is actually shown. The panel is the dark screen in both themes. -->
  <aside v-if="enabled" class="pw" :class="{ 'is-on': !!activities?.length }" :aria-label="t('lifePresenceLabel')">
    <header class="pw-head">
      <div class="pw-avatar">
        <img v-if="discordAvatarSrc" :src="discordAvatarSrc" alt="" class="pw-av" loading="lazy" />
        <AssetPicture v-else-if="avatar" :view="avatar" class="pw-av" />
        <span v-else>{{ initials }}</span>
        <span class="pw-pip" :class="'pw-s-' + status" />
      </div>
      <div class="pw-idcol">
        <p class="pw-state" aria-live="polite">
          <span class="pw-dot" />{{ stateWord }}
        </p>
        <p class="pw-name">
          {{ name }}<span class="pw-handle">{{ handleLabel }}</span>
        </p>
        <!--
          Both quotation marks, and both from the same span class. The text is
          clamped to two lines, so the closer is the only thing telling a reader
          the quote was cut rather than broken.
        -->
        <p v-if="customStatus" class="pw-cstat">
          <span class="pw-q">“</span>{{ customStatus }}<span class="pw-q pw-q-close">”</span>
        </p>
      </div>
    </header>

    <ul v-if="activities?.length" class="pw-acts">
      <li
        v-for="activity in activities"
        :key="activity.title"
        class="pw-act"
        :style="{ '--brand': activity.color || 'var(--screen-live)' }"
      >
        <span class="pw-art">
          <img v-if="activity.art" :src="activity.art" alt="" loading="lazy" />
          <span v-else class="pw-mono">{{ monogram(activity.title) }}</span>
        </span>
        <span class="pw-abody">
          <span class="pw-src">
            {{ activity.src }}
            <span class="pw-anim" :class="'pw-' + activity.motif">
              <template v-if="activity.motif === 'music'"><i /><i /><i /><i /><i /></template>
              <template v-else-if="activity.motif === 'game'"><i /><i /><i /><i /></template>
              <template v-else-if="activity.motif === 'watch'"><i /></template>
              <template v-else-if="activity.motif === 'stream'"><b /><i /><i /></template>
            </span>
          </span>
          <span class="pw-atitle">{{ activity.title }}</span>
          <span v-if="activity.sub" class="pw-asub">{{ activity.sub }}</span>
        </span>
      </li>
    </ul>
    <p v-else class="pw-quiet">{{ quietLine }}</p>
  </aside>

  <!-- The deliberate "owner hid every live category" case. No mention of any server
       config: that is not the visitor's concern. -->
  <p v-else class="pw-np">{{ t("presenceNothing") }}</p>
</template>

<style scoped>
.pw {
  display: grid;
  gap: var(--space-5);
  padding: var(--space-5);
  color: var(--screen-ink);
  background: var(--light-falloff), var(--screen);
  border: 1px solid var(--screen-line);
  border-radius: var(--r-3);
}
@container (min-width: 720px) {
  .pw {
    padding: var(--space-6);
  }
}
.pw-head {
  display: flex;
  gap: var(--space-4);
  align-items: center;
  min-width: 0;
}
.pw-avatar {
  width: 56px;
  height: 56px;
  border-radius: var(--r-round);
  flex: none;
  position: relative;
  display: grid;
  place-items: center;
  font-family: var(--f-d);
  font-weight: 700;
  font-size: var(--fs-h3);
  color: var(--screen-ink);
  background: var(--screen-2);
  border: 1px solid var(--screen-line);
}
.pw-av {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: var(--r-round);
  display: block;
}
.pw-avatar :deep(picture) {
  position: absolute;
  inset: 0;
}
.pw-avatar :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: var(--r-round);
  display: block;
}
.pw-pip {
  position: absolute;
  right: -1px;
  bottom: -1px;
  width: 16px;
  height: 16px;
  border-radius: var(--r-round);
  border: 3px solid var(--screen);
  display: grid;
  place-items: center;
  background: var(--screen-control);
}
.pw-pip.pw-s-online {
  background: var(--discord-online);
}
.pw-pip.pw-s-idle {
  background: var(--discord-idle);
}
.pw-pip.pw-s-dnd {
  background: var(--discord-dnd);
}
.pw-pip.pw-s-dnd::before {
  content: "";
  width: 56%;
  height: 2.5px;
  border-radius: var(--r-1);
  background: var(--screen);
}
.pw-pip.pw-s-offline {
  background: transparent;
  box-shadow: inset 0 0 0 2px var(--screen-control);
}
.pw-idcol {
  min-width: 0;
  flex: 1;
  display: grid;
  gap: var(--space-1);
}
.pw-state {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  font-family: var(--f-d);
  font-stretch: 75%;
  font-weight: 800;
  font-size: var(--fs-h2);
  line-height: 1;
  color: var(--screen-ink);
}
.is-on .pw-state {
  color: var(--screen-live-ink);
}
.pw-dot {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: var(--r-round);
  border: 2px solid var(--screen-control);
}
.is-on .pw-dot {
  border-color: var(--screen-lit);
  background: var(--screen-lit);
  box-shadow: var(--glow-lit);
  animation: pulse var(--dur-pulse) ease-in-out infinite;
}
.pw-name {
  margin: 0;
  font-size: var(--fs-small);
  color: var(--screen-muted);
}
.pw-handle {
  margin-left: var(--space-2);
}
.pw-cstat {
  margin: 0;
  font-size: var(--fs-small);
  line-height: 1.35;
  color: var(--screen-ink);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.pw-q {
  font-family: var(--f-d);
  margin-right: 1px;
}
.pw-q-close {
  margin-right: 0;
  margin-left: 1px;
}
.pw-quiet {
  margin: 0;
  max-width: 44ch;
  font-size: var(--fs-body);
  line-height: 1.4;
  color: var(--screen-muted);
}

.pw-acts {
  display: grid;
  gap: var(--space-4);
  margin: 0;
  padding: var(--space-5) 0 0;
  list-style: none;
  border-top: 1px solid var(--screen-line);
}
.pw-act {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr);
  gap: var(--space-4);
  align-items: center;
  min-width: 0;
}
.pw-act:first-child {
  grid-template-columns: 104px minmax(0, 1fr);
}
.pw-art {
  display: block;
  aspect-ratio: 1;
  overflow: hidden;
  border-radius: var(--r-2);
  background: var(--screen-2);
}
.pw-art img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.pw-mono {
  display: grid;
  place-items: center;
  height: 100%;
  font-family: var(--f-d);
  font-weight: 700;
  font-size: var(--fs-h2);
  color: var(--screen-muted);
}
.pw-abody {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
}
.pw-src {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--fs-small);
  font-weight: 600;
  color: var(--screen-live-ink);
}
.pw-anim {
  flex: none;
  color: var(--brand);
}
.pw-atitle {
  font-family: var(--f-d);
  font-stretch: 75%;
  font-weight: 700;
  font-size: var(--fs-h2);
  line-height: 1.05;
  color: var(--screen-ink);
  overflow-wrap: anywhere;
}
.pw-act:first-child .pw-atitle {
  font-size: clamp(1.75rem, 1.3rem + 1.6vw, 2.5rem);
}
.pw-asub {
  font-size: var(--fs-small);
  color: var(--screen-muted);
  overflow-wrap: anywhere;
}

/* The compact offline state: identity on the left, the sentence beside it. */
@container (min-width: 720px) {
  .pw:not(.is-on) {
    grid-template-columns: minmax(0, max-content) minmax(0, 1fr);
    align-items: center;
    column-gap: var(--space-7);
  }
}

/* themed motion, drawn in the activity's brand colour (currentColor) */
.pw-music {
  display: inline-flex;
  align-items: flex-end;
  gap: 2.5px;
  height: 12px;
}
.pw-music i {
  width: 2.5px;
  border-radius: var(--r-1);
  background: currentColor;
  height: 35%;
  animation: pw-eq 0.95s ease-in-out infinite;
}
.pw-music i:nth-child(2) {
  animation-delay: 0.18s;
}
.pw-music i:nth-child(3) {
  animation-delay: 0.42s;
}
.pw-music i:nth-child(4) {
  animation-delay: 0.1s;
}
.pw-music i:nth-child(5) {
  animation-delay: 0.33s;
}
.pw-game {
  position: relative;
  width: 14px;
  height: 14px;
}
.pw-game i {
  position: absolute;
  width: 4px;
  height: 4px;
  border-radius: var(--r-1);
  background: currentColor;
  opacity: 0.28;
  animation: pw-dpad 1.6s steps(1, end) infinite;
}
.pw-game i:nth-child(1) {
  top: 0;
  left: 5px;
  animation-delay: 0s;
}
.pw-game i:nth-child(2) {
  top: 5px;
  right: 0;
  animation-delay: 0.4s;
}
.pw-game i:nth-child(3) {
  bottom: 0;
  left: 5px;
  animation-delay: 0.8s;
}
.pw-game i:nth-child(4) {
  top: 5px;
  left: 0;
  animation-delay: 1.2s;
}
.pw-watch {
  position: relative;
  width: 16px;
  height: 12px;
}
.pw-watch::before {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  height: 1.5px;
  margin-top: -0.75px;
  background: currentColor;
  opacity: 0.3;
  border-radius: var(--r-1);
}
.pw-watch i {
  position: absolute;
  top: 50%;
  margin-top: -2px;
  width: 4px;
  height: 4px;
  border-radius: var(--r-round);
  background: currentColor;
  animation: pw-scrub 1.9s cubic-bezier(0.45, 0, 0.55, 1) infinite;
}
.pw-stream {
  position: relative;
  width: 16px;
  height: 16px;
  display: grid;
  place-items: center;
}
.pw-stream b {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: currentColor;
  z-index: 1;
}
.pw-stream i {
  position: absolute;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  border: 1.5px solid currentColor;
  animation: pw-cast 1.7s ease-out infinite;
}
.pw-stream i:nth-child(3) {
  animation-delay: 0.85s;
}
@keyframes pw-eq {
  0%,
  100% {
    height: 28%;
  }
  50% {
    height: 100%;
  }
}
@keyframes pw-dpad {
  0%,
  25%,
  100% {
    opacity: 0.28;
  }
  6%,
  19% {
    opacity: 1;
  }
}
@keyframes pw-scrub {
  0% {
    left: 0;
  }
  50% {
    left: 12px;
  }
  100% {
    left: 0;
  }
}
@keyframes pw-cast {
  0% {
    width: 4px;
    height: 4px;
    opacity: 0.75;
  }
  100% {
    width: 16px;
    height: 16px;
    opacity: 0;
  }
}

.pw-np {
  font-size: var(--fs-meta);
  color: var(--muted);
}

@media (prefers-reduced-motion: reduce) {
  .pw-anim i,
  .pw-anim b,
  .pw-dot {
    animation: none !important;
  }
}
</style>
