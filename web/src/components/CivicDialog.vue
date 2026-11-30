<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { X } from 'lucide-vue-next';

defineProps<{
  title: string;
  detail?: string;
  drawer?: boolean;
  printable?: boolean;
}>();
const emit = defineEmits<{ (e: 'close'): void }>();
const dialog = ref<HTMLDialogElement | null>(null);

onMounted(() => dialog.value?.showModal());
onBeforeUnmount(() => dialog.value?.close());
</script>

<template>
  <Teleport to="body">
    <dialog
      ref="dialog"
      :aria-label="title"
      class="civic-dialog"
      :class="{ 'civic-drawer': drawer, 'civic-print': printable, 'no-print': !printable }"
      @cancel.prevent="emit('close')"
      @click.self="emit('close')"
    >
      <header class="no-print flex shrink-0 items-start justify-between gap-3 border-b border-[#c7dacf] bg-[#edf5ef] px-4 py-3.5 sm:px-6">
        <div class="min-w-0 self-center">
          <h2 class="text-lg font-semibold leading-snug text-[#104734]">{{ title }}</h2>
          <p v-if="detail" class="mt-1 break-words text-sm leading-snug text-[#466451]">{{ detail }}</p>
        </div>
        <button type="button" autofocus aria-label="关闭窗口" :title="`关闭${title}`" @click="emit('close')" class="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#c6dbce] bg-white text-[#225c44] hover:bg-[#f6faf7] focus-visible:outline-[#08644d]">
          <X class="h-4 w-4" aria-hidden="true" />
        </button>
      </header>
      <slot />
    </dialog>
  </Teleport>
</template>

<style>
.civic-dialog {
  box-sizing: border-box;
  margin: auto;
  max-width: min(52rem, calc(100% - 1.5rem));
  width: 100%;
  max-height: calc(100dvh - 1.5rem);
  padding: 0;
  border: 1px solid #c7dacf;
  border-radius: 12px;
  background: white;
  color: #18382a;
  box-shadow: 0 16px 48px #143e292b;
}
.civic-dialog[open] { display: flex; flex-direction: column; }
.civic-dialog::backdrop { background: rgb(11 34 26 / 48%); }
.civic-dialog.civic-drawer {
  margin: 0 0 0 auto;
  border-radius: 0;
  border-width: 0 0 0 1px;
  width: min(100%, 31rem);
  max-width: 100%;
  height: 100dvh;
  max-height: 100dvh;
}
@media print {
  body:has(> .civic-print[open]) > :not(.civic-print) { display: none !important; }
  .civic-print[open] {
    position: static;
    display: block;
    width: 100%;
    max-width: none;
    max-height: none;
    overflow: visible;
    border: 0;
    box-shadow: none;
  }
  .civic-print::backdrop { background: transparent; }
}
</style>
