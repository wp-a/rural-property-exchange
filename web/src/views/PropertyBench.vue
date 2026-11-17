<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { apiGet, apiPost } from '../api/client';
import { sessionState, showToast } from '../stores/session';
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

async function publishDemand() {
  if (!demandForm.title.trim()) {
    showToast('请填写供需意向标题');
    return;
  }
  await apiPost('/api/supply-demands', demandForm);
  demandForm.title = '';
  showToast('供需意向已标注至 GIS 地图并对外发布！');
  await loadAll();
}

async function applyMortgageLoan() {
  const res = await apiPost('/api/finance/loans', {
    ...loanForm,
    applicantId: sessionState.currentUser.id,
    applicantName: sessionState.currentUser.name,
  });
  showToast(`抵押贷款授信已生成！自动核发电子他项权证：${res.encumbranceCertNo}`);
  await loadAll();
}

onMounted(() => loadAll());
</script>

<template>
  <div class="space-y-5">
    <div class="bg-white p-3 rounded-xl border border-slate-200 flex flex-wrap gap-2">
      <button
        v-for="t in [
          { key: 'parcels', label: '🗂 我的产权档案 & 3D权属轨迹 (第19-20项)' },
          { key: 'trades', label: '📑 我的交易与电子鉴证书下载 (第2-4/21-23项)' },
          { key: 'demands', label: '📍 GIS地图供需意向发布 (第24-25项)' },
          { key: 'finance', label: '🏦 产权抵押贷款与他项权证管理 (第26-28项)' },
        ]"
        :key="t.key"
        @click="activeTab = t.key as any"
        :class="activeTab === t.key ? 'bg-gov-600 text-white' : 'text-slate-700 hover:bg-slate-100'"
        class="px-3.5 py-2 rounded-lg text-xs font-semibold transition"
      >
        {{ t.label }}
      </button>
    </div>

    <!-- 1. 产权档案与权属变更轨迹 -->
    <div v-if="activeTab === 'parcels'" class="space-y-4">
      <GisMapPanel :parcels="parcels" height-class="h-[320px]" @open3d="(p) => (active3d = p)" />
      <div class="grid md:grid-cols-2 gap-4">
        <div v-for="p in parcels" :key="p.id" class="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-2.5">
          <div class="flex justify-between items-start">
            <div>
              <span class="text-[11px] bg-blue-50 text-gov-600 px-2 py-0.5 rounded font-semibold">{{ p.category }}</span>
              <h4 class="font-bold text-slate-900 mt-1">{{ p.title }}</h4>
              <div class="text-xs text-slate-500">权属证号：{{ p.cert_no }}</div>
            </div>
            <button @click="active3d = p" class="px-3 py-1.5 bg-emerald-600 text-white text-xs rounded-lg hover:bg-emerald-700 font-medium">
              3D 地块模型
            </button>
          </div>
          <div class="grid grid-cols-3 gap-2 text-xs bg-slate-50 p-2.5 rounded-lg">
            <div>面积：<b>{{ p.area_mu }} 亩</b></div>
            <div>GIS估值：<b>¥{{ (p.assessed_value / 10000).toFixed(1) }}万</b></div>
            <div>状态：<b>{{ p.status }}</b></div>
          </div>
          <div class="text-xs space-y-1 border-t pt-2">
            <div class="text-slate-400 font-medium">GIS 权属变更历史轨迹：</div>
            <div v-for="(h, i) in p.history" :key="i" class="text-slate-600 flex justify-between">
              <span>• {{ h.date }} {{ h.event }}</span>
              <span class="text-slate-400">{{ h.actor }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 2. 我的交易跟踪与电子交易鉴证书 -->
    <div v-if="activeTab === 'trades'" class="grid lg:grid-cols-2 gap-5">
      <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <h3 class="font-bold text-sm text-slate-900">📋 我参与的竞拍/协议报名及保证金进度</h3>
        <div v-for="e in workbench.enrollments" :key="e.id" class="p-3 rounded-lg border bg-slate-50 text-xs space-y-1">
          <div class="font-bold text-slate-900">{{ e.listing_title }}</div>
          <div class="flex justify-between text-slate-600">
            <span>报名审核：<b>{{ e.audit_status }}</b></span>
            <span>保证金（¥{{ Number(e.deposit_amount).toLocaleString() }}）：<b class="text-gov-600">{{ e.deposit_status }}</b></span>
          </div>
        </div>
      </div>

      <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <h3 class="font-bold text-sm text-slate-900">📜 生效《电子交易鉴证书》档案库（附GIS宗地图及防伪二维码）</h3>
        <div v-for="c in certificates" :key="c.id" class="p-3.5 rounded-xl border border-amber-300 bg-amber-50/40 flex justify-between items-center">
          <div class="text-xs space-y-1">
            <div class="font-bold text-red-700">{{ c.cert_no }}</div>
            <div class="font-semibold text-slate-900">{{ c.title }}</div>
            <div class="text-slate-500">受让方：{{ c.transferee }} ｜ 金额：¥{{ Number(c.amount).toLocaleString() }}</div>
          </div>
          <button
            @click="activeCert = c"
            class="px-3 py-1.5 bg-red-700 text-white text-xs rounded-lg hover:bg-red-800 font-medium shrink-0"
          >
            查看/打印证书
          </button>
        </div>
      </div>
    </div>

    <!-- 3. 供需地图意向发布 -->
    <div v-if="activeTab === 'demands'" class="grid lg:grid-cols-3 gap-5">
      <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-3 text-xs">
        <h3 class="font-bold text-sm text-slate-900">➕ 发布产权供应/求购意向（自动标注GIS地块）</h3>
        <select v-model="demandForm.type" class="w-full px-3 py-2 border rounded-lg">
          <option value="demand">求购/求租意向</option>
          <option value="supply">产权供应预发布</option>
        </select>
        <input v-model="demandForm.title" placeholder="例如：求租章丘区连片150亩林果地..." class="w-full px-3 py-2 border rounded-lg" />
        <div class="grid grid-cols-2 gap-2">
          <input v-model.number="demandForm.areaMu" type="number" placeholder="面积(亩)" class="px-3 py-2 border rounded-lg" />
          <input v-model.number="demandForm.budgetPrice" type="number" placeholder="预算总额(元)" class="px-3 py-2 border rounded-lg" />
        </div>
        <button @click="publishDemand" class="w-full py-2 bg-gov-600 text-white font-semibold rounded-lg hover:bg-gov-700">
          立即标注至 GIS 供需大厅
        </button>
      </div>
      <div class="lg:col-span-2 space-y-3">
        <div v-for="sd in extras.supplyDemands" :key="sd.id" class="bg-white p-4 rounded-xl border border-slate-200 flex justify-between items-center text-xs">
          <div>
            <span :class="sd.type === 'demand' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'" class="px-2 py-0.5 rounded font-bold mr-2">
              {{ sd.type === 'demand' ? '求购意向' : '供应挂牌' }}
            </span>
            <span class="font-bold text-sm text-slate-900">{{ sd.title }}</span>
            <div class="text-slate-500 mt-1">
              区域：{{ sd.region_name }} ｜ 品种：{{ sd.category }} ｜ 规模：{{ sd.area_mu }} 亩 ｜ 联系人：{{ sd.contact_name }}（{{ sd.contact_phone }}）
            </div>
          </div>
          <div class="text-right font-bold text-gov-600 text-sm">¥{{ (sd.budget_price / 10000).toFixed(1) }} 万</div>
        </div>
      </div>
    </div>

    <!-- 4. 抵押贷款与他项权证 -->
    <div v-if="activeTab === 'finance'" class="grid lg:grid-cols-3 gap-5">
      <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-3 text-xs">
        <h3 class="font-bold text-sm text-slate-900">🏦 在线申请农村产权抵押融资</h3>
        <div>
          <label class="text-slate-500 block mb-1">选择名下或已竞得 GIS 产权宗地</label>
          <select v-model="loanForm.parcelId" class="w-full px-3 py-2 border rounded-lg bg-white">
            <option v-for="p in parcels" :key="p.id" :value="p.id">
              {{ p.title }}（GIS评估 ¥{{ (p.assessed_value / 10000).toFixed(1) }}万）
            </option>
          </select>
        </div>
        <div>
          <label class="text-slate-500 block mb-1">合作金融机构</label>
          <input v-model="loanForm.bankName" class="w-full px-3 py-2 border rounded-lg" />
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="text-slate-500 block mb-1">申请授信金额(元)</label>
            <input v-model.number="loanForm.loanAmount" type="number" class="w-full px-3 py-2 border rounded-lg" />
          </div>
          <div>
            <label class="text-slate-500 block mb-1">期限(月)</label>
            <input v-model.number="loanForm.termMonths" type="number" class="w-full px-3 py-2 border rounded-lg" />
          </div>
        </div>
        <button @click="applyMortgageLoan" class="w-full py-2 bg-emerald-600 text-white font-semibold rounded-lg hover:bg-emerald-700">
          提交评估并签发《电子他项权证》
        </button>
      </div>

      <div class="lg:col-span-2 space-y-3">
        <div v-for="ln in extras.loans" :key="ln.id" class="bg-white p-4 rounded-xl border border-slate-200 space-y-2 text-xs">
          <div class="flex justify-between items-start">
            <div>
              <div class="text-emerald-700 font-bold">电子他项权证号：{{ ln.encumbrance_cert_no }}</div>
              <div class="font-bold text-sm text-slate-900 mt-0.5">抵押宗地：{{ ln.parcel_title }}</div>
              <div class="text-slate-500">贷款银行：{{ ln.bank_name }} ｜ 权证状态：<b class="text-amber-600">{{ ln.status === 'pledging' ? '抵押存续中' : '已解押' }}</b></div>
            </div>
            <div class="text-right">
              <div class="text-slate-400">获批授信额度</div>
              <div class="text-lg font-extrabold text-emerald-600">¥{{ Number(ln.loan_amount).toLocaleString() }}</div>
            </div>
          </div>
          <div class="grid grid-cols-3 gap-2 pt-2 border-t">
            <div v-for="rp in ln.repaymentPlan" :key="rp.period" class="bg-slate-50 p-2 rounded">
              <div class="font-semibold">{{ rp.period }}</div>
              <div class="text-slate-500">本息 ¥{{ (rp.principal + rp.interest).toLocaleString() }} · {{ rp.status }}</div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <Parcel3DModal :parcel="active3d" @close="active3d = null" />
    <CertificateModal :cert="activeCert" @close="activeCert = null" />
  </div>
</template>
