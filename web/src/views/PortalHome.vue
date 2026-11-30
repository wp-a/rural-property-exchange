<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  Search,
  Box,
  ArrowUpRight,
  ChevronRight,
  SlidersHorizontal,
  Eye,
  X,
  ArrowRight,
  ClipboardList,
  FolderOpen,
  Gavel,
  List,
  MapPin,
  Megaphone,
  FileCheck2,
  RotateCcw,
} from 'lucide-vue-next';
import { apiGet, apiPost } from '../api/client';
import { sessionState, showToast, refreshWorkbenchSummary } from '../stores/session';
import GisMapPanel from '../components/GisMapPanel.vue';
import Parcel3DModal from '../components/Parcel3DModal.vue';
import AnimatedNumber from '../components/AnimatedNumber.vue';
import ListingQuickLook from '../components/ListingQuickLook.vue';
import heroImage from '../assets/longji-terraces.webp';

const router = useRouter();
const listings = ref<any[]>([]);
const articles = ref<any[]>([]);
const serviceCenters = ref<any[]>([]);
const analytics = ref<any>({ categoryRanking: [], regionStats: [], totalVolume: 0, totalAreaMu: 0, certificateCount: 0, relocationCount: 0 });
const active3dParcel = ref<any | null>(null);
const activeArticle = ref<any | null>(null);
const articleDialog = ref<HTMLDialogElement | null>(null);
const quickLookListing = ref<any | null>(null);
const focusCoords = ref<[number, number] | null>(null);
const selectedCardId = ref<string>('');
const overviewStatus = ref<'loading' | 'ready' | 'error'>('loading');
const visibleListings = computed(() => overviewStatus.value === 'error' ? [] : listings.value);
const latestNotice = computed(() => articles.value.find((article) => article.type === 'notice'));
const pendingTasks = computed(() => sessionState.todos.unpaidDeposits + sessionState.todos.pendingContracts);
const isWide = ref(false);
const mobileView = ref<'list' | 'map'>('list');
const showList = computed(() => isWide.value || mobileView.value === 'list');
const showMap = computed(() => isWide.value || mobileView.value === 'map');
const mobileMapToggle = ref<HTMLButtonElement | null>(null);
let marketLayout: MediaQueryList | undefined;
let overviewRequest = 0;

const services = [
  { to: '/bidding/L-2026-102', icon: Gavel, title: '竞价大厅', detail: '查看实时出价' },
  { to: '/relocation', icon: FileCheck2, title: '回建房联审', detail: '提交鉴证申请' },
  { to: '/property', icon: FolderOpen, title: '产权工作台', detail: '查看档案与待办' },
  { to: '/ai-butler', icon: ClipboardList, title: '材料与合同', detail: '查看要件和合同示范' },
];
const tradeSteps = ['项目挂牌', '报名登记', '组织交易', '成交签约', '出具鉴证'];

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
    if (!listings.value.some((item) => item.id === selectedCardId.value)) selectedCardId.value = '';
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

async function locateOnMap(item: any) {
  selectedCardId.value = item.id;
  if (!isWide.value) {
    mobileView.value = 'map';
    await nextTick();
    mobileMapToggle.value?.focus();
  }
  focusCoords.value = [Number(item.center_lng), Number(item.center_lat)];
}

function updateMarketLayout() {
  isWide.value = marketLayout?.matches ?? false;
}

