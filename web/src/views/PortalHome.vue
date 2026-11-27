<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  Search,
  Box,
  ArrowUpRight,
  ChevronRight,
  SlidersHorizontal,
  Eye,
  X,
  Landmark,
  Compass,
  ShieldCheck,
  FileCheck2,
  RotateCcw,
} from 'lucide-vue-next';
import { apiGet, apiPost } from '../api/client';
import { sessionState, showToast, refreshWorkbenchSummary } from '../stores/session';
import GisMapPanel from '../components/GisMapPanel.vue';
import Parcel3DModal from '../components/Parcel3DModal.vue';
import AnimatedNumber from '../components/AnimatedNumber.vue';
import ListingQuickLook from '../components/ListingQuickLook.vue';

const router = useRouter();
const listings = ref<any[]>([]);
const articles = ref<any[]>([]);
const serviceCenters = ref<any[]>([]);
const analytics = ref<any>({ categoryRanking: [], regionStats: [], totalVolume: 0, totalAreaMu: 0, certificateCount: 0, relocationCount: 0 });
const active3dParcel = ref<any | null>(null);
const activeArticle = ref<any | null>(null);
const quickLookListing = ref<any | null>(null);
const focusCoords = ref<[number, number] | null>(null);
const selectedCardId = ref<string>('');
const overviewStatus = ref<'loading' | 'ready' | 'error'>('loading');
const visibleListings = computed(() => overviewStatus.value === 'error' ? [] : listings.value);
let overviewRequest = 0;

const categories = [
  { value: '', label: '全部品种' },
  { value: '农村土地经营权', label: '土地经营权' },
  { value: '林权', label: '集体林权' },
  { value: '宅基地使用权', label: '宅基地' },
  { value: '水面养殖权', label: '养殖水面' },
  { value: '集体经营性资产', label: '集体经营资产' },
];

const filters = reactive({
  keyword: '',
  category: '',
  region: '',
  tradeMode: '',
  status: '',
  minArea: '',
  maxArea: '',
  maxPrice: '',
});
const showAdvanced = ref(false);
const policyKeyword = ref('');

async function fetchOverview() {
  const request = ++overviewRequest;
  overviewStatus.value = 'loading';
  const q = new URLSearchParams();
  if (filters.keyword.trim()) q.set('keyword', filters.keyword.trim());
  if (filters.category) q.set('category', filters.category);
  if (filters.region) q.set('region', filters.region);
  if (filters.tradeMode) q.set('tradeMode', filters.tradeMode);
  if (filters.status) q.set('status', filters.status);
  if (filters.minArea) q.set('minArea', String(filters.minArea));
  if (filters.maxArea) q.set('maxArea', String(filters.maxArea));
  if (filters.maxPrice) q.set('maxPrice', String(filters.maxPrice));
  try {
    const data = await apiGet(`/api/portal/overview?${q.toString()}`);
    if (request !== overviewRequest) return;
    listings.value = data.listings || [];
    articles.value = data.articles || [];
    serviceCenters.value = data.serviceCenters || [];
    analytics.value = data.analytics || analytics.value;
    overviewStatus.value = 'ready';
  } catch {
    if (request === overviewRequest) overviewStatus.value = 'error';
  }
}

function resetFilters() {
  filters.keyword = '';
  filters.category = '';
  filters.region = '';
  filters.tradeMode = '';
  filters.status = '';
  filters.minArea = '';
  filters.maxArea = '';
  filters.maxPrice = '';
  fetchOverview();
}

function selectCategory(val: string) {
  filters.category = val;
  fetchOverview();
}

function locateOnMap(item: any) {
  selectedCardId.value = item.id;
  if (item.center_lng && item.center_lat) {
    focusCoords.value = [Number(item.center_lng), Number(item.center_lat)];
  }
}

async function handleQuickEnroll(item: any) {
  if (item.status === 'bidding') {
    router.push(`/bidding/${item.id}`);
    return;
  }
  const res = await apiPost(`/api/listings/${item.id}/enroll`, {
    userId: sessionState.currentUser.id,
    userName: sessionState.currentUser.name,
  });
  await refreshWorkbenchSummary();
  showToast(res.existed ? '已登记报名，正在进入标的详情' : `报名已受理，应缴保证金 ¥${Number(res.depositAmount).toLocaleString()}`);
  router.push(`/bidding/${item.id}`);
}

