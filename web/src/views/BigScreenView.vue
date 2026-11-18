<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import * as echarts from 'echarts/core';
import { BarChart, PieChart } from 'echarts/charts';
import { GridComponent, TooltipComponent, LegendComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { Maximize2, Download } from 'lucide-vue-next';
import { apiGet } from '../api/client';
import GisMapPanel from '../components/GisMapPanel.vue';
import AnimatedNumber from '../components/AnimatedNumber.vue';

echarts.use([BarChart, PieChart, GridComponent, TooltipComponent, LegendComponent, CanvasRenderer]);

const containerEl = ref<HTMLElement | null>(null);
const analytics = ref<any>({ regionStats: [], categoryRanking: [], modeStats: [], totalVolume: 0, totalAreaMu: 0, certificateCount: 0, relocationCount: 0 });
const listings = ref<any[]>([]);
const regionChartEl = ref<HTMLElement | null>(null);
const modeChartEl = ref<HTMLElement | null>(null);
const clockText = ref('');
let clockTimer: any = null;

let c1: echarts.ECharts | null = null;
let c2: echarts.ECharts | null = null;

function updateClock() {
  const now = new Date();
  clockText.value = now.toLocaleString('zh-CN', { hour12: false });
}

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
      tooltip: {
        trigger: 'axis',
        backgroundColor: 'rgba(28,28,30,0.94)',
        borderColor: 'rgba(255,255,255,0.12)',
        textStyle: { color: '#fff', fontSize: 12 },
      },
      grid: { left: 46, right: 16, top: 24, bottom: 26 },
      xAxis: {
        type: 'category',
        data: rs.map((r: any) => r.region),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: '#98989D', fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        name: '万元',
        nameTextStyle: { color: '#636366', fontSize: 11 },
        axisLabel: { color: '#98989D', fontSize: 11 },
        splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)' } },
      },
      series: [
        {
          name: '规模(万元)',
          type: 'bar',
          barWidth: 22,
          itemStyle: {
            borderRadius: [8, 8, 4, 4],
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: '#64D2FF' },
              { offset: 1, color: '#0A84FF' },
            ]),
          },
          data: rs.map((r: any) => Number((r.totalAmount / 10000).toFixed(1))),
        },
      ],
    });
  }

  if (modeChartEl.value) {
    c2 = echarts.init(modeChartEl.value);
    const nameMap: Record<string, string> = { auction: '电子竞价', agreement: '协议流转', pre_listing: '预挂牌' };
    c2.setOption({
      color: ['#0A84FF', '#30D158', '#FF9F0A'],
      tooltip: {
        trigger: 'item',
        backgroundColor: 'rgba(28,28,30,0.94)',
        borderColor: 'rgba(255,255,255,0.12)',
        textStyle: { color: '#fff', fontSize: 12 },
      },
      legend: { bottom: 0, textStyle: { color: '#98989D', fontSize: 11 }, icon: 'circle' },
      series: [
        {
          type: 'pie',
          radius: ['50%', '74%'],
          itemStyle: { borderRadius: 6, borderColor: '#151518', borderWidth: 3 },
          label: { color: '#EBEBF5', fontSize: 11 },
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
  updateClock();
  clockTimer = setInterval(updateClock, 1000);
  initDashboard();
  window.addEventListener('resize', handleResize);
});
onBeforeUnmount(() => {
  if (clockTimer) clearInterval(clockTimer);
  window.removeEventListener('resize', handleResize);
  c1?.dispose();
  c2?.dispose();
});
</script>

<template>
  <!-- Apple Pro Display XDR Dark Titanium Command Center -->
  <div
    ref="containerEl"
    class="bg-[radial-gradient(ellipse_at_top,#1b1c22_0%,#0c0c0f_70%)] text-white rounded-[22px] sm:rounded-[28px] p-4 sm:p-7 border border-white/[0.09] shadow-[0_28px_72px_rgba(0,0,0,0.28)] space-y-5 sm:space-y-6 overflow-y-auto"
  >
    <div class="flex flex-wrap justify-between items-center gap-3 pb-4 border-b border-white/[0.08]">
      <div>
        <div class="flex items-center gap-2 text-[10.5px] sm:text-[11px] text-[#64D2FF] font-semibold tracking-wider uppercase">
          <span class="w-1.5 h-1.5 rounded-full bg-[#30D158] shrink-0"></span>
          <span class="truncate">CGCS2000 Spatial Command · {{ clockText }}</span>
        </div>
        <h1 class="text-lg sm:text-xl md:text-2xl font-semibold tracking-tight text-white mt-1">全域农村产权交易与空间态势看板</h1>
      </div>
      <div class="flex items-center gap-2">
        <button
          @click="toggleFullscreen"
          class="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-medium transition"
        >
          <Maximize2 class="w-3.5 h-3.5" />
          <span>全屏视图</span>
        </button>
        <a
          href="/api/reports/ledger.csv"
          class="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-full bg-[#0A84FF] hover:bg-[#0077ED] text-xs font-medium transition shadow-[0_4px_14px_rgba(10,132,255,0.35)]"
        >
          <Download class="w-3.5 h-3.5" />
          <span>导出报表</span>
        </a>
      </div>
    </div>

    <!-- Titanium Bento Metrics -->
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      <div class="bg-[#151518]/90 backdrop-blur-md border border-white/[0.08] p-4 sm:p-5 rounded-[20px] sm:rounded-[22px] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
        <div class="text-[11.5px] sm:text-xs text-[#98989D]">挂牌与成交总额</div>
        <div class="text-[20px] sm:text-[28px] font-semibold tabular-nums tracking-tight text-white mt-1.5">
          <AnimatedNumber :value="analytics.totalVolume / 10000" :decimals="1" prefix="¥" /><span class="text-xs sm:text-sm font-normal text-[#98989D] ml-0.5 sm:ml-1">万</span>
        </div>
      </div>
      <div class="bg-[#151518]/90 backdrop-blur-md border border-white/[0.08] p-4 sm:p-5 rounded-[20px] sm:rounded-[22px] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
        <div class="text-[11.5px] sm:text-xs text-[#98989D]">确权流转总面积</div>
        <div class="text-[20px] sm:text-[28px] font-semibold tabular-nums tracking-tight text-[#30D158] mt-1.5">
          <AnimatedNumber :value="analytics.totalAreaMu" :decimals="1" /><span class="text-xs sm:text-sm font-normal text-[#98989D] ml-0.5 sm:ml-1">亩</span>
        </div>
      </div>
      <div class="bg-[#151518]/90 backdrop-blur-md border border-white/[0.08] p-4 sm:p-5 rounded-[20px] sm:rounded-[22px] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
        <div class="text-[11.5px] sm:text-xs text-[#98989D]">生效电子鉴证书</div>
        <div class="text-[20px] sm:text-[28px] font-semibold tabular-nums tracking-tight text-white mt-1.5">
          <AnimatedNumber :value="analytics.certificateCount" :decimals="0" /><span class="text-xs sm:text-sm font-normal text-[#98989D] ml-0.5 sm:ml-1">份</span>
        </div>
      </div>
      <div class="bg-[#151518]/90 backdrop-blur-md border border-white/[0.08] p-4 sm:p-5 rounded-[20px] sm:rounded-[22px] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
        <div class="text-[11.5px] sm:text-xs text-[#98989D]">回建房联审办件</div>
        <div class="text-[20px] sm:text-[28px] font-semibold tabular-nums tracking-tight text-[#64D2FF] mt-1.5">
          <AnimatedNumber :value="analytics.relocationCount" :decimals="0" /><span class="text-xs sm:text-sm font-normal text-[#98989D] ml-0.5 sm:ml-1">件</span>
        </div>
      </div>
    </div>

    <div class="grid lg:grid-cols-12 gap-4 sm:gap-5">
      <div class="lg:col-span-4 space-y-4 sm:space-y-5">
        <div class="bg-[#151518]/90 border border-white/[0.08] rounded-[20px] sm:rounded-[22px] p-4 sm:p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
          <div class="text-[13px] font-semibold text-white/90 mb-2">各行政区交易规模分布</div>
          <div ref="regionChartEl" class="h-[200px] sm:h-[210px] w-full"></div>
        </div>
        <div class="bg-[#151518]/90 border border-white/[0.08] rounded-[20px] sm:rounded-[22px] p-4 sm:p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
          <div class="text-[13px] font-semibold text-white/90 mb-2">交易方式结构占比</div>
          <div ref="modeChartEl" class="h-[190px] sm:h-[200px] w-full"></div>
        </div>
      </div>

      <div class="lg:col-span-8">
        <GisMapPanel :listings="listings" :highlight-unpaid-alert="true" :dark-theme="true" height-class="h-[300px] sm:h-[480px]" />
      </div>
    </div>
  </div>
</template>
