<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { Download, Check, ShieldCheck, AlertCircle, Plus, Search, Clock, ClipboardList, FileCheck2, Wallet, Map, FolderArchive, ListChecks } from 'lucide-vue-next';
import { apiGet, apiPost } from '../api/client';
import { showToast, refreshWorkbenchSummary, sessionState, switchRoleUser } from '../stores/session';
import GisMapPanel from '../components/GisMapPanel.vue';
import CertificateModal from '../components/CertificateModal.vue';

const tab = ref<'audit' | 'contracts' | 'ledger' | 'gis' | 'archives' | 'publish'>('audit');
const listings = ref<any[]>([]);
const parcels = ref<any[]>([]);
const contracts = ref<any[]>([]);
const certificates = ref<any[]>([]);
const adminEnrollments = ref<any[]>([]);
const workflowRules = ref<any[]>([]);
const activeCert = ref<any | null>(null);
const selectedSeal = ref('SEAL_EXCHANGE');
const pendingAudits = computed(() => adminEnrollments.value.filter((record) => record.audit_status === 'pending').length);
const pendingDeposits = computed(() => adminEnrollments.value.filter((record) => record.deposit_status === 'unpaid').length);
const adminSections = [
  { key: 'audit', label: '保证金与报名', icon: ClipboardList },
  { key: 'contracts', label: '合同签章', icon: FileCheck2 },
  { key: 'ledger', label: '资金流水与报表', icon: Wallet },
  { key: 'gis', label: '空间拓扑校验', icon: Map },
  { key: 'archives', label: '时空档案与预警', icon: FolderArchive },
  { key: 'publish', label: '预挂牌与流程权限', icon: ListChecks },
] as const;

// 资金流水查询状态 (第35-37/44项)
const ledgerFilter = reactive({ voucher: '', region: '', category: '', startDate: '' });
const ledgerData = ref<any>({ transactions: [], totalDepositVolume: 0, totalSettledVolume: 0 });

// 时空档案与智能预警中心状态 (第59/67/68项)
const archiveQuery = reactive({ q: '', lng: '', lat: '' });
const archives = ref<any[]>([]);
const alertsCenter = ref<any>({ unpaidAlerts: [], slaAlerts: [], contractExpiryAlerts: [], certInspectCandidates: [] });

const gisForm = reactive({
  title: '彩石街道新申报流转果园地块',
  category: '农村土地经营权',
  regionName: '历城区',
  villageName: '彩石街道东泉村',
  geojsonText: JSON.stringify(
    {
      type: 'Polygon',
      coordinates: [
        [
          [117.2475, 36.6432],
          [117.2518, 36.6432],
          [117.2518, 36.6462],
          [117.2475, 36.6462],
          [117.2475, 36.6432],
        ],
      ],
    },
    null,
    2
  ),
});
const gisCheckResult = ref<any | null>(null);

const pubForm = reactive({
  title: '',
  parcelId: 'P-2026-005',
  tradeMode: 'auction',
  leaseYears: 10,
  startPrice: 680000,
  bidStep: 10000,
});

async function loadAdminData() {
  const [ov, ct, ce, enr, wf] = await Promise.all([
    apiGet('/api/portal/overview'),
    apiGet('/api/contracts'),
    apiGet('/api/certificates'),
    apiGet('/api/admin/enrollments'),
    apiGet('/api/workflow-rules'),
  ]);
  listings.value = ov.listings || [];
  parcels.value = ov.parcels || [];
  contracts.value = ct.contracts || [];
  certificates.value = ce.certificates || [];
  adminEnrollments.value = enr.enrollments || [];
  workflowRules.value = wf.rules || [];
}

async function loadLedger() {
  const q = new URLSearchParams();
  if (ledgerFilter.voucher) q.set('voucher', ledgerFilter.voucher);
  if (ledgerFilter.region) q.set('region', ledgerFilter.region);
  if (ledgerFilter.category) q.set('category', ledgerFilter.category);
  if (ledgerFilter.startDate) q.set('startDate', ledgerFilter.startDate);
  ledgerData.value = await apiGet(`/api/ledger/transactions?${q.toString()}`);
}

