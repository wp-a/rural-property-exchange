<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';

const props = defineProps<{
  value: number;
  decimals?: number;
  prefix?: string;
  duration?: number;
}>();

const displayVal = ref(0);
let raf = 0;

function animateTo(target: number) {
  cancelAnimationFrame(raf);
  const start = displayVal.value;
  const diff = target - start;
  const dur = props.duration ?? 680;
  const t0 = performance.now();

  function step(now: number) {
    const p = Math.min(1, (now - t0) / dur);
    // Apple easeOutQuint
    const eased = 1 - Math.pow(1 - p, 5);
    displayVal.value = start + diff * eased;
    if (p < 1) {
      raf = requestAnimationFrame(step);
    } else {
      displayVal.value = target;
    }
  }
  raf = requestAnimationFrame(step);
}

onMounted(() => animateTo(Number(props.value || 0)));
watch(
  () => props.value,
  (v) => animateTo(Number(v || 0))
);
</script>

<template>
  <span class="tabular-nums">{{ prefix || '' }}{{ displayVal.toFixed(decimals ?? 0) }}</span>
</template>
