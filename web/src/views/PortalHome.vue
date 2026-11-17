<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { Search, MapPin, Box, ArrowUpRight, ChevronRight, SlidersHorizontal, Eye, X } from 'lucide-vue-next';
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
  const q = new URLSearchParams();
  if (filters.keyword) q.set('keyword', filters.keyword);
  if (filters.category) q.set('category', filters.category);
  if (filters.region) q.set('region', filters.region);
  if (filters.tradeMode) q.set('tradeMode', filters.tradeMode);
  if (filters.status) q.set('status', filters.status);
  if (filters.minArea) q.set('minArea', String(filters.minArea));
  if (filters.maxArea) q.set('maxArea', String(filters.maxArea));
  if (filters.maxPrice) q.set('maxPrice', String(filters.maxPrice));
  const data = await apiGet(`/api/portal/overview?${q.toString()}`);
  listings.value = data.listings || [];
  articles.value = data.articles || [];
  serviceCenters.value = data.serviceCenters || [];
  analytics.value = data.analytics || analytics.value;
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
  bidding: { text: '竞价中', dot: 'bg-[#FF3B30]', cls: 'bg-[#FF3B30]/10 text-[#D92D20]' },
  enrolling: { text: '报名中', dot: 'bg-[#0071E3]', cls: 'bg-[#0071E3]/10 text-[#0071E3]' },
  pre_public: { text: '预公示', dot: 'bg-[#FF9F0A]', cls: 'bg-[#FF9F0A]/15 text-[#B45309]' },
  deal_closed: { text: '已成交', dot: 'bg-[#30D158]', cls: 'bg-[#30D158]/15 text-[#1D8348]' },
};

onMounted(() => fetchOverview());
</script>