async function loadArchivesAndAlerts() {
  const q = new URLSearchParams();
  if (archiveQuery.q) q.set('q', archiveQuery.q);
  if (archiveQuery.lng && archiveQuery.lat) {
    q.set('lng', String(archiveQuery.lng));
    q.set('lat', String(archiveQuery.lat));
  }
  const [arcRes, alRes] = await Promise.all([apiGet(`/api/archives/search?${q.toString()}`), apiGet('/api/alerts/center')]);
  archives.value = arcRes.archives || [];
  alertsCenter.value = alRes;
}

async function startAnnualInspect(parcelId: string) {
  const res = await apiPost('/api/alerts/annual-inspect', { parcelId });
  showToast(`已发起权证年检代办工单（${res.certNo}）`);
  await loadArchivesAndAlerts();
}

async function toggleWorkflowRule(ruleId: string) {
  await apiPost(`/api/workflow-rules/${ruleId}/toggle`);
  showToast('审批流与跨区域权限规则已实时生效');
  await loadAdminData();
}

async function approvePreListing(id: string) {
  await apiPost(`/api/listings/${id}/approve-prelisting`, { targetMode: 'auction' });
  showToast('预挂牌意向审核通过，已转为正式公开竞价项目');
  await loadAdminData();
}

async function auditEnrollment(id: string, auditStatus: 'approved' | 'rejected') {
  await apiPost(`/api/enrollments/${id}/audit`, { auditStatus });
  showToast('报名资格已更新');
  await loadAdminData();
}

async function freezeDepositAdmin(id: string) {
  await apiPost(`/api/enrollments/${id}/pay-deposit`, { voucherNo: `BANK-AUDIT-${Date.now().toString().slice(-5)}` });
  showToast('已确认打款凭证并激活竞买资格');
  await loadAdminData();
}

async function refundDepositAdmin(id: string) {
  await apiPost(`/api/enrollments/${id}/refund-deposit`);
  showToast('已完成保证金原路退还');
  await loadAdminData();
}

async function runGisConflictCheck() {
  try {
    gisCheckResult.value = await apiPost('/api/gis/check-conflict', { geojson: gisForm.geojsonText });
  } catch (err: any) {
    showToast(err.message);
  }
}

function onPolygonDrawn(geoStr: string) {
  gisForm.geojsonText = geoStr;
  showToast('已根据手绘边界生成坐标并完成拓扑校验');
  runGisConflictCheck();
}

function loadNonConflictPreset() {
  gisForm.geojsonText = JSON.stringify(
    {
      type: 'Polygon',
      coordinates: [
        [
          [117.312, 36.658],
          [117.316, 36.658],
          [117.316, 36.661],
          [117.312, 36.661],
          [117.312, 36.658],
        ],
      ],
    },
    null,
    2
  );
  runGisConflictCheck();
}

async function saveNewParcel() {
  try {
    const res = await apiPost('/api/parcels', {
      title: gisForm.title,
      category: gisForm.category,
      regionName: gisForm.regionName,
      villageName: gisForm.villageName,
      geojson: gisForm.geojsonText,
    });
    showToast(`宗地建档成功，核定面积 ${res.areaMu} 亩`);
    await loadAdminData();
  } catch (err: any) {
    showToast(`已拦截：${err.message}`);
  }
}

async function sealAndIssueCertificate(contractId: string) {
  const res = await apiPost(`/api/contracts/${contractId}/seal-and-settle`, {
    sealCode: selectedSeal.value,
  });
  showToast(`已盖章清算并签发《电子交易鉴证书》：${res.certNo}`);
  await refreshWorkbenchSummary();
  await loadAdminData();
  const found = certificates.value.find((c) => c.cert_no === res.certNo) || certificates.value[0];
  if (found) activeCert.value = found;
}

async function publishNewListing() {
  const res = await apiPost('/api/listings', pubForm);
  showToast(`挂牌已发布（${res.code}），保证金 ¥${Number(res.autoCalculatedDeposit).toLocaleString()}`);
  pubForm.title = '';
  await loadAdminData();
}

onMounted(() => {
  loadAdminData();
  loadLedger();
  loadArchivesAndAlerts();
  runGisConflictCheck();
});
</script>

