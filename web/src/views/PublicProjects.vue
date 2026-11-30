<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router';
import { ArrowUpRight, ChevronLeft, ChevronRight, Search } from 'lucide-vue-next';
import {
  directoryQueryKeys,
  formatProjectNumber,
  formatProjectTime,
  getPublicProjects,
  projectStatuses,
  publicDirectoryPaths,
  tradeModeLabel,
  type PublicProjectPage,
} from '../api/publicPortal';

const route = useRoute();
const router = useRouter();

const directories = {
  '/projects': { title: '交易项目', summary: '查找挂牌项目，查看交易价格和办理时间。', status: '' },
  '/auctions': { title: '竞价项目', summary: '查看竞价中的项目、当前报价和竞价截止时间。', status: 'bidding' },
  '/results': { title: '成交结果', summary: '按项目名称、编号或地区查询已成交项目。', status: 'deal_closed' },
} as const;

const directoryPath = computed(() => publicDirectoryPaths.find((path) => path === route.path) ?? '/projects');
const directory = computed(() => directories[directoryPath.value]);
const categories = ['农村土地经营权', '林权', '宅基地使用权', '水面养殖权', '集体经营性资产', '回建房'];
const regions = ['历城区', '章丘区', '长清区', '济阳区', '莱芜区'];
const filters = reactive({ keyword: '', category: '', region: '', status: '' });
const result = ref<PublicProjectPage | null>(null);
const requestState = ref<'loading' | 'ready' | 'error'>('loading');
const refreshCount = ref(0);
const pageCount = computed(() => result.value ? Math.max(1, Math.ceil(result.value.total / result.value.pageSize)) : 1);