async function openArticle(article: any) {
  activeArticle.value = article;
  await nextTick();
  articleDialog.value?.showModal();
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

onMounted(() => {
  marketLayout = window.matchMedia('(min-width: 1024px)');
  updateMarketLayout();
  marketLayout.addEventListener('change', updateMarketLayout);
  fetchOverview();
});

onBeforeUnmount(() => marketLayout?.removeEventListener('change', updateMarketLayout));
</script>

<template>
  <div class="portal-home space-y-5 lg:space-y-7">
    <section class="portal-hero relative isolate overflow-hidden rounded-xl bg-[#123e32] text-[#fffdf6]">
      <!-- Longji rice terraces, Kaur Virunurm (CC0): https://commons.wikimedia.org/wiki/File:Longji_rice_terraces_-_2023_10_11_Kaur_Virunurm.jpg -->
      <img :src="heroImage" alt="" fetchpriority="high" width="1280" height="640" class="portal-hero-image absolute inset-0 -z-20 h-full w-full object-cover" />
      <div class="portal-hero-shade absolute inset-0 -z-10"></div>
      <div class="relative max-w-[660px] px-5 py-8 sm:px-10 sm:py-12 lg:px-12">
        <p class="mb-3 flex items-center gap-2 text-sm font-medium text-[#d6eadc]">
          <span class="h-px w-6 bg-[#e4c681]" aria-hidden="true"></span>
          农村产权流转服务
        </p>
        <h1 class="portal-hero-title text-[28px] font-bold leading-tight sm:text-[40px] lg:text-[48px]">
          农村产权与回建房<br />交易鉴证平台
        </h1>
        <p class="mt-3 text-[14px] leading-relaxed text-[#e6efe8] sm:text-base">
          查找挂牌项目、参加线上竞价，办理回建房鉴证。
        </p>
        <a href="#trade-market" class="mt-5 inline-flex min-h-11 items-center gap-2 rounded-md bg-[#f4dfaa] px-4 text-sm font-semibold text-[#17352a] hover:bg-[#fff0c7] sm:mt-6">
          浏览交易项目 <ArrowRight class="h-4 w-4" aria-hidden="true" />
        </a>
      </div>
      <span class="absolute bottom-3 right-4 text-[11px] text-white drop-shadow-md sm:bottom-4 sm:right-5">广西龙脊梯田 · 风光示意</span>
    </section>

    <div v-if="latestNotice" class="flex items-start gap-3 rounded-lg border border-[#d9e7de] bg-[#edf5ef] px-4 py-3 sm:items-center sm:px-5">
      <Megaphone class="mt-0.5 h-4 w-4 shrink-0 text-[#0a664d] sm:mt-0" aria-hidden="true" />
      <span class="shrink-0 text-sm font-semibold text-[#0a664d]">交易公告</span>
      <button type="button" @click="openArticle(latestNotice)" class="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-sm text-left text-sm text-[#24483a] hover:text-[#08644d] hover:underline">
        <span class="min-w-0 sm:truncate">{{ latestNotice.title }}</span>
        <ChevronRight class="h-4 w-4 shrink-0" aria-hidden="true" />
      </button>
    </div>

    <section aria-labelledby="portal-services-title" class="portal-panel">
      <div class="border-b border-[#e4eae2] px-4 py-3 sm:px-5">
        <h2 id="portal-services-title" class="portal-heading">快捷服务</h2>
      </div>
      <div class="grid grid-cols-2 gap-px overflow-hidden rounded-b-xl bg-[#e4eae2] md:grid-cols-4">
        <RouterLink v-for="service in services" :key="service.to" :to="service.to" class="group flex min-h-[84px] items-center gap-2.5 bg-white px-3 py-3 hover:bg-[#f1f7f2] focus-visible:z-10 sm:gap-3 sm:px-5">
          <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#e9f3ec] text-[#08644d] sm:h-10 sm:w-10">
            <component :is="service.icon" class="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
          </span>
          <span class="min-w-0">
            <span class="block text-[13px] font-semibold leading-snug sm:text-base">{{ service.title }}</span>
            <span class="mt-0.5 block text-xs leading-snug text-[#596c62]">
              {{ service.to === '/property' && pendingTasks ? `${pendingTasks} 项待办` : service.detail }}
            </span>
          </span>
          <ChevronRight class="ml-auto hidden h-4 w-4 shrink-0 text-[#618172] group-hover:text-[#08644d] lg:block" aria-hidden="true" />
        </RouterLink>
      </div>
    </section>

    <section id="trade-market" tabindex="-1" aria-labelledby="trade-market-title" class="space-y-4 scroll-mt-20 xl:scroll-mt-32">
      <header class="flex flex-wrap items-center justify-between gap-2">
        <h2 id="trade-market-title" class="portal-heading text-xl sm:text-2xl">交易项目</h2>
        <div v-if="!isWide" class="flex items-center gap-1 rounded-lg border border-[#dce6de] bg-white p-1" role="group" aria-label="交易项目视图">
          <button type="button" :aria-pressed="mobileView === 'list'" @click="mobileView = 'list'" class="portal-view-button">
            <List class="h-4 w-4" aria-hidden="true" /> 项目列表
          </button>
          <button ref="mobileMapToggle" type="button" :aria-pressed="mobileView === 'map'" @click="mobileView = 'map'" class="portal-view-button">
            <MapPin class="h-4 w-4" aria-hidden="true" /> 查看地图
          </button>
        </div>
      </header>
      <form role="search" aria-label="筛选交易项目" class="portal-panel space-y-3 p-3 sm:p-4" @submit.prevent="fetchOverview">
        <div class="flex flex-wrap gap-1.5" role="group" aria-label="产权品种">
          <button
            v-for="cat in categories"
            :key="cat.value"
            type="button"
            @click="selectCategory(cat.value)"
            :aria-pressed="filters.category === cat.value"
            class="portal-view-button"
          >
            {{ cat.label }}
          </button>
        </div>

        <div class="flex flex-col sm:flex-row items-stretch gap-2">
          <div class="flex min-w-0 flex-1 gap-2">
            <div class="relative min-w-0 flex-1">
              <Search class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#567065]" aria-hidden="true" />
              <input
                v-model="filters.keyword"
                type="search"
                aria-label="宗地、村镇或项目编号"
                placeholder="搜索宗地、村镇或编号"
                class="portal-input w-full pl-9"
              />
            </div>
            <button type="submit" class="portal-action">搜索</button>
          </div>
          <div class="grid grid-cols-3 sm:flex items-center gap-2">
            <select v-model="filters.region" @change="fetchOverview" aria-label="所属区域" class="portal-input cursor-pointer">
              <option value="">全部区域</option>
              <option value="历城区">历城区</option>
              <option value="章丘区">章丘区</option>
              <option value="长清区">长清区</option>
              <option value="济阳区">济阳区</option>
              <option value="莱芜区">莱芜区</option>
            </select>
            <select v-model="filters.tradeMode" @change="fetchOverview" aria-label="交易方式" class="portal-input cursor-pointer">
              <option value="">交易方式</option>
              <option value="auction">电子竞价</option>
              <option value="agreement">协议流转</option>
              <option value="pre_listing">预挂牌</option>
            </select>
            <button type="button" :aria-expanded="showAdvanced" aria-controls="trade-advanced" @click="showAdvanced = !showAdvanced" class="portal-secondary justify-center">
              <SlidersHorizontal class="w-3.5 h-3.5" aria-hidden="true" />
              <span>筛选</span>
            </button>
          </div>
        </div>

        <div v-show="showAdvanced" id="trade-advanced" class="grid grid-cols-2 gap-2 border-t border-[#e4eae2] pt-3 sm:grid-cols-4">
          <select v-model="filters.status" @change="fetchOverview" aria-label="项目状态" class="portal-input col-span-2 sm:col-span-1">
            <option value="">全部项目状态</option>
            <option value="bidding">竞价进行中</option>
            <option value="enrolling">报名征集中</option>
            <option value="pre_public">预挂牌公示</option>
            <option value="deal_closed">已成交鉴证</option>
          </select>
          <input v-model="filters.minArea" @change="fetchOverview" type="number" step="any" aria-label="最小面积（亩）" placeholder="最小面积（亩）" class="portal-input tabular-nums" />
          <input v-model="filters.maxArea" @change="fetchOverview" type="number" step="any" aria-label="最大面积（亩）" placeholder="最大面积（亩）" class="portal-input tabular-nums" />
          <input v-model="filters.maxPrice" @change="fetchOverview" type="number" step="any" aria-label="最高总价（元）" placeholder="最高总价（元）" class="portal-input tabular-nums col-span-2 sm:col-span-1" />
        </div>
      </form>
      <p role="status" class="px-1 text-sm text-[#52665c]">
        {{ overviewStatus === 'loading' ? '正在查询…' : overviewStatus === 'error' ? '暂时无法获取交易项目' : `共 ${listings.length} 个项目` }}
      </p>
      <div v-if="overviewStatus === 'error'" class="portal-panel p-7 text-center">
        <button type="button" @click="fetchOverview" class="portal-secondary">重新加载</button>
      </div>

      <div class="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section v-if="showMap" aria-label="宗地地图" class="min-w-0 space-y-2 lg:col-start-2 lg:row-start-1 lg:sticky lg:top-20 xl:top-32">
          <GisMapPanel
            :listings="visibleListings"
            :service-centers="serviceCenters"
            :highlight-unpaid-alert="true"
            :focus-coords="focusCoords"
            height-class="h-[355px] sm:h-[420px] lg:h-[490px]"
            @quick-enroll="handleQuickEnroll"
            @open3d="(item) => (active3dParcel = item)"
            @select-listing="(item) => (selectedCardId = item.id)"
          />
          <div class="flex flex-wrap justify-between gap-1.5 px-1 text-xs text-[#52665c]">
            <span>选择地图上的宗地可查看详情</span>
            <span>{{ serviceCenters.length }} 处线下服务网点</span>
          </div>
        </section>

        <div v-if="showList" class="min-w-0 space-y-2.5 lg:col-start-1 lg:row-start-1">
          <div v-if="overviewStatus === 'ready' && listings.length === 0" class="portal-panel space-y-3 p-7 text-center">
            <div class="text-sm font-medium text-[#1D1D1F]">未检索到符合筛选条件的挂牌标的</div>
            <div class="text-xs text-[#86868B]">可放宽区域、品种或面积区间后再试</div>
            <button type="button" @click="resetFilters" class="portal-secondary">
              <RotateCcw class="w-3.5 h-3.5" />
              <span>重置全部筛选</span>
            </button>
          </div>

          <article
            v-for="item in visibleListings"
            :key="item.id"
            :class="selectedCardId === item.id ? 'ring-2 ring-inset ring-[#0a7858]' : ''"
            class="portal-panel p-3.5 sm:p-4"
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

            <h3 class="mt-2 text-[15px] font-semibold leading-snug sm:text-base">
              <RouterLink :to="`/bidding/${item.id}`" class="hover:text-[#08644d] hover:underline">{{ item.title }}</RouterLink>
            </h3>

            <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-[#6E6E73] mt-2 tabular-nums">
              <span>{{ item.region_name }} · {{ item.village_name }}</span>
              <span class="text-black/15">|</span>
              <span class="font-medium text-[#1D1D1F]">{{ item.area_mu }} 亩 · {{ item.lease_years }} 年</span>
              <span class="text-black/15">|</span>
              <span>{{ modeLabels[item.trade_mode] || item.trade_mode }}</span>
            </div>

            <div class="mt-3 flex flex-wrap items-end justify-between gap-2 border-t border-[#e4eae2] pt-2.5">
              <div>
                <div class="text-[11px] text-[#86868B] tabular-nums">
                  折合 ¥{{ (Number(item.current_price) / Math.max(0.1, Number(item.area_mu)) / Math.max(1, Number(item.lease_years))).toFixed(0) }}/亩/年
                </div>
                <div class="mt-0.5 text-xl font-semibold tabular-nums tracking-tight text-[#08644d]">
                  ¥{{ Number(item.current_price).toLocaleString() }}
                </div>
              </div>
              <div class="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1.5">
                <button v-if="item.center_lng != null && item.center_lat != null" type="button" @click="locateOnMap(item)" class="portal-secondary portal-icon-action" aria-label="地图定位" title="地图定位">
                  <MapPin class="w-4 h-4" aria-hidden="true" />
                </button>
                <button type="button" @click="quickLookListing = item" class="portal-secondary portal-icon-action" aria-label="项目速览" title="项目速览">
                  <Eye class="w-4 h-4" aria-hidden="true" />
                </button>
                <button type="button" @click="active3dParcel = item" class="portal-secondary portal-icon-action" aria-label="三维宗地高程模型" title="三维宗地高程模型">
                  <Box class="w-4 h-4" aria-hidden="true" />
                </button>
                <RouterLink :to="`/bidding/${item.id}`" class="portal-action portal-item-action">
                  <span>{{ item.status === 'bidding' ? '参与竞价' : '查看详情' }}</span>
                </RouterLink>
              </div>
            </div>
          </article>
        </div>
      </div>
    </section>

    <section aria-labelledby="trade-guide-title" class="portal-panel space-y-4 px-4 py-5 sm:px-5">
      <h2 id="trade-guide-title" class="portal-heading">交易流程</h2>
      <ol class="grid grid-cols-1 gap-2 sm:grid-cols-5">
        <li v-for="(step, index) in tradeSteps" :key="step" class="flex items-center gap-2.5 py-1 text-sm font-medium text-[#234237]">
          <span class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#e8f4ed] text-xs tabular-nums text-[#08644d]">{{ index + 1 }}</span>
          {{ step }}
          <ChevronRight v-if="index < tradeSteps.length - 1" class="ml-auto mr-1 hidden h-4 w-4 shrink-0 text-[#789083] sm:block" aria-hidden="true" />
        </li>
      </ol>
    </section>

    <section aria-labelledby="trade-figures-title" class="portal-panel px-4 py-5 sm:px-5">
      <h2 id="trade-figures-title" class="portal-heading mb-4">交易概况</h2>
      <dl class="grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-4">
        <div>
          <dt class="text-xs text-[#52665c]">挂牌与成交总额</dt>
          <dd class="portal-figure"><AnimatedNumber :value="analytics.totalVolume / 10000" :decimals="1" prefix="¥" /><span>万元</span></dd>
        </div>
        <div>
          <dt class="text-xs text-[#52665c]">确权流转规模</dt>
          <dd class="portal-figure"><AnimatedNumber :value="analytics.totalAreaMu" :decimals="1" /><span>亩</span></dd>
        </div>
        <div>
          <dt class="text-xs text-[#52665c]"><RouterLink to="/property" class="hover:underline">电子交易鉴证书</RouterLink></dt>
          <dd class="portal-figure"><AnimatedNumber :value="analytics.certificateCount" :decimals="0" /><span>份</span></dd>
        </div>
        <div>
          <dt class="text-xs text-[#52665c]"><RouterLink to="/relocation" class="hover:underline">回建房联审</RouterLink></dt>
          <dd class="portal-figure"><AnimatedNumber :value="analytics.relocationCount" :decimals="0" /><span>件</span></dd>
        </div>
      </dl>
    </section>

    <!-- Bottom Bento: Category Breakdown & Policy Library -->
    <div class="grid md:grid-cols-2 gap-5 sm:gap-6">
      <div class="portal-panel p-5 sm:p-6 space-y-4">
        <div class="flex justify-between items-center">
          <div>
            <h2 class="portal-heading">各品种交易规模分布</h2>
            <p class="text-[11.5px] text-[#86868B] mt-0.5">按确权宗地挂牌与成交金额实时汇总</p>
          </div>
          <RouterLink to="/bigscreen" class="shrink-0 text-sm font-medium text-[#08644d] hover:underline">态势看板 →</RouterLink>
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
                class="h-full rounded-full bg-[#39856a] transition-all duration-500"
                :style="{ width: `${Math.min(100, (row.totalAmount / Math.max(1, analytics.totalVolume)) * 180)}%` }"
              ></div>
            </div>
          </div>
        </div>
      </div>

      <div class="portal-panel p-5 sm:p-6 space-y-4">
        <div class="flex flex-wrap justify-between items-center gap-2.5">
          <div>
            <h2 class="portal-heading">政策法规与办事指引</h2>
            <p class="text-[11.5px] text-[#86868B] mt-0.5">涉农产权流转、鉴证及回建房过户规范</p>
          </div>
          <div class="flex items-center gap-2 w-full sm:w-auto">
            <input v-model.trim="policyKeyword" type="search" aria-label="搜索政策与指引" placeholder="搜索政策关键词" class="portal-input flex-1 sm:w-36" />
          </div>
        </div>
        <div class="divide-y divide-black/[0.05]">
          <button
            v-for="art in articles.filter((a) => !policyKeyword || a.title.includes(policyKeyword) || a.summary.includes(policyKeyword))"
            :key="art.id"
            type="button"
            @click="openArticle(art)"
            class="group flex w-full items-center justify-between gap-3 rounded-sm py-3 text-left"
          >
            <span class="min-w-0">
              <span class="block text-xs font-medium text-[#08644d]">{{ art.category }}</span>
              <span class="mt-1 block text-sm font-medium leading-snug group-hover:underline">{{ art.title }}</span>
            </span>
            <ChevronRight class="h-4 w-4 shrink-0 text-[#618172]" aria-hidden="true" />
          </button>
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

    <dialog ref="articleDialog" aria-labelledby="portal-article-title" class="m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-xl bg-white p-0 text-[#17352a] shadow-2xl backdrop:bg-black/40" @click.self="articleDialog?.close()" @close="activeArticle = null">
      <div v-if="activeArticle" class="space-y-4 p-5 sm:p-7">
        <div class="flex items-center justify-between gap-3">
          <span class="text-sm font-medium text-[#08644d]">{{ activeArticle.category }} · {{ activeArticle.published_at }}</span>
          <button type="button" autofocus aria-label="关闭文章" @click="articleDialog?.close()" class="portal-secondary portal-icon-action">
            <X class="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <h2 id="portal-article-title" class="text-xl font-semibold leading-snug">{{ activeArticle.title }}</h2>
        <p class="whitespace-pre-line rounded-md bg-[#f1f6f1] p-4 text-sm leading-relaxed text-[#3f574b]">{{ activeArticle.content }}</p>
      </div>
    </dialog>
  </div>
</template>

<style scoped>
.portal-home {
  color: #17352a;
}

.portal-home :is(a, button, input, select, #trade-market):focus-visible {
  outline: 2px solid #0a7858;
  outline-offset: 2px;
}

.portal-hero :is(a, button):focus-visible {
  outline-color: #f4dfaa;
}

.portal-hero-image {
  object-position: center 58%;
}

.portal-hero-shade {
  background: linear-gradient(90deg, #0b3028f5 0%, #0b3028df 35%, #0b302869 72%, #0b302829 100%),
    linear-gradient(0deg, #082c26a3, transparent 34%);
}

.portal-hero-title {
  font-family: "Songti SC", "Noto Serif CJK SC", "SimSun", serif;
}

.portal-panel {
  background: #fff;
  border: 1px solid #dce6de;
  border-radius: 0.75rem;
}

.portal-heading {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  font-weight: 700;
  line-height: 1.3;
}

.portal-heading::before {
  content: '';
  width: 0.25rem;
  height: 1em;
  border-radius: 2px;
  background: #12815e;
}

.portal-view-button {
  @apply inline-flex min-h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-transparent px-2.5 text-sm font-medium text-[#405b4e] hover:bg-[#f0f5f0];
}

.portal-view-button[aria-pressed="true"] {
  @apply border-[#c9e5d7] bg-[#e9f5ed] text-[#08644d];
}

.portal-input {
  @apply min-h-11 min-w-0 rounded-md border border-[#dce6de] bg-[#f7faf7] px-2.5 text-sm text-[#17352a] placeholder:text-[#60746a] focus:bg-white;
}

.portal-input[type="search"].pl-9 {
  padding-left: 2.25rem;
}

.portal-action {
  @apply inline-flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#08644d] px-4 text-sm font-semibold text-white hover:bg-[#074f3e];
}

.portal-secondary {
  @apply inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#dce6de] bg-white px-2.5 text-sm font-medium text-[#24483a] hover:bg-[#edf5ef];
}

.portal-icon-action {
  @apply w-10 justify-center px-0 sm:w-11;
}

.portal-item-action {
  @apply px-2.5 sm:px-3.5;
}

.portal-figure {
  @apply mt-0.5 flex flex-wrap items-baseline gap-x-1 text-xl font-semibold tabular-nums text-[#08644d] sm:text-2xl;
}

.portal-figure > span:last-child {
  @apply text-xs font-normal text-[#52665c];
}

@media (max-width: 639px) {
  .portal-hero-shade {
    background: linear-gradient(90deg, #0b3028ed, #0b3028a6),
      linear-gradient(0deg, #082c26a3, transparent 24%);
  }
}
</style>