<template>
  <div class="admin-bench space-y-4 text-[#17352A] sm:space-y-5">
    <header class="apple-card overflow-hidden">
      <div class="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6 sm:py-5">
        <div>
          <h1 class="work-title">交易管理与监管中枢</h1>
          <p class="work-subtitle">审核报名资格，管理保证金与合同签章，查询交易台账</p>
        </div>
      </div>
      <nav aria-label="交易管理功能" class="admin-sections grid grid-cols-2 border-t border-[#dce7df] bg-[#f4f8f2] sm:grid-cols-3 xl:grid-cols-6">
        <button
          v-for="section in adminSections"
          :key="section.key"
          type="button"
          :aria-pressed="tab === section.key"
          @click="tab = section.key"
          class="admin-section-button"
        >
          <component :is="section.icon" class="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{{ section.label }}</span>
        </button>
      </nav>
    </header>

    <!-- 角色权限智能感知提示条 (第40-41项) -->
    <div
      v-if="sessionState.currentUser.role === 'user'"
      class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#ead7bf] bg-[#faf2e5] px-4 py-3.5 text-sm"
    >
      <span class="text-[#B45309] font-medium">
        当前角色为普通交易主体（{{ sessionState.currentUser.name }}）。审批与清算需要审核员或管理员权限。
      </span>
      <button @click="switchRoleUser('u_city_admin')" class="apple-btn-dark py-1.5 px-3.5 text-xs">
        一键切换为市级管理员操作
      </button>
    </div>

    <!-- 1. 保证金与报名审核 -->
    <div v-if="tab === 'audit'" class="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
      <section class="apple-card min-w-0 p-4 sm:p-5 space-y-4" aria-labelledby="admin-enrollment-title">
        <div class="flex justify-between items-center">
          <h2 id="admin-enrollment-title" class="work-panel-title">报名与保证金台账</h2>
        </div>
        <dl class="grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-[#dce7df] bg-[#dce7df]">
          <div class="bg-[#f2f7f0] p-2.5 sm:p-3">
            <dt class="text-xs text-[#4c6659]">报名总数</dt>
            <dd class="mt-1 text-xl font-semibold tabular-nums">{{ adminEnrollments.length }}</dd>
          </div>
          <div class="bg-[#f2f7f0] p-2.5 sm:p-3">
            <dt class="text-xs text-[#4c6659]">待审资格</dt>
            <dd class="mt-1 text-xl font-semibold tabular-nums">{{ pendingAudits }}</dd>
          </div>
          <div class="bg-[#f2f7f0] p-2.5 sm:p-3">
            <dt class="text-xs text-[#4c6659]">未缴保证金</dt>
            <dd class="mt-1 text-xl font-semibold tabular-nums" :class="{ 'text-[#A53023]': pendingDeposits > 0 }">{{ pendingDeposits }}</dd>
          </div>
        </dl>
        <div class="space-y-3 max-h-[410px] overflow-y-auto pr-1">
          <div
            v-for="e in adminEnrollments"
            :key="e.id"
            :class="e.deposit_status === 'unpaid' ? 'bg-[#FEECEC]/50 border-[#FF3B30]/25' : 'bg-[#f7faf5] border-[#e1eae2]'"
            class="p-3.5 rounded-lg border text-xs space-y-2"
          >
            <div class="flex justify-between items-start gap-2">
              <div class="font-semibold text-[#1D1D1F]">{{ e.user_name }}</div>
              <span
                :class="{
                  'bg-[#FF3B30]/15 text-[#D92D20]': e.deposit_status === 'unpaid',
                  'bg-[#30D158]/15 text-[#1D8348]': e.deposit_status === 'frozen' || e.deposit_status === 'converted',
                  'bg-black/5 text-[#6E6E73]': e.deposit_status === 'refunded',
                }"
                class="apple-badge"
              >
                {{ e.deposit_status }}
              </span>
            </div>
            <div class="text-[#6E6E73] truncate">{{ e.listing_code }} · {{ e.listing_title }}</div>
            <div class="flex flex-wrap justify-between gap-1.5 text-[#4c6659] tabular-nums">
              <span>保证金 ¥{{ Number(e.deposit_amount).toLocaleString() }}</span>
              <span>审核状态：{{ e.audit_status }}</span>
            </div>
            <div class="flex flex-wrap gap-2 pt-1">
              <button v-if="e.audit_status === 'pending'" @click="auditEnrollment(e.id, 'approved')" class="apple-btn-primary py-1 px-3 text-xs">
                通过资格
              </button>
              <button v-if="e.audit_status === 'pending'" @click="auditEnrollment(e.id, 'rejected')" class="apple-btn-secondary bg-white py-1 px-3 text-xs text-[#D92D20]">
                拒绝
              </button>
              <button v-if="e.deposit_status === 'unpaid'" @click="freezeDepositAdmin(e.id)" class="apple-btn-dark py-1 px-3 text-xs">
                确认凭证并冻结
              </button>
              <button v-if="e.deposit_status === 'frozen'" @click="refundDepositAdmin(e.id)" class="apple-btn-secondary bg-white py-1 px-3 text-xs">
                原路退还
              </button>
            </div>
          </div>
        </div>
      </section>
      <section class="apple-card min-w-0 space-y-3 p-4 sm:p-5" aria-labelledby="admin-map-title">
        <h2 id="admin-map-title" class="work-panel-title">保证金预警地图</h2>
        <GisMapPanel :listings="listings" :highlight-unpaid-alert="true" height-class="h-[300px] sm:h-[440px]" />
        <p class="text-xs text-[#4c6659]">红色虚线框标记即将截止但尚未缴存保证金的宗地。</p>
      </section>
    </div>

    <!-- 2. 合同签章清算 -->
    <div v-if="tab === 'contracts'" class="space-y-5">
      <div class="apple-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <label for="admin-seal" class="work-panel-title">电子签章通道</label>
        <select id="admin-seal" v-model="selectedSeal" class="apple-input max-w-md font-medium">
          <option value="SEAL_EXCHANGE">市农村产权交易中心电子鉴证专用章</option>
          <option value="SEAL_NATRES">自然资源与不动产空间权属协同核验章</option>
          <option value="SEAL_COLLECTIVE">乡镇农村集体三资监管合同备案章</option>
        </select>
      </div>

      <div v-for="ct in contracts" :key="ct.id" class="apple-card p-4 sm:p-5 space-y-5">
        <div class="flex flex-wrap justify-between items-center gap-4 border-b border-black/[0.06] pb-4">
          <div class="space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-xs font-mono text-[#86868B]">{{ ct.contract_no }}</span>
              <span class="font-semibold text-[16px] text-[#1D1D1F]">{{ ct.listing_title }}</span>
            </div>
            <div class="text-xs text-[#6E6E73] tabular-nums">
              {{ ct.seller_name }} → {{ ct.buyer_name }} · 结算价款 <strong class="text-[#1D1D1F]">¥{{ Number(ct.amount).toLocaleString() }}</strong>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2.5">
            <span
              :class="ct.sign_status === 'sealed' ? 'bg-[#EAF7EE] text-[#1D8348]' : 'bg-[#FFF4E5] text-[#B45309]'"
              class="apple-badge py-1 px-3"
            >
              {{ ct.sign_status === 'sealed' ? '已签章清算' : '待签章清算' }}
            </span>
            <button v-if="ct.sign_status !== 'sealed'" @click="sealAndIssueCertificate(ct.id)" class="apple-btn-primary">
              <ShieldCheck class="w-4 h-4" />
              <span>签章清算并签发鉴证书</span>
            </button>
          </div>
        </div>
        <div class="rounded-2xl border border-black/[0.06] bg-[#FAFAFC] max-h-[300px] overflow-y-auto" v-html="ct.content_html"></div>
      </div>
    </div>

    <!-- 3. 资金清算流水多维度查询与动态报表导出 (第9/35-37/44项) -->
    <div v-if="tab === 'ledger'" class="space-y-5">
      <div class="apple-card p-4 sm:p-5 flex flex-col gap-3 text-xs">
        <h2 class="work-panel-title">查询资金流水</h2>
        <div class="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 flex-1">
          <input v-model="ledgerFilter.voucher" @keyup.enter="loadLedger" aria-label="流水号或项目编号" placeholder="查询流水号或项目编号" class="apple-input col-span-2 sm:w-52 py-1.5" />
          <select v-model="ledgerFilter.region" @change="loadLedger" aria-label="所属区域" class="apple-input sm:w-auto py-1.5">
            <option value="">全部GIS区域</option>
            <option value="历城区">历城区</option>
            <option value="章丘区">章丘区</option>
            <option value="长清区">长清区</option>
            <option value="莱芜区">莱芜区</option>
          </select>
          <select v-model="ledgerFilter.category" @change="loadLedger" aria-label="交易品种" class="apple-input sm:w-auto py-1.5">
            <option value="">全部交易品种</option>
            <option value="农村土地经营权">农村土地经营权</option>
            <option value="林权">林权</option>
            <option value="水面养殖权">水面养殖权</option>
          </select>
          <input v-model="ledgerFilter.startDate" @change="loadLedger" aria-label="起始日期" type="date" class="apple-input sm:w-auto py-1.5 tabular-nums" />
          <button @click="loadLedger" class="apple-btn-primary py-1.5">查询流水</button>
        </div>
        <div class="flex flex-wrap gap-2 border-t border-[#dce7df] pt-3">
          <a :href="`/api/reports/ledger.csv?region=${encodeURIComponent(ledgerFilter.region)}`" target="_blank" class="apple-btn-secondary py-1.5 text-xs">
            <Download class="w-3.5 h-3.5" />
            <span>导出保证金台账</span>
          </a>
          <a :href="`/api/reports/contracts.csv?region=${encodeURIComponent(ledgerFilter.region)}`" target="_blank" class="apple-btn-dark py-1.5 text-xs">
            <Download class="w-3.5 h-3.5" />
            <span>导出结算明细</span>
          </a>
        </div>
      </div>

      <div class="apple-card overflow-hidden">
        <div class="overflow-x-auto" tabindex="0" role="region" aria-label="资金流水明细，可横向滚动">
          <table class="w-full min-w-[680px] text-left text-xs">
            <thead class="bg-[#edf5ed] text-[#38574a] font-medium border-b border-[#dce7df] whitespace-nowrap">
              <tr>
                <th class="px-4 sm:px-5 py-3">流水/凭证号</th>
                <th class="px-4 sm:px-5 py-3">类型</th>
                <th class="px-4 sm:px-5 py-3">关联项目与GIS区域</th>
                <th class="px-4 sm:px-5 py-3">缴款/结算主体</th>
                <th class="px-4 sm:px-5 py-3">金额</th>
                <th class="px-4 sm:px-5 py-3">状态</th>
                <th class="px-4 sm:px-5 py-3">时间</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-black/[0.05] tabular-nums">
              <tr v-for="tx in ledgerData.transactions" :key="tx.id + tx.flow_type" class="hover:bg-[#F5F5F7]/60">
                <td class="px-4 sm:px-5 py-3.5 font-mono text-[#1D1D1F] whitespace-nowrap">{{ tx.serial_no }}</td>
                <td class="px-4 sm:px-5 py-3.5 whitespace-nowrap">{{ tx.flow_type }}</td>
                <td class="px-4 sm:px-5 py-3.5 min-w-[180px]">
                  <div class="font-medium text-[#1D1D1F]">{{ tx.project_title }}</div>
                  <div class="text-[11px] text-[#86868B]">{{ tx.region_name }} · {{ tx.category }}</div>
                </td>
                <td class="px-4 sm:px-5 py-3.5 whitespace-nowrap">{{ tx.payer_name }}</td>
                <td class="px-4 sm:px-5 py-3.5 font-semibold text-[#1D1D1F] whitespace-nowrap">¥{{ Number(tx.amount).toLocaleString() }}</td>
                <td class="px-4 sm:px-5 py-3.5 whitespace-nowrap">{{ tx.status }}</td>
                <td class="px-4 sm:px-5 py-3.5 text-[#86868B] whitespace-nowrap">{{ tx.tx_time?.slice(0, 16).replace('T', ' ') }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <!-- 4. 空间拓扑重叠校验 -->
    <div v-if="tab === 'gis'" class="space-y-5 sm:space-y-6">
      <GisMapPanel :parcels="parcels" :enable-draw="true" height-class="h-[290px] sm:h-[360px]" @polygon-drawn="onPolygonDrawn" />

      <div class="grid lg:grid-cols-2 gap-5 sm:gap-6">
        <div class="apple-card p-4 sm:p-5 space-y-4 text-xs">
          <div class="flex flex-wrap justify-between items-center gap-2">
            <h2 class="work-panel-title">宗地边界坐标核验与入库</h2>
            <button @click="loadNonConflictPreset" class="text-[#08644d] font-medium hover:underline">载入无重叠示例坐标</button>
          </div>
          <div class="grid sm:grid-cols-2 gap-2.5 sm:gap-3">
            <input v-model="gisForm.title" placeholder="宗地名称" class="apple-input" />
            <input v-model="gisForm.villageName" placeholder="所属行政村" class="apple-input" />
          </div>
          <textarea
            v-model="gisForm.geojsonText"
            rows="6"
            aria-label="宗地边界 GeoJSON 坐标"
            class="w-full font-mono text-[11.5px] p-3.5 sm:p-4 rounded-lg bg-[#eef5ef] text-[#17352a] border border-[#dce7df]"
          ></textarea>
          <div class="flex flex-wrap gap-2.5">
            <button @click="runGisConflictCheck" class="apple-btn-secondary flex-1 sm:flex-none">空间重叠校核</button>
            <button @click="saveNewParcel" class="apple-btn-primary flex-1 sm:flex-none">核验通过并建档</button>
          </div>
        </div>

        <div v-if="gisCheckResult" class="apple-card p-5 sm:p-6 space-y-5 text-xs">
          <div
            :class="gisCheckResult.hasConflict ? 'bg-[#FEECEC] text-[#D92D20]' : 'bg-[#EAF7EE] text-[#1D8348]'"
            class="p-4 rounded-2xl font-medium flex items-start gap-2.5"
          >
            <AlertCircle v-if="gisCheckResult.hasConflict" class="w-4 h-4 shrink-0 mt-0.5" />
            <Check v-else class="w-4 h-4 shrink-0 mt-0.5" />
            <span>{{ gisCheckResult.message }}</span>
          </div>
          <div class="grid sm:grid-cols-2 gap-4 sm:gap-5 items-center">
            <div v-html="gisCheckResult.boundarySvg" class="rounded-2xl border border-black/[0.06] overflow-hidden"></div>
            <div class="space-y-3 tabular-nums">
              <div>
                <div class="text-[#86868B]">测算宗地面积</div>
                <div class="text-xl font-semibold text-[#1D1D1F] mt-0.5">{{ gisCheckResult.areaMu }} 亩（{{ gisCheckResult.areaSqm }} ㎡）</div>
              </div>
              <div>
                <div class="text-[#86868B]">质心坐标</div>
                <div class="font-mono text-[#1D1D1F] mt-0.5">{{ gisCheckResult.center?.join(', ') }}</div>
              </div>
              <div v-for="c in gisCheckResult.conflicts" :key="c.parcelId" class="p-3 rounded-2xl bg-[#FEECEC]/60 text-[#D92D20] space-y-0.5">
                <div class="font-semibold">{{ c.title }}</div>
                <div>重叠 {{ c.overlapSqm }} ㎡（{{ c.overlapMu }} 亩）</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 5. 时空电子档案管家 & 智能预警与权证年检代办中心 (第59/67/68项) -->
    <div v-if="tab === 'archives'" class="grid lg:grid-cols-12 gap-6">
      <div class="lg:col-span-7 apple-card p-6 space-y-4 text-xs">
        <div class="flex flex-wrap justify-between items-center gap-2">
          <h2 class="work-panel-title">时空电子档案检索库</h2>
          <button
            @click="
              archiveQuery.lng = '117.24';
              archiveQuery.lat = '36.65';
              loadArchivesAndAlerts();
            "
            class="text-[#08644d] font-medium hover:underline"
          >
            示例：按历城坐标圈检索
          </button>
        </div>
        <div class="grid sm:grid-cols-4 gap-2">
          <input v-model="archiveQuery.q" @keyup.enter="loadArchivesAndAlerts" placeholder="项目编号/证号/村名" class="apple-input sm:col-span-2 py-1.5" />
          <input v-model="archiveQuery.lng" placeholder="中心经度(如117.24)" class="apple-input py-1.5 tabular-nums" />
          <div class="flex gap-1.5">
            <input v-model="archiveQuery.lat" placeholder="纬度(36.65)" class="apple-input py-1.5 tabular-nums" />
            <button @click="loadArchivesAndAlerts" aria-label="搜索电子档案" class="apple-btn-primary px-3 py-1.5">
              <Search class="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div class="space-y-2.5 max-h-[430px] overflow-y-auto pr-1">
          <div v-for="arc in archives" :key="arc.id" class="p-4 rounded-2xl bg-[#F5F5F7] space-y-1.5">
            <div class="flex justify-between items-center">
              <span class="font-mono text-[#86868B]">{{ arc.archive_no }} · {{ arc.archive_type }}</span>
              <span class="tabular-nums text-[#6E6E73]">
                ({{ arc.lng }}, {{ arc.lat }})
                <template v-if="arc.distanceKm !== undefined"> · 距中心 {{ arc.distanceKm }} km</template>
              </span>
            </div>
            <div class="font-semibold text-[13.5px] text-[#1D1D1F]">{{ arc.title }}</div>
            <div class="text-[#6E6E73]">归档要件：{{ arc.attachments?.join('、') || '全流程电子卷宗已归集' }}</div>
          </div>
        </div>
      </div>

      <div class="lg:col-span-5 space-y-5 text-xs">
        <div class="apple-card p-6 space-y-3">
          <div class="flex items-center gap-2">
            <Clock class="w-4 h-4 text-[#D97706]" />
            <h2 class="work-panel-title">合同到期续签与超期预警</h2>
          </div>
          <div v-for="exp in alertsCenter.contractExpiryAlerts" :key="exp.id" class="p-3.5 rounded-2xl bg-[#FFF4E5] text-[#B45309] space-y-1">
            <div class="font-semibold">{{ exp.contractNo }} · 到期日 {{ exp.expireDate }}</div>
            <div>{{ exp.title }}</div>
            <div class="text-[11px] opacity-85">{{ exp.suggestion }}</div>
          </div>
          <div v-for="sla in alertsCenter.slaAlerts" :key="sla.id" class="p-3.5 rounded-2xl bg-[#FEECEC] text-[#D92D20] space-y-0.5">
            <div class="font-semibold">15工作日督办预警 · {{ sla.case_no }}</div>
            <div>{{ sla.village_name }} {{ sla.house_address }}（申请人 {{ sla.applicant_name }}）</div>
          </div>
        </div>

        <div class="apple-card p-6 space-y-3">
          <h2 class="work-panel-title">农林权证年度检验在线代办</h2>
          <div v-for="cand in alertsCenter.certInspectCandidates" :key="cand.parcelId" class="p-3.5 rounded-2xl bg-[#F5F5F7] flex justify-between items-center gap-3">
            <div class="min-w-0">
              <div class="font-medium text-[#1D1D1F] truncate">{{ cand.title }}</div>
              <div class="text-[11px] text-[#86868B] tabular-nums">{{ cand.certNo }} · 年检截止 {{ cand.dueDate }}</div>
            </div>
            <button
              v-if="!cand.agencySubmitted"
              @click="startAnnualInspect(cand.parcelId)"
              class="apple-btn-primary py-1.5 px-3 text-xs shrink-0"
            >
              一键代办年检
            </button>
            <span v-else class="apple-badge bg-[#EAF7EE] text-[#1D8348] shrink-0">代办受理中</span>
          </div>
        </div>
      </div>
    </div>

    <!-- 6. 预挂牌转正、项目发布与自定义审批流规则配置 (第25/29/30/39-41项) -->
    <div v-if="tab === 'publish'" class="grid lg:grid-cols-2 gap-6 text-xs">
      <div class="space-y-5">
        <div class="apple-card p-6 space-y-4">
          <h2 class="work-panel-title">发布新挂牌项目</h2>
          <select v-model="pubForm.parcelId" class="apple-input">
            <option v-for="p in parcels" :key="p.id" :value="p.id">{{ p.region_name }} · {{ p.title }}（{{ p.area_mu }}亩）</option>
          </select>
          <input v-model="pubForm.title" placeholder="挂牌标题（留空按宗地自动生成）" class="apple-input" />
          <div class="grid sm:grid-cols-3 gap-2.5">
            <select v-model="pubForm.tradeMode" class="apple-input">
              <option value="auction">公开竞价</option>
              <option value="agreement">协议流转</option>
              <option value="pre_listing">预挂牌</option>
            </select>
            <input v-model.number="pubForm.startPrice" type="number" placeholder="起始价(元)" class="apple-input tabular-nums" />
            <input v-model.number="pubForm.leaseYears" type="number" placeholder="年限" class="apple-input tabular-nums" />
          </div>
          <button @click="publishNewListing" class="apple-btn-primary">
            <Plus class="w-4 h-4" />
            <span>发布至交易大厅</span>
          </button>
        </div>

        <div class="apple-card p-6 space-y-3">
          <h2 class="work-panel-title">预挂牌项目审核与转正</h2>
          <div
            v-for="pl in listings.filter((x) => x.trade_mode === 'pre_listing')"
            :key="pl.id"
            class="p-3.5 rounded-lg bg-[#edf5ed] flex flex-wrap justify-between items-center gap-3"
          >
            <div class="min-w-0">
              <div class="font-semibold text-[#1D1D1F] truncate">{{ pl.title }}</div>
              <div class="text-[#86868B] tabular-nums">{{ pl.code }} · {{ pl.area_mu }} 亩 · 意向底价 ¥{{ (pl.start_price / 10000).toFixed(1) }}万</div>
            </div>
            <button @click="approvePreListing(pl.id)" class="apple-btn-dark py-1.5 px-3 text-xs shrink-0">审核转正式竞价</button>
          </div>
        </div>
      </div>

      <div class="apple-card p-6 space-y-4">
        <div>
          <h2 class="work-panel-title">审批流规则与 GIS 跨区域权限配置</h2>
          <p class="text-[11.5px] text-[#86868B] mt-0.5">自定义项目发布、合同审核、资金结算及跨区域联审触发策略</p>
        </div>
        <div v-for="rule in workflowRules" :key="rule.id" class="p-4 rounded-2xl bg-[#F5F5F7] flex justify-between items-center gap-4">
          <div class="space-y-1">
            <div class="font-semibold text-[13px] text-[#1D1D1F]">{{ rule.title }}</div>
            <div class="text-[11.5px] text-[#6E6E73]">{{ rule.description }}</div>
            <div class="text-[10.5px] text-[#86868B]">绑定地理范围：{{ rule.scope_region }}</div>
          </div>
          <button
            @click="toggleWorkflowRule(rule.id)"
            type="button"
            role="switch"
            :aria-label="rule.title"
            :aria-checked="Boolean(rule.enabled)"
            :class="rule.enabled ? 'bg-[#08644d]' : 'bg-[#87968e]'"
            class="relative w-11 h-6 rounded-full transition-colors shrink-0"
          >
            <span
              :class="rule.enabled ? 'translate-x-5' : 'translate-x-0.5'"
              class="block w-5 h-5 rounded-full bg-white shadow transition-transform"
            ></span>
          </button>
        </div>
      </div>
    </div>

    <CertificateModal :cert="activeCert" @close="activeCert = null" />
  </div>
</template>

<style scoped>
.admin-section-button {
  display: flex;
  min-height: 46px;
  align-items: center;
  justify-content: center;
  gap: .45rem;
  padding: .6rem .4rem;
  border-bottom: 2px solid transparent;
  color: #38574a;
  font-size: .875rem;
  font-weight: 600;
  line-height: 1.3;
  text-align: left;
}

.admin-section-button:hover {
  background: #edf5ed;
}

.admin-section-button[aria-pressed="true"] {
  border-bottom-color: #08644d;
  background: #e6f1e8;
  color: #08644d;
}

.admin-section-button:focus-visible {
  outline-offset: -3px;
}
</style>
