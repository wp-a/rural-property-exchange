<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, type LocationQueryRaw } from 'vue-router';
import { ArrowLeft, ArrowUpRight, Clock3, MapPin } from 'lucide-vue-next';
import {
  directoryQueryKeys,
  formatProjectNumber,
  formatProjectTime,
  getPublicProject,
  projectStatuses,
  tradeModeLabel,
  type PublicProject,
} from '../api/publicPortal';

const route = useRoute();
const project = ref<PublicProject | null>(null);
const requestState = ref<'loading' | 'ready' | 'not-found' | 'error'>('loading');
const refreshCount = ref(0);
const projectId = computed(() => typeof route.params.id === 'string' ? route.params.id : '');
const backPath = computed(() => {
  if (route.query.from === 'auctions') return '/auctions';
  if (route.query.from === 'results') return '/results';
  return '/projects';
});
const backLabel = computed(() => {
  if (backPath.value === '/auctions') return '返回竞价项目';
  if (backPath.value === '/results') return '返回成交结果';
  return '返回交易项目';
});
const backLink = computed(() => {
  const query: LocationQueryRaw = {};
  for (const key of directoryQueryKeys) {
    const value = route.query[key];
    if (typeof value === 'string') query[key] = value;
  }
  return { path: backPath.value, query };
});

const currentStatus = computed(() => project.value ? projectStatuses[project.value.status] : undefined);
const isClosed = computed(() => project.value?.status === 'deal_closed');
const isBidding = computed(() => project.value?.status === 'bidding');
const isEnrolling = computed(() => project.value?.status === 'enrolling');

watch([projectId, refreshCount], async ([id], _, onCleanup) => {
  const controller = new AbortController();
  onCleanup(() => controller.abort());
  project.value = null;
  if (!id) {
    requestState.value = 'not-found';
    return;
  }
  requestState.value = 'loading';
  try {
    const data = await getPublicProject(id, controller.signal);
    if (controller.signal.aborted) return;
    project.value = data;
    requestState.value = data ? 'ready' : 'not-found';
  } catch {
    if (!controller.signal.aborted) requestState.value = 'error';
  }
}, { immediate: true });
</script>

