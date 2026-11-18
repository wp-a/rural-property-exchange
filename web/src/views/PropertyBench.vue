<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { Box, ShieldCheck, Plus, Upload } from 'lucide-vue-next';
import { apiGet, apiPost } from '../api/client';
import { sessionState, showToast, refreshWorkbenchSummary } from '../stores/session';
import GisMapPanel from '../components/GisMapPanel.vue';
import Parcel3DModal from '../components/Parcel3DModal.vue';
import CertificateModal from '../components/CertificateModal.vue';

const activeTab = ref<'parcels' | 'trades' | 'demands' | 'finance'>('parcels');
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
  <div class="space-y-6">
    <!-- 用户个人中心实名主体概览条 (第2/5项) -->
    <div class="apple-card p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 sm:gap-4">
      <div class="flex items-center gap-3">
        <div class="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#1D1D1F] text-white flex items-center justify-center font-semibold text-sm sm:text-base shrink-0">
          {{ sessionState.currentUser.name.slice(0, 1) }}
        </div>
        <div class="min-w-0">
          <div class="font-semibold text-[14.5px] sm:text-[15px] text-[#1D1D1F] truncate">{{ sessionState.currentUser.name }}</div>
          <div class="text-xs text-[#86868B] tabular-nums truncate">
            {{ sessionState.currentUser.region_name }} · {{ sessionState.currentUser.phone }}
          </div>
        </div>
      </div>

      <div class="apple-segmented w-full lg:w-auto">
        <button
          v-for="t in [
            { key: 'parcels', label: '我的产权' },
            { key: 'trades', label: '工作台与鉴证' },
            { key: 'demands', label: '供需与预挂牌' },
            { key: 'finance', label: '抵押与他项权证' },
          ]"
          :key="t.key"
          @click="activeTab = t.key as any"
          :class="activeTab === t.key ? 'apple-seg-btn-active' : ''"
          class="apple-seg-btn"
        >
          {{ t.label }}
        </button>
      </div>
    </div>

    <!-- 1. 产权档案 -->
    <div v-if="activeTab === 'parcels'" class="space-y-5 sm:space-y-6">
      <GisMapPanel :parcels="parcels" height-class="h-[260px] sm:h-[340px]" @open3d="(p) => (active3d = p)" />
      <div class="grid md:grid-cols-2 gap-4 sm:gap-5">
        <div v-for="p in parcels" :key="p.id" class="apple-card apple-card-hover p-4.5 sm:p-6 space-y-4">
          <div class="flex justify-between items-start gap-3">
            <div>
              <span class="text-[11px] px-2.5 py-0.5 rounded-full bg-[#F5F5F7] text-[#6E6E73] font-medium">{{ p.category }}</span>
              <h4 class="font-semibold text-[16px] text-[#1D1D1F] mt-2">{{ p.title }}</h4>
              <div class="text-xs text-[#86868B] mt-0.5">{{ p.cert_no }}</div>
            </div>
            <button @click="active3d = p" class="apple-btn-secondary py-1.5 text-xs shrink-0">
              <Box class="w-3.5 h-3.5" />
              <span>三维模型</span>
            </button>
          </div>
          <div class="grid grid-cols-3 gap-3 bg-[#F5F5F7] p-3.5 rounded-2xl text-xs">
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
            <div v-for="(h, i) in p.history" :key="i" class="text-[#6E6E73] flex justify-between">
              <span>{{ h.date }} · {{ h.event }}</span>
              <span class="text-[#86868B]">{{ h.actor }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 2. 我的工作台、打款凭证上传、合同与鉴证书 (第2-5/21-23项) -->
    <div v-if="activeTab === 'trades'" class="grid lg:grid-cols-2 gap-6">
      <div class="apple-card p-6 space-y-4">
        <div class="flex flex-wrap justify-between items-center gap-2">
          <h3 class="font-semibold text-[16px] text-[#1D1D1F]">我的交易与待办工作台</h3>
          <div class="flex gap-2 text-xs">
            <select v-model="tradeModeFilter" class="apple-input py-1 px-2.5 w-auto text-xs">
              <option value="">全部类型</option>
              <option value="auction">竞拍项目</option>
              <option value="agreement">协议项目</option>
              <option value="pre_listing">预挂牌</option>
            </select>
            <select v-model="todoStateFilter" class="apple-input py-1 px-2.5 w-auto text-xs">
              <option value="">全部状态</option>
              <option value="pending_audit">待审核</option>
              <option value="unpaid">待支付凭证</option>
              <option value="done">已缴激活</option>
            </select>
          </div>
        </div>

        <div v-for="e in filteredEnrollments" :key="e.id" class="p-4 rounded-2xl bg-[#F5F5F7] text-xs space-y-2">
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
      </div>

      <div class="apple-card p-4.5 sm:p-6 space-y-4">
        <h3 class="font-semibold text-[16px] text-[#1D1D1F]">交易鉴证书与合同签署状态</h3>
        <div
          v-for="c in certificates"
          :key="c.id"
          class="p-4 rounded-2xl border border-black/[0.06] bg-[#FFFCF7] flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3"
        >
          <div class="text-xs space-y-1 min-w-0">
            <div class="flex items-center gap-2">
              <span class="font-semibold text-[#B91C1C]">{{ c.cert_no }}</span>
              <span class="apple-badge bg-[#EAF7EE] text-[#1D8348]">{{ c.status === 'valid' ? '生效中' : '已过期' }}</span>
            </div>
            <div class="font-semibold text-[13.5px] text-[#1D1D1F] truncate">{{ c.title }}</div>
            <div class="text-[#6E6E73] tabular-nums">
              {{ c.transferee }} · ¥{{ Number(c.amount).toLocaleString() }} · 有效至 {{ c.expires_at?.slice(0, 10) }}
            </div>
          </div>
          <button @click="activeCert = c" class="apple-btn-dark py-1.5 text-xs w-full sm:w-auto shrink-0">
            <ShieldCheck class="w-3.5 h-3.5" />
            <span>调阅/邮寄</span>
          </button>
        </div>
      </div>
    </div>

    <!-- 3. 供需发布 -->
    <div v-if="activeTab === 'demands'" class="grid lg:grid-cols-3 gap-6">
      <div class="apple-card p-6 space-y-3.5 text-xs">
        <h3 class="font-semibold text-[15px] text-[#1D1D1F]">发布供需或预挂牌意向</h3>
        <select v-model="demandForm.type" class="apple-input">
          <option value="demand">求购 / 求租需求</option>
          <option value="supply">产权供应 / 预挂牌登记</option>
        </select>
        <input v-model="demandForm.title" placeholder="意向标题（如：求租连片150亩林果地）" class="apple-input" />
        <div class="grid grid-cols-2 gap-2.5">
          <input v-model.number="demandForm.areaMu" type="number" placeholder="面积(亩)" class="apple-input tabular-nums" />
          <input v-model.number="demandForm.budgetPrice" type="number" placeholder="预算(元)" class="apple-input tabular-nums" />
        </div>
        <button @click="publishDemand" class="w-full apple-btn-primary">
          <Plus class="w-4 h-4" />
          <span>标注地图并发布</span>
        </button>
      </div>
      <div class="lg:col-span-2 space-y-3">
        <div v-for="sd in extras.supplyDemands" :key="sd.id" class="apple-card p-5 flex justify-between items-center gap-4">
          <div class="space-y-1">
            <div class="flex items-center gap-2">
              <span
                :class="sd.type === 'demand' ? 'bg-[#0071E3]/10 text-[#0071E3]' : 'bg-[#30D158]/15 text-[#1D8348]'"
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
      </div>
    </div>

    <!-- 4. 抵押融资与电子他项权证 (第26-28项) -->
    <div v-if="activeTab === 'finance'" class="grid lg:grid-cols-3 gap-6">
      <div class="apple-card p-6 space-y-3.5 text-xs">
        <h3 class="font-semibold text-[15px] text-[#1D1D1F]">申请产权抵押融资</h3>
        <div>
          <label class="text-[#86868B] block mb-1">选择拟抵押宗地</label>
          <select v-model="loanForm.parcelId" class="apple-input">
            <option v-for="p in parcels" :key="p.id" :value="p.id">
              {{ p.title }}（评估 ¥{{ (p.assessed_value / 10000).toFixed(1) }}万）
            </option>
          </select>
        </div>
        <div>
          <label class="text-[#86868B] block mb-1">合作银行</label>
          <input v-model="loanForm.bankName" class="apple-input" />
        </div>
        <div class="grid grid-cols-2 gap-2.5">
          <div>
            <label class="text-[#86868B] block mb-1">申请额度(元)</label>
            <input v-model.number="loanForm.loanAmount" type="number" class="apple-input tabular-nums" />
          </div>
          <div>
            <label class="text-[#86868B] block mb-1">期限(月)</label>
            <input v-model.number="loanForm.termMonths" type="number" class="apple-input tabular-nums" />
          </div>
        </div>
        <button @click="applyMortgageLoan" class="w-full apple-btn-primary">提交评估并核发他项权证</button>
      </div>

      <div class="lg:col-span-2 space-y-4">
        <div v-for="ln in extras.loans" :key="ln.id" class="apple-card p-6 space-y-4 text-xs">
          <div class="flex flex-wrap justify-between items-start gap-4">
            <div class="space-y-1">
              <div class="text-[#1D8348] font-medium">{{ ln.encumbrance_cert_no }}</div>
              <div class="font-semibold text-[15px] text-[#1D1D1F]">{{ ln.parcel_title }}</div>
              <div class="text-[#6E6E73]">{{ ln.bank_name }} · {{ ln.status === 'pledging' ? '抵押存续中' : '已解押' }}</div>
            </div>
            <div class="flex items-center gap-3">
              <div class="text-right">
                <div class="text-[#86868B]">授信额度</div>
                <div class="text-xl font-semibold text-[#1D1D1F] tabular-nums mt-0.5">¥{{ Number(ln.loan_amount).toLocaleString() }}</div>
              </div>
              <button @click="openEncumbranceCert(ln.id)" class="apple-btn-secondary py-1.5 text-xs">
                <ShieldCheck class="w-3.5 h-3.5 text-[#1D8348]" />
                <span>电子他项权证</span>
              </button>
            </div>
          </div>
          <div class="grid sm:grid-cols-3 gap-2.5 pt-2 border-t border-black/[0.05]">
            <div v-for="rp in ln.repaymentPlan" :key="rp.period" class="bg-[#F5F5F7] p-3 rounded-2xl tabular-nums">
              <div class="font-medium text-[#1D1D1F]">{{ rp.period }}</div>
              <div class="text-[#6E6E73] mt-0.5">¥{{ (rp.principal + rp.interest).toLocaleString() }} · {{ rp.status }}</div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <Parcel3DModal :parcel="active3d" @close="active3d = null" />
    <CertificateModal :cert="activeCert" @close="activeCert = null" />
  </div>
</template>
