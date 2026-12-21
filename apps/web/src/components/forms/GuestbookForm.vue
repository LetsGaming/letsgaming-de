<script setup lang="ts">
import { ref } from "vue";
import BaseForm from "./BaseForm.vue";
import FormField from "./FormField.vue";
import { useSubmit } from "../../composables/useSubmit";
import { FIELD_LIMITS } from "@lg/core";
import { useT } from "~/composables/useT";

const { t } = useT();

const name = ref("");
const message = ref("");
const website = ref(""); // honeypot, real users leave this empty

const { state, error, submit } = useSubmit({
  path: "/api/guestbook",
  track: "guestbook-submit",
  body: () => ({ name: name.value, message: message.value, website: website.value }),
  onSuccess: () => {
    name.value = message.value = "";
  },
  message: (status) => (status === 429 ? t("guestbookTooMany") : t("formFailed")),
});
</script>

<template>
  <div class="gform-wrap">
  <BaseForm
    :state="state"
    :error="error"
    :submit-label='t("guestbookSend")'
    :sending-label='t("guestbookSending")'
    @submit="submit"
  >
    <template #success>{{ t("guestbookSent") }}</template>
    <FormField v-model="name" :label='t("guestbookFormName")' :max="FIELD_LIMITS.guestbookName" autocomplete="name" />
    <FormField v-model="message" :label='t("guestbookFormMessage")' multiline :rows="4" :max="FIELD_LIMITS.guestbookMessage" />
    <input v-model="website" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true" />
  </BaseForm>
  </div>
</template>
