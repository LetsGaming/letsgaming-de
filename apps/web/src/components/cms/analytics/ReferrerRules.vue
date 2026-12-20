<script setup lang="ts">
import { useCmsContext } from "../../../composables/cmsContext";

// Rules save themselves a moment after an edit; the report reloads when they land.
const { referrerRules, addReferrerRule, removeReferrerRule } = useCmsContext();
</script>

<template>
  <div class="rules">
    <p class="muted">
      Give a website a name: <code>steamcommunity.com</code> becomes <code>Steam</code>. Subdomains are included. It
      also renames visits that came before the rule.
    </p>
    <ul v-if="referrerRules.length">
      <li v-for="(r, i) in referrerRules" :key="i" class="rule">
        <input v-model="r.match" placeholder="host, such as chatgpt.com" aria-label="Referrer host" autocomplete="off" />
        <input v-model="r.label" placeholder="name, such as ChatGPT" aria-label="Source name" autocomplete="off" />
        <button type="button" class="link rm" :aria-label="`Remove rule ${i + 1}`" @click="removeReferrerRule(i)">
          Remove
        </button>
      </li>
    </ul>
    <button type="button" class="btn ghost add" @click="addReferrerRule()">Add a rule</button>
  </div>
</template>

<style scoped>
.rules {
  display: flex;
  flex-direction: column;
  gap: var(--sp-8);
  padding-top: var(--sp-8);
}
.rules p {
  margin: 0;
}
ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--sp-8);
}
.rule {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
  gap: var(--sp-6);
  align-items: center;
  padding: 0;
  border: 0;
}
.rm {
  min-height: 36px;
  padding: 0 var(--sp-6);
}
.add {
  min-height: 36px;
}
@media (max-width: 719.98px) {
  .rule {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .rule input:first-child {
    grid-column: 1 / -1;
  }
  .rm,
  .add {
    min-height: 44px;
  }
}
</style>
