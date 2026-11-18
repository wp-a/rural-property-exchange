<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Clock, ShieldCheck, Box, Sparkles, Check, AlertCircle, FileText } from 'lucide-vue-next';
import { apiGet, apiPost, onRealtime } from '../api/client';
import { sessionState, showToast, refreshWorkbenchSummary } from '../stores/session';
import GisMapPanel from '../components/GisMapPanel.vue';
import Parcel3DModal from '../components/Parcel3DModal.vue';

const route = useRoute();
const router = useRouter();
const allListings = ref<any[]>([]);
const selectedId = ref<string>(String(route.params.id || 'L-2026-102'));
const detail = ref<any | null>(null);
const bids = ref<any[]>([]);
const enrollments = ref<any[]>([]);
const customBid = ref<number>(0);
const stopWarning = ref('');
const nowTick = ref(Date.now());
const active3d = ref<any | null>(null);

const aiAdvising = ref(false);
const aiAdvice = ref<any | null>(null);

let timer: any = null;
let offWs: (() => void) | null = null;

const myEnrollment = computed(() => enrollments.value.find((e) => e.user_id === sessionState.currentUser.id));

const unitPerMuYear = computed(() => {
  if (!detail.value) return '0.00';
  return (
    Number(customBid.value || detail.value.current_price) /
    Math.max(0.1, Number(detail.value.area_mu)) /
    Math.max(1, Number(detail.value.lease_years))
  ).toFixed(2);
});

const premiumRate = computed(() => {
  if (!detail.value || !detail.value.start_price) return '0.0';
  return (((Number(customBid.value || detail.value.current_price) - Number(detail.value.start_price)) / Number(detail.value.start_price)) * 100).toFixed(1);
});

const bidChartCoords = computed(() => {
  if (!detail.value) return [] as Array<{ x: number; y: number }>;
  const asc = bids.value.slice().reverse().map((b) => Number(b.amount));
  const series = [Number(detail.value.start_price), ...asc];
  if (series.length < 2) series.push(Number(detail.value.current_price));
  const min = Math.min(...series) * 0.99;
  const max = Math.max(...series) * 1.008;
  const span = Math.max(1, max - min);
  return series.map((v, i) => ({
    x: Number((10 + (i / Math.max(1, series.length - 1)) * 280).toFixed(1)),
    y: Number((62 - ((v - min) / span) * 48).toFixed(1)),
  }));
});

