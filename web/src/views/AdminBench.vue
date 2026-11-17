<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { Download, Check, ShieldCheck, AlertCircle, Plus } from 'lucide-vue-next';
import { apiGet, apiPost } from '../api/client';
import { showToast, refreshWorkbenchSummary } from '../stores/session';
import GisMapPanel from '../components/GisMapPanel.vue';
import CertificateModal from '../components/CertificateModal.vue';

const tab = ref<'audit' | 'contracts' | 'gis' | 'publish'>('audit');
const listings = ref<any[]>([]);
const parcels = ref<any[]>([]);
const contracts = ref<any[]>([]);
const certificates = ref<any[]>([]);
const adminEnrollments = ref<any[]>([]);
const activeCert = ref<any | null>(null);
const selectedSeal = ref('SEAL_EXCHANGE');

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
  const [ov, ct, ce, enr] = await Promise.all([
    apiGet('/api/portal/overview'),
    apiGet('/api/contracts'),
    apiGet('/api/certificates'),
    apiGet('/api/admin/enrollments'),
  ]);
  listings.value = ov.listings || [];
  parcels.value = ov.parcels || [];
  contracts.value = ct.contracts || [];
  certificates.value = ce.certificates || [];
  adminEnrollments.value = enr.enrollments || [];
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
  runGisConflictCheck();
});
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap justify-between items-center gap-4">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight text-[#1D1D1F]">交易管理与空间核验</h1>
        <p class="text-xs text-[#86868B] mt-0.5">保证金监控、电子合同签章清算、空间权属冲突校验与项目挂牌</p>
      </div>

      <div class="flex flex-wrap items-center gap-3">
        <div class="apple-segmented">
          <button
            v-for="t in [
              { key: 'audit', label: '保证金与报名' },
              { key: 'contracts', label: '合同签章清算' },
              { key: 'gis', label: '空间拓扑校验' },
              { key: 'publish', label: '发布与权限' },
            ]"
            :key="t.key"
            @click="tab = t.key as any"
            :class="tab === t.key ? 'apple-seg-btn-active' : ''"
            class="apple-seg-btn"
          >
            {{ t.label }}
          </button>
        </div>
        <a href="/api/reports/ledger.csv" target="_blank" class="apple-btn-secondary py-1.5 text-xs">
          <Download class="w-3.5 h-3.5" />
          <span>导出台账</span>
        </a>
      </div>
    </div>

    <!-- 1. 保证金与报名审核 -->
    <div v-if="tab === 'audit'" class="grid lg:grid-cols-12 gap-6">
      <div class="lg:col-span-7 space-y-2.5">
        <GisMapPanel :listings="listings" :highlight-unpaid-alert="true" height-class="h-[440px]" />
        <div class="text-[11.5px] text-[#86868B] px-1">红色虚线框标注存在临近截止尚未完成保证金缴存的报名宗地</div>
      </div>

      <div class="lg:col-span-5 apple-card p-6 space-y-4">
        <div class="flex justify-between items-center">
          <h3 class="font-semibold text-[15px] text-[#1D1D1F]">报名与保证金台账</h3>
          <span class="text-xs text-[#86868B] tabular-nums">{{ adminEnrollments.length }} 笔</span>
        </div>
        <div class="space-y-3 max-h-[410px] overflow-y-auto pr-1">
          <div
            v-for="e in adminEnrollments"
            :key="e.id"
            :class="e.deposit_status === 'unpaid' ? 'bg-[#FEECEC]/50 border-[#FF3B30]/25' : 'bg-[#F5F5F7] border-transparent'"
            class="p-4 rounded-2xl border text-xs space-y-2"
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
            <div class="flex justify-between text-[#86868B] tabular-nums">
              <span>保证金 ¥{{ Number(e.deposit_amount).toLocaleString() }}</span>
              <span>审核状态：{{ e.audit_status }}</span>
            </div>
            <div class="flex flex-wrap gap-2 pt-1">
              <button v-if="e.audit_status === 'pending'" @click="auditEnrollment(e.id, 'approved')" class="apple-btn-primary py-1 px-3 text-xs">
                通过资格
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
      </div>
    </div>

    <!-- 2. 合同签章清算 -->
    <div v-if="tab === 'contracts'" class="space-y-5">
      <div class="apple-card p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <span class="font-medium text-[#6E6E73] px-1">电子签章通道选择</span>
        <select v-model="selectedSeal" class="apple-input max-w-md font-medium">
          <option value="SEAL_EXCHANGE">市农村产权交易中心电子鉴证专用章</option>
          <option value="SEAL_NATRES">自然资源与不动产空间权属协同核验章</option>
          <option value="SEAL_COLLECTIVE">乡镇农村集体三资监管合同备案章</option>
        </select>
      </div>

      <div v-for="ct in contracts" :key="ct.id" class="apple-card p-6 space-y-5">
        <div class="flex flex-wrap justify-between items-center gap-4 border-b border-black/[0.06] pb-4">
          <div class="space-y-1">
            <div class="flex items-center gap-2">
              <span class="text-xs font-mono text-[#86868B]">{{ ct.contract_no }}</span>
              <span class="font-semibold text-[16px] text-[#1D1D1F]">{{ ct.listing_title }}</span>
            </div>
            <div class="text-xs text-[#6E6E73] tabular-nums">
              {{ ct.seller_name }} → {{ ct.buyer_name }} · 结算价款 <strong class="text-[#1D1D1F]">¥{{ Number(ct.amount).toLocaleString() }}</strong>
            </div>
          </div>
          <div class="flex items-center gap-2.5">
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

    <!-- 3. 空间拓扑重叠校验 -->
    <div v-if="tab === 'gis'" class="space-y-6">
      <GisMapPanel :parcels="parcels" :enable-draw="true" height-class="h-[360px]" @polygon-drawn="onPolygonDrawn" />

      <div class="grid lg:grid-cols-2 gap-6">
        <div class="apple-card p-6 space-y-4 text-xs">
          <div class="flex justify-between items-center">
            <h3 class="font-semibold text-[15px] text-[#1D1D1F]">宗地边界坐标核验与入库</h3>
            <button @click="loadNonConflictPreset" class="text-[#0071E3] font-medium hover:underline">载入无重叠示例坐标</button>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <input v-model="gisForm.title" placeholder="宗地名称" class="apple-input" />
            <input v-model="gisForm.villageName" placeholder="所属行政村" class="apple-input" />
          </div>
          <textarea
            v-model="gisForm.geojsonText"
            rows="7"
            class="w-full font-mono text-[11.5px] p-4 rounded-2xl bg-[#1D1D1F] text-[#30D158] outline-none"
          ></textarea>
          <div class="flex gap-2.5">
            <button @click="runGisConflictCheck" class="apple-btn-secondary">空间重叠校核</button>
            <button @click="saveNewParcel" class="apple-btn-primary">核验通过并建档</button>
          </div>
        </div>

        <div v-if="gisCheckResult" class="apple-card p-6 space-y-5 text-xs">
          <div
            :class="gisCheckResult.hasConflict ? 'bg-[#FEECEC] text-[#D92D20]' : 'bg-[#EAF7EE] text-[#1D8348]'"
            class="p-4 rounded-2xl font-medium flex items-start gap-2.5"
          >
            <AlertCircle v-if="gisCheckResult.hasConflict" class="w-4 h-4 shrink-0 mt-0.5" />
            <Check v-else class="w-4 h-4 shrink-0 mt-0.5" />
            <span>{{ gisCheckResult.message }}</span>
          </div>
          <div class="grid grid-cols-2 gap-5 items-center">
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

    <!-- 4. 项目发布与权限 -->
    <div v-if="tab === 'publish'" class="grid lg:grid-cols-2 gap-6 text-xs">
      <div class="apple-card p-6 space-y-4">
        <h3 class="font-semibold text-[15px] text-[#1D1D1F]">发布新挂牌项目</h3>
        <select v-model="pubForm.parcelId" class="apple-input">
          <option v-for="p in parcels" :key="p.id" :value="p.id">{{ p.region_name }} · {{ p.title }}（{{ p.area_mu }}亩）</option>
        </select>
        <input v-model="pubForm.title" placeholder="挂牌标题（留空按宗地自动生成）" class="apple-input" />
        <div class="grid grid-cols-3 gap-2.5">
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
        <h3 class="font-semibold text-[15px] text-[#1D1D1F]">角色权限与空间范围分级</h3>
        <div class="p-3.5 bg-[#F5F5F7] rounded-2xl"><strong class="text-[#1D1D1F]">普通交易主体</strong>：门户报名、上传缴款凭证、名下产权与电子证照调阅。</div>
        <div class="p-3.5 bg-[#F5F5F7] rounded-2xl"><strong class="text-[#1D1D1F]">村级初审岗（行政村网格）</strong>：本村集体成员身份与回建房权属初审、村务电子栏发布。</div>
        <div class="p-3.5 bg-[#F5F5F7] rounded-2xl"><strong class="text-[#1D1D1F]">区级复审岗（区县边界）</strong>：区内资格复审、跨区域交易会签与保证金督办。</div>
        <div class="p-3.5 bg-[#F5F5F7] rounded-2xl"><strong class="text-[#1D1D1F]">市级终审岗（全域权限）</strong>：自然资源规划核验、电子签章清算、签发《交易鉴证书》。</div>
      </div>
    </div>

    <CertificateModal :cert="activeCert" @close="activeCert = null" />
  </div>
</template>
