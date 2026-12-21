<script setup lang="ts">
// Nuxt's app-wide error boundary, renders for a 404 (unmatched route) and for
// any uncaught server/render error alike, so the copy has to make sense for both.
// Deliberately its own `useHead` call, not `useSeo`: an error document is never a
// canonical, indexable page, so it gets a `noindex` instead of the tags that would
// make search engines treat it as real content.
import SmartLink from "~/components/ui/SmartLink.vue";
import { useLocale, useT } from "~/composables/useT";

const props = defineProps<{ error: { statusCode: number; statusMessage?: string } }>();

// No area page has rendered, so nothing has set the locale yet. Take it from the
// address, else from the browser's language header on the server. The value
// travels to the client with the page state, so both renders agree.
const locale = useLocale();
const queryLang = useRoute().query.lang;
const explicit = Array.isArray(queryLang) ? queryLang[0] : queryLang;
if (explicit === "en" || explicit === "de") {
  locale.value = explicit;
} else if (import.meta.server) {
  const accepted = useRequestHeaders(["accept-language"])["accept-language"] ?? "";
  if (/^\s*de\b/i.test(accepted)) locale.value = "de";
}

const { t } = useT();
const isNotFound = computed(() => props.error.statusCode === 404);
const heading = computed(() => t(isNotFound.value ? "errorNotFoundTitle" : "errorGenericTitle"));
const message = computed(() => t(isNotFound.value ? "errorNotFoundText" : "errorGenericText"));

useHead({
  title: `${props.error.statusCode} | letsgaming.de`,
  htmlAttrs: { lang: locale.value },
  meta: [{ name: "robots", content: "noindex" }],
});

// clearError({ redirect }) both dismisses the error boundary and navigates, so a
// stale error state can't survive the trip back to the homepage.
function goHome() {
  clearError({ redirect: "/" });
}
</script>

<template>
  <main class="err-page">
    <p class="code enter" style="--i: 0">{{ error.statusCode }}</p>
    <h1 class="enter" style="--i: 1">{{ heading }}</h1>
    <p class="msg enter" style="--i: 1">{{ message }}</p>
    <SmartLink href="/" as="button" class="btn btn-primary home enter" style="--i: 2" @click="goHome">{{ t("errorHome") }}</SmartLink>
  </main>
</template>

<style scoped>
.err-page {
  min-height: 100dvh;
  max-width: var(--w-page);
  margin: 0 auto;
  padding: var(--space-8) var(--pad-page);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  color: var(--ink);
}
.code {
  margin: 0;
  font-family: var(--f-d);
  font-stretch: 68%;
  font-weight: 800;
  font-size: var(--fs-poster);
  line-height: 0.9;
  letter-spacing: -0.01em;
  font-variant-numeric: tabular-nums;
  color: var(--live-ink);
}
h1 {
  margin: var(--space-5) 0 var(--space-4);
  max-width: 18ch;
  font-size: var(--fs-section);
  line-height: 1.05;
}
.msg {
  max-width: 46ch;
  margin: 0 0 var(--space-6);
  font-size: var(--fs-lede);
  line-height: 1.45;
  color: var(--ink);
}
.home {
  margin-bottom: 0;
}
</style>
