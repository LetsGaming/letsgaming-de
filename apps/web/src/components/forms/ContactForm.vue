<script setup lang="ts">
import { ref } from "vue";
import BaseForm from "./BaseForm.vue";
import FormField from "./FormField.vue";
import { useSubmit } from "../../composables/useSubmit";
import { FIELD_LIMITS } from "@lg/core";
import { useT } from "~/composables/useT";

const { t } = useT();

const name = ref("");
const email = ref("");
const message = ref("");
const website = ref(""); // honeypot, real users leave this empty

const { state, error, submit } = useSubmit({
  path: "/api/contact",
  track: "contact-submit",
  body: () => ({ name: name.value, email: email.value, message: message.value, website: website.value }),
  onSuccess: () => {
    name.value = email.value = message.value = "";
  },
  // The 503 is close to unreachable now, the section only renders this form when
  // the server said the relay is configured. Kept because "close to" isn't
  // "never": SSR resolved the capability at render time, and a deployment can lose
  // its relay between that render and a submit minutes later.
  message: (status) =>
    status === 503 ? t("contactUnconfigured") : status === 429 ? t("contactTooMany") : t("formFailed"),
});
</script>

<template>
  <BaseForm
    :state="state"
    :error="error"
    :submit-label='t("contactSend")'
    :sending-label='t("contactSending")'
    @submit="submit"
  >
    <template #success>{{ t("contactSent") }}</template>
    <div class="grid">
      <FormField v-model="name" :label='t("contactFormName")' :max="FIELD_LIMITS.contactName" autocomplete="name" />
      <FormField v-model="email" :label='t("contactFormEmail")' type="email" :max="FIELD_LIMITS.contactEmail" autocomplete="email" />
    </div>
    <FormField v-model="message" :label='t("contactFormMessage")' multiline :rows="5" :max="FIELD_LIMITS.contactMessage" />
    <input v-model="website" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true" />
  </BaseForm>
</template>

<style scoped>
.grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-5);
}
@media (max-width: 560px) {
  .grid {
    grid-template-columns: 1fr;
  }
}
</style>
