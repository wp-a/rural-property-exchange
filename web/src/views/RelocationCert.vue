<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { Sparkles, Check, Printer, Scale, AlertCircle } from 'lucide-vue-next';
import { apiGet, apiPost } from '../api/client';
import { sessionState, showToast } from '../stores/session';
import CertificateModal from '../components/CertificateModal.vue';

const cases = ref<any[]>([]);
const disputes = ref<any[]>([]);
const certificates = ref<any[]>([]);
const activeCert = ref<any | null>(null);
const aiOpinions = reactive<Record<string, any>>({});
const aiLoadingId = ref('');

const form = reactive({
  submitChannel: 'miniprogram' as 'miniprogram' | 'web',
  applicantName: '王建国',
  buyerName: '陈志强（东泉村集体成员）',
  regionName: '历城区',
  villageName: '彩石街道东泉村',
  houseAddress: '东泉安置锦绣苑5号楼1-602室',
  areaSqm: 125,
  dealAmount: 960000,
  materials: ['id_card', 'relocation_agreement', 'planning_permit'] as string[],
  allowTolerance: true,
});

const stageMap: Record<string, { label: string; step: number; cls: string }> = {
  village_review: { label: '村级初审', step: 1, cls: 'bg-[#e8f3ea] text-[#08644d]' },
  district_review: { label: '区级复审', step: 2, cls: 'bg-[#e8f3ea] text-[#08644d]' },
  city_review: { label: '市级终审', step: 3, cls: 'bg-[#e8f3ea] text-[#08644d]' },
  publicity: { label: '双端公示中', step: 4, cls: 'bg-[#FF9F0A]/15 text-[#B45309]' },
  certificated: { label: '已签发鉴证', step: 5, cls: 'bg-[#30D158]/15 text-[#1D8348]' },
  rejected: { label: '已退件', step: 0, cls: 'bg-[#FF3B30]/12 text-[#D92D20]' },
};

async function loadCases() {
  const [rcRes, certRes] = await Promise.all([apiGet('/api/relocation/cases'), apiGet('/api/certificates')]);
  cases.value = rcRes.cases || [];
  disputes.value = rcRes.disputes || [];
  certificates.value = certRes.certificates || [];
}

async function generateCaseAiOpinion(item: any) {
  aiLoadingId.value = item.id;
  try {
    aiOpinions[item.id] = await apiPost(`/api/relocation/cases/${item.id}/ai-opinion`);
  } catch (err: any) {
    showToast(err.message);
  } finally {
    aiLoadingId.value = '';
  }
}

async function submitCase() {
  try {
    const res = await apiPost('/api/relocation/cases', {
      ...form,
      applicantId: sessionState.currentUser.id,
    });
    showToast(res.isTolerance ? `已容缺受理（${res.caseNo}），进入村级初审` : `已归档受理（${res.caseNo}）`);
    await loadCases();
  } catch (err: any) {
    showToast(err.message);
  }
}

async function advanceStage(item: any, action: 'approve' | 'reject' = 'approve') {
  try {
    const res = await apiPost(`/api/relocation/cases/${item.id}/advance`, {
      action,
      actorName: sessionState.currentUser.name,
      deliveryMode: 'self_print',
    });
    showToast(res.certNo ? `已签发鉴证书：${res.certNo}` : `已流转至：${stageMap[res.nextStage]?.label || res.nextStage}`);
    await loadCases();
  } catch (err: any) {
    showToast(err.message);
  }
}

async function supplementCase(item: any) {
  await apiPost(`/api/relocation/cases/${item.id}/supplement`);
  showToast('已完成容缺补正');
  await loadCases();
}

async function raiseDispute(item: any) {
  await apiPost(`/api/relocation/cases/${item.id}/disputes`, {
    complainantName: '张桂芳（相邻利害关系人）',
    complainantPhone: '138****6120',
    reason: '公示期内对车位随房附赠归属申请乡镇调解核实',
  });
  showToast('异议已登记并分派乡镇调解委员会');
  await loadCases();
}

async function resolveDispute(dsp: any, action: 'mediate_close' | 'escalate_arbitration') {
  const res = await apiPost(`/api/disputes/${dsp.id}/resolve`, { action });
  showToast(action === 'escalate_arbitration' ? `已移送区仲裁庭（${res.arbitrationDockNo}）` : '已完成在线调解结案');
  await loadCases();
}

