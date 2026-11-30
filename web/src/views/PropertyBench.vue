<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { Box, ShieldCheck, Plus, Upload } from 'lucide-vue-next';
import { apiGet, apiPost } from '../api/client';
import { sessionState, showToast, refreshWorkbenchSummary } from '../stores/session';
import GisMapPanel from '../components/GisMapPanel.vue';
import Parcel3DModal from '../components/Parcel3DModal.vue';
import CertificateModal from '../components/CertificateModal.vue';

const activeTab = ref<'parcels' | 'trades' | 'demands' | 'finance'>('parcels');
const sections = [
  { key: 'parcels', label: '产权档案' },
  { key: 'trades', label: '交易与鉴证' },
  { key: 'demands', label: '供需与预挂牌' },
  { key: 'finance', label: '抵押与他项权证' },
] as const;
const parcels = ref<any[]>([]);
const certificates = ref<any[]>([]);
const workbench = ref<any>({ enrollments: [], contracts: [] });
const extras = ref<any>({ supplyDemands: [], loans: [] });
const active3d = ref<any | null>(null);
const activeCert = ref<any | null>(null);

// 我的工作台分类筛选 (第2/3/4/5项: 按竞拍/协议/预挂牌 & 待审核/待支付/待签署筛选)
const tradeModeFilter = ref('');
const todoStateFilter = ref('');

const filteredEnrollments = computed(() => {
  return (workbench.value.enrollments || []).filter((e: any) => {
    if (tradeModeFilter.value && e.trade_mode !== tradeModeFilter.value) return false;
    if (todoStateFilter.value === 'pending_audit' && e.audit_status !== 'pending') return false;
    if (todoStateFilter.value === 'unpaid' && e.deposit_status !== 'unpaid') return false;
    if (todoStateFilter.value === 'done' && e.deposit_status === 'unpaid') return false;
    return true;
  });
});

const demandForm = reactive({
  type: 'demand',
  title: '',
  category: '农村土地经营权',
  regionName: '历城区',
  areaMu: 120,
  budgetPrice: 960000,
  contactName: '绿源合作社张社长',
  contactPhone: '139****8801',
});

const loanForm = reactive({
  parcelId: 'P-2026-001',
  bankName: '山东农商银行·产权绿色金融专窗',
  loanAmount: 950000,
  termMonths: 36,
});

async function loadAll() {
  const [pRes, cRes, wRes, eRes] = await Promise.all([
    apiGet('/api/parcels'),
    apiGet('/api/certificates'),
    apiGet(`/api/workbench/summary?userId=${encodeURIComponent(sessionState.currentUser.id)}`),
    apiGet('/api/property-bench/extras'),
  ]);
  parcels.value = pRes.parcels || [];
  certificates.value = cRes.certificates || [];
  workbench.value = wRes;
  extras.value = eRes;
}

async function uploadPaymentVoucher(enrollmentId: string) {
  const vno = `VOUCHER-${Date.now().toString().slice(-6)}`;
  await apiPost(`/api/enrollments/${enrollmentId}/pay-deposit`, { voucherNo: vno });
  showToast(`已上传打款凭证（${vno}）并冻结保证金`);
  await refreshWorkbenchSummary();
  await loadAll();
}

async function openEncumbranceCert(loanId: string) {
  const res = await apiGet(`/api/finance/loans/${loanId}/certificate`);
  activeCert.value = res.certificate;
}

async function publishDemand() {
  if (!demandForm.title.trim()) {
    showToast('请填写供需意向标题');
    return;
  }
  await apiPost('/api/supply-demands', demandForm);
  demandForm.title = '';
  showToast('供需意向已登记至空间地图');
  await loadAll();
}

async function applyMortgageLoan() {
  const res = await apiPost('/api/finance/loans', {
    ...loanForm,
    applicantId: sessionState.currentUser.id,
    applicantName: sessionState.currentUser.name,
  });
  showToast(`已生成授信方案与电子他项权证：${res.encumbranceCertNo}`);
  await loadAll();
}

watch(
  () => sessionState.currentUser.id,
  () => loadAll()
);
onMounted(() => loadAll());
</script>

