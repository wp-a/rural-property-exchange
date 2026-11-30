<script setup lang="ts">
import { ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { ChevronRight } from 'lucide-vue-next';

interface Notice {
  id: string;
  title: string;
  category: string;
  summary: string;
  published_at: string;
  content?: string;
}

const route = useRoute();
const notices = ref<Notice[]>([]);
const notice = ref<Notice | null>(null);
const state = ref<'loading' | 'ready' | 'missing' | 'error'>('loading');
const retry = ref(0);

watch(
  [() => route.params.id, retry],
  async ([id], _, onCleanup) => {
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    state.value = 'loading';
    notice.value = null;
    const endpoint = typeof id === 'string' && id ? `/api/public/notices/${encodeURIComponent(id)}` : '/api/public/notices';
    try {
      const response = await fetch(endpoint, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (id && response.status === 404) {
        state.value = 'missing';
        return;
      }
      if (!response.ok) throw new Error('request failed');
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (id) {
        if (!data.notice) throw new Error('missing response data');
        notice.value = data.notice;
      } else {
        if (!Array.isArray(data.notices)) throw new Error('missing response data');
        notices.value = data.notices;
      }
      state.value = 'ready';
    } catch {
      if (!controller.signal.aborted) state.value = 'error';
    }
  },
  { immediate: true },
);
</script>

<template>
  <div class="mx-auto max-w-5xl space-y-4 sm:space-y-6">
    <nav aria-label="当前位置" class="flex flex-wrap items-center gap-1.5 text-sm text-[#526659]">
      <RouterLink to="/" class="hover:underline">首页</RouterLink>
      <ChevronRight aria-hidden="true" class="h-3.5 w-3.5" />
      <template v-if="route.params.id">
        <RouterLink to="/notices" class="hover:underline">交易公告</RouterLink>
        <ChevronRight aria-hidden="true" class="h-3.5 w-3.5" />
        <span aria-current="page">公告详情</span>
      </template>
      <span v-else aria-current="page">交易公告</span>
    </nav>

    <header v-if="!route.params.id" class="flex flex-wrap items-end justify-between gap-3 border-b border-[#dce5dc] pb-4">
      <h1 class="work-title">交易公告</h1>
      <span v-if="state === 'ready'" class="text-sm tabular-nums text-[#526659]">共 {{ notices.length }} 条公告</span>
    </header>

    <p v-if="state === 'loading'" role="status" class="apple-card p-5 text-sm text-[#526659]">正在加载公告…</p>
    <section v-else-if="state === 'missing'" class="apple-card space-y-3 p-5 sm:p-7">
      <h1 class="work-panel-title">未找到这条公告</h1>
      <RouterLink to="/notices" class="apple-btn-secondary">查看公告列表</RouterLink>
    </section>
    <div v-else-if="state === 'error'" class="apple-card space-y-3 p-5 sm:p-7">
      <p role="alert" class="text-sm text-[#435c4d]">暂时无法读取公告，请重试。</p>
      <button type="button" @click="retry++" class="apple-btn-secondary">重新加载</button>
    </div>

    <article v-else-if="notice" class="apple-card break-words px-4 py-6 sm:px-9 sm:py-8">
      <h1 class="text-2xl font-semibold leading-snug text-[#173d2e] sm:text-3xl">{{ notice.title }}</h1>
      <div class="mt-3 flex flex-wrap items-center gap-3 border-b border-[#dce5dc] pb-4 text-sm text-[#526659]">
        <span>{{ notice.category }}</span>
        <time :datetime="notice.published_at">{{ notice.published_at.slice(0, 10) }}</time>
      </div>
      <p v-if="notice.summary" class="mt-6 rounded-md bg-[#eff5ef] p-4 leading-relaxed text-[#335142]">{{ notice.summary }}</p>
      <p class="mt-5 whitespace-pre-wrap leading-loose text-[#243c2f]">{{ notice.content }}</p>
    </article>

    <ul v-else-if="notices.length" class="apple-card divide-y divide-[#e0e9df] px-4 sm:px-6">
      <li v-for="item in notices" :key="item.id" class="py-4">
        <div class="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#526659]">
          <span class="font-semibold text-[#08644d]">{{ item.category }}</span>
          <time :datetime="item.published_at">{{ item.published_at.slice(0, 10) }}</time>
        </div>
        <h2 class="text-base font-semibold leading-snug text-[#173d2e] sm:text-lg">
          <RouterLink :to="`/notices/${encodeURIComponent(item.id)}`" class="break-words hover:text-[#08644d] hover:underline">{{ item.title }}</RouterLink>
        </h2>
        <p v-if="item.summary" class="mt-1.5 break-words text-sm leading-relaxed text-[#526659]">{{ item.summary }}</p>
      </li>
    </ul>
    <p v-else class="apple-card p-5 text-sm text-[#526659]">暂无已发布的交易公告。</p>

    <nav aria-label="相关服务" class="flex flex-wrap gap-2">
      <RouterLink to="/projects" class="apple-btn-secondary">浏览交易项目</RouterLink>
      <RouterLink to="/results" class="apple-btn-secondary">查看成交结果</RouterLink>
    </nav>
  </div>
</template>
