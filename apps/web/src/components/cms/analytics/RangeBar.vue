<script setup lang="ts">
import { ref, watch } from "vue";

const props = defineProps<{
  ranges: readonly { label: string; hours: number }[];
  hours: number;
  custom: { from: string; to: string } | null;
}>();
const emit = defineEmits<{
  range: [hours: number];
  custom: [from: string, to: string];
  reset: [];
}>();

const open = ref(false);
const today = new Date().toISOString().slice(0, 10);
const from = ref(props.custom?.from ?? "");
const to = ref(props.custom?.to ?? "");
watch(
  () => props.custom,
  (c) => {
    from.value = c?.from ?? "";
    to.value = c?.to ?? "";
  },
);

function apply() {
  emit("custom", from.value, to.value);
  open.value = false;
}
function reset() {
  emit("reset");
  open.value = false;
}
</script>

<template>
  <div class="rangebar">
    <div class="seg ranges" role="group" aria-label="Time range">
      <button
        v-for="r in ranges"
        :key="r.hours"
        type="button"
        :class="{ on: !custom && hours === r.hours }"
        :aria-pressed="!custom && hours === r.hours"
        @click="emit('range', r.hours)"
      >
        {{ r.label }}
      </button>
      <button type="button" :class="{ on: !!custom }" :aria-pressed="!!custom" :aria-expanded="open" @click="open = !open">
        {{ custom ? `${custom.from} to ${custom.to}` : "Custom" }}
      </button>
    </div>
    <form v-if="open" class="custom" @submit.prevent="apply">
      <label>
        From
        <input v-model="from" type="date" :max="today" required />
      </label>
      <label>
        To
        <input v-model="to" type="date" :max="today" required />
      </label>
      <button type="submit" class="btn">Apply</button>
      <button v-if="custom" type="button" class="btn ghost" @click="reset">Back to presets</button>
    </form>
  </div>
</template>

<style scoped>
.rangebar {
  display: flex;
  flex-direction: column;
  gap: var(--sp-8);
  align-items: flex-start;
}
.custom {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--sp-8);
}
.custom label {
  min-width: 140px;
}
.custom .btn {
  min-height: 36px;
}
</style>
