<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import * as echarts from 'echarts/core';
import { BarChart, PieChart } from 'echarts/charts';
import { GridComponent, TooltipComponent, LegendComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { Maximize2, Download, MapPinned } from 'lucide-vue-next';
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
        backgroundColor: '#fffefa',
        borderColor: '#dce7de',
        textStyle: { color: '#24453a', fontSize: 12 },
      },
      grid: { left: 6, right: 16, top: 6, bottom: 6, containLabel: true },
      xAxis: {
        type: 'value',
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: '#586c63', fontSize: 11 },
        splitNumber: 4,
        splitLine: { lineStyle: { color: '#e1ebe4' } },
      },
      yAxis: {
        type: 'category',
        data: rs.map((r: any) => r.region),
        inverse: true,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: '#586c63', fontSize: 11 },
      },
      series: [
        {
          name: '交易规模（万元）',
          type: 'bar',
          barMaxWidth: 17,
          itemStyle: { borderRadius: [0, 4, 4, 0], color: '#268265' },
          data: rs.map((r: any) => Number((r.totalAmount / 10000).toFixed(1))),
        },
      ],
    });
  }

  if (modeChartEl.value) {
    c2 = echarts.init(modeChartEl.value);
    const nameMap = new Map([['auction', '电子竞价'], ['agreement', '协议流转'], ['pre_listing', '预挂牌']]);
    const modeData = (analytics.value.modeStats || []).flatMap((row: { mode: string; totalAmount: number }) => {
      const name = nameMap.get(row.mode);
      if (!name || !Number.isFinite(row.totalAmount)) return [];
      return [{ name, value: Number((row.totalAmount / 10000).toFixed(1)) }];
    });
    c2.setOption({
      color: ['#08644d', '#6caf94', '#ccab65'],
      tooltip: {
        trigger: 'item',
        backgroundColor: '#fffefa',
        borderColor: '#dce7de',
        textStyle: { color: '#24453a', fontSize: 12 },
        valueFormatter: (value: number) => `${value} 万元`,
      },
      legend: { bottom: 0, textStyle: { color: '#465e53', fontSize: 11 }, icon: 'roundRect' },
      series: [
        {
          type: 'pie',
          radius: ['46%', '71%'],
          center: ['50%', '43%'],
          itemStyle: { borderRadius: 4, borderColor: '#ffffff', borderWidth: 2 },
          label: { show: false },
          data: modeData,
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
  <div ref="containerEl" class="dashboard">
    <div class="mx-auto max-w-[1400px] space-y-4 sm:space-y-5">
      <header class="apple-card flex flex-wrap items-end justify-between gap-3 border-t-2 border-t-[#08644d] px-4 py-4 sm:px-6 sm:py-5">
        <div class="min-w-0">
          <h1 class="work-title">全域农村产权交易与空间态势看板</h1>
          <p class="work-subtitle mt-1.5 tabular-nums">当前时间 · {{ clockText }}</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" @click="toggleFullscreen" class="apple-btn-secondary hidden sm:inline-flex">
            <Maximize2 class="h-4 w-4" aria-hidden="true" />
            <span>全屏视图</span>
          </button>
          <a href="/api/reports/ledger.csv" class="apple-btn-primary">
            <Download class="h-4 w-4" aria-hidden="true" />
            <span>导出报表</span>
          </a>
        </div>
      </header>

      <dl class="dashboard-metrics grid grid-cols-2 overflow-hidden rounded-xl border border-[#dae6dd] lg:grid-cols-4">
        <div class="dashboard-metric">
          <dt>挂牌与成交总额</dt>
          <dd><AnimatedNumber :value="analytics.totalVolume / 10000" :decimals="1" prefix="¥" /><span>万</span></dd>
        </div>
        <div class="dashboard-metric">
          <dt>确权流转总面积</dt>
          <dd><AnimatedNumber :value="analytics.totalAreaMu" :decimals="1" /><span>亩</span></dd>
        </div>
        <div class="dashboard-metric">
          <dt>生效电子鉴证书</dt>
          <dd><AnimatedNumber :value="analytics.certificateCount" :decimals="0" /><span>份</span></dd>
        </div>
        <div class="dashboard-metric">
          <dt>回建房联审办件</dt>
          <dd><AnimatedNumber :value="analytics.relocationCount" :decimals="0" /><span>件</span></dd>
        </div>
      </dl>

      <div class="grid gap-4 lg:grid-cols-12 lg:items-start">
        <section aria-labelledby="dashboard-map-title" class="apple-card min-w-0 p-3 sm:p-4 lg:col-span-8">
          <div class="mb-3 flex flex-wrap items-center justify-between gap-1 px-1">
            <h2 id="dashboard-map-title" class="work-panel-title flex items-center gap-2">
              <MapPinned class="h-4 w-4 text-[#08644d]" aria-hidden="true" />
              宗地空间分布
            </h2>
            <p class="text-xs text-[#586c63]">{{ listings.length }} 个项目 · CGCS2000</p>
          </div>
          <GisMapPanel :listings="listings" :highlight-unpaid-alert="true" height-class="h-[300px] sm:h-[400px] lg:h-[457px]" />
        </section>

        <div class="grid min-w-0 gap-4 sm:grid-cols-2 lg:col-span-4 lg:grid-cols-1">
          <section class="apple-card min-w-0 p-4" aria-labelledby="dashboard-region-title">
            <div class="mb-2 flex flex-wrap items-center justify-between gap-1">
              <h2 id="dashboard-region-title" class="work-panel-title">各行政区交易规模</h2>
              <span class="text-xs text-[#586c63]">单位：万元</span>
            </div>
            <div ref="regionChartEl" class="h-[170px] w-full"></div>
          </section>
          <section class="apple-card min-w-0 p-4" aria-labelledby="dashboard-mode-title">
            <h2 id="dashboard-mode-title" class="work-panel-title mb-2">交易方式结构占比</h2>
            <div ref="modeChartEl" class="h-[190px] w-full"></div>
          </section>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.dashboard:fullscreen {
  overflow-y: auto;
  background: #f5f7f1;
  padding: clamp(1rem, 3vw, 2.5rem);
}

.dashboard-metrics {
  gap: 1px;
  background: #dae6dd;
}

.dashboard-metric {
  min-width: 0;
  background: #fcfdf9;
  padding: clamp(0.8rem, 2vw, 1.25rem);
}

.dashboard-metric dt {
  color: #52685d;
  font-size: 0.8125rem;
}

.dashboard-metric dd {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: 0.25rem;
  margin-top: 0.25rem;
  color: #08644d;
  font-size: clamp(1.25rem, 3vw, 1.875rem);
  font-weight: 650;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}

.dashboard-metric dd > span:last-child {
  color: #52685d;
  font-size: 0.8125rem;
  font-weight: 400;
}
</style>
