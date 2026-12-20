<script setup lang="ts">
import type { TileView } from "../../../lib/analytics-view";
import HelpTip from "../HelpTip.vue";
import Sparkline from "../Sparkline.vue";
import EstimateTag from "./EstimateTag.vue";

defineProps<{ tiles: TileView[] }>();
</script>

<template>
  <ul class="tilegrid" aria-label="Headline figures">
    <li v-for="t in tiles" :key="t.id" class="tile">
      <div class="tile-top">
        <span class="slabel">{{ t.label }}<HelpTip :text="t.help" /></span>
        <EstimateTag />
      </div>
      <div class="tile-value">
        <span v-if="!t.value" class="sval muted">No data</span>
        <template v-else>
          <span class="sval">{{ t.value }}</span>
          <span v-if="t.unit" class="muted unit">{{ t.unit }}</span>
        </template>
        <em v-if="t.delta.text" class="delta" :class="t.delta.direction">{{ t.delta.text }}</em>
      </div>
      <p v-if="t.caption && t.value" class="muted tile-cap">{{ t.caption }}</p>
      <Sparkline v-if="t.spark.length > 1" :values="t.spark" :label="t.sparkLabel" :width="140" :height="28" />
    </li>
  </ul>
</template>

<style scoped>
.unit {
  font-size: var(--fs-small);
}
</style>
