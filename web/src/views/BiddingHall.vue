<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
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
    Number(detail.value.current_price) /
    Math.max(0.1, Number(detail.value.area_mu)) /
    Math.max(1, Number(detail.value.lease_years))
  ).toFixed(2);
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

async function askSub2ApiAdvisor() {
  if (!detail.value) return;
  aiAdvising.value = true;
  try {
    aiAdvice.value = await apiPost(`/api/listings/${detail.value.id}/ai-advisor`);
    showToast(`Sub2API 竞价博弈精算完成（${aiAdvice.value.latencyMs}ms）`);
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
  showToast('保证金已在线冻结并激活竞买号牌，现在可直接出价！');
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
        ? `出价成功 ¥${targetAmt.toLocaleString()}！触发最后3分钟限时保护，倒计时已自动顺延 180 秒！`
        : `出价成功！当前最高报价 ¥${targetAmt.toLocaleString()}`
    );
    await loadDetail(detail.value.id);
  } catch (err: any) {
    showToast(err.message);
  }
}

async function confirmDealAndCreateContract() {
  if (!detail.value) return;
  const res = await apiPost(`/api/listings/${detail.value.id}/close-deal`, {});
  showToast(`已落槌成交并生成GIS坐标关联合同（${res.contractNo}），请前往【交易工作台】盖章签发电子鉴证书！`);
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
  <div class="space-y-5">
    <div class="bg-white p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-2 text-sm">
        <span class="font-bold text-slate-900">⚡ 实时电子竞价与动态博弈看板：</span>
        <select
          v-model="selectedId"
          @change="router.push(`/bidding/${selectedId}`)"
          class="px-3 py-1.5 border border-slate-300 rounded-lg text-sm bg-white font-medium"
        >
          <option v-for="l in allListings" :key="l.id" :value="l.id">
            [{{ l.code }}] {{ l.title }}（¥{{ Number(l.current_price).toLocaleString() }}）
          </option>
        </select>
      </div>
      <button
        @click="askSub2ApiAdvisor"
        :disabled="aiAdvising"
        class="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-indigo-700 to-purple-700 text-white text-xs font-bold hover:opacity-95 disabled:opacity-50"
      >
        {{ aiAdvising ? '🧠 稳定不降智精算中...' : '🧠 Sub2API 竞价博弈与止价精算参谋' }}
      </button>
    </div>

    <!-- Sub2API 实时竞价博弈精算研判面板 -->
    <div v-if="aiAdvice" class="bg-slate-900 text-slate-100 rounded-2xl p-4 border border-indigo-400/40 shadow-lg space-y-2 text-xs">
      <div class="flex flex-wrap justify-between items-center text-[11px] text-emerald-300 font-mono border-b border-slate-700 pb-1.5">
        <span>🤖 Sub2API 竞价博弈参谋（{{ aiAdvice.groupName }} · {{ aiAdvice.model }}）</span>
        <span>耗时 {{ aiAdvice.latencyMs }}ms · ReqID:{{ aiAdvice.requestId?.slice(0, 12) }}</span>
      </div>
      <div class="whitespace-pre-wrap leading-relaxed">{{ aiAdvice.text }}</div>
    </div>

    <div v-if="detail" class="grid lg:grid-cols-3 gap-5">
      <div class="lg:col-span-2 space-y-4">
        <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div class="flex flex-wrap justify-between items-start gap-3">
            <div>
              <div class="text-xs text-slate-500">标的编号：{{ detail.code }} ｜ 权证号：{{ detail.cert_no }}</div>
              <h2 class="text-xl font-bold text-slate-900 mt-1">{{ detail.title }}</h2>
            </div>
            <div class="bg-slate-900 text-white px-4 py-2 rounded-xl text-right">
              <div class="text-[10px] text-amber-300">限时竞价剩余时间（末3分钟出价自动顺延）</div>
              <div class="font-mono text-xl font-bold text-amber-400">{{ remainText }}</div>
            </div>
          </div>

          <div v-if="stopWarning" class="p-3 rounded-xl bg-red-50 border border-red-300 text-red-700 text-xs font-semibold">
            🚨 动态博弈止价预警：{{ stopWarning }}
          </div>

          <div class="grid sm:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
            <div>
              <div class="text-xs text-slate-500">当前最高报价</div>
              <div class="text-2xl font-extrabold text-red-600 mt-0.5">¥{{ Number(detail.current_price).toLocaleString() }}</div>
              <div class="text-[11px] text-slate-500 mt-0.5">折合 ¥{{ unitPerMuYear }}/亩/年</div>
            </div>
            <div>
              <div class="text-xs text-slate-500">起始挂牌价 / 加价幅度</div>
              <div class="text-sm font-bold text-slate-800 mt-1">
                ¥{{ Number(detail.start_price).toLocaleString() }} / +¥{{ Number(detail.bid_step).toLocaleString() }}
              </div>
            </div>
            <div>
              <div class="text-xs text-slate-500">法定保证金（自动核算）</div>
              <div class="text-sm font-bold text-gov-600 mt-1">¥{{ Number(detail.deposit_amount).toLocaleString() }}</div>
            </div>
            <div>
              <div class="text-xs text-slate-500">当前领先竞买人</div>
              <div class="text-xs font-bold text-emerald-700 mt-1 line-clamp-2">{{ detail.winner_name || '虚位以待' }}</div>
            </div>
          </div>

          <div class="p-4 rounded-xl border border-blue-100 bg-blue-50/50 space-y-3">
            <div class="flex flex-wrap justify-between items-center gap-2 text-xs">
              <div>
                当前登录竞买主体：<b>{{ sessionState.currentUser.name }}</b> ｜ 保证金状态：
                <span
                  v-if="myEnrollment && ['frozen', 'paid', 'converted'].includes(myEnrollment.deposit_status)"
                  class="text-emerald-700 font-bold"
                >
                  ✔ 已缴纳冻结（凭证 {{ myEnrollment.voucher_no }}）
                </span>
                <span v-else class="text-red-600 font-bold">✖ 未缴纳激活</span>
              </div>
              <button
                v-if="!myEnrollment || !['frozen', 'paid', 'converted'].includes(myEnrollment.deposit_status)"
                @click="enrollAndFreezeDeposit"
                class="px-3.5 py-1.5 bg-amber-600 text-white rounded-lg hover:bg-amber-700 font-semibold"
              >
                💳 一键报名并在线冻结保证金（¥{{ Number(detail.deposit_amount).toLocaleString() }}）
              </button>
            </div>

            <div v-if="detail.status === 'bidding'" class="flex flex-wrap items-center gap-2.5 pt-1">
              <button @click="placeBid(1)" class="px-4 py-2 bg-red-600 text-white text-sm font-bold rounded-lg hover:bg-red-700 shadow-sm">
                🔥 立即加价 +1 阶梯（¥{{ (Number(detail.current_price) + Number(detail.bid_step)).toLocaleString() }}）
              </button>
              <button @click="placeBid(2)" class="px-3.5 py-2 bg-orange-600 text-white text-xs font-bold rounded-lg hover:bg-orange-700">
                +2 阶梯快出
              </button>
              <div class="flex items-center gap-1.5 ml-auto">
                <input v-model.number="customBid" type="number" class="w-36 px-2.5 py-1.5 border rounded-lg text-sm bg-white" />
                <button @click="placeBid(0)" class="px-3 py-1.5 bg-gov-600 text-white text-xs font-semibold rounded-lg hover:bg-gov-700">
                  自定义报价
                </button>
              </div>
            </div>

            <div class="flex justify-between items-center pt-2 border-t border-blue-100 text-xs">
              <button @click="active3d = detail" class="text-emerald-700 font-semibold hover:underline">🏔 打开 3D 宗地模型核验四至界址</button>
              <button
                v-if="detail.status !== 'deal_closed'"
                @click="confirmDealAndCreateContract"
                class="px-3 py-1.5 bg-slate-900 text-white rounded-lg hover:bg-slate-800"
              >
                🔨 （管理员/演示）确认落槌成交并生成GIS电子合同 →
              </button>
            </div>
          </div>
        </div>

        <GisMapPanel :listings="[detail]" height-class="h-[290px]" @open3d="active3d = detail" />
      </div>

      <div class="space-y-4">
        <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <h3 class="font-bold text-sm text-slate-900 mb-3">📈 实时竞价博弈出价记录（{{ bids.length }} 次）</h3>
          <div class="space-y-2 max-h-[360px] overflow-y-auto pr-1">
            <div
              v-for="(b, idx) in bids"
              :key="b.id"
              :class="idx === 0 ? 'bg-red-50 border-red-200' : 'bg-slate-50 border-slate-200'"
              class="p-2.5 rounded-lg border text-xs flex justify-between items-center"
            >
              <div>
                <div class="font-bold text-slate-900">
                  <span v-if="idx === 0" class="text-red-600 mr-1">[领先]</span>{{ b.user_name }}
                </div>
                <div class="text-[11px] text-slate-400 mt-0.5">
                  {{ b.created_at?.slice(11, 19) }}
                  <span v-if="b.extended_seconds > 0" class="text-amber-600 font-medium">· 触发延时+{{ b.extended_seconds }}s</span>
                </div>
              </div>
              <div class="text-sm font-extrabold" :class="idx === 0 ? 'text-red-600' : 'text-slate-700'">
                ¥{{ Number(b.amount).toLocaleString() }}
              </div>
            </div>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm text-xs space-y-2">
          <h4 class="font-bold text-sm text-slate-900">📎 标的权属备案与公示附件</h4>
          <div v-for="att in detail.attachments" :key="att" class="p-2 rounded bg-slate-50 border flex justify-between items-center">
            <span>📄 {{ att }}</span>
            <span class="text-emerald-600 font-medium">已防篡改核验</span>
          </div>
        </div>
      </div>
    </div>

    <Parcel3DModal :parcel="active3d" @close="active3d = null" />
  </div>
</template>
