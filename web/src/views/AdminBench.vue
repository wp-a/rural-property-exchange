<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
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
  showToast(`报名记录 ${id} 已更新为：${auditStatus}`);
  await loadAdminData();
}

async function freezeDepositAdmin(id: string) {
  await apiPost(`/api/enrollments/${id}/pay-deposit`, { voucherNo: `BANK-AUDIT-${Date.now().toString().slice(-5)}` });
  showToast('已确认线下打款凭证并冻结激活竞买资格');
  await loadAdminData();
}

async function refundDepositAdmin(id: string) {
  await apiPost(`/api/enrollments/${id}/refund-deposit`);
  showToast('已完成未中标保证金原路清算退还');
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
  showToast('已根据卫星地图手绘打桩生成 CGCS2000 宗地多边形，正在执行冲突核验...');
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
    showToast(`宗地入库成功！自动测算面积 ${res.areaMu} 亩`);
    await loadAdminData();
  } catch (err: any) {
    showToast(`拦截入库：${err.message}`);
  }
}

async function sealAndIssueCertificate(contractId: string) {
  const res = await apiPost(`/api/contracts/${contractId}/seal-and-settle`, {
    sealCode: selectedSeal.value,
  });
  showToast(`电子签章核验及资金清算完成！已自动签发《电子交易鉴证书》：${res.certNo}`);
  await refreshWorkbenchSummary();
  await loadAdminData();
  const found = certificates.value.find((c) => c.cert_no === res.certNo) || certificates.value[0];
  if (found) activeCert.value = found;
}

async function publishNewListing() {
  const res = await apiPost('/api/listings', pubForm);
  showToast(`项目挂牌成功（编号 ${res.code}），系统已自动核算保证金 ¥${Number(res.autoCalculatedDeposit).toLocaleString()} 元`);
  pubForm.title = '';
  await loadAdminData();
}

onMounted(() => {
  loadAdminData();
  runGisConflictCheck();
});
</script>