const bidCurvePath = computed(() => {
  return bidChartCoords.value.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x},${pt.y}`).join(' ');
});

const bidAreaPath = computed(() => {
  const pts = bidChartCoords.value;
  if (pts.length < 2) return '';
  return `${bidCurvePath.value} L${pts[pts.length - 1].x},68 L${pts[0].x},68 Z`;
});

const remainText = computed(() => {
  if (!detail.value) return '--:--:--';
  const diff = Math.max(0, new Date(detail.value.auction_end_time).getTime() - nowTick.value);
  const h = Math.floor(diff / 3600_000);
  const m = Math.floor((diff % 3600_000) / 60_000);
  const s = Math.floor((diff % 60_000) / 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
});

async function loadListAndDetail() {
  const ov = await apiGet('/api/portal/overview');
  allListings.value = ov.listings || [];
  if (!selectedId.value && allListings.value.length) {
    selectedId.value = allListings.value[0].id;
  }
  await loadDetail(selectedId.value);
}

async function loadDetail(id: string) {
  const data = await apiGet(`/api/listings/${id}/detail`);
  detail.value = data.listing;
  bids.value = data.bids || [];
  enrollments.value = data.enrollments || [];
  customBid.value = Number(data.listing.current_price) + Number(data.listing.bid_step);
}

async function askValuationAdvisor() {
  if (!detail.value) return;
  aiAdvising.value = true;
  try {
    aiAdvice.value = await apiPost(`/api/listings/${detail.value.id}/ai-advisor`);
  } catch (err: any) {
    showToast(err.message);
  } finally {
    aiAdvising.value = false;
  }
}

async function enrollAndFreezeDeposit() {
  if (!detail.value) return;
  let enrId = myEnrollment.value?.id;
  if (!enrId) {
    const created = await apiPost(`/api/listings/${detail.value.id}/enroll`, {
      userId: sessionState.currentUser.id,
      userName: sessionState.currentUser.name,
    });
    enrId = created.id || created.enrollment?.id;
  }
  await apiPost(`/api/enrollments/${enrId}/pay-deposit`, {
    voucherNo: `ONLINE-PAY-${Date.now().toString().slice(-6)}`,
  });
  showToast('保证金已冻结，竞买资格已生效');
  await refreshWorkbenchSummary();
  await loadDetail(detail.value.id);
}

async function placeBid(multiplier = 1) {
  if (!detail.value) return;
  try {
    const targetAmt =
      multiplier === 0 ? customBid.value : Number(detail.value.current_price) + Number(detail.value.bid_step) * multiplier;
    const res = await apiPost(`/api/listings/${detail.value.id}/bid`, {
      userId: sessionState.currentUser.id,
      userName: sessionState.currentUser.name,
      amount: targetAmt,
    });
    stopWarning.value = res.stopPriceWarning || '';
    showToast(
      res.bid.extendedSeconds > 0
        ? `报价成功 ¥${targetAmt.toLocaleString()}，触发限时保护顺延 180 秒`
        : `报价已确认：¥${targetAmt.toLocaleString()}`
    );
    await loadDetail(detail.value.id);
  } catch (err: any) {
    showToast(err.message);
  }
}

async function confirmDealAndCreateContract() {
  if (!detail.value) return;
  const res = await apiPost(`/api/listings/${detail.value.id}/close-deal`, {});
  showToast(`已成交并生成合同 ${res.contractNo}`);
  await refreshWorkbenchSummary();
  router.push('/admin');
}

watch(
  () => route.params.id,
  (val) => {
    if (val) {
      selectedId.value = String(val);
      aiAdvice.value = null;
      loadDetail(selectedId.value);
    }
  }
);

onMounted(() => {
  loadListAndDetail();
  timer = setInterval(() => (nowTick.value = Date.now()), 1000);
  offWs = onRealtime('bid_update', (payload) => {
    if (payload.listingId === selectedId.value) {
      loadDetail(selectedId.value);
      if (payload.stopPriceWarning) stopWarning.value = payload.stopPriceWarning;
    }
  });
});

onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
  if (offWs) offWs();
});
</script>

<template>
  <div class="space-y-5 sm:space-y-6">
    <!-- Top Selector Bar -->
    <div class="apple-card p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
      <div class="flex items-center gap-2.5 flex-1 min-w-0">
        <span class="text-xs font-medium text-[#86868B] shrink-0">切换标的</span>
        <select
          v-model="selectedId"
          @change="router.push(`/bidding/${selectedId}`)"
          class="apple-input max-w-xl font-medium truncate"
        >
          <option v-for="l in allListings" :key="l.id" :value="l.id">
            {{ l.code }} · {{ l.title }}（¥{{ Number(l.current_price).toLocaleString() }}）
          </option>
        </select>
      </div>
      <button @click="askValuationAdvisor" :disabled="aiAdvising" class="apple-btn-secondary bg-white w-full sm:w-auto">
        <Sparkles class="w-3.5 h-3.5 text-[#0071E3]" />
        <span>{{ aiAdvising ? '正在测算...' : '估值与出价精算参考' }}</span>
      </button>
    </div>

    <!-- Editorial Valuation Note -->
    <Transition name="fade">
      <div v-if="aiAdvice" class="apple-card p-5 sm:p-6 border-l-4 border-l-[#0071E3] space-y-2">
        <div class="flex justify-between items-center text-xs text-[#86868B]">
          <span class="font-semibold text-[#1D1D1F]">标的收益精算与阶梯出价参考</span>
          <span class="tabular-nums">{{ aiAdvice.latencyMs }}ms</span>
        </div>
        <div class="text-[13px] sm:text-[13.5px] text-[#1D1D1F] leading-relaxed whitespace-pre-wrap">{{ aiAdvice.text }}</div>
      </div>
    </Transition>

    <div v-if="detail" class="grid lg:grid-cols-12 gap-5 sm:gap-6">
      <!-- Main Trading Desk -->
      <div class="lg:col-span-8 space-y-5 sm:space-y-6">
        <div class="apple-card p-5 sm:p-7 space-y-5 sm:space-y-6">
          <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3.5 sm:gap-5">
            <div class="space-y-1.5 min-w-0">
              <div class="flex flex-wrap items-center gap-1.5 text-xs text-[#86868B] font-mono">
                <span>{{ detail.code }}</span>
                <span>·</span>
                <span>{{ detail.cert_no }}</span>
              </div>
              <h1 class="text-[19px] sm:text-xl md:text-[24px] font-semibold text-[#1D1D1F] tracking-tight leading-snug">{{ detail.title }}</h1>
            </div>

            <!-- Harmonious Cupertino Frosted Countdown & Status Capsule -->
            <div
              v-if="detail.status === 'bidding'"
              class="w-full sm:w-auto bg-[#F5F5F7]/95 border border-black/[0.05] px-4 sm:px-5 py-2.5 sm:py-3 rounded-2xl flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0"
            >
              <div class="text-[11px] text-[#6E6E73] font-medium inline-flex items-center gap-1.5">
                <span class="w-2 h-2 rounded-full bg-[#FF3B30] live-dot-red shrink-0"></span>
                <span>距本轮截止 · 末3分钟顺延</span>
              </div>
              <div class="text-[20px] sm:text-[22px] font-semibold text-[#1D1D1F] tabular-nums tracking-tight leading-none sm:mt-1.5">
                {{ remainText }}
              </div>
            </div>

            <div
              v-else-if="detail.status === 'deal_closed'"
              class="w-full sm:w-auto bg-[#EAF7EE]/85 border border-[#30D158]/20 px-4 sm:px-5 py-2.5 sm:py-3 rounded-2xl flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0"
            >
              <div class="text-[11px] text-[#1D8348] font-medium inline-flex items-center gap-1.5">
                <span class="w-2 h-2 rounded-full bg-[#30D158] shrink-0"></span>
                <span>竞价状态</span>
              </div>
              <div class="text-[15px] font-semibold text-[#1D8348] sm:mt-1">已成交结案</div>
            </div>

            <div
              v-else
              class="w-full sm:w-auto bg-[#0071E3]/[0.06] border border-[#0071E3]/15 px-4 sm:px-5 py-2.5 sm:py-3 rounded-2xl flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0"
            >
              <div class="text-[11px] text-[#0071E3] font-medium inline-flex items-center gap-1.5">
                <Clock class="w-3.5 h-3.5 shrink-0" />
                <span>当前阶段</span>
              </div>
              <div class="text-[15px] font-semibold text-[#0071E3] sm:mt-1">挂牌报名征集中</div>
            </div>
          </div>

          <div v-if="stopWarning" class="p-3.5 sm:p-4 rounded-2xl bg-[#FFF4E5] text-[#B45309] text-xs font-medium flex items-center gap-2">
            <AlertCircle class="w-4 h-4 shrink-0" />
            <span>{{ stopWarning }}</span>
          </div>

          <!-- Core Price & Metrics -->
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 bg-[#F5F5F7]/85 p-4 sm:p-5 rounded-[20px] border border-black/[0.03]">
            <div>
              <div class="text-[11px] sm:text-[11.5px] text-[#86868B]">当前最高报价</div>
              <div class="text-xl sm:text-2xl font-semibold text-[#D92D20] tabular-nums tracking-tight mt-1">
                ¥{{ Number(detail.current_price).toLocaleString() }}
              </div>
            </div>
            <div>
              <div class="text-[11px] sm:text-[11.5px] text-[#86868B]">起始价 / 阶梯</div>
              <div class="text-[13.5px] sm:text-[14px] font-semibold text-[#1D1D1F] tabular-nums mt-1.5">
                ¥{{ (detail.start_price / 10000).toFixed(1) }}万 / +{{ Number(detail.bid_step).toLocaleString() }}
              </div>
            </div>
            <div>
              <div class="text-[11px] sm:text-[11.5px] text-[#86868B]">交易保证金</div>
              <div class="text-[13.5px] sm:text-[14px] font-semibold text-[#1D1D1F] tabular-nums mt-1.5">
                ¥{{ Number(detail.deposit_amount).toLocaleString() }}
              </div>
            </div>
            <div>
              <div class="text-[11px] sm:text-[11.5px] text-[#86868B]">当前领先方</div>
              <div class="text-[13px] font-medium text-[#1D1D1F] mt-1.5 truncate">{{ detail.winner_name || '暂无出价' }}</div>
            </div>
          </div>

          <!-- Interactive Yield & Bid Simulator Slider -->
          <div class="space-y-4 pt-1">
            <div class="flex flex-wrap justify-between items-center gap-2.5 text-xs">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-[#86868B]">当前身份：</span>
                <span class="font-medium text-[#1D1D1F]">{{ sessionState.currentUser.name }}</span>
                <span
                  v-if="myEnrollment && ['frozen', 'paid', 'converted'].includes(myEnrollment.deposit_status)"
                  class="apple-badge bg-[#EAF7EE] text-[#1D8348]"
                >
                  <Check class="w-3 h-3" /> 保证金已冻结
                </span>
                <span v-else class="apple-badge bg-[#FEECEC] text-[#D92D20]">未激活保证金</span>
              </div>

              <button
                v-if="!myEnrollment || !['frozen', 'paid', 'converted'].includes(myEnrollment.deposit_status)"
                @click="enrollAndFreezeDeposit"
                class="apple-btn-primary w-full sm:w-auto"
              >
                <ShieldCheck class="w-4 h-4" />
                <span>缴纳并冻结保证金（¥{{ Number(detail.deposit_amount).toLocaleString() }}）</span>
              </button>
            </div>

            <div v-if="detail.status === 'bidding'" class="bg-[#F5F5F7]/85 p-4 sm:p-5 rounded-[20px] border border-black/[0.03] space-y-4">
              <div class="flex flex-wrap justify-between items-center gap-1.5 text-xs">
                <span class="font-medium text-[#6E6E73]">拟报价格与亩均成本试算</span>
                <div class="flex flex-wrap gap-3 sm:gap-4 tabular-nums">
                  <span>折合：<strong class="text-[#1D1D1F]">¥{{ unitPerMuYear }}/亩/年</strong></span>
                  <span>溢价：<strong class="text-[#0071E3]">+{{ premiumRate }}%</strong></span>
                </div>
              </div>

              <input
                type="range"
                v-model.number="customBid"
                :min="Number(detail.current_price) + Number(detail.bid_step)"
                :max="Number(detail.current_price) + Number(detail.bid_step) * 20"
                :step="Number(detail.bid_step)"
                class="w-full accent-[#0071E3] cursor-pointer"
              />

              <div class="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2.5 sm:gap-3">
                <div class="flex gap-2 min-w-0">
                  <button @click="placeBid(1)" class="apple-btn-primary flex-1 sm:flex-none px-3 sm:px-5 min-w-0">
                    <span class="truncate">报价 ¥{{ (Number(detail.current_price) + Number(detail.bid_step)).toLocaleString() }}</span>
                    <span class="hidden sm:inline">（+1阶梯）</span>
                  </button>
                  <button @click="placeBid(2)" class="apple-btn-secondary bg-white px-3 sm:px-3.5 shrink-0">+2阶梯</button>
                </div>

                <div class="flex items-center gap-2 min-w-0">
                  <input v-model.number="customBid" type="number" class="apple-input bg-white flex-1 sm:w-36 tabular-nums font-medium" />
                  <button @click="placeBid(0)" class="apple-btn-dark px-3.5 sm:px-4 shrink-0">确认自选价</button>
                </div>
              </div>
            </div>

            <div class="flex flex-wrap justify-between items-center gap-2 pt-2 text-xs">
              <button @click="active3d = detail" class="inline-flex items-center gap-1.5 text-[#0071E3] font-medium hover:underline">
                <Box class="w-4 h-4" />
                <span>查看宗地三维高程模型</span>
              </button>
              <button v-if="detail.status !== 'deal_closed'" @click="confirmDealAndCreateContract" class="apple-btn-secondary text-xs">
                <span>确认成交并生成合同</span>
              </button>
            </div>
          </div>
        </div>

        <GisMapPanel :listings="[detail]" height-class="h-[250px] sm:h-[300px]" @open3d="active3d = detail" />
      </div>

      <!-- Right Bid Feed & Attachments -->
      <div class="lg:col-span-4 space-y-6">
        <div class="apple-card p-6 space-y-4">
          <div class="flex justify-between items-center">
            <h3 class="font-semibold text-[15px] text-[#1D1D1F]">竞价记录与阶梯走势</h3>
            <span class="text-xs text-[#86868B] tabular-nums">共 {{ bids.length }} 次出价</span>
          </div>
          <!-- Apple Stocks Gradient Area Sparkline -->
          <div class="p-3 rounded-2xl bg-[#F5F5F7]/85 border border-black/[0.03]">
            <svg viewBox="0 0 300 72" class="w-full h-[68px]">
              <defs>
                <linearGradient id="bidAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#0071E3" stop-opacity="0.22" />
                  <stop offset="100%" stop-color="#0071E3" stop-opacity="0.0" />
                </linearGradient>
              </defs>
              <path v-if="bidAreaPath" :d="bidAreaPath" fill="url(#bidAreaGrad)" />
              <path :d="bidCurvePath" fill="none" stroke="#0071E3" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
              <circle
                v-for="(pt, idx) in bidChartCoords"
                :key="idx"
                :cx="pt.x"
                :cy="pt.y"
                :r="idx === bidChartCoords.length - 1 ? 3.8 : 2.2"
                :fill="idx === bidChartCoords.length - 1 ? '#0071E3' : '#ffffff'"
                stroke="#0071E3"
                stroke-width="1.6"
              />
            </svg>
          </div>

          <div class="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
            <div
              v-for="(b, idx) in bids"
              :key="b.id"
              :class="idx === 0 ? 'bg-[#0071E3]/[0.06] border-[#0071E3]/20' : 'bg-[#F5F5F7]/80 border-transparent'"
              class="p-3.5 rounded-2xl border flex justify-between items-center text-xs"
            >
              <div class="min-w-0 pr-2">
                <div class="font-medium text-[#1D1D1F] truncate flex items-center gap-1.5">
                  <span v-if="idx === 0" class="px-1.5 py-0.2 rounded bg-[#0071E3] text-white text-[10px] font-semibold">领先</span>
                  <span class="truncate">{{ b.user_name }}</span>
                </div>
                <div class="text-[11px] text-[#86868B] tabular-nums mt-0.5">
                  {{ b.created_at?.slice(11, 19) }}
                  <span v-if="b.extended_seconds > 0" class="text-[#D97706]"> · 顺延 {{ b.extended_seconds }}s</span>
                </div>
              </div>
              <div class="text-[14.5px] font-semibold tabular-nums shrink-0" :class="idx === 0 ? 'text-[#0071E3]' : 'text-[#1D1D1F]'">
                ¥{{ Number(b.amount).toLocaleString() }}
              </div>
            </div>
          </div>
        </div>

        <div class="apple-card p-6 space-y-3">
          <h4 class="font-semibold text-[15px] text-[#1D1D1F]">权属备案要件</h4>
          <div v-for="att in detail.attachments" :key="att" class="p-3 rounded-2xl bg-[#F5F5F7]/85 flex justify-between items-center text-xs">
            <span class="flex items-center gap-2 text-[#1D1D1F] font-medium truncate">
              <FileText class="w-4 h-4 text-[#86868B] shrink-0" />
              <span class="truncate">{{ att }}</span>
            </span>
            <span class="text-[#1D8348] font-medium text-[11px] shrink-0">已核验</span>
          </div>
        </div>
      </div>
    </div>

    <Parcel3DModal :parcel="active3d" @close="active3d = null" />
  </div>
</template>
