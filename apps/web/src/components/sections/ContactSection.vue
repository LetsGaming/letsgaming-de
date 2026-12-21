<script setup lang="ts">
/**
 * The contact module: the owner's links, plus one way to reach him.
 *
 * "One way" is the change. This used to render the form unconditionally and
 * discover on submit whether the relay existed, so a deployment without SMTP
 * showed a form that looked like it worked, accepted a typed message, and only
 * then answered "not configured". The capability is knowable before the page
 * renders, so the server resolves it into `channel` and this switches on it: a
 * form when the relay is configured, a mailto when it isn't, and neither when
 * there's no address to offer either.
 *
 * The page's one colour field: a full-width band, so the way to reach the owner
 * is the strongest block on About.
 */
import { computed } from "vue";
import type { ResolvedModule } from "@lg/core";
import { icons } from "../../lib/icons";
import { trackClick } from "../../lib/track";
import { useT } from "~/composables/useT";
import SmartLink from "../ui/SmartLink.vue";
import ModuleSection from "../ui/ModuleSection.vue";
import ContactForm from "../forms/ContactForm.vue";

const props = defineProps<{
  module: Extract<ResolvedModule, { kind: "contact" }>;
}>();

const { t } = useT();

// The social links, minus links that point back at this section: a "#contact"
// button inside the contact section points at itself.
const links = computed(() =>
  props.module.data.links.filter((l) => !l.href.startsWith("#") && !l.href.endsWith(`#${props.module.id}`)),
);

const channel = computed(() => props.module.data.channel);

/**
 * The mailto, with a subject prefilled.
 *
 * Encoded rather than interpolated: an address is user-editable content in the
 * CMS's sense of the word, and an unencoded one would let a stray `?` or `&`
 * silently turn the rest of the address into mail headers.
 */
const mailtoHref = computed(() =>
  channel.value.kind === "mailto"
    ? `mailto:${encodeURIComponent(channel.value.email)}?subject=${encodeURIComponent("letsgaming.de")}`
    : "",
);
</script>

<template>
  <ModuleSection :id="module.id" :heading="module.data.heading" gap="group" class="contact-band bleed">
    <div class="contact" :class="{ 'contact--split': channel.kind === 'form' }">
      <div class="contact-intro">
        <p class="contact-lead">{{ t("aboutContactLead") }}</p>
        <div v-if="links.length || channel.kind === 'mailto'" class="contact-actions">
          <!-- No relay, but an address worth publishing. A real anchor, so it works
               without JavaScript and can be copied or opened in whatever the visitor
               actually uses for mail. -->
          <a v-if="channel.kind === 'mailto'" class="btn btn-primary" :href="mailtoHref" @click="trackClick('social')">
            <span v-html="icons.mail" />{{ t("contactEmailMe") }}
          </a>
          <SmartLink
            v-for="l in links"
            :key="l.id"
            class="btn"
            :class="l.primary ? 'btn-primary' : 'btn-ghost'"
            :href="l.href"
            @click="trackClick('social')"
          >
            <span v-if="l.iconSvg" class="lico" v-html="l.iconSvg" /><span v-else-if="l.icon" v-html="icons[l.icon]" />{{ l.label }}
          </SmartLink>
        </div>
      </div>
      <div v-if="channel.kind === 'form'" class="contact-form"><ContactForm /></div>
    </div>
  </ModuleSection>
</template>

<style scoped>
.contact-band {
  --bleed: var(--field);
  padding-top: var(--space-8);
  padding-bottom: var(--space-8);
  color: var(--on-field);
}
.contact-band :deep(.module-section__title) {
  color: var(--on-field);
}
.contact-band :deep(:focus-visible),
.contact-band :deep(input:focus),
.contact-band :deep(textarea:focus) {
  outline-color: var(--on-field);
}
.contact-band :deep(.field label) {
  color: var(--on-field);
}
.contact-band :deep(.field .count) {
  color: var(--on-field-soft);
}
.contact {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-7);
  align-items: start;
}
.contact-lead {
  max-width: 30ch;
  margin: 0;
  font-size: var(--fs-lede);
  line-height: 1.4;
  color: var(--on-field-soft);
}
.contact-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  margin-top: var(--space-5);
}
.contact-actions .btn {
  margin-bottom: var(--space-1);
}
@container (min-width: 760px) {
  .contact--split {
    grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
    gap: var(--space-9);
  }
}
/* Buttons on the field: white fill for the main action, an outline for the rest. */
.contact-band :deep(.btn-primary) {
  background: var(--on-field);
  color: var(--field);
  box-shadow: 0 4px 0 var(--on-field-soft);
  transition:
    transform var(--dur-press) var(--ease-out),
    box-shadow var(--dur-press) var(--ease-out),
    background-color var(--dur-fast) ease;
}
.contact-band :deep(.btn-primary:hover) {
  background: var(--on-field-soft);
}
.contact-band :deep(.btn-primary:active) {
  box-shadow: 0 1px 0 var(--on-field-soft);
}
.contact-band :deep(.btn-ghost) {
  background: transparent;
  color: var(--on-field);
  box-shadow: inset 0 0 0 2px var(--on-field);
  transition: background-color var(--dur-fast) ease;
}
.contact-band :deep(.btn-ghost:hover) {
  background: color-mix(in srgb, var(--on-field) 16%, transparent);
}
.contact-band :deep(.btn-ghost:active) {
  box-shadow: inset 0 0 0 2px var(--on-field);
}
.contact-band :deep(.btn-primary:disabled) {
  box-shadow: none;
}
@media (max-width: 560px) {
  .contact-actions .btn {
    flex: 1 1 100%;
    justify-content: center;
  }
}
</style>