<template>
  <div class="space-y-5 sm:space-y-7">
    <header class="flex flex-col gap-4 border-b border-[#dce5dc] pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 class="work-title">我的产权</h1>
        <p class="work-subtitle">查看宗地档案、交易待办和电子权证。</p>
      </div>
      <div class="min-w-0 text-sm">
        <div class="font-semibold text-[#173d2e]">{{ sessionState.currentUser.name }}</div>
        <div class="mt-1 text-xs tabular-nums text-[#526659]">{{ sessionState.currentUser.region_name }} · {{ sessionState.currentUser.phone }}</div>
      </div>
    </header>

    <nav aria-label="产权工作台" class="grid grid-cols-2 gap-2 sm:flex">
      <button
        v-for="section in sections"
        :key="section.key"
        type="button"
        :aria-pressed="activeTab === section.key"
        @click="activeTab = section.key"
        class="min-h-11 rounded-md border border-[#dce5dc] bg-white px-3 py-2 text-sm font-semibold text-[#345246] hover:bg-[#edf5ed] aria-pressed:border-[#08644d] aria-pressed:bg-[#08644d] aria-pressed:text-white sm:px-5"
      >
        {{ section.label }}
      </button>
    </nav>

    <!-- 1. 产权档案 -->
    <div v-if="activeTab === 'parcels'" class="space-y-5 sm:space-y-6">
      <div class="flex flex-wrap items-baseline justify-between gap-2">
        <h2 class="work-panel-title">宗地分布</h2>
        <span class="text-sm text-[#526659]">{{ parcels.length }} 宗</span>
      </div>
      <GisMapPanel :parcels="parcels" height-class="h-[260px] sm:h-[340px]" @open3d="(p) => (active3d = p)" />
      <h2 class="work-panel-title">宗地档案</h2>
      <div class="grid md:grid-cols-2 gap-4 sm:gap-5">
        <div v-for="p in parcels" :key="p.id" class="apple-card apple-card-hover p-5 sm:p-6 space-y-4">
          <div class="flex justify-between items-start gap-3">
            <div class="min-w-0">
              <span class="text-xs font-semibold text-[#08644d]">{{ p.category }}</span>
              <h3 class="font-semibold text-[16px] text-[#173d2e] mt-1">{{ p.title }}</h3>
              <div class="text-xs text-[#526659] mt-0.5 break-words">{{ p.cert_no }}</div>
            </div>
            <button @click="active3d = p" class="apple-btn-secondary py-1.5 text-xs shrink-0">
              <Box class="w-3.5 h-3.5" />
              <span>三维模型</span>
            </button>
          </div>
          <div class="grid grid-cols-3 gap-2 border-y border-[#e0e9df] bg-[#f5f8f3] px-3 py-3 text-xs">
            <div>
              <div class="text-[#86868B]">核定面积</div>
              <div class="font-semibold text-[#1D1D1F] tabular-nums mt-0.5">{{ p.area_mu }} 亩</div>
            </div>
            <div>
              <div class="text-[#86868B]">空间估值</div>
              <div class="font-semibold text-[#1D1D1F] tabular-nums mt-0.5">¥{{ (p.assessed_value / 10000).toFixed(1) }} 万</div>
            </div>
            <div>
              <div class="text-[#86868B]">权属状态</div>
              <div class="font-semibold text-[#1D1D1F] mt-0.5">{{ p.status }}</div>
            </div>
          </div>
          <div class="space-y-1.5 pt-1 text-xs">
            <div class="text-[#86868B] font-medium">权属变更记录</div>
            <div v-for="(h, i) in p.history" :key="i" class="text-[#526659] flex flex-wrap justify-between gap-x-3 gap-y-1">
              <span>{{ h.date }} · {{ h.event }}</span>
              <span class="text-[#86868B]">{{ h.actor }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 2. 我的工作台、打款凭证上传、合同与鉴证书 (第2-5/21-23项) -->
    <div v-if="activeTab === 'trades'" class="grid items-start gap-5 lg:grid-cols-2">
      <section class="apple-card min-w-0 p-4 sm:p-6 space-y-4">
        <div class="flex flex-wrap justify-between items-center gap-2">
          <h2 class="work-panel-title">交易待办</h2>
          <div class="flex flex-wrap gap-2 text-xs">
            <select v-model="tradeModeFilter" aria-label="交易类型" class="apple-input min-h-10 px-2.5 w-auto text-xs">
              <option value="">全部类型</option>
              <option value="auction">竞拍项目</option>
              <option value="agreement">协议项目</option>
              <option value="pre_listing">预挂牌</option>
            </select>
            <select v-model="todoStateFilter" aria-label="交易状态" class="apple-input min-h-10 px-2.5 w-auto text-xs">
              <option value="">全部状态</option>
              <option value="pending_audit">待审核</option>
              <option value="unpaid">待支付凭证</option>
              <option value="done">已缴激活</option>
            </select>
          </div>
        </div>

        <p v-if="!filteredEnrollments.length" class="border-t border-[#e0e9df] py-4 text-sm text-[#526659]">没有符合当前条件的交易待办。</p>
        <div v-for="e in filteredEnrollments" :key="e.id" class="border-t border-[#e0e9df] px-1 pt-4 text-xs space-y-2">
          <div class="flex justify-between items-start gap-2">
            <div class="font-semibold text-[13.5px] text-[#1D1D1F]">{{ e.listing_title }}</div>
            <span class="apple-badge bg-white text-[#6E6E73] shrink-0">{{ e.trade_mode }}</span>
          </div>
          <div class="flex flex-wrap justify-between items-center gap-2 text-[#6E6E73] tabular-nums">
            <span>审核进度：{{ e.audit_status }} · 保证金 ¥{{ Number(e.deposit_amount).toLocaleString() }}（{{ e.deposit_status }}）</span>
            <button v-if="e.deposit_status === 'unpaid'" @click="uploadPaymentVoucher(e.id)" class="apple-btn-primary py-1 px-3 text-xs">
              <Upload class="w-3 h-3" />
              <span>上传打款凭证</span>
            </button>
          </div>
        </div>
      </section>

      <section class="apple-card min-w-0 p-4 sm:p-6 space-y-4">
        <h2 class="work-panel-title">交易鉴证书与合同</h2>
        <p v-if="!certificates.length" class="border-t border-[#e0e9df] py-4 text-sm text-[#526659]">暂无交易鉴证书。</p>
        <div
          v-for="c in certificates"
          :key="c.id"
          class="border-t border-[#e0e9df] pt-4 flex flex-col xl:flex-row xl:justify-between xl:items-center gap-3"
        >
          <div class="text-xs space-y-1 min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-semibold text-[#08644d]">{{ c.cert_no }}</span>
              <span class="apple-badge bg-[#EAF7EE] text-[#1D8348]">{{ c.status === 'valid' ? '生效中' : '已过期' }}</span>
            </div>
            <div class="font-semibold text-[13.5px] text-[#1D1D1F] truncate">{{ c.title }}</div>
            <div class="text-[#6E6E73] tabular-nums">
              {{ c.transferee }} · ¥{{ Number(c.amount).toLocaleString() }} · 有效至 {{ c.expires_at?.slice(0, 10) }}
            </div>
          </div>
          <button @click="activeCert = c" class="apple-btn-secondary py-1.5 text-xs w-full sm:w-auto shrink-0">
            <ShieldCheck class="w-3.5 h-3.5" />
            <span>调阅/邮寄</span>
          </button>
        </div>
      </section>
    </div>

    <!-- 3. 供需发布 -->
    <div v-if="activeTab === 'demands'" class="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <section class="apple-card min-w-0 p-4 sm:p-6 space-y-3.5 text-sm">
        <h2 class="work-panel-title">发布供需意向</h2>
        <label class="block space-y-1">
          <span>意向类型</span>
          <select v-model="demandForm.type" class="apple-input">
          <option value="demand">求购 / 求租需求</option>
          <option value="supply">产权供应 / 预挂牌登记</option>
          </select>
        </label>
        <label class="block space-y-1">
          <span>意向标题</span>
          <input v-model="demandForm.title" placeholder="例如：求租连片150亩林果地" class="apple-input" />
        </label>
        <div class="grid grid-cols-2 gap-2.5">
          <label class="space-y-1">
            <span>面积（亩）</span>
            <input v-model.number="demandForm.areaMu" type="number" class="apple-input tabular-nums" />
          </label>
          <label class="space-y-1">
            <span>预算（元）</span>
            <input v-model.number="demandForm.budgetPrice" type="number" class="apple-input tabular-nums" />
          </label>
        </div>
        <button @click="publishDemand" class="w-full apple-btn-primary">
          <Plus class="w-4 h-4" />
          <span>标注地图并发布</span>
        </button>
      </section>
      <section class="apple-card min-w-0 p-4 sm:p-6 space-y-4">
        <h2 class="work-panel-title">已发布的供需意向</h2>
        <p v-if="!extras.supplyDemands?.length" class="border-t border-[#e0e9df] py-4 text-sm text-[#526659]">暂无已发布的供需意向。</p>
        <div v-for="sd in extras.supplyDemands" :key="sd.id" class="border-t border-[#e0e9df] pt-4 flex flex-wrap justify-between items-start gap-x-4 gap-y-2">
          <div class="space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <span
                :class="sd.type === 'demand' ? 'bg-[#e8f3ea] text-[#08644d]' : 'bg-[#f6eee1] text-[#735023]'"
                class="apple-badge"
              >
                {{ sd.type === 'demand' ? '求购' : '预供应' }}
              </span>
              <span class="font-semibold text-[14.5px] text-[#1D1D1F]">{{ sd.title }}</span>
            </div>
            <div class="text-xs text-[#6E6E73] tabular-nums">
              {{ sd.region_name }} · {{ sd.category }} · {{ sd.area_mu }} 亩 · {{ sd.contact_name }}（{{ sd.contact_phone }}）
            </div>
          </div>
          <div class="text-base font-semibold text-[#1D1D1F] tabular-nums shrink-0">¥{{ (sd.budget_price / 10000).toFixed(1) }} 万</div>
        </div>
      </section>
    </div>

    <!-- 4. 抵押融资与电子他项权证 (第26-28项) -->
    <div v-if="activeTab === 'finance'" class="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <section class="apple-card min-w-0 p-4 sm:p-6 space-y-3.5 text-sm">
        <h2 class="work-panel-title">申请产权抵押融资</h2>
        <div>
          <label for="loan-parcel" class="block mb-1">拟抵押宗地</label>
          <select id="loan-parcel" v-model="loanForm.parcelId" class="apple-input">
            <option v-for="p in parcels" :key="p.id" :value="p.id">
              {{ p.title }}（评估 ¥{{ (p.assessed_value / 10000).toFixed(1) }}万）
            </option>
          </select>
        </div>
        <div>
          <label for="loan-bank" class="block mb-1">合作银行</label>
          <input id="loan-bank" v-model="loanForm.bankName" class="apple-input" />
        </div>
        <div class="grid grid-cols-2 gap-2.5">
          <div>
            <label for="loan-amount" class="block mb-1">申请额度（元）</label>
            <input id="loan-amount" v-model.number="loanForm.loanAmount" type="number" class="apple-input tabular-nums" />
          </div>
          <div>
            <label for="loan-term" class="block mb-1">期限（月）</label>
            <input id="loan-term" v-model.number="loanForm.termMonths" type="number" class="apple-input tabular-nums" />
          </div>
        </div>
        <button @click="applyMortgageLoan" class="w-full apple-btn-primary">提交评估并核发他项权证</button>
      </section>

      <section class="apple-card min-w-0 p-4 sm:p-6 space-y-4">
        <h2 class="work-panel-title">融资记录与权证</h2>
        <p v-if="!extras.loans?.length" class="border-t border-[#e0e9df] py-4 text-sm text-[#526659]">暂无融资记录。</p>
        <div v-for="ln in extras.loans" :key="ln.id" class="border-t border-[#e0e9df] pt-4 space-y-4 text-xs">
          <div class="flex flex-wrap justify-between items-start gap-4">
            <div class="space-y-1">
              <div class="text-[#1D8348] font-medium">{{ ln.encumbrance_cert_no }}</div>
              <div class="font-semibold text-[15px] text-[#1D1D1F]">{{ ln.parcel_title }}</div>
              <div class="text-[#6E6E73]">{{ ln.bank_name }} · {{ ln.status === 'pledging' ? '抵押存续中' : '已解押' }}</div>
            </div>
            <div class="flex flex-wrap items-center gap-3">
              <div>
                <div class="text-[#86868B]">授信额度</div>
                <div class="text-xl font-semibold text-[#1D1D1F] tabular-nums mt-0.5">¥{{ Number(ln.loan_amount).toLocaleString() }}</div>
              </div>
              <button @click="openEncumbranceCert(ln.id)" class="apple-btn-secondary py-1.5 text-xs">
                <ShieldCheck class="w-3.5 h-3.5 text-[#1D8348]" />
                <span>电子他项权证</span>
              </button>
            </div>
          </div>
          <div class="grid sm:grid-cols-3 gap-2.5 pt-2 border-t border-[#e0e9df]">
            <div v-for="rp in ln.repaymentPlan" :key="rp.period" class="bg-[#f5f8f3] p-3 rounded-md tabular-nums">
              <div class="font-medium text-[#1D1D1F]">{{ rp.period }}</div>
              <div class="text-[#6E6E73] mt-0.5">¥{{ (rp.principal + rp.interest).toLocaleString() }} · {{ rp.status }}</div>
            </div>
          </div>
        </div>
      </section>
    </div>

    <Parcel3DModal :parcel="active3d" @close="active3d = null" />
    <CertificateModal :cert="activeCert" @close="activeCert = null" />
  </div>
</template>