<template>
  <div class="space-y-8">
    <!-- Hero Typography & Bento Overview Cards -->
    <div class="flex flex-col md:flex-row md:items-end justify-between gap-4">
      <div>
        <div class="text-xs font-semibold text-[#0071E3] tracking-wide uppercase">阳光产权 · 空间确权</div>
        <h1 class="text-2xl md:text-[32px] font-semibold tracking-tight text-[#1D1D1F] mt-1">全域产权挂牌与空间交易大厅</h1>
      </div>
      <div class="flex items-center gap-3 text-xs text-[#6E6E73]">
        <span>待缴保证金 <strong class="text-[#1D1D1F] tabular-nums">{{ sessionState.todos.unpaidDeposits }}</strong></span>
        <span class="text-black/15">|</span>
        <span>待办合同 <strong class="text-[#1D1D1F] tabular-nums">{{ sessionState.todos.pendingContracts }}</strong></span>
        <button @click="router.push('/property')" class="text-[#0071E3] font-medium inline-flex items-center hover:underline">
          <span>进入个人中心</span>
          <ChevronRight class="w-3.5 h-3.5" />
        </button>
      </div>
    </div>

    <!-- Cupertino Bento Metrics with Spring Number Counters -->
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <div class="apple-card p-5">
        <div class="text-[12px] text-[#86868B] font-medium">在库挂牌与成交总额</div>
        <div class="text-[28px] font-semibold tracking-tight text-[#1D1D1F] tabular-nums mt-1.5">
          <AnimatedNumber :value="analytics.totalVolume / 10000" :decimals="1" prefix="¥" /><span class="text-base font-normal text-[#6E6E73] ml-1">万</span>
        </div>
        <div class="text-[11.5px] text-[#86868B] mt-1">覆盖 {{ analytics.regionStats?.length || 0 }} 个涉农区县</div>
      </div>

      <div class="apple-card p-5">
        <div class="text-[12px] text-[#86868B] font-medium">空间确权流转规模</div>
        <div class="text-[28px] font-semibold tracking-tight text-[#1D1D1F] tabular-nums mt-1.5">
          <AnimatedNumber :value="analytics.totalAreaMu" :decimals="1" /><span class="text-base font-normal text-[#6E6E73] ml-1">亩</span>
        </div>
        <div class="text-[11.5px] text-[#1D8348] mt-1">CGCS2000 矢量宗地已核验</div>
      </div>

      <div @click="router.push('/property')" class="apple-card apple-card-hover p-5 cursor-pointer">
        <div class="flex justify-between items-center">
          <span class="text-[12px] text-[#86868B] font-medium">电子交易鉴证书</span>
          <ArrowUpRight class="w-4 h-4 text-[#86868B]" />
        </div>
        <div class="text-[28px] font-semibold tracking-tight text-[#1D1D1F] tabular-nums mt-1.5">
          <AnimatedNumber :value="analytics.certificateCount" :decimals="0" /><span class="text-base font-normal text-[#6E6E73] ml-1">份</span>
        </div>
        <div class="text-[11.5px] text-[#86868B] mt-1">支持扫码核验与抵押他项登记</div>
      </div>

      <div @click="router.push('/relocation')" class="apple-card apple-card-hover p-5 cursor-pointer">
        <div class="flex justify-between items-center">
          <span class="text-[12px] text-[#86868B] font-medium">回建房三级联审</span>
          <ArrowUpRight class="w-4 h-4 text-[#86868B]" />
        </div>
        <div class="text-[28px] font-semibold tracking-tight text-[#1D1D1F] tabular-nums mt-1.5">
          <AnimatedNumber :value="analytics.relocationCount" :decimals="0" /><span class="text-base font-normal text-[#6E6E73] ml-1">件</span>
        </div>
        <div class="text-[11.5px] text-[#0071E3] mt-1">村初审 · 区复审 · 市终审闭环</div>
      </div>
    </div>

    <!-- Segmented Filter & Search Bar -->
    <div class="apple-card p-3 flex flex-wrap items-center justify-between gap-3">
      <div class="apple-segmented overflow-x-auto">
        <button
          v-for="cat in categories"
          :key="cat.value"
          @click="selectCategory(cat.value)"
          :class="filters.category === cat.value ? 'apple-seg-btn-active' : ''"
          class="apple-seg-btn"
        >
          {{ cat.label }}
        </button>
      </div>

      <div class="flex flex-wrap items-center gap-2 flex-1 justify-end min-w-[260px]">
        <div class="relative flex-1 max-w-xs">
          <Search class="w-3.5 h-3.5 text-[#86868B] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            v-model="filters.keyword"
            @keyup.enter="fetchOverview"
            placeholder="搜索宗地、村镇或编号..."
            class="apple-input pl-9 py-1.5"
          />
        </div>
        <select v-model="filters.region" @change="fetchOverview" class="apple-input w-auto py-1.5 cursor-pointer">
          <option value="">全部区域</option>
          <option value="历城区">历城区</option>
          <option value="章丘区">章丘区</option>
          <option value="长清区">长清区</option>
          <option value="济阳区">济阳区</option>
          <option value="莱芜区">莱芜区</option>
        </select>
        <select v-model="filters.tradeMode" @change="fetchOverview" class="apple-input w-auto py-1.5 cursor-pointer">
          <option value="">交易方式</option>
          <option value="auction">电子竞价</option>
          <option value="agreement">协议流转</option>
          <option value="pre_listing">预挂牌</option>
        </select>
        <button @click="showAdvanced = !showAdvanced" class="apple-btn-secondary py-1.5 px-3 text-xs">
          <SlidersHorizontal class="w-3.5 h-3.5" />
          <span>高级筛选</span>
        </button>
      </div>

      <div v-if="showAdvanced" class="w-full pt-3 mt-1 border-t border-black/[0.05] grid sm:grid-cols-4 gap-2.5 text-xs">
        <select v-model="filters.status" @change="fetchOverview" class="apple-input py-1.5">
          <option value="">全部项目状态</option>
          <option value="bidding">竞价进行中</option>
          <option value="enrolling">报名征集中</option>
          <option value="pre_public">预挂牌公示</option>
          <option value="deal_closed">已成交鉴证</option>
        </select>
        <input v-model="filters.minArea" @change="fetchOverview" type="number" placeholder="最小面积(亩)" class="apple-input py-1.5 tabular-nums" />
        <input v-model="filters.maxArea" @change="fetchOverview" type="number" placeholder="最大面积(亩)" class="apple-input py-1.5 tabular-nums" />
        <input v-model="filters.maxPrice" @change="fetchOverview" type="number" placeholder="最高总价上限(元)" class="apple-input py-1.5 tabular-nums" />
      </div>
    </div>

    <!-- Interactive Split View: GIS Map + Scrollable Property Cards -->
    <div class="grid lg:grid-cols-12 gap-6 items-start">
      <div class="lg:col-span-7 space-y-2.5">
        <GisMapPanel
          :listings="listings"
          :service-centers="serviceCenters"
          :highlight-unpaid-alert="true"
          :focus-coords="focusCoords"
          height-class="h-[510px]"
          @quick-enroll="handleQuickEnroll"
          @open3d="(item) => (active3dParcel = item)"
          @select-listing="(item) => (selectedCardId = item.id)"
        />
        <div class="text-[11.5px] text-[#86868B] px-1 flex justify-between">
          <span>点击右侧卡片「定位」可平滑飞跃至对应宗地，点击地图多边形可调阅三维地形或报名</span>
          <span>已标注 {{ serviceCenters.length }} 处线下交易服务窗口</span>
        </div>
      </div>

      <div class="lg:col-span-5 space-y-3 max-h-[540px] overflow-y-auto pr-1">
        <div
          v-for="item in listings"
          :key="item.id"
          @click="locateOnMap(item)"
          :class="selectedCardId === item.id ? 'ring-2 ring-[#0071E3] border-transparent' : ''"
          class="apple-card apple-card-hover p-5 cursor-pointer"
        >
          <div class="flex justify-between items-center gap-2">
            <span class="text-[11px] font-mono text-[#86868B]">{{ item.code }}</span>
            <span :class="statusLabels[item.status]?.cls || 'bg-black/5 text-[#6E6E73]'" class="apple-badge">
              <i class="w-1.5 h-1.5 rounded-full" :class="statusLabels[item.status]?.dot || 'bg-[#86868B]'"></i>
              {{ statusLabels[item.status]?.text || item.status }}
            </span>
          </div>

          <h3 class="font-semibold text-[15px] text-[#1D1D1F] leading-snug mt-2">{{ item.title }}</h3>

          <div class="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[#6E6E73] mt-2">
            <span>{{ item.region_name }}</span>
            <span>{{ item.category }}</span>
            <span class="tabular-nums">{{ item.area_mu }} 亩 · {{ item.lease_years }} 年</span>
            <span>{{ modeLabels[item.trade_mode] || item.trade_mode }}</span>
          </div>

          <div class="mt-4 pt-3.5 border-t border-black/[0.05] flex justify-between items-end">
            <div>
              <div class="text-[11px] text-[#86868B]">当前报价（保证金 ¥{{ (item.deposit_amount / 10000).toFixed(1) }}万）</div>
              <div class="text-xl font-semibold text-[#1D1D1F] tabular-nums tracking-tight mt-0.5">
                ¥{{ Number(item.current_price).toLocaleString() }}
              </div>
            </div>
            <div class="flex items-center gap-1.5" @click.stop>
              <button @click="quickLookListing = item" class="apple-btn-secondary px-3 py-1.5 text-xs" title="侧栏快速预览">
                <Eye class="w-3.5 h-3.5 text-[#6E6E73]" />
                <span>速览</span>
              </button>
              <button @click="active3dParcel = item" class="apple-btn-secondary px-3 py-1.5 text-xs">
                <Box class="w-3.5 h-3.5 text-[#6E6E73]" />
              </button>
              <button @click="router.push(`/bidding/${item.id}`)" class="apple-btn-primary px-3.5 py-1.5 text-xs">
                <span>{{ item.status === 'bidding' ? '参与竞价' : '查看详情' }}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Bottom Bento: Category Breakdown & Policy Library -->
    <div class="grid md:grid-cols-2 gap-6">
      <div class="apple-card p-6 space-y-4">
        <div class="flex justify-between items-center">
          <h3 class="font-semibold text-[16px] text-[#1D1D1F]">各品种交易规模分布</h3>
          <span class="text-xs text-[#86868B]">实时统计</span>
        </div>
        <div class="space-y-3.5">
          <div v-for="row in analytics.categoryRanking" :key="row.category" class="space-y-1.5">
            <div class="flex justify-between text-[13px]">
              <span class="font-medium text-[#1D1D1F]">
                {{ row.category }}
                <span class="text-[#86868B] font-normal text-xs ml-1">{{ row.dealCount }} 宗 · {{ row.totalAreaMu }} 亩</span>
              </span>
              <span class="font-semibold text-[#1D1D1F] tabular-nums">¥{{ (row.totalAmount / 10000).toFixed(1) }} 万</span>
            </div>
            <div class="h-2 bg-[#F5F5F7] rounded-full overflow-hidden">
              <div
                class="h-full bg-[#0071E3] rounded-full transition-all duration-500"
                :style="{ width: `${Math.min(100, (row.totalAmount / Math.max(1, analytics.totalVolume)) * 180)}%` }"
              ></div>
            </div>
          </div>
        </div>
      </div>

      <div class="apple-card p-6 space-y-4">
        <div class="flex flex-wrap justify-between items-center gap-2">
          <h3 class="font-semibold text-[16px] text-[#1D1D1F]">政策法规与流程指引库</h3>
          <div class="flex items-center gap-2">
            <input v-model="policyKeyword" placeholder="搜索政策关键词..." class="apple-input py-1 px-3 text-xs w-36" />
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