const modeLabels: Record<string, string> = {
  auction: '电子竞价',
  agreement: '协议流转',
  pre_listing: '预挂牌',
};
const statusLabels: Record<string, { text: string; dot: string; cls: string }> = {
  bidding: { text: '竞价中', dot: 'bg-[#FF3B30] live-dot-red', cls: 'bg-[#FF3B30]/10 text-[#D92D20]' },
  enrolling: { text: '报名中', dot: 'bg-[#0071E3]', cls: 'bg-[#0071E3]/10 text-[#0071E3]' },
  pre_public: { text: '预公示', dot: 'bg-[#FF9F0A]', cls: 'bg-[#FF9F0A]/15 text-[#B45309]' },
  deal_closed: { text: '已成交', dot: 'bg-[#30D158]', cls: 'bg-[#30D158]/15 text-[#1D8348]' },
};

onMounted(() => fetchOverview());
</script>

<template>
  <div class="space-y-5 sm:space-y-7">
    <!-- Architectural Editorial Hero Stage -->
    <section class="apple-hero-surface relative overflow-hidden p-5 sm:p-6 md:p-8">
      <!-- Subtle Topographic Contour Linework Watermark -->
      <svg
        class="pointer-events-none absolute -right-12 -top-10 w-[340px] sm:w-[520px] h-[220px] sm:h-[320px] text-[#1D1D1F]/[0.035]"
        viewBox="0 0 520 320"
        fill="none"
      >
        <path d="M60 280C120 180 220 150 320 90C390 48 450 25 510 20" stroke="currentColor" stroke-width="1.5" />
        <path d="M100 300C165 205 255 175 350 118C415 78 468 55 520 48" stroke="currentColor" stroke-width="1.5" />
        <path d="M145 315C208 228 292 200 382 146C438 112 485 90 525 82" stroke="currentColor" stroke-width="1.5" />
        <circle cx="350" cy="118" r="4" fill="#0071E3" fill-opacity="0.28" />
        <circle cx="235" cy="175" r="3.5" fill="#30D158" fill-opacity="0.28" />
      </svg>

      <div class="relative flex flex-col lg:flex-row lg:items-end justify-between gap-4 sm:gap-6">
        <div class="space-y-2.5 sm:space-y-3 max-w-2xl">
          <div class="inline-flex items-center gap-2 px-2.5 sm:px-3 py-1 rounded-full bg-[#0071E3]/[0.07] border border-[#0071E3]/15 text-[11px] sm:text-[11.5px] font-medium text-[#0071E3]">
            <span class="w-1.5 h-1.5 rounded-full bg-[#0071E3] shrink-0"></span>
            <span>阳光产权 · 空间确权 · 三级联网鉴证</span>
          </div>
          <h1 class="text-[22px] sm:text-[28px] md:text-[34px] font-semibold tracking-[-0.028em] text-[#1D1D1F] leading-[1.2] sm:leading-[1.15]">
            全域农村产权与安置回建房空间交易大厅
          </h1>
          <p class="text-[13px] sm:text-[13.5px] text-[#6E6E73] leading-relaxed">
            集成 CGCS2000 宗地拓扑核验、全流程限时顺延电子竞价、安置回建房村区市三级联审与标准合同电子签章，实现涉农要素阳光高效流转。
          </p>
        </div>

        <div class="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-2.5 sm:gap-3 shrink-0">
          <!-- Personal Pending Capsule -->
          <RouterLink
            to="/property"
            class="flex items-center justify-between sm:justify-start gap-3 px-3.5 sm:px-4 py-2.5 rounded-2xl bg-[#F5F5F7]/90 hover:bg-[#E8E8ED]/80 border border-black/[0.04] text-xs cursor-pointer transition"
          >
            <div class="flex items-center gap-3">
              <span>
                待缴保证金 <strong class="text-[#1D1D1F] tabular-nums ml-0.5">{{ sessionState.todos.unpaidDeposits }}</strong>
              </span>
              <span class="text-black/15">|</span>
              <span>
                待办合同 <strong class="text-[#1D1D1F] tabular-nums ml-0.5">{{ sessionState.todos.pendingContracts }}</strong>
              </span>
            </div>
            <span class="text-[#0071E3] font-medium inline-flex items-center gap-0.5">
              <span>工作台</span>
              <ChevronRight class="w-3.5 h-3.5" />
            </span>
          </RouterLink>

          <!-- Quick Action Pills -->
          <div class="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
            <button @click="router.push('/bidding/L-2026-102')" class="col-span-2 sm:col-span-1 apple-btn-primary text-xs py-2.5 sm:py-2 px-4">
              <span>进入实时竞价厅</span>
              <ArrowUpRight class="w-3.5 h-3.5" />
            </button>
            <button @click="router.push('/relocation')" class="apple-btn-secondary text-xs py-2 px-3 bg-white">
              <span>回建房联审申报</span>
            </button>
            <button @click="router.push('/ai-butler')" class="apple-btn-secondary text-xs py-2 px-3 bg-white">
              <span>材料预审与合同</span>
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- Cupertino Precision Bento Metrics -->
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      <div class="apple-card p-4 sm:p-5 flex flex-col justify-between">
        <div class="flex justify-between items-center gap-1">
          <span class="text-[11.5px] sm:text-[12px] text-[#6E6E73] font-medium truncate">挂牌与成交总额</span>
          <div class="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-[#0071E3]/[0.08] text-[#0071E3] flex items-center justify-center shrink-0">
            <Landmark class="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </div>
        </div>
        <div class="text-[21px] sm:text-[28px] md:text-[30px] font-semibold tracking-[-0.025em] text-[#1D1D1F] tabular-nums mt-2">
          <AnimatedNumber :value="analytics.totalVolume / 10000" :decimals="1" prefix="¥" /><span class="text-xs sm:text-sm font-normal text-[#6E6E73] ml-0.5 sm:ml-1">万</span>
        </div>
        <div class="text-[11px] sm:text-[11.5px] text-[#86868B] mt-1.5 pt-2 border-t border-black/[0.04] truncate">
          覆盖 {{ analytics.regionStats?.length || 0 }} 个涉农区县网格
        </div>
      </div>

      <div class="apple-card p-4 sm:p-5 flex flex-col justify-between">
        <div class="flex justify-between items-center gap-1">
          <span class="text-[11.5px] sm:text-[12px] text-[#6E6E73] font-medium truncate">确权流转规模</span>
          <div class="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-[#30D158]/[0.12] text-[#1D8348] flex items-center justify-center shrink-0">
            <Compass class="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </div>
        </div>
        <div class="text-[21px] sm:text-[28px] md:text-[30px] font-semibold tracking-[-0.025em] text-[#1D1D1F] tabular-nums mt-2">
          <AnimatedNumber :value="analytics.totalAreaMu" :decimals="1" /><span class="text-xs sm:text-sm font-normal text-[#6E6E73] ml-0.5 sm:ml-1">亩</span>
        </div>
        <div class="text-[11px] sm:text-[11.5px] text-[#1D8348] font-medium mt-1.5 pt-2 border-t border-black/[0.04] truncate">
          CGCS2000 零重叠核验
        </div>
      </div>

      <RouterLink to="/property" class="apple-card apple-card-hover p-4 sm:p-5 flex flex-col justify-between">
        <div class="flex justify-between items-center gap-1">
          <span class="text-[11.5px] sm:text-[12px] text-[#6E6E73] font-medium truncate">电子交易鉴证书</span>
          <div class="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-[#1D1D1F]/[0.06] text-[#1D1D1F] flex items-center justify-center shrink-0">
            <ShieldCheck class="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </div>
        </div>
        <div class="text-[21px] sm:text-[28px] md:text-[30px] font-semibold tracking-[-0.025em] text-[#1D1D1F] tabular-nums mt-2">
          <AnimatedNumber :value="analytics.certificateCount" :decimals="0" /><span class="text-xs sm:text-sm font-normal text-[#6E6E73] ml-0.5 sm:ml-1">份</span>
        </div>
        <div class="text-[11px] sm:text-[11.5px] text-[#86868B] mt-1.5 pt-2 border-t border-black/[0.04] flex justify-between items-center gap-1">
          <span class="truncate">扫码验真与他项登记</span>
          <ArrowUpRight class="w-3.5 h-3.5 shrink-0" />
        </div>
      </RouterLink>

      <RouterLink to="/relocation" class="apple-card apple-card-hover p-4 sm:p-5 flex flex-col justify-between">
        <div class="flex justify-between items-center gap-1">
          <span class="text-[11.5px] sm:text-[12px] text-[#6E6E73] font-medium truncate">回建房三级联审</span>
          <div class="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-[#FF9F0A]/[0.12] text-[#B45309] flex items-center justify-center shrink-0">
            <FileCheck2 class="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </div>
        </div>
        <div class="text-[21px] sm:text-[28px] md:text-[30px] font-semibold tracking-[-0.025em] text-[#1D1D1F] tabular-nums mt-2">
          <AnimatedNumber :value="analytics.relocationCount" :decimals="0" /><span class="text-xs sm:text-sm font-normal text-[#6E6E73] ml-0.5 sm:ml-1">件</span>
        </div>
        <div class="text-[11px] sm:text-[11.5px] text-[#0071E3] font-medium mt-1.5 pt-2 border-t border-black/[0.04] flex justify-between items-center gap-1">
          <span class="truncate">村 · 区 · 市终审闭环</span>
          <ArrowUpRight class="w-3.5 h-3.5 shrink-0" />
        </div>
      </RouterLink>
    </div>

    <form
      role="search"
      aria-labelledby="listing-search-title"
      class="apple-card p-4 sm:p-5 space-y-3.5"
      @submit.prevent="fetchOverview"
    >
      <div class="flex items-center justify-between gap-3">
        <h2 id="listing-search-title" class="text-base font-semibold">查找挂牌项目</h2>
        <a href="#listing-results" class="text-[13px] text-[#0065CA] font-medium hover:underline lg:hidden">查看结果 ↓</a>
      </div>

      <div class="flex flex-wrap gap-1.5" role="group" aria-label="产权品种">
        <button
          v-for="cat in categories"
          :key="cat.value"
          type="button"
          @click="selectCategory(cat.value)"
          :aria-pressed="filters.category === cat.value"
          class="min-h-9 rounded-full border border-transparent bg-[#F5F5F7] px-3 text-[13px] text-[#515157] hover:bg-[#E8E8ED] aria-pressed:bg-[#E8F1FC] aria-pressed:border-[#C4DDF8] aria-pressed:text-[#005BB6] aria-pressed:font-semibold"
        >
          {{ cat.label }}
        </button>
      </div>

      <div class="flex flex-col lg:flex-row lg:items-center gap-2.5">
        <div class="flex flex-1 items-stretch gap-2">
          <div class="relative flex-1 min-w-0">
            <Search aria-hidden="true" class="w-4 h-4 text-[#6E6E73] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              v-model="filters.keyword"
              type="search"
              aria-label="宗地、村镇或项目编号"
              placeholder="输入宗地、村镇或编号"
              class="apple-input h-11 pl-9"
            />
          </div>
          <button type="submit" class="apple-btn-primary min-h-11">搜索</button>
        </div>
        <div class="grid grid-cols-3 sm:flex items-center gap-2">
          <select v-model="filters.region" @change="fetchOverview" aria-label="所属区域" class="apple-input h-11 sm:w-auto px-2.5 sm:px-3.5 cursor-pointer">
            <option value="">全部区域</option>
            <option value="历城区">历城区</option>
            <option value="章丘区">章丘区</option>
            <option value="长清区">长清区</option>
            <option value="济阳区">济阳区</option>
            <option value="莱芜区">莱芜区</option>
          </select>
          <select v-model="filters.tradeMode" @change="fetchOverview" aria-label="交易方式" class="apple-input h-11 sm:w-auto px-2.5 sm:px-3.5 cursor-pointer">
            <option value="">交易方式</option>
            <option value="auction">电子竞价</option>
            <option value="agreement">协议流转</option>
            <option value="pre_listing">预挂牌</option>
          </select>
          <button
            type="button"
            :aria-expanded="showAdvanced"
            aria-controls="listing-advanced-filters"
            @click="showAdvanced = !showAdvanced"
            class="apple-btn-secondary min-h-11 px-2.5 sm:px-3 text-xs"
          >
            <SlidersHorizontal aria-hidden="true" class="w-3.5 h-3.5" />
            <span>筛选</span>
          </button>
        </div>
      </div>

      <div v-show="showAdvanced" id="listing-advanced-filters" class="w-full pt-3 border-t border-black/[0.06] grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <select v-model="filters.status" @change="fetchOverview" aria-label="项目状态" class="apple-input min-h-11 col-span-2 sm:col-span-1">
          <option value="">全部项目状态</option>
          <option value="bidding">竞价进行中</option>
          <option value="enrolling">报名征集中</option>
          <option value="pre_public">预挂牌公示</option>
          <option value="deal_closed">已成交鉴证</option>
        </select>
        <input v-model="filters.minArea" @change="fetchOverview" type="number" step="any" aria-label="最小面积（亩）" placeholder="最小面积（亩）" class="apple-input min-h-11 tabular-nums" />
        <input v-model="filters.maxArea" @change="fetchOverview" type="number" step="any" aria-label="最大面积（亩）" placeholder="最大面积（亩）" class="apple-input min-h-11 tabular-nums" />
        <input v-model="filters.maxPrice" @change="fetchOverview" type="number" step="any" aria-label="最高总价（元）" placeholder="最高总价（元）" class="apple-input min-h-11 tabular-nums col-span-2 sm:col-span-1" />
      </div>
    </form>

    <!-- Interactive Split View: Sticky GIS Map + Scrollable Property Rail -->
    <div class="grid lg:grid-cols-12 gap-5 sm:gap-6 items-start">
      <div class="lg:col-span-7 lg:sticky lg:top-20 space-y-2">
        <GisMapPanel
          :listings="visibleListings"
          :service-centers="serviceCenters"
          :highlight-unpaid-alert="true"
          :focus-coords="focusCoords"
          height-class="h-[300px] sm:h-[400px] lg:h-[520px]"
          @quick-enroll="handleQuickEnroll"
          @open3d="(item) => (active3dParcel = item)"
          @select-listing="(item) => (selectedCardId = item.id)"
        />
        <div class="text-[11px] sm:text-[11.5px] text-[#86868B] px-1 flex flex-wrap justify-between gap-1.5">
          <span>点选标的卡片可定位至宗地，点击地图多边形可调阅三维地形</span>
          <span>已标注 {{ serviceCenters.length }} 处线下服务网点</span>
        </div>
      </div>

      <section id="listing-results" tabindex="-1" aria-labelledby="listing-results-title" class="scroll-mt-20 lg:col-span-5 min-w-0 space-y-3 sm:space-y-3.5 lg:max-h-[552px] lg:overflow-y-auto lg:p-1">
        <div class="flex justify-between items-center gap-2 px-1">
          <h2 id="listing-results-title" class="text-base font-semibold">挂牌项目</h2>
          <span role="status" class="text-[13px] text-[#515157]">
            {{ overviewStatus === 'loading' ? '正在查询…' : overviewStatus === 'ready' ? `共 ${listings.length} 个项目` : '查询失败' }}
          </span>
        </div>
        <div v-if="overviewStatus === 'error'" class="apple-card p-8 text-center space-y-3">
          <p class="text-sm text-[#515157]">暂时无法获取挂牌项目，请重试。</p>
          <button type="button" @click="fetchOverview" class="apple-btn-secondary mx-auto">重新加载</button>
        </div>
        <div v-else-if="overviewStatus === 'ready' && listings.length === 0" class="apple-card p-8 sm:p-10 text-center space-y-3">
          <div class="text-sm font-medium text-[#1D1D1F]">未检索到符合筛选条件的挂牌标的</div>
          <div class="text-xs text-[#86868B]">可放宽区域、品种或面积区间后再试</div>
          <button @click="resetFilters" class="apple-btn-secondary text-xs mx-auto">
            <RotateCcw class="w-3.5 h-3.5" />
            <span>重置全部筛选</span>
          </button>
        </div>

        <div
          v-for="item in visibleListings"
          :key="item.id"
          @click="locateOnMap(item)"
          :class="selectedCardId === item.id ? 'ring-2 ring-[#0071E3] border-transparent' : ''"
          class="apple-card apple-card-hover p-4 sm:p-5 cursor-pointer"
        >
          <div class="flex justify-between items-center gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="text-[11px] font-mono text-[#86868B] shrink-0">{{ item.code }}</span>
              <span class="text-[11px] px-2 py-0.5 rounded-md bg-[#F5F5F7] text-[#6E6E73] font-medium truncate">{{ item.category }}</span>
            </div>
            <span :class="statusLabels[item.status]?.cls || 'bg-black/5 text-[#6E6E73]'" class="apple-badge shrink-0">
              <i class="w-1.5 h-1.5 rounded-full" :class="statusLabels[item.status]?.dot || 'bg-[#86868B]'"></i>
              {{ statusLabels[item.status]?.text || item.status }}
            </span>
          </div>

          <h3 class="font-semibold text-[15px] sm:text-[15.5px] text-[#1D1D1F] leading-snug mt-2">{{ item.title }}</h3>

          <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-[#6E6E73] mt-2 tabular-nums">
            <span>{{ item.region_name }} · {{ item.village_name }}</span>
            <span class="text-black/15">|</span>
            <span class="font-medium text-[#1D1D1F]">{{ item.area_mu }} 亩 · {{ item.lease_years }} 年</span>
            <span class="text-black/15">|</span>
            <span>{{ modeLabels[item.trade_mode] || item.trade_mode }}</span>
          </div>

          <div class="mt-3.5 pt-3 border-t border-black/[0.05] flex flex-wrap justify-between items-end gap-3">
            <div>
              <div class="text-[11px] text-[#86868B] tabular-nums">
                折合 ¥{{ (Number(item.current_price) / Math.max(0.1, Number(item.area_mu)) / Math.max(1, Number(item.lease_years))).toFixed(0) }}/亩/年
              </div>
              <div class="text-[20px] sm:text-[21px] font-semibold text-[#1D1D1F] tabular-nums tracking-tight mt-0.5">
                ¥{{ Number(item.current_price).toLocaleString() }}
              </div>
            </div>
            <div class="flex items-center gap-1.5 ml-auto" @click.stop>
              <button @click="quickLookListing = item" class="apple-btn-secondary px-2.5 sm:px-3 py-1.5 text-xs" title="侧栏快速预览">
                <Eye class="w-3.5 h-3.5 text-[#6E6E73]" />
                <span>速览</span>
              </button>
              <button @click="active3dParcel = item" class="apple-btn-secondary px-2.5 py-1.5 text-xs" title="三维宗地高程模型">
                <Box class="w-3.5 h-3.5 text-[#6E6E73]" />
              </button>
              <button @click="router.push(`/bidding/${item.id}`)" class="apple-btn-primary px-3 sm:px-3.5 py-1.5 text-xs">
                <span>{{ item.status === 'bidding' ? '参与竞价' : '查看详情' }}</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>

    <!-- Bottom Bento: Category Breakdown & Policy Library -->
    <div class="grid md:grid-cols-2 gap-5 sm:gap-6">
      <div class="apple-card p-5 sm:p-6 space-y-4">
        <div class="flex justify-between items-center">
          <div>
            <h3 class="font-semibold text-[15.5px] sm:text-[16px] text-[#1D1D1F]">各品种交易规模分布</h3>
            <p class="text-[11.5px] text-[#86868B] mt-0.5">按确权宗地挂牌与成交金额实时汇总</p>
          </div>
          <button @click="router.push('/bigscreen')" class="text-xs text-[#0071E3] font-medium hover:underline shrink-0">态势看板 →</button>
        </div>
        <div class="space-y-3.5 pt-1">
          <div v-for="row in analytics.categoryRanking" :key="row.category" class="space-y-1.5">
            <div class="flex justify-between items-baseline gap-2 text-[12.5px] sm:text-[13px]">
              <span class="font-medium text-[#1D1D1F] truncate">
                {{ row.category }}
                <span class="text-[#86868B] font-normal text-xs ml-1 tabular-nums">{{ row.dealCount }}宗 · {{ row.totalAreaMu }}亩</span>
              </span>
              <span class="font-semibold text-[#1D1D1F] tabular-nums shrink-0">¥{{ (row.totalAmount / 10000).toFixed(1) }} 万</span>
            </div>
            <div class="h-2 bg-[#F5F5F7] rounded-full overflow-hidden">
              <div
                class="h-full bg-gradient-to-r from-[#0071E3] to-[#32ADE6] rounded-full transition-all duration-500"
                :style="{ width: `${Math.min(100, (row.totalAmount / Math.max(1, analytics.totalVolume)) * 180)}%` }"
              ></div>
            </div>
          </div>
        </div>
      </div>

      <div class="apple-card p-5 sm:p-6 space-y-4">
        <div class="flex flex-wrap justify-between items-center gap-2.5">
          <div>
            <h3 class="font-semibold text-[15.5px] sm:text-[16px] text-[#1D1D1F]">政策法规与流程指引库</h3>
            <p class="text-[11.5px] text-[#86868B] mt-0.5">涉农产权流转、鉴证及回建房过户规范</p>
          </div>
          <div class="flex items-center gap-2 w-full sm:w-auto">
            <input v-model="policyKeyword" placeholder="搜索政策关键词..." class="apple-input py-1.5 sm:py-1 px-3 text-xs flex-1 sm:w-36" />
            <button @click="router.push('/ai-butler')" class="text-xs text-[#0071E3] font-medium hover:underline shrink-0">材料预审 →</button>
          </div>
        </div>
        <div class="divide-y divide-black/[0.05]">
          <div
            v-for="art in articles.filter((a) => !policyKeyword.trim() || a.title.includes(policyKeyword) || a.summary.includes(policyKeyword))"
            :key="art.id"
            @click="activeArticle = art"
            class="py-3 flex justify-between items-center gap-4 cursor-pointer group"
          >
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <span class="text-[11px] px-2 py-0.5 rounded-md bg-[#F5F5F7] text-[#6E6E73] font-medium shrink-0">{{ art.category }}</span>
                <span class="text-[13.5px] font-medium text-[#1D1D1F] truncate group-hover:text-[#0071E3] transition">{{ art.title }}</span>
              </div>
              <div class="text-[12px] text-[#86868B] mt-1 truncate">{{ art.summary }}</div>
            </div>
            <ChevronRight class="w-4 h-4 text-[#86868B] shrink-0 group-hover:translate-x-0.5 transition" />
          </div>
        </div>
      </div>
    </div>

    <Parcel3DModal :parcel="active3dParcel" @close="active3dParcel = null" />
    <ListingQuickLook
      :listing="quickLookListing"
      @close="quickLookListing = null"
      @open3d="(it) => { quickLookListing = null; active3dParcel = it; }"
      @enter-hall="(it) => { quickLookListing = null; router.push(`/bidding/${it.id}`); }"
    />

    <!-- Reader Modal -->
    <Transition name="fade">
      <div v-if="activeArticle" class="fixed inset-0 z-[1000] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" @click.self="activeArticle = null">
        <div class="bg-white rounded-[28px] max-w-xl w-full p-7 shadow-2xl space-y-4">
          <div class="flex justify-between items-center">
            <span class="text-xs text-[#0071E3] font-medium">{{ activeArticle.category }} · {{ activeArticle.published_at }}</span>
            <button @click="activeArticle = null" class="w-8 h-8 rounded-full bg-[#F5F5F7] flex items-center justify-center text-[#6E6E73]">
              <X class="w-4 h-4" />
            </button>
          </div>
          <h3 class="text-xl font-semibold text-[#1D1D1F] leading-snug">{{ activeArticle.title }}</h3>
          <p class="text-[14px] text-[#6E6E73] leading-relaxed bg-[#F5F5F7] p-5 rounded-2xl">{{ activeArticle.content }}</p>
        </div>
      </div>
    </Transition>
  </div>
</template>
