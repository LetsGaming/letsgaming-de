<script setup lang="ts">
import { computed, inject, onMounted, ref, useId, watch, nextTick } from "vue";
import { useT } from "~/composables/useT";

const props = defineProps<{
  label: string;
  modelValue: string;
  /** The field's length limit, shown as a quiet count and enforced as maxlength. */
  max: number;
  type?: string;
  multiline?: boolean;
  rows?: number;
  autocomplete?: string;
}>();
const emit = defineEmits<{ "update:modelValue": [value: string] }>();

const { t } = useT();
const id = useId();
const el = ref<HTMLInputElement | HTMLTextAreaElement | null>(null);
const touched = ref(false);
const problem = ref<"" | "required" | "email">("");
const attempted = inject("formAttempted", ref(false));

// A value of only spaces passes the native required check, but the server trims
// it, so the field reports it as empty here too.
function check() {
  const node = el.value;
  if (!node) return;
  const blank = !props.modelValue.trim();
  node.setCustomValidity(blank ? "blank" : "");
  problem.value = blank ? "required" : node.validity.typeMismatch ? "email" : "";
}
onMounted(check);
watch(
  () => props.modelValue,
  () => nextTick(check),
);

const showError = computed(() => (touched.value || attempted.value) && problem.value !== "");
const message = computed(() => t(problem.value === "email" ? "formErrEmail" : "formErrRequired"));
const describedBy = computed(() => `${id}-limit${showError.value ? ` ${id}-err` : ""}`);

function onInput(e: Event) {
  emit("update:modelValue", (e.target as HTMLInputElement | HTMLTextAreaElement).value);
}
</script>

<template>
  <div class="field" :class="{ invalid: showError }">
    <div class="field-top">
      <label :for="id">{{ label }}</label>
      <span class="count" aria-hidden="true">{{ t("formCount", { n: modelValue.length, max }) }}</span>
    </div>
    <textarea
      v-if="multiline"
      :id="id"
      ref="el"
      :value="modelValue"
      required
      :rows="rows ?? 4"
      :maxlength="max"
      :aria-invalid="showError || undefined"
      :aria-describedby="describedBy"
      @input="onInput"
      @blur="touched = true"
    />
    <input
      v-else
      :id="id"
      ref="el"
      :value="modelValue"
      :type="type ?? 'text'"
      required
      :maxlength="max"
      :autocomplete="autocomplete"
      :aria-invalid="showError || undefined"
      :aria-describedby="describedBy"
      @input="onInput"
      @blur="touched = true"
    />
    <span :id="`${id}-limit`" class="visually-hidden">{{ t("formLimitSr", { max }) }}</span>
    <p v-if="showError" :id="`${id}-err`" class="field-err">{{ message }}</p>
  </div>
</template>

<style scoped>
.field {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}
.field-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-3);
}
label {
  font-family: var(--f-b);
  font-size: var(--fs-body);
  font-weight: 600;
  color: var(--ink-strong);
}
.count {
  font-family: var(--f-b);
  font-size: var(--fs-meta);
  font-variant-numeric: tabular-nums;
  color: var(--muted);
}
input,
textarea {
  width: 100%;
  min-height: 48px;
  padding: var(--space-3) var(--space-4);
  font-family: var(--f-b);
  font-size: var(--fs-body);
  line-height: 1.4;
  color: var(--ink-strong);
  background: var(--surf-1);
  border: 1px solid var(--line-control);
  border-radius: var(--r-2);
  transition: border-color var(--dur-fast) ease;
}
textarea {
  resize: vertical;
}
input:hover,
textarea:hover {
  border-color: var(--live-ink);
}
input:focus,
textarea:focus {
  border-color: var(--live-ink);
  outline: 2px solid var(--live-ink);
  outline-offset: 2px;
}
.invalid input,
.invalid textarea {
  border-color: var(--danger-ink);
  box-shadow: inset 0 0 0 1px var(--danger-ink);
}
/* The message sits on its own surface so it keeps its contrast on a colour field too. */
.field-err {
  align-self: flex-start;
  margin: 0;
  padding: var(--space-1) var(--space-3);
  font-size: var(--fs-meta);
  color: var(--danger-ink);
  background: var(--surf-1);
  border-left: 3px solid var(--danger-ink);
  border-radius: var(--r-1);
}
</style>