function openIssuedCert(certId: string) {
  const found = certificates.value.find((c) => c.id === certId) || certificates.value[0];
  if (found) activeCert.value = found;
}

onMounted(() => loadCases());
</script>

<template>
  <div class="space-y-5 sm:space-y-7">
    <header class="border-b border-[#dce5dc] pb-5">
      <h1 class="work-title">回建房交易联审</h1>
      <p class="work-subtitle">提交交易申请，跟踪村、区、市三级审核和电子鉴证。</p>
    </header>

    <div class="grid gap-5 items-start lg:grid-cols-[minmax(300px,1fr)_minmax(0,2fr)]">
      <div class="min-w-0 space-y-5">
        <section aria-labelledby="relocation-submit-title" class="apple-card min-w-0 p-4 sm:p-6 space-y-4">
            <h2 id="relocation-submit-title" class="work-panel-title">在线申报</h2>
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[#e0e9df] pb-3">
              <span class="text-sm font-medium text-[#526659]">申报渠道</span>
              <div class="apple-segmented p-0.5" role="group" aria-label="申报渠道">
                <button
                  @click="form.submitChannel = 'miniprogram'"
                  type="button"
                  :aria-pressed="form.submitChannel === 'miniprogram'"
                  :class="form.submitChannel === 'miniprogram' ? 'apple-seg-btn-active' : ''"
                  class="apple-seg-btn px-2.5 py-1 text-[11px]"
                >
                  小程序端
                </button>
                <button
                  @click="form.submitChannel = 'web'"
                  type="button"
                  :aria-pressed="form.submitChannel === 'web'"
                  :class="form.submitChannel === 'web' ? 'apple-seg-btn-active' : ''"
                  class="apple-seg-btn px-2.5 py-1 text-[11px]"
                >
                  网页端
                </button>
              </div>
            </div>

            <div class="space-y-3 text-sm">
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label for="relocation-applicant" class="block mb-1">出让人</label>
                  <input id="relocation-applicant" v-model="form.applicantName" class="apple-input" />
                </div>
                <div>
                  <label for="relocation-buyer" class="block mb-1">受让人</label>
                  <input id="relocation-buyer" v-model="form.buyerName" class="apple-input" />
                </div>
              </div>
              <div>
                <label for="relocation-address" class="block mb-1">房屋坐落</label>
                <input id="relocation-address" v-model="form.houseAddress" class="apple-input" />
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label for="relocation-area" class="block mb-1">面积（㎡）</label>
                  <input id="relocation-area" v-model.number="form.areaSqm" type="number" class="apple-input tabular-nums" />
                </div>
                <div>
                  <label for="relocation-amount" class="block mb-1">成交价（元）</label>
                  <input id="relocation-amount" v-model.number="form.dealAmount" type="number" class="apple-input tabular-nums" />
                </div>
              </div>

              <fieldset class="border-t border-[#e0e9df] pt-2">
                <legend class="pr-2 font-semibold text-[#173d2e]">申报材料</legend>
                <label
                  v-for="doc in [
                    { k: 'id_card', n: '身份及集体成员证明（必交）' },
                    { k: 'relocation_agreement', n: '安置补偿及选房协议（必交）' },
                    { k: 'planning_permit', n: '建设工程规划许可（必交）' },
                    { k: 'quality_report', n: '第三方房屋质量报告（可容缺）' },
                    { k: 'trade_contract_draft', n: '转让合同草案（可容缺）' },
                  ]"
                  :key="doc.k"
                  class="flex min-h-9 items-center gap-2 py-1.5 text-xs cursor-pointer"
                >
                  <input type="checkbox" :value="doc.k" v-model="form.materials" class="h-4 w-4 shrink-0 accent-[#08644d]" />
                  <span>{{ doc.n }}</span>
                </label>
              </fieldset>

              <label class="flex items-center gap-2 bg-[#f5f8f3] border border-[#e0e9df] p-3 rounded-md text-xs cursor-pointer">
                <input type="checkbox" v-model="form.allowTolerance" class="h-4 w-4 shrink-0 accent-[#08644d]" />
                <span>申请容缺先行受理（限 5 工作日补正）</span>
              </label>

              <button @click="submitCase" class="w-full apple-btn-primary py-2.5">提交联审申请</button>
            </div>
        </section>

        <!-- Village Electronic Notice Screen -->
        <section class="apple-card p-4 sm:p-6 space-y-3">
          <div class="flex flex-wrap gap-2 justify-between items-center">
            <h2 class="work-panel-title">村委会电子公示</h2>
            <span class="apple-badge bg-[#EAF7EE] text-[#1D8348]">在线同步</span>
          </div>
          <div
            v-for="pub in cases.filter((x) => x.village_board_pushed === 1)"
            :key="pub.id"
            class="border-t border-[#e0e9df] pt-3 text-xs space-y-1"
          >
            <div class="font-semibold text-[#1D1D1F]">{{ pub.village_name }} · {{ pub.case_no }}</div>
            <div class="text-[#6E6E73] tabular-nums">
              {{ pub.applicant_name }} → {{ pub.buyer_name }} · {{ pub.area_sqm }}㎡ · ¥{{ (pub.deal_amount / 10000).toFixed(1) }}万
            </div>
          </div>
        </section>
      </div>

      <!-- Right: 3-Tier Workflow Timeline & Dispute Center -->
      <section aria-labelledby="relocation-cases-title" class="min-w-0 space-y-4 sm:space-y-5">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="relocation-cases-title" class="work-panel-title">案件办理进度</h2>
          <span class="text-sm text-[#526659]">{{ cases.length }} 件申请</span>
        </div>
        <div v-for="c in cases" :key="c.id" class="apple-card p-5 sm:p-6 space-y-4">
          <div class="flex flex-wrap justify-between items-start gap-3">
            <div class="space-y-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-xs font-mono text-[#86868B]">{{ c.case_no }}</span>
                <span class="apple-badge bg-[#F5F5F7] text-[#6E6E73]">{{ c.submit_channel === 'miniprogram' ? '小程序申报' : '网页申报' }}</span>
                <span :class="stageMap[c.current_stage]?.cls" class="apple-badge">{{ stageMap[c.current_stage]?.label || c.current_stage }}</span>
                <span v-if="c.is_tolerance" class="apple-badge bg-[#FFF4E5] text-[#B45309]">容缺待补</span>
                <span v-if="c.sla_warned" class="apple-badge bg-[#FEECEC] text-[#D92D20]">
                  <AlertCircle class="w-3 h-3" /> 超15工作日督办
                </span>
              </div>
              <h3 class="font-semibold text-[16px] text-[#1D1D1F] pt-1">
                {{ c.region_name }}{{ c.village_name }} · {{ c.house_address }}
                <span class="font-normal text-[#6E6E73] text-sm tabular-nums">（{{ c.area_sqm }}㎡ · ¥{{ Number(c.deal_amount).toLocaleString() }}）</span>
              </h3>
              <div class="text-xs text-[#6E6E73]">{{ c.applicant_name }} 转让予 {{ c.buyer_name }} · {{ c.gis_conflict_detail }}</div>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <button @click="generateCaseAiOpinion(c)" :disabled="aiLoadingId === c.id" class="apple-btn-secondary py-1.5 text-xs">
                <Sparkles class="w-3.5 h-3.5 text-[#0071E3]" />
                <span>{{ aiLoadingId === c.id ? '拟定中...' : '拟定核查意见' }}</span>
              </button>
              <button v-if="c.is_tolerance" @click="supplementCase(c)" class="apple-btn-secondary py-1.5 text-xs">补齐容缺件</button>
              <button
                v-if="['village_review', 'district_review', 'city_review', 'publicity'].includes(c.current_stage)"
                @click="advanceStage(c, 'approve')"
                class="apple-btn-primary py-1.5 text-xs"
              >
                <Check class="w-3.5 h-3.5" />
                <span>{{ c.current_stage === 'publicity' ? '签发电子鉴证书' : '核准流转下一级' }}</span>
              </button>
              <button v-if="c.current_stage === 'publicity'" @click="raiseDispute(c)" class="apple-btn-secondary py-1.5 text-xs text-[#D92D20]">
                登记异议
              </button>
              <button v-if="c.current_stage === 'certificated'" @click="openIssuedCert(c.cert_id)" class="apple-btn-dark py-1.5 text-xs">
                <Printer class="w-3.5 h-3.5" />
                <span>调阅鉴证书</span>
              </button>
            </div>
          </div>

          <!-- Clean Step Progress Bar -->
          <ol aria-label="联审流程" class="grid grid-cols-5 gap-1.5 sm:gap-2 border-y border-[#e0e9df] py-3">
            <li v-for="(label, idx) in ['村级初审', '区级复审', '市级终审', '双端公示', '签发归档']" :key="label" :aria-current="stageMap[c.current_stage]?.step === idx + 1 ? 'step' : undefined" class="min-w-0 space-y-1.5">
              <div
                class="h-1.5 rounded-full transition-colors"
                :class="(stageMap[c.current_stage]?.step || 0) >= idx + 1 ? 'bg-[#08644d]' : 'bg-[#e0e9df]'"
              ></div>
              <div class="text-[10px] sm:text-xs text-center leading-snug" :class="(stageMap[c.current_stage]?.step || 0) >= idx + 1 ? 'text-[#173d2e] font-semibold' : 'text-[#526659]'">
                {{ label }}
              </div>
            </li>
          </ol>

          <div v-if="aiOpinions[c.id]" class="p-4 rounded-md bg-[#f5f8f3] border border-[#e0e9df] text-xs space-y-1.5">
            <div class="text-[11px] text-[#86868B] flex justify-between">
              <span class="font-semibold text-[#1D1D1F]">联审核查与调解参考文书</span>
              <span class="tabular-nums">{{ aiOpinions[c.id].latencyMs }}ms</span>
            </div>
            <div class="text-[#1D1D1F] leading-relaxed whitespace-pre-wrap">{{ aiOpinions[c.id].text }}</div>
          </div>

          <div class="flex flex-wrap gap-6 text-xs text-[#6E6E73] bg-[#F5F5F7]/70 px-4 py-2.5 rounded-2xl">
            <span>自然资源规划核验：<strong :class="c.natural_res_check === 'passed' ? 'text-[#1D8348]' : 'text-[#6E6E73]'">{{ c.natural_res_check === 'passed' ? '已核验合规' : '待终审联网核验' }}</strong></span>
            <span>第三方工程质量报告：<strong :class="c.quality_report_check === 'passed' ? 'text-[#1D8348]' : 'text-[#B45309]'">{{ c.quality_report_check === 'passed' ? '已归档合格' : '待补正核验' }}</strong></span>
          </div>

          <div class="space-y-1 pt-1 text-xs text-[#6E6E73]">
            <div v-for="(lg, i) in c.logs" :key="i">
              <span class="font-mono text-[11px] text-[#86868B] mr-2">{{ lg.time?.slice(0, 16).replace('T', ' ') }}</span>
              <span class="font-medium text-[#1D1D1F]">{{ lg.stage }}</span> · {{ lg.note }}
            </div>
          </div>
        </div>

        <!-- Dispute Mediation & Arbitration -->
        <div class="apple-card p-4 sm:p-6 space-y-4">
          <div class="flex items-center gap-2">
            <Scale class="w-4 h-4 text-[#1D1D1F]" />
            <h3 class="work-panel-title">公示异议与调解</h3>
          </div>
          <div v-for="d in disputes" :key="d.id" class="border-t border-[#e0e9df] pt-4 text-xs space-y-2">
            <div class="flex flex-wrap justify-between items-center gap-2">
              <div class="font-medium text-[#1D1D1F]">
                {{ d.case_no }} · 异议人 {{ d.complainant_name }}（{{ d.complainant_phone }}）
              </div>
              <span class="apple-badge bg-white text-[#1D1D1F]">
                {{ d.level === 'district_arbitration' ? '区级产权仲裁庭' : '乡镇调解委员会' }} · {{ d.status }}
              </span>
            </div>
            <div class="text-[#6E6E73]">{{ d.reason }}</div>
            <div class="text-[#86868B]">
              {{ d.mediation_note }}
              <span v-if="d.arbitration_dock_no" class="text-[#0071E3] font-mono">（立案号 {{ d.arbitration_dock_no }}）</span>
            </div>
            <div v-if="d.status === 'open'" class="flex flex-wrap gap-2 pt-1">
              <button @click="resolveDispute(d, 'mediate_close')" class="apple-btn-primary py-1.5 text-xs">在线调解结案</button>
              <button @click="resolveDispute(d, 'escalate_arbitration')" class="apple-btn-secondary bg-white py-1.5 text-xs">转交区级仲裁庭</button>
            </div>
          </div>
        </div>
      </section>
    </div>

    <CertificateModal :cert="activeCert" @close="activeCert = null" />
  </div>
</template>
