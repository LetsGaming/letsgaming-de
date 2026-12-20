<script setup lang="ts">
/** Marks a figure that describes people: counted without cookies, so never exact. */
</script>

<template>
  <span class="estimate" title="An estimate of people. No cookies are used, so it is never an exact count.">estimate</span>
</template>

<style scoped>
.estimate {
  display: inline-block;
  padding: 0 var(--sp-6);
  border: 1px solid var(--line);
  border-radius: var(--r-xs);
  font-family: var(--cms-font-ui);
  font-size: var(--fs-micro);
  font-weight: 400;
  line-height: 1.5;
  color: var(--muted);
  white-space: nowrap;
  vertical-align: middle;
}
</style>
