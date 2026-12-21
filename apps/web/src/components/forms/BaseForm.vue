<script setup lang="ts">
import { provide, ref } from "vue";
import type { SubmitState } from "../../composables/useSubmit";
import { useT } from "~/composables/useT";

defineProps<{
  state: SubmitState;
  error: string;
  /** Idle button label, and the label shown while sending. */
  submitLabel: string;
  sendingLabel: string;
}>();
const emit = defineEmits<{ submit: [] }>();

const { t } = useT();
const formEl = ref<HTMLFormElement | null>(null);
const attempted = ref(false);
const blocked = ref(false);
provide("formAttempted", attempted);

function onSubmit() {
  attempted.value = true;
  const form = formEl.value;
  if (form && !form.checkValidity()) {
    blocked.value = true;
    form.querySelector<HTMLElement>(":invalid")?.focus();
    return;
  }
  blocked.value = false;
  emit("submit");
}

// Once every field is valid again, the summary line has done its job.
function onInput() {
  if (blocked.value && formEl.value?.checkValidity()) blocked.value = false;
}
</script>

<template>
  <form ref="formEl" class="form" novalidate :aria-busy="state === 'sending'" @submit.prevent="onSubmit" @input="onInput">
    <div class="live" role="status">
      <div v-if="state === 'sent'" class="ok"><slot name="success" /></div>
    </div>
    <template v-if="state !== 'sent'">
      <!-- fields + honeypot supplied by the specific form -->
      <slot />
      <p v-if="blocked" class="err" role="alert">{{ t("formCheckFields") }}</p>
      <p v-else-if="state === 'error'" class="err" role="alert">{{ error }}</p>
      <div class="foot">
        <button class="btn btn-primary" type="submit" :disabled="state === 'sending'">
          {{ state === "sending" ? sendingLabel : submitLabel }}
        </button>
      </div>
    </template>
  </form>
</template>

<style scoped>
.form {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  max-width: var(--module-content-width);
}
:slotted(.hp) {
  position: absolute;
  left: -9999px;
  width: 1px;
  height: 1px;
  opacity: 0;
}
.foot {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  flex-wrap: wrap;
}
/* A message the visitor must act on: its own surface and a rule, so it reads on
   the page and on a colour field alike, and never by colour alone. */
.err {
  margin: 0;
  padding: var(--space-3) var(--space-4);
  font-size: var(--fs-body);
  color: var(--danger-ink);
  background: var(--surf-1);
  border: 1px solid var(--danger-ink);
  border-left-width: 4px;
  border-radius: var(--r-2);
}
.ok {
  padding: var(--space-5);
  font-family: var(--f-b);
  font-size: var(--fs-lede);
  line-height: 1.4;
  color: var(--ink-strong);
  background: var(--surf-1);
  border: 1px solid var(--line-2);
  border-radius: var(--r-3);
}
.live:empty {
  display: none;
}
button:disabled {
  opacity: 0.65;
  cursor: progress;
}
@media (max-width: 560px) {
  .foot .btn {
    flex: 1 1 100%;
    justify-content: center;
  }
}
</style>
