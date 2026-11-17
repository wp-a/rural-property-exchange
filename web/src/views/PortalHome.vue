<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { apiGet, apiPost } from '../api/client';
import { sessionState, showToast, refreshWorkbenchSummary } from '../stores/session';
import GisMapPanel from '../components/GisMapPanel.vue';
import Parcel3DModal from '../components/Parcel3DModal.vue';

const router = useRouter();
const loading = ref(false);
const listings = ref<any[]>([]);
const articles = ref<any[]>([]);
const serviceCenters = ref<any[]>([]);
const analytics = ref<any>({ categoryRanking: [], regionStats: [], totalVolume: 0, totalAreaMu: 0, certificateCount: 0, relocationCount: 0 });
const active3dParcel = ref<any | null>(null);
const activeArticle = ref<any | null>(null);

const filters = reactive({
  keyword: '',
  category: '',
  region: '',
  tradeMode: '',
  status: '',
});

async function fetchOverview() {
  loading.value = true;
  try {
    const q = new URLSearchParams();
    if (filters.keyword) q.set('keyword', filters.keyword);
    if (filters.category) q.set('category', filters.category);
    if (filters.region) q.set('region', filters.region);
    if (filters.tradeMode) q.set('tradeMode', filters.tradeMode);
    if (filters.status) q.set('status', filters.status);
    const data = await apiGet(`/api/portal/overview?${q.toString()}`);
    listings.value = data.listings || [];
    articles.value = data.articles || [];
    serviceCenters.value = data.serviceCenters || [];
    analytics.value = data.analytics || analytics.value;
  } finally {
    loading.value = false;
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
  showToast(res.existed ? `您已报名该项目，正在跳转竞价与保证金管理` : `快速报名成功！自动核算应缴保证金 ¥${Number(res.depositAmount).toLocaleString()} 元`);
  router.push(`/bidding/${item.id}`);
}

const modeLabels: Record<string, string> = {
  auction: '实时电子竞拍',
  agreement: '协议流转',
  pre_listing: '预挂牌招商',
};
const statusLabels: Record<string, { text: string; cls: string }> = {
  bidding: { text: '竞拍进行中', cls: 'bg-red-100 text-red-700 border-red-200' },
  enrolling: { text: '报名征集中', cls: 'bg-blue-100 text-blue-700 border-blue-200' },
  pre_public: { text: '预挂牌公示', cls: 'bg-amber-100 text-amber-700 border-amber-200' },
  deal_closed: { text: '已成交鉴证', cls: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
};

onMounted(() => fetchOverview());
</script>

<template>
  <div class="space-y-6">
    <!-- 顶部政务门户数据总览与我的工作台快捷待办 (第1/5/14项) -->
    <div class="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
      <div class="bg-gradient-to-br from-gov-700 to-gov-900 text-white p-4 rounded-xl shadow-sm">
        <div class="text-xs text-blue-200">挂牌与成交总规模</div>
        <div class="text-2xl font-bold mt-1">¥{{ (analytics.totalVolume / 10000).toFixed(1) }} 万</div>
        <div class="text-[11px] text-blue-200 mt-1">全域覆盖 {{ analytics.regionStats?.length || 0 }} 个涉农区县</div>
      </div>
      <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <div class="text-xs text-slate-500">入库流转农林总面积</div>
        <div class="text-2xl font-bold text-emerald-600 mt-1">{{ analytics.totalAreaMu }} 亩</div>
        <div class="text-[11px] text-slate-400 mt-1">100% 绑定 CGCS2000 宗地坐标</div>
      </div>
      <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <div class="text-xs text-slate-500">已签发防伪电子鉴证书</div>
        <div class="text-2xl font-bold text-gov-600 mt-1">{{ analytics.certificateCount }} 份</div>
        <div class="text-[11px] text-slate-400 mt-1">支持窗口打证及不动产抵押直联</div>
      </div>
      <div
        @click="router.push('/relocation')"
        class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm cursor-pointer hover:border-gov-600 transition"
      >
        <div class="text-xs text-slate-500">回建房三级联审在办件</div>
        <div class="text-2xl font-bold text-amber-600 mt-1">{{ analytics.relocationCount }} 件</div>
        <div class="text-[11px] text-amber-700 mt-1">村初审 → 区复审 → 市终审闭环 →</div>
      </div>
      <div
        @click="router.push('/property')"
        class="bg-amber-50/70 p-4 rounded-xl border border-amber-200 shadow-sm cursor-pointer hover:bg-amber-50 transition"
      >
        <div class="text-xs text-amber-800 font-semibold">我的工作台待办提醒</div>
        <div class="text-xs text-slate-700 mt-1.5 space-y-0.5">
          <div>待缴保证金：<b class="text-red-600">{{ sessionState.todos.unpaidDeposits }}</b> 笔</div>
          <div>待盖章/清算合同：<b class="text-gov-600">{{ sessionState.todos.pendingContracts }}</b> 份</div>
        </div>
      </div>
    </div>

    <!-- 多维检索分析栏 (第8项: 品种/区域/方式/状态高级筛选，结果实时联动GIS地图) -->
    <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-wrap gap-3 items-center">
      <input
        v-model="filters.keyword"
        @keyup.enter="fetchOverview"
        placeholder="搜索项目编号、村名、标的名称..."
        class="px-3 py-2 text-sm border border-slate-300 rounded-lg flex-1 min-w-[210px] focus:outline-none focus:border-gov-600"
      />
      <select v-model="filters.category" @change="fetchOverview" class="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
        <option value="">全部交易品种</option>
        <option value="农村土地经营权">农村土地经营权</option>
        <option value="林权">集体林权</option>
        <option value="宅基地使用权">宅基地使用权</option>
        <option value="水面养殖权">水面养殖权</option>
        <option value="集体经营性资产">集体经营性资产</option>
      </select>
      <select v-model="filters.region" @change="fetchOverview" class="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
        <option value="">全部 GIS 行政区</option>
        <option value="历城区">历城区</option>
        <option value="章丘区">章丘区</option>
        <option value="长清区">长清区</option>
        <option value="济阳区">济阳区</option>
        <option value="莱芜区">莱芜区</option>
      </select>
      <select v-model="filters.tradeMode" @change="fetchOverview" class="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
        <option value="">全部交易方式</option>
        <option value="auction">实时竞拍</option>
        <option value="agreement">协议成交</option>
        <option value="pre_listing">预挂牌招商</option>
      </select>
      <button @click="fetchOverview" class="px-4 py-2 bg-gov-600 text-white text-sm font-medium rounded-lg hover:bg-gov-700">
        🔍 检索并联动地图
      </button>
      <button
        @click="
          filters.keyword = '';
          filters.category = '';
          filters.region = '';
          filters.tradeMode = '';
          fetchOverview();
        "
        class="px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg"
      >
        重置
      </button>
    </div>

    <!-- GIS 产权项目分布图 & 附近交易中心在线导航 (第11/12/16/18项) -->
    <div class="grid lg:grid-cols-3 gap-5">
      <div class="lg:col-span-2 space-y-2">
        <div class="flex justify-between items-center">
          <h3 class="font-bold text-slate-900 flex items-center gap-2">
            <span>🗺 全域产权项目 GIS 空间分布图</span>
            <span class="text-xs font-normal text-slate-500">（点击地块多边形可直接报名、查看3D地形模型或导航至附近交易中心）</span>
          </h3>
        </div>
        <GisMapPanel
          :listings="listings"
          :service-centers="serviceCenters"
          :highlight-unpaid-alert="true"
          @quick-enroll="handleQuickEnroll"
          @open3d="(item) => (active3dParcel = item)"
        />
      </div>

      <!-- 品种 TOP10 排行榜 & 政策法规/操作指引库 (第7/15/17项) -->
      <div class="space-y-4">
        <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <h4 class="font-bold text-sm text-slate-900 mb-3">🏆 交易品种成交规模排行榜 TOP10</h4>
          <div class="space-y-2.5">
            <div v-for="(row, idx) in analytics.categoryRanking" :key="row.category" class="text-xs">
              <div class="flex justify-between mb-1">
                <span class="font-medium text-slate-800">{{ idx + 1 }}. {{ row.category }}（{{ row.dealCount }}宗 / {{ row.totalAreaMu }}亩）</span>
                <span class="font-bold text-gov-600">¥{{ (row.totalAmount / 10000).toFixed(1) }}万</span>
              </div>
              <div class="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  class="h-full bg-gradient-to-r from-gov-600 to-emerald-500 rounded-full"
                  :style="{ width: `${Math.min(100, (row.totalAmount / Math.max(1, analytics.totalVolume)) * 180)}%` }"
                ></div>
              </div>
            </div>
          </div>
        </div>

        <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <h4 class="font-bold text-sm text-slate-900 mb-2.5">📚 政策法规库与标准化流程指引</h4>
          <div class="divide-y divide-slate-100">
            <div
              v-for="art in articles"
              :key="art.id"
              @click="activeArticle = art"
              class="py-2.5 cursor-pointer hover:bg-slate-50 px-1 rounded transition"
            >
              <div class="flex items-center gap-1.5 text-xs">
                <span class="px-1.5 py-0.5 rounded bg-blue-50 text-gov-600 font-medium">{{ art.category }}</span>
                <span class="font-semibold text-slate-800 line-clamp-1">{{ art.title }}</span>
              </div>
              <div class="text-[11px] text-slate-500 mt-1 line-clamp-1">{{ art.summary }}</div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 实时竞拍公示、协议与预挂牌项目大厅卡片列表 (第1/3/12/13项) -->
    <div class="space-y-3">
      <div class="flex justify-between items-center">
        <h3 class="font-bold text-slate-900">📢 产权挂牌、实时竞拍公示与成交公告大厅（共 {{ listings.length }} 宗）</h3>
        <button @click="router.push('/ai-butler')" class="text-xs px-3 py-1.5 bg-purple-600 text-white rounded-lg hover:bg-purple-700 font-medium">
          🤖 打开智能材料管家预审 →
        </button>
      </div>
      <div class="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        <div
          v-for="item in listings"
          :key="item.id"
          class="bg-white rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition p-4 flex flex-col justify-between"
        >
          <div>
            <div class="flex justify-between items-center gap-2 text-xs mb-2">
              <span class="font-mono text-slate-500">{{ item.code }}</span>
              <span :class="statusLabels[item.status]?.cls || 'bg-slate-100'" class="px-2 py-0.5 rounded-full border font-semibold">
                {{ statusLabels[item.status]?.text || item.status }}
              </span>
            </div>
            <h4 class="font-bold text-slate-900 text-sm leading-snug">{{ item.title }}</h4>
            <div class="mt-2.5 grid grid-cols-2 gap-2 text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg">
              <div>区域：<b>{{ item.region_name }}</b></div>
              <div>品种：<b>{{ item.category }}</b></div>
              <div>面积：<b>{{ item.area_mu }} 亩（{{ item.lease_years }}年）</b></div>
              <div>模式：<b>{{ modeLabels[item.trade_mode] || item.trade_mode }}</b></div>
            </div>
          </div>

          <div class="mt-3 pt-3 border-t border-slate-100 flex justify-between items-end">
            <div>
              <div class="text-[11px] text-slate-400">当前最高价 / 挂牌价（保证金 ¥{{ (item.deposit_amount / 10000).toFixed(1) }}万）</div>
              <div class="text-lg font-extrabold text-red-600">¥{{ Number(item.current_price).toLocaleString() }}</div>
            </div>
            <div class="flex gap-1.5">
              <button
                @click="active3dParcel = item"
                class="px-2.5 py-1.5 text-xs border border-emerald-600 text-emerald-700 rounded-lg hover:bg-emerald-50 font-medium"
              >
                3D看地
              </button>
              <button
                @click="router.push(`/bidding/${item.id}`)"
                class="px-3 py-1.5 text-xs bg-gov-600 text-white rounded-lg hover:bg-gov-700 font-medium"
              >
                {{ item.status === 'bidding' ? '进入竞拍厅' : '详情/报名' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <Parcel3DModal :parcel="active3dParcel" @close="active3dParcel = null" />

    <!-- 政策法规与知识指引弹窗 -->
    <div v-if="activeArticle" class="fixed inset-0 z-[1000] bg-slate-950/60 flex items-center justify-center p-4">
      <div class="bg-white rounded-2xl max-w-xl w-full p-6 shadow-xl space-y-3">
        <div class="text-xs text-gov-600 font-semibold">{{ activeArticle.category }} · 发布日期 {{ activeArticle.published_at }}</div>
        <h3 class="text-lg font-bold text-slate-900">{{ activeArticle.title }}</h3>
        <p class="text-sm text-slate-600 leading-relaxed bg-slate-50 p-4 rounded-xl border">{{ activeArticle.content }}</p>
        <div class="text-right">
          <button @click="activeArticle = null" class="px-4 py-1.5 bg-gov-600 text-white text-xs rounded-lg">已阅关闭</button>
        </div>
      </div>
    </div>
  </div>
</template>
