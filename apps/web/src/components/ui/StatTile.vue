<script setup lang="ts">
/**
 * A figure: a large number over a small label, set on a hairline. Inert by default;
 * pass `interactive` to make it a tab (a button with `aria-pressed`), which is how
 * the Listening stats double as navigation. `display` is the one oversized figure
 * of a poster (Wrapped).
 */
interface Props {
  /** The readout. Omit and use the `value` slot for richer content (a Duration). */
  value?: string | number;
  label: string;
  /** Render as a clickable tab rather than a static readout. */
  interactive?: boolean;
  /** For an interactive tile: whether it's the selected tab. */
  active?: boolean;
  /** Small unit suffix after the number, e.g. "h". */
  unit?: string;
  /** `hero` is the one figure a section leads with; `small` is a supporting figure beside it. */
  size?: "figure" | "display" | "hero" | "small";
  /** Keep the label for assistive technology only, when the section heading already says it. */
  labelHidden?: boolean;
}
withDefaults(defineProps<Props>(), { size: "figure" });
const emit = defineEmits<{ select: [] }>();
</script>

<template>
  <component
    :is="interactive ? 'button' : 'div'"
    class="st"
    :class="[`st--${size}`, { 'st-tab': interactive }]"
    :aria-pressed="interactive ? active : undefined"
    :type="interactive ? 'button' : undefined"
    @click="interactive ? emit('select') : undefined"
  >
    <span class="st-n">
      <slot name="value">{{ value }}<small v-if="unit">{{ unit }}</small></slot>
    </span>
    <span class="st-l" :class="{ 'visually-hidden': labelHidden }">{{ label }}</span>
  </component>
</template>

<style scoped>
.st {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
  padding: var(--space-3) 0 0;
  border: 0;
  border-top: 1px solid var(--line-1);
  background: none;
  font: inherit;
  text-align: left;
  color: inherit;
}
.st-tab {
  cursor: pointer;
  transition: border-color var(--dur-fast) var(--ease-out);
}
.st-tab:hover {
  border-top-color: var(--line-control);
}
.st-tab[aria-pressed="true"] {
  border-top-color: var(--ink-strong);
}
.st-n {
  display: block;
  font-family: var(--f-d);
  font-weight: 700;
  font-size: var(--fs-figure);
  line-height: 1;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}
.st--display .st-n {
  font-size: var(--fs-display);
  font-stretch: 75%;
  letter-spacing: -0.01em;
}
.st--hero {
  gap: var(--space-2);
  padding-top: 0;
  border-top: 0;
}
.st--hero .st-n {
  font-size: var(--fs-figure-xl);
  font-weight: 800;
  font-stretch: 75%;
  line-height: 0.92;
  letter-spacing: -0.02em;
  color: var(--live-ink);
}
.st--hero .st-n :deep(small),
.st--hero .st-n small {
  margin-left: var(--space-1);
  font-family: var(--f-b);
  font-size: var(--fs-h2);
  font-weight: 600;
  font-stretch: 100%;
  letter-spacing: 0;
  color: var(--ink);
}
.st--hero .st-l {
  font-size: var(--fs-body);
  color: var(--ink);
}
.st--small:not(.st-tab) {
  padding-top: 0;
  border-top: 0;
}
.st--small .st-n {
  font-size: var(--fs-h2);
  font-stretch: 75%;
  line-height: 1.05;
}
.st--small .st-n :deep(small),
.st--small .st-n small {
  font-size: var(--fs-small);
}
.st-tab[aria-pressed="true"] .st-n {
  color: var(--ink-strong);
}
.st-n :slotted(small),
.st-n small {
  margin-left: var(--space-1);
  font-family: var(--f-b);
  font-size: var(--fs-body);
  font-weight: 600;
  color: var(--muted);
}
.st-l {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--fs-small);
  color: var(--muted);
}
.st-tab[aria-pressed="true"] .st-l {
  color: var(--ink-strong);
}
.st-tab .st-l::after {
  content: "›";
  font-size: var(--fs-small);
  transition: transform var(--dur-fast) var(--ease-out);
}
.st-tab[aria-pressed="true"] .st-l::after {
  transform: rotate(90deg);
}
</style>
