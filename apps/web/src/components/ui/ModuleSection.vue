<script setup lang="ts">
/**
 * The outer shell every module shares: an anchored <section>, a heading, and an
 * optional note beside it, a synced-age <Freshness>, a plain caption, or a live
 * "scope". This replaces the `.sec` + `.sec-head` markup that was hand-repeated in
 * fourteen sections, and the divergent `.mu-head` / `.pt-head` in the other two.
 * One heading rhythm and one head layout now serve all of them (which is also how
 * Listening and Time-played finally get the same inter-section gap as their
 * siblings, as `.mu` / `.pt` they had none).
 *
 * `container-type: inline-size` makes the section a query container, which is what
 * the StatTiles in Listening / Time-played size against. It's inert everywhere else.
 */
interface Props {
  /** Anchor id, drives in-page nav and the editor canvas's module mapping. */
  id: string;
  /** The section heading, as resolved for the current locale. */
  heading: string;
  /**
   * A plain-text caption beside the heading. For a component note (a Freshness
   * badge, a segmented control), use the `note` slot instead of this prop.
   */
  note?: string;
  /** `ruled` opens the section with a hairline, to start a new group. */
  variant?: "plain" | "ruled";
  /** `group` leaves the larger gap before an unrelated group of modules; `tight` pulls a module up under the one it continues. */
  gap?: "tight" | "related" | "group";
}
withDefaults(defineProps<Props>(), { variant: "plain", gap: "related" });
</script>

<template>
  <section :id="id" class="module-section" :class="[`is-${variant}`, `gap-${gap}`]">
    <header class="module-section__head">
      <h2 class="module-section__title">{{ heading }}</h2>
      <slot name="note">
        <span v-if="note" class="module-section__note">{{ note }}</span>
      </slot>
    </header>
    <slot />
  </section>
</template>

<style scoped>
.module-section {
  container-type: inline-size;
  margin-top: var(--space-8);
}
.module-section.gap-group {
  margin-top: var(--space-9);
}
.module-section.gap-tight {
  margin-top: var(--space-5);
}
.module-section:first-child {
  margin-top: var(--space-2);
}
.module-section.is-ruled {
  border-top: 1px solid var(--line-1);
  padding-top: var(--space-4);
}
.module-section__head {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-4);
  margin-bottom: var(--space-5);
}
.module-section__title {
  font-family: var(--f-d);
  font-weight: 700;
  font-stretch: 75%;
  font-size: var(--fs-section);
  line-height: 1;
  letter-spacing: -0.01em;
  color: var(--ink-strong);
}
.module-section__note {
  font-family: var(--f-b);
  font-size: var(--fs-meta);
  color: var(--muted);
}
/* A trailing action passed in the note slot, the "see all →" / "all repos →"
   links Featured and Projects put beside the heading, sits at the far right. */
.module-section__head :slotted(.more) {
  margin-left: auto;
}
</style>