function queryValue(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

const applied = computed(() => {
  const status = queryValue(route.query.status);
  const page = Number(queryValue(route.query.page));
  return {
    keyword: queryValue(route.query.keyword),
    category: queryValue(route.query.category),
    region: queryValue(route.query.region),
    status: directory.value.status || (Object.hasOwn(projectStatuses, status) ? status : ''),
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
  };
});

const hasFilters = computed(() => Boolean(
  applied.value.keyword || applied.value.category || applied.value.region || (!directory.value.status && applied.value.status),
));

function searchQuery(page = 1, values = applied.value): LocationQueryRaw {
  const query: LocationQueryRaw = {};
  if (values.keyword) query.keyword = values.keyword.trim();
  if (values.category) query.category = values.category;
  if (values.region) query.region = values.region;
  if (!directory.value.status && values.status) query.status = values.status;
  if (page > 1) query.page = String(page);
  return query;
}

function applyFilters() {
  const location = { path: directoryPath.value, query: searchQuery(1, { ...filters, page: 1 }) };
  if (router.resolve(location).fullPath === route.fullPath) refreshCount.value += 1;
  else router.push(location);
}

function resetFilters() {
  router.push({ path: directoryPath.value });
}

function projectLocation(id: string) {
  return {
    path: `/projects/${encodeURIComponent(id)}`,
    query: { ...searchQuery(applied.value.page), ...(directoryPath.value !== '/projects' ? { from: directoryPath.value.slice(1) } : {}) },
  };
}

watch([() => route.fullPath, refreshCount], async (_, __, onCleanup) => {
  const controller = new AbortController();
  onCleanup(() => controller.abort());
  if (route.path !== directoryPath.value) return;

  Object.assign(filters, {
    keyword: applied.value.keyword,
    category: applied.value.category,
    region: applied.value.region,
    status: directory.value.status ? '' : applied.value.status,
  });
  requestState.value = 'loading';
  result.value = null;
  const params = new URLSearchParams();
  for (const key of directoryQueryKeys) {
    const value = applied.value[key];
    if (value) params.set(key, String(value));
  }

  try {
    const data = await getPublicProjects(params, controller.signal);
    if (controller.signal.aborted) return;
    const lastPage = Math.max(1, Math.ceil(data.total / data.pageSize));
    if (applied.value.page > lastPage) {
      await router.replace({ path: directoryPath.value, query: searchQuery(lastPage) });
      return;
    }
    result.value = data;
    requestState.value = 'ready';
  } catch {
    if (!controller.signal.aborted) requestState.value = 'error';
  }
}, { immediate: true });
</script>

<template>
  <div class="space-y-4 sm:space-y-5">
    <header class="apple-card overflow-hidden border-t-2 border-t-[#08644d]">
      <div class="px-4 py-5 sm:px-6 sm:py-6">
        <RouterLink to="/" class="inline-block text-sm font-medium text-[#08644d] hover:underline">项目大厅</RouterLink>
        <h1 class="work-title mt-2">{{ directory.title }}</h1>
        <p class="work-subtitle">{{ directory.summary }}</p>
      </div>
      <nav aria-label="公开交易栏目" class="grid grid-cols-3 border-t border-[#dce7df] bg-[#f4f8f2] sm:flex">
        <RouterLink
          v-for="path in publicDirectoryPaths"
          :key="path"
          :to="path"
          :aria-current="path === directoryPath ? 'page' : undefined"
          class="directory-link"
        >
          {{ directories[path].title }}
        </RouterLink>
      </nav>
    </header>

    <form role="search" :aria-label="`搜索${directory.title}`" class="apple-card space-y-3 p-4 sm:p-5" @submit.prevent="applyFilters">
      <div class="grid grid-cols-2 items-end gap-3 lg:grid-cols-[minmax(0,2fr)_1fr_1fr_1fr_auto]">
        <label class="col-span-2 block text-sm font-medium lg:col-span-1">
          项目名称或编号
          <input v-model="filters.keyword" type="search" maxlength="100" placeholder="输入项目名称、编号或村名" class="apple-input mt-1 min-h-11" />
        </label>
        <label class="block text-sm font-medium">
          地区
          <select v-model="filters.region" class="apple-input mt-1 min-h-11">
            <option value="">全部地区</option>
            <option v-if="filters.region && !regions.includes(filters.region)" :value="filters.region">{{ filters.region }}</option>
            <option v-for="region in regions" :key="region" :value="region">{{ region }}</option>
          </select>
        </label>
        <label class="block text-sm font-medium">
          产权品种
          <select v-model="filters.category" class="apple-input mt-1 min-h-11">
            <option value="">全部品种</option>
            <option v-if="filters.category && !categories.includes(filters.category)" :value="filters.category">{{ filters.category }}</option>
            <option v-for="category in categories" :key="category" :value="category">{{ category }}</option>
          </select>
        </label>
        <label v-if="!directory.status" class="block text-sm font-medium">
          交易状态
          <select v-model="filters.status" class="apple-input mt-1 min-h-11">
            <option value="">全部状态</option>
            <option v-for="(status, key) in projectStatuses" :key="key" :value="key">{{ status.label }}</option>
          </select>
        </label>
        <div class="col-span-2 flex flex-wrap gap-2 lg:col-span-1" :class="{ 'lg:col-start-5': directory.status }">
          <button type="submit" class="apple-btn-primary min-h-11">
            <Search class="h-4 w-4" aria-hidden="true" /> 查询
          </button>
          <button v-if="hasFilters" type="button" class="apple-btn-secondary min-h-11" @click="resetFilters">清除筛选</button>
        </div>
      </div>
    </form>

    <section aria-label="查询结果" :aria-busy="requestState === 'loading'" class="apple-card overflow-hidden">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[#dce7df] px-4 py-3.5 sm:px-5">
        <h2 class="work-panel-title">{{ directory.title }}列表</h2>
        <span role="status" class="text-sm text-[#4c6659]">
          {{ requestState === 'loading' ? '正在查询…' : requestState === 'error' ? '加载失败' : `共 ${result?.total ?? 0} 个项目` }}
        </span>
      </div>

      <div v-if="requestState === 'loading'" class="p-6 text-sm text-[#4c6659]">正在获取项目列表。</div>
      <div v-else-if="requestState === 'error'" class="p-6">
        <p class="mb-3 text-sm text-[#4c6659]">暂时无法加载项目列表。</p>
        <button type="button" class="apple-btn-secondary" @click="refreshCount += 1">重新加载</button>
      </div>
      <div v-else-if="!result?.projects.length" class="p-6">
        <p class="text-sm text-[#4c6659]">{{ hasFilters ? '没有符合筛选条件的项目。' : `暂无${directory.title}。` }}</p>
        <button v-if="hasFilters" type="button" class="apple-btn-secondary mt-3" @click="resetFilters">清除筛选</button>
      </div>
      <ul v-else class="divide-y divide-[#e3ebe5]">
        <li v-for="project in result.projects" :key="project.id" class="grid items-center gap-3 px-4 py-4 sm:px-5 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]">
          <div class="min-w-0">
            <div class="mb-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#4c6659]">
              <span class="tabular-nums break-all">{{ project.code }}</span>
              <span class="apple-badge" :class="projectStatuses[project.status]?.badge">{{ projectStatuses[project.status]?.label ?? '状态待确认' }}</span>
            </div>
            <h3 class="break-words text-base font-semibold [overflow-wrap:anywhere]">
              <RouterLink :to="projectLocation(project.id)" class="hover:text-[#08644d] hover:underline">{{ project.title }}</RouterLink>
            </h3>
            <p class="mt-1 flex flex-wrap gap-x-2.5 gap-y-1 text-sm text-[#4c6659]">
              <span>{{ [project.region_name, project.village_name].filter(Boolean).join(' · ') }}</span>
              <span>{{ project.category }}</span>
              <span>{{ tradeModeLabel(project.trade_mode) }}</span>
            </p>
          </div>
          <dl class="flex flex-wrap items-baseline gap-x-4 gap-y-1 md:block">
            <div>
              <dt class="text-xs text-[#4c6659]">{{ project.status === 'deal_closed' ? '成交价' : project.status === 'bidding' ? '当前报价' : '挂牌起始价' }}</dt>
              <dd class="text-lg font-semibold tabular-nums text-[#08644d] [overflow-wrap:anywhere]">
                ¥{{ formatProjectNumber(['deal_closed', 'bidding'].includes(project.status) ? project.current_price : project.start_price) }}
              </dd>
            </div>
            <div v-if="project.status === 'bidding'" class="text-xs text-[#4c6659]">
              <dt class="inline">竞价截止（北京时间）</dt> <dd class="inline tabular-nums">{{ formatProjectTime(project.auction_end_time) }}</dd>
            </div>
          </dl>
          <RouterLink :to="projectLocation(project.id)" :aria-label="`查看${project.title}详情`" class="apple-btn-secondary min-h-10 justify-self-start md:justify-self-end">
            查看详情 <ArrowUpRight class="h-4 w-4" aria-hidden="true" />
          </RouterLink>
        </li>
      </ul>

      <nav v-if="requestState === 'ready' && pageCount > 1 && result" aria-label="项目列表分页" class="flex flex-wrap items-center justify-between gap-2 border-t border-[#dce7df] px-4 py-3.5 text-sm sm:px-5">
        <span class="tabular-nums text-[#4c6659]">第 {{ result.page }} / {{ pageCount }} 页</span>
        <div class="flex flex-wrap gap-2">
          <RouterLink v-if="result.page > 1" :to="{ path: directoryPath, query: searchQuery(result.page - 1) }" class="apple-btn-secondary min-h-10">
            <ChevronLeft class="h-4 w-4" aria-hidden="true" /> 上一页
          </RouterLink>
          <RouterLink v-if="result.page < pageCount" :to="{ path: directoryPath, query: searchQuery(result.page + 1) }" class="apple-btn-secondary min-h-10">
            下一页 <ChevronRight class="h-4 w-4" aria-hidden="true" />
          </RouterLink>
        </div>
      </nav>
    </section>
  </div>
</template>

<style scoped>
.directory-link {
  display: flex;
  min-height: 2.875rem;
  align-items: center;
  justify-content: center;
  border-bottom: 2px solid transparent;
  padding: .5rem 1rem;
  color: #38574a;
  font-size: .875rem;
  font-weight: 600;
}

.directory-link:hover,
.directory-link[aria-current="page"] {
  background: #e6f1e8;
  color: #08644d;
}

.directory-link[aria-current="page"] {
  border-bottom-color: #08644d;
}
</style>