<template>
  <div class="space-y-5">
    <div class="bg-white p-3 rounded-xl border border-slate-200 flex flex-wrap justify-between items-center gap-2">
      <div class="flex flex-wrap gap-2">
        <button
          v-for="t in [
            { key: 'audit', label: '🚨 保证金红框预警 & 报名审核台 (第31/33/36项)' },
            { key: 'contracts', label: '🔏 合同电子签章、清算与鉴证签发 (第32/34-37/42项)' },
            { key: 'gis', label: '📐 卫星图手绘圈地 & GIS重叠冲突检测 (第38/61项)' },
            { key: 'publish', label: '📤 项目发布与权限分级 (第29-30/39-41项)' },
          ]"
          :key="t.key"
          @click="tab = t.key as any"
          :class="tab === t.key ? 'bg-gov-600 text-white' : 'text-slate-700 hover:bg-slate-100'"
          class="px-3.5 py-2 rounded-lg text-xs font-semibold transition"
        >
          {{ t.label }}
        </button>
      </div>
      <a
        href="/api/reports/ledger.csv"
        target="_blank"
        class="px-3.5 py-2 bg-emerald-600 text-white rounded-lg text-xs font-semibold hover:bg-emerald-700"
      >
        📥 导出全域保证金与合同结算台账 (.CSV)
      </a>
    </div>

    <!-- 1. 保证金异常地图红框提醒与报名审核闭环操作台 -->
    <div v-if="tab === 'audit'" class="grid lg:grid-cols-12 gap-5">
      <div class="lg:col-span-7 space-y-2">
        <div class="text-xs text-red-600 font-semibold bg-red-50 border border-red-200 px-3 py-2 rounded-lg">
          ⚠ 地图红框虚线高亮：自动识别临近截止时间仍存在【未缴纳保证金】报名单的项目（第33项）
        </div>
        <GisMapPanel :listings="listings" :highlight-unpaid-alert="true" height-class="h-[410px]" />
      </div>

      <div class="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <h3 class="font-bold text-sm text-slate-900">报名资格审核与保证金确认/原路退还台账（{{ adminEnrollments.length }} 笔）</h3>
        <div class="space-y-2.5 max-h-[410px] overflow-y-auto pr-1">
          <div
            v-for="e in adminEnrollments"
            :key="e.id"
            :class="e.deposit_status === 'unpaid' ? 'border-red-300 bg-red-50/40' : 'border-slate-200 bg-slate-50'"
            class="p-3 rounded-xl border text-xs space-y-1.5"
          >
            <div class="flex justify-between items-start gap-2">
              <div class="font-bold text-slate-900">{{ e.user_name }}</div>
              <span
                :class="{
                  'bg-red-100 text-red-700': e.deposit_status === 'unpaid',
                  'bg-emerald-100 text-emerald-700': e.deposit_status === 'frozen' || e.deposit_status === 'converted',
                  'bg-slate-200 text-slate-700': e.deposit_status === 'refunded',
                }"
                class="px-2 py-0.5 rounded font-bold shrink-0"
              >
                保证金：{{ e.deposit_status }}
              </span>
            </div>
            <div class="text-slate-600 line-clamp-1">项目：[{{ e.listing_code }}] {{ e.listing_title }}</div>
            <div class="flex justify-between text-slate-500">
              <span>金额：<b>¥{{ Number(e.deposit_amount).toLocaleString() }}</b></span>
              <span>资格审核：<b>{{ e.audit_status }}</b></span>
            </div>
            <div class="flex flex-wrap gap-1.5 pt-1">
              <button
                v-if="e.audit_status === 'pending'"
                @click="auditEnrollment(e.id, 'approved')"
                class="px-2.5 py-1 bg-gov-600 text-white rounded hover:bg-gov-700 font-medium"
              >
                ✔ 审核通过
              </button>
              <button
                v-if="e.deposit_status === 'unpaid'"
                @click="freezeDepositAdmin(e.id)"
                class="px-2.5 py-1 bg-amber-600 text-white rounded hover:bg-amber-700 font-medium"
              >
                💳 核验凭证并冻结激活
              </button>
              <button
                v-if="e.deposit_status === 'frozen'"
                @click="refundDepositAdmin(e.id)"
                class="px-2.5 py-1 border border-slate-300 bg-white text-slate-700 rounded hover:bg-slate-100 font-medium"
              >
                ↩ 原路退还保证金
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 2. 合同管理、政务签章与签发《电子交易鉴证书》 -->
    <div v-if="tab === 'contracts'" class="space-y-4">
      <div class="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div class="font-semibold text-slate-700">选择对接的政务电子签章通道（第70项：支持3个政务签章系统切换）：</div>
        <select v-model="selectedSeal" class="px-3 py-1.5 border rounded-lg bg-white font-medium">
          <option value="SEAL_EXCHANGE">政务签章系统①：市农村产权交易中心电子鉴证专用章</option>
          <option value="SEAL_NATRES">政务签章系统②：自然资源与不动产空间权属协同核验章</option>
          <option value="SEAL_COLLECTIVE">政务签章系统③：乡镇农村集体三资监管合同备案章</option>
        </select>
      </div>

      <div v-for="ct in contracts" :key="ct.id" class="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
        <div class="flex flex-wrap justify-between items-center gap-3 border-b pb-3">
          <div>
            <span class="text-xs font-mono bg-slate-100 px-2 py-0.5 rounded mr-2">{{ ct.contract_no }}</span>
            <span class="font-bold text-slate-900">{{ ct.listing_title }}</span>
            <div class="text-xs text-slate-500 mt-1">
              甲方：{{ ct.seller_name }} → 乙方：{{ ct.buyer_name }} ｜ 结算金额：<b class="text-red-600">¥{{ Number(ct.amount).toLocaleString() }}</b>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <span
              :class="ct.sign_status === 'sealed' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'"
              class="px-2.5 py-1 rounded text-xs font-bold"
            >
              {{ ct.sign_status === 'sealed' ? `已盖章清算 (${ct.seal_channel})` : '待政务盖章与清算' }}
            </span>
            <button
              v-if="ct.sign_status !== 'sealed'"
              @click="sealAndIssueCertificate(ct.id)"
              class="px-4 py-2 bg-red-600 text-white text-xs font-bold rounded-lg hover:bg-red-700"
            >
              🔏 核验签章、清算尾款并一键生成《电子交易鉴证书》
            </button>
          </div>
        </div>
        <div class="border rounded-xl bg-slate-50 max-h-[280px] overflow-y-auto" v-html="ct.content_html"></div>
      </div>
    </div>

    <!-- 3. 卫星图手绘圈地测亩 + 空间权属重叠检测演示 -->
    <div v-if="tab === 'gis'" class="space-y-4">
      <div class="bg-blue-50 border border-blue-200 text-gov-800 px-4 py-2.5 rounded-xl text-xs font-medium">
        💡 操作方式：点击地图左上角 <b>【✏️ 地图手绘圈地打桩】</b> 在遥感影像上点选 3 个以上拐点即可自动测亩并检测是否压占存量宗地；也可直接粘贴 GeoJSON 坐标核验。
      </div>
      <GisMapPanel :parcels="parcels" :enable-draw="true" height-class="h-[340px]" @polygon-drawn="onPolygonDrawn" />

      <div class="grid lg:grid-cols-2 gap-5">
        <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-3 text-xs">
          <div class="flex justify-between items-center">
            <h3 class="font-bold text-sm text-slate-900">📐 宗地 CGCS2000 边界坐标维护</h3>
            <button @click="loadNonConflictPreset" class="text-gov-600 underline font-medium">填入无冲突合规坐标示例</button>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <input v-model="gisForm.title" placeholder="地块名称" class="px-3 py-2 border rounded-lg" />
            <input v-model="gisForm.villageName" placeholder="所属镇村" class="px-3 py-2 border rounded-lg" />
          </div>
          <textarea v-model="gisForm.geojsonText" rows="7" class="w-full font-mono text-[11px] p-3 border rounded-lg bg-slate-900 text-emerald-300"></textarea>
          <div class="flex gap-2">
            <button @click="runGisConflictCheck" class="px-4 py-2 bg-gov-600 text-white font-semibold rounded-lg hover:bg-gov-700">
              🔍 运行 GIS 权属边界冲突检测
            </button>
            <button @click="saveNewParcel" class="px-4 py-2 bg-emerald-600 text-white font-semibold rounded-lg hover:bg-emerald-700">
              核验入库建档
            </button>
          </div>
        </div>

        <div v-if="gisCheckResult" class="bg-white rounded-xl border border-slate-200 p-5 space-y-4 text-xs">
          <div
            :class="gisCheckResult.hasConflict ? 'bg-red-50 border-red-300 text-red-800' : 'bg-emerald-50 border-emerald-300 text-emerald-800'"
            class="p-3.5 rounded-xl border font-semibold"
          >
            {{ gisCheckResult.hasConflict ? '🚨 ' : '✅ ' }}{{ gisCheckResult.message }}
          </div>
          <div class="grid grid-cols-2 gap-4 items-center">
            <div v-html="gisCheckResult.boundarySvg" class="border rounded-lg overflow-hidden"></div>
            <div class="space-y-2">
              <div>空间测算面积：<b class="text-base text-gov-600">{{ gisCheckResult.areaMu }} 亩</b>（{{ gisCheckResult.areaSqm }} ㎡）</div>
              <div>质心坐标：{{ gisCheckResult.center?.join(', ') }}</div>
              <div v-for="c in gisCheckResult.conflicts" :key="c.parcelId" class="p-2 rounded bg-red-50 border border-red-200 text-red-700">
                冲突宗地：<b>{{ c.title }}</b>（{{ c.certNo }}）<br />
                重叠面积：<b>{{ c.overlapSqm }} ㎡（{{ c.overlapMu }} 亩）</b>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 4. 项目发布与审批流/角色地理权限展示 -->
    <div v-if="tab === 'publish'" class="grid lg:grid-cols-2 gap-5 text-xs">
      <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <h3 class="font-bold text-sm text-slate-900">📤 发布新竞拍 / 协议 / 预挂牌项目（自动绑定GIS宗地）</h3>
        <select v-model="pubForm.parcelId" class="w-full px-3 py-2 border rounded-lg bg-white">
          <option v-for="p in parcels" :key="p.id" :value="p.id">[{{ p.region_name }}] {{ p.title }}（{{ p.area_mu }}亩）</option>
        </select>
        <input v-model="pubForm.title" placeholder="项目挂牌标题（留空自动按宗地生成）" class="w-full px-3 py-2 border rounded-lg" />
        <div class="grid grid-cols-3 gap-2">
          <select v-model="pubForm.tradeMode" class="px-3 py-2 border rounded-lg bg-white">
            <option value="auction">公开电子竞拍</option>
            <option value="agreement">协议成交</option>
            <option value="pre_listing">预挂牌招商</option>
          </select>
          <input v-model.number="pubForm.startPrice" type="number" placeholder="起始价(元)" class="px-3 py-2 border rounded-lg" />
          <input v-model.number="pubForm.leaseYears" type="number" placeholder="年限" class="px-3 py-2 border rounded-lg" />
        </div>
        <button @click="publishNewListing" class="px-5 py-2 bg-gov-600 text-white font-bold rounded-lg hover:bg-gov-700">
          立即发布至门户及 GIS 大厅
        </button>
      </div>

      <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-2.5">
        <h3 class="font-bold text-sm text-slate-900">🛡 角色权限分级与 GIS 地理审批规则矩阵（第39-41项）</h3>
        <div class="p-3 bg-slate-50 rounded-lg border"><b>普通用户（农户/竞买社）</b>：仅限门户报名、上传凭证、本人产权与鉴证书查看。</div>
        <div class="p-3 bg-slate-50 rounded-lg border"><b>村级初审员（绑定行政村GIS网格）</b>：负责本村回建房及集体资产真实性初审与村委电子公告栏核发。</div>
        <div class="p-3 bg-slate-50 rounded-lg border"><b>区级复审员（绑定区县GIS边界）</b>：负责区内成员资格合法性复审、跨镇流转审批与保证金异常督办。</div>
        <div class="p-3 bg-slate-50 rounded-lg border"><b>市级终审与管理员（全域GIS权限）</b>：对接自然资源局接口终审、电子签章清算、签发防伪《交易鉴证书》。</div>
      </div>
    </div>

    <CertificateModal :cert="activeCert" @close="activeCert = null" />
  </div>
</template>
