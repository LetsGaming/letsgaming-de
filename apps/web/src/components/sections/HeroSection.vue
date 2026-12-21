<script setup lang="ts">
import type { ClickAction, ResolvedModule } from "@lg/core";
import { computed } from "vue";
import { icons } from "../../lib/icons";
import SmartLink from "../ui/SmartLink.vue";
import { mdBold } from "../../lib/text";
import { trackClick } from "../../lib/track";
import AssetPicture from "../ui/AssetPicture.vue";
import OnAirPanel from "../ui/OnAirPanel.vue";
import { useWave } from "~/composables/useWave";
import { useT } from "~/composables/useT";

const props = defineProps<{
  module: Extract<ResolvedModule, { kind: "hero" }>;
}>();

const { t } = useT();

// The panel needs something to say: live presence that may arrive, or history.
const hasPanel = computed(() => {
  const o = props.module.data.onAir;
  return props.module.data.presenceEnabled || Boolean(o.game || o.track || o.heat.length);
});

const { count: waves, waved, wave } = useWave(props.module.data.waves);

// Report the click, do not intercept it: the browser already follows `/about#contact`.
const heroAction = (l: { href: string; primary?: boolean }): ClickAction => {
  if (!l.href.startsWith("/") && !l.href.startsWith("#")) return /^https?:\/\/(www\.)?github\.com\//.test(l.href) ? "hero-github" : "social";
  if (l.primary) return "hero-cta";
  return /contact/i.test(l.href) ? "hero-contact" : "hero-cta";
};
const onLink = (l: { href: string; primary?: boolean }) => trackClick(heroAction(l));
</script>

<template>
  <!-- A plain root without the ModuleSection shell: the hero is the top of the page and takes no section margin. -->
  <section :id="module.id" class="hero" :class="{ 'has-panel': hasPanel }">
    <div class="say">
      <AssetPicture v-if="module.data.avatar" :view="module.data.avatar" class="avatar enter" loading="eager" />
      <h1 class="enter">
        {{ module.data.headline.before }}<span class="hl">{{ module.data.headline.highlight }}</span
        >{{ module.data.headline.after }}
      </h1>
      <p class="lede enter" style="--i: 1" v-html="mdBold(module.data.lede)" />
      <div class="hero-links enter" style="--i: 2">
        <SmartLink
          v-for="l in module.data.links"
          :key="l.id"
          :class="l.primary ? 'btn btn-primary' : 'quiet'"
          :href="l.href"
          @click="onLink(l)"
        >
          <template v-if="l.primary"
            ><span v-if="l.iconSvg" class="lico" v-html="l.iconSvg" /><span
              v-else-if="l.icon"
              v-html="icons[l.icon]"
            />{{ l.label }}</template
          >
          <template v-else>{{ l.label }}</template>
        </SmartLink>
        <button type="button" class="wave" :disabled="waved" :aria-label="t('waveLabel')" @click="wave">
          {{ waved ? t("waveDone") : t("waveButton") }}
          <span v-if="waves > 0" class="wave-count">{{ waves }}</span>
        </button>
      </div>
    </div>
    <OnAirPanel
      v-if="hasPanel"
      class="panel-slot enter"
      style="--i: 3"
      :on-air="module.data.onAir"
      :enabled="module.data.presenceEnabled"
      :handle="module.data.onAir.handle"
    />
  </section>
</template>

<style scoped>
.hero {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-7);
  padding-top: var(--space-5);
}
@media (min-width: 960px) {
  .hero.has-panel {
    grid-template-columns: minmax(0, 1.08fr) minmax(24rem, 0.92fr);
    gap: var(--space-8);
    align-items: center;
    min-height: min(74svh, 700px);
  }
}
.say {
  min-width: 0;
}
.panel-slot {
  width: 100%;
  max-width: 34rem;
  justify-self: end;
}
@media (max-width: 959px) {
  .panel-slot {
    max-width: none;
  }
}
@media (max-width: 560px) {
  .hero-links .btn-primary {
    flex: 1 0 100%;
    justify-content: center;
  }
}
.avatar {
  display: block;
  margin-bottom: var(--space-5);
}
.avatar :deep(img) {
  display: block;
  width: 72px;
  height: 72px;
  border-radius: var(--r-round);
  object-fit: cover;
}
h1 {
  margin: 0 0 var(--space-5);
  font-size: var(--fs-poster);
  font-stretch: 68%;
  line-height: 0.92;
  letter-spacing: -0.015em;
  text-wrap: balance;
  overflow-wrap: break-word;
  hyphens: auto;
}
.hl {
  display: block;
  color: var(--live-ink);
}
.lede {
  max-width: 38ch;
  margin: 0;
  font-size: var(--fs-lede);
  line-height: 1.45;
  color: var(--ink);
}
.lede :deep(b) {
  font-weight: 600;
  color: var(--ink-strong);
}
.hero-links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3) var(--space-5);
  margin-top: var(--space-6);
}
.hero-links .btn {
  margin-bottom: 0;
}
.quiet {
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  padding: var(--space-1) 0;
  font-weight: 600;
  color: var(--ink-strong);
  text-decoration: underline;
  text-decoration-color: var(--live);
  text-decoration-thickness: 2px;
  text-underline-offset: 0.3em;
  transition: color var(--dur-fast) ease;
}
.quiet:hover {
  color: var(--live-ink);
}
.wave {
  display: inline-flex;
  gap: var(--space-2);
  align-items: center;
  min-height: 32px;
  padding: var(--space-1) var(--space-3);
  font: inherit;
  font-size: var(--fs-small);
  color: var(--ink);
  background: var(--surf-1);
  border: 1px solid var(--line-control);
  border-radius: var(--r-2);
  cursor: pointer;
  transition:
    background var(--dur-fast) ease,
    color var(--dur-fast) ease;
}
.wave:hover:not(:disabled) {
  color: var(--ink-strong);
  background: var(--surf-2);
}
.wave:disabled {
  cursor: default;
  color: var(--muted);
  background: none;
}
.wave-count {
  font-family: var(--f-m);
  color: var(--ink);
}
@media (pointer: coarse) {
  .quiet,
  .wave {
    min-height: 44px;
  }
  .wave {
    min-width: 44px;
    justify-content: center;
  }
}
</style>