<template>
  <div class="space-y-4 sm:space-y-5">
    <nav aria-label="返回项目栏目">
      <RouterLink :to="backLink" class="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-[#08644d] hover:underline">
        <ArrowLeft class="h-4 w-4" aria-hidden="true" /> {{ backLabel }}
      </RouterLink>
    </nav>

    <section v-if="requestState === 'loading'" role="status" class="apple-card p-6">
      <h1 class="work-title">项目详情</h1>
      <p class="work-subtitle">正在加载项目信息。</p>
    </section>
    <section v-else-if="requestState === 'not-found'" class="apple-card p-6">
      <h1 class="work-title">未找到该项目</h1>
      <p class="work-subtitle">该项目可能已下架，可返回列表查找其他项目。</p>
    </section>
    <section v-else-if="requestState === 'error'" class="apple-card p-6">
      <h1 class="work-title">暂时无法加载项目详情</h1>
      <button type="button" class="apple-btn-secondary mt-3" @click="refreshCount += 1">重新加载</button>
    </section>

    <template v-else-if="project">
      <header class="apple-card overflow-hidden border-t-2 border-t-[#08644d] px-4 py-5 sm:px-6 sm:py-6">
        <div class="mb-2 flex flex-wrap items-center gap-2 text-sm text-[#4c6659]">
          <span class="break-all tabular-nums">{{ project.code }}</span>
          <span class="apple-badge" :class="currentStatus?.badge">{{ currentStatus?.label ?? '状态待确认' }}</span>
        </div>
        <h1 class="work-title">{{ project.title }}</h1>
        <p class="work-subtitle flex flex-wrap items-center gap-x-2 gap-y-1">
          <MapPin class="h-4 w-4 shrink-0 text-[#08644d]" aria-hidden="true" />
          <span>{{ [project.region_name, project.village_name].filter(Boolean).join(' · ') }}</span>
        </p>
      </header>

      <div class="grid items-start gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] lg:gap-5">
        <section class="apple-card p-4 sm:p-5" aria-labelledby="public-project-facts">
          <h2 id="public-project-facts" class="work-panel-title mb-3">项目概况</h2>
          <dl class="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-[#dce7df] bg-[#dce7df] min-[420px]:grid-cols-2">
            <div class="project-fact">
              <dt>产权品种</dt>
              <dd>{{ project.category }}</dd>
            </div>
            <div class="project-fact">
              <dt>交易方式</dt>
              <dd>{{ tradeModeLabel(project.trade_mode) }}</dd>
            </div>
            <div class="project-fact">
              <dt>流转面积</dt>
              <dd class="tabular-nums">{{ formatProjectNumber(project.area_mu) }} 亩</dd>
            </div>
            <div class="project-fact">
              <dt>流转年限</dt>
              <dd class="tabular-nums">{{ formatProjectNumber(project.lease_years) }} 年</dd>
            </div>
            <div class="project-fact min-[420px]:col-span-2">
              <dt>项目登记时间（北京时间）</dt>
              <dd class="tabular-nums">{{ formatProjectTime(project.created_at) }}</dd>
            </div>
          </dl>
        </section>

        <section class="apple-card p-4 sm:p-5" aria-labelledby="public-project-trade">
          <h2 id="public-project-trade" class="work-panel-title mb-3">{{ isClosed ? '成交结果' : '交易安排' }}</h2>
          <div class="rounded-lg border border-[#dce7df] bg-[#f0f6ef] p-3.5">
            <p class="text-sm text-[#4c6659]">{{ isClosed ? '成交价' : isBidding ? '当前报价' : '挂牌起始价' }}</p>
            <p class="mt-1 text-2xl font-bold tabular-nums text-[#08644d] [overflow-wrap:anywhere]">
              ¥{{ formatProjectNumber(isClosed || isBidding ? project.current_price : project.start_price) }}
            </p>
          </div>
          <dl class="mt-2 divide-y divide-[#e3ebe5] text-sm">
            <div v-if="isClosed || isBidding" class="trade-fact">
              <dt>挂牌起始价</dt>
              <dd>¥{{ formatProjectNumber(project.start_price) }}</dd>
            </div>
            <div v-if="!isClosed" class="trade-fact">
              <dt>交易保证金</dt>
              <dd>¥{{ formatProjectNumber(project.deposit_amount) }}</dd>
            </div>
            <div v-if="!isClosed" class="trade-fact">
              <dt>保证金截止</dt>
              <dd>{{ formatProjectTime(project.deposit_deadline) }}</dd>
            </div>
            <div v-if="!isClosed && project.trade_mode === 'auction'" class="trade-fact">
              <dt>竞价截止</dt>
              <dd>{{ formatProjectTime(project.auction_end_time) }}</dd>
            </div>
          </dl>
          <p v-if="!isClosed" class="mt-1.5 flex items-center gap-1.5 text-xs text-[#4c6659]">
            <Clock3 class="h-4 w-4 shrink-0" aria-hidden="true" /> 办理时间均为北京时间
          </p>
          <div v-if="isBidding || isEnrolling" class="mt-4 space-y-2 border-t border-[#dce7df] pt-4">
            <RouterLink :to="`/bidding/${encodeURIComponent(project.id)}`" class="apple-btn-primary min-h-11">
              {{ isBidding ? '进入演示竞价' : '查看演示竞价流程' }} <ArrowUpRight class="h-4 w-4" aria-hidden="true" />
            </RouterLink>
            <p class="text-xs leading-relaxed text-[#4c6659]">演示竞价使用示例身份与模拟保证金。</p>
          </div>
        </section>
      </div>
    </template>
  </div>
</template>

<style scoped>
.project-fact {
  min-width: 0;
  padding: .875rem;
  background: #fafcf9;
}

.project-fact dt {
  color: #4c6659;
  font-size: .875rem;
}

.project-fact dd {
  margin-top: .25rem;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.trade-fact {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: .25rem 1rem;
  padding: .6rem 0;
}

.trade-fact dt {
  color: #4c6659;
}

.trade-fact dd {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
</style>
