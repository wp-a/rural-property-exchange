<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import * as echarts from 'echarts';
import { apiGet } from '../api/client';
import GisMapPanel from '../components/GisMapPanel.vue';

const containerEl = ref<HTMLElement | null>(null);
const analytics = ref<any>({ regionStats: [], categoryRanking: [], modeStats: [], totalVolume: 0, totalAreaMu: 0, certificateCount: 0, relocationCount: 0 });
const listings = ref<any[]>([]);
const regionChartEl = ref<HTMLElement | null>(null);
const modeChartEl = ref<HTMLElement | null>(null);

let c1: echarts.ECharts | null = null;
let c2: echarts.ECharts | null = null;

function handleResize() {
  c1?.resize();
  c2?.resize();
}

function toggleFullscreen() {
  if (!document.fullscreenElement && containerEl.value) {
    containerEl.value.requestFullscreen?.();
  } else {
    document.exitFullscreen?.();
  }
}

async function initDashboard() {
  const data = await apiGet('/api/portal/overview');
  listings.value = data.listings || [];
  analytics.value = data.analytics || analytics.value;

  if (regionChartEl.value) {
    c1 = echarts.init(regionChartEl.value);
    const rs = analytics.value.regionStats || [];
    c1.setOption({
      tooltip: { trigger: 'axis' },
      grid: { left: 50, right: 20, top: 28, bottom: 28 },
      xAxis: {
        type: 'category',
        data: rs.map((r: any) => r.region),
        axisLabel: { color: '#cbd5e1', fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        name: '万元',
        nameTextStyle: { color: '#94a3b8' },
        axisLabel: { color: '#94a3b8' },
        splitLine: { lineStyle: { color: 'rgba(148,163,184,0.15)' } },
      },
      series: [
        {
          name: '交易规模(万元)',
          type: 'bar',
          barWidth: 26,
          itemStyle: {
            borderRadius: [6, 6, 0, 0],
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: '#38bdf8' },
              { offset: 1, color: '#2563eb' },
            ]),
          },
          data: rs.map((r: any) => Number((r.totalAmount / 10000).toFixed(1))),
        },
      ],
    });
  }

  if (modeChartEl.value) {
    c2 = echarts.init(modeChartEl.value);
    const nameMap: Record<string, string> = { auction: '电子竞拍', agreement: '协议成交', pre_listing: '预挂牌招商' };
    c2.setOption({
      tooltip: { trigger: 'item' },
      legend: { bottom: 0, textStyle: { color: '#cbd5e1', fontSize: 11 } },
      series: [
        {
          type: 'pie',
          radius: ['42%', '70%'],
          label: { color: '#e2e8f0', fontSize: 11 },
          data: (analytics.value.modeStats || []).map((m: any) => ({
            name: nameMap[m.mode] || m.mode,
            value: Number((m.totalAmount / 10000).toFixed(1)),
          })),
        },
      ],
    });
  }
}

onMounted(() => {
  initDashboard();
  window.addEventListener('resize', handleResize);
});
onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize);
  c1?.dispose();
  c2?.dispose();
});
</script>

<template>
  <div ref="containerEl" class="bg-slate-950 text-slate-100 rounded-2xl p-5 border border-cyan-500/30 shadow-2xl space-y-5 overflow-y-auto">
    <div class="flex flex-wrap justify-between items-center border-b border-cyan-500/20 pb-3 gap-3">
      <div>
        <div class="text-[11px] text-cyan-400 tracking-widest uppercase">RURAL PROPERTY & GIS DIGITAL COMMAND CENTER</div>
        <h2 class="text-xl md:text-2xl font-extrabold bg-gradient-to-r from-cyan-300 via-white to-blue-300 bg-clip-text text-transparent">
          全域农村产权流转与回建房鉴证 GIS 智慧交易大屏
        </h2>
      </div>
      <div class="flex gap-2">
        <button
          @click="toggleFullscreen"
          class="px-3.5 py-1.5 rounded-lg bg-slate-800 border border-slate-600 text-slate-200 text-xs font-semibold hover:bg-slate-700"
        >
          ⛶ 沉浸大屏全屏切换
        </button>
        <a
          href="/api/reports/ledger.csv"
          class="px-3.5 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 text-xs font-semibold hover:bg-cyan-500/30"
        >
          📊 导出全域动态统计台账
        </a>
      </div>
    </div>

    <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <div class="bg-slate-900/90 border border-cyan-500/25 p-4 rounded-xl">
        <div class="text-xs text-slate-400">全域挂牌与竞拍总额</div>
        <div class="text-2xl font-extrabold text-cyan-400 mt-1">¥{{ (analytics.totalVolume / 10000).toFixed(2) }} 万</div>
      </div>
      <div class="bg-slate-900/90 border border-emerald-500/25 p-4 rounded-xl">
        <div class="text-xs text-slate-400">GIS 确权流转总面积</div>
        <div class="text-2xl font-extrabold text-emerald-400 mt-1">{{ analytics.totalAreaMu }} 亩</div>
      </div>
      <div class="bg-slate-900/90 border border-amber-500/25 p-4 rounded-xl">
        <div class="text-xs text-slate-400">生效防伪电子鉴证书</div>
        <div class="text-2xl font-extrabold text-amber-400 mt-1">{{ analytics.certificateCount }} 份</div>
      </div>
      <div class="bg-slate-900/90 border border-purple-500/25 p-4 rounded-xl">
        <div class="text-xs text-slate-400">回建房三级联审办件</div>
        <div class="text-2xl font-extrabold text-purple-400 mt-1">{{ analytics.relocationCount }} 件</div>
      </div>
    </div>

    <div class="grid lg:grid-cols-12 gap-5">
      <div class="lg:col-span-4 space-y-4">
        <div class="bg-slate-900/80 border border-slate-800 rounded-xl p-4">
          <div class="text-xs font-bold text-cyan-300 mb-2">📊 各行政区产权交易热度分布（万元）</div>
          <div ref="regionChartEl" class="h-[210px] w-full"></div>
        </div>
        <div class="bg-slate-900/80 border border-slate-800 rounded-xl p-4">
          <div class="text-xs font-bold text-cyan-300 mb-2">🧭 竞拍 / 协议 / 预挂牌成交结构占比</div>
          <div ref="modeChartEl" class="h-[200px] w-full"></div>
        </div>
      </div>

      <div class="lg:col-span-8 space-y-3">
        <GisMapPanel :listings="listings" :highlight-unpaid-alert="true" height-class="h-[465px]" />
      </div>
    </div>
  </div>
</template>
