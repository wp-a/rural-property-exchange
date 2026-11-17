<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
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
  village_review: { label: '① 村级初审中', step: 1, cls: 'bg-blue-100 text-blue-700' },
  district_review: { label: '② 区级复审中', step: 2, cls: 'bg-indigo-100 text-indigo-700' },
  city_review: { label: '③ 市级终审（自然资源&质检联审）', step: 3, cls: 'bg-purple-100 text-purple-700' },
  publicity: { label: '④ 官网及村委电子栏7日双公示', step: 4, cls: 'bg-amber-100 text-amber-800' },
  certificated: { label: '⑤ 已签发防伪《交易鉴证书》', step: 5, cls: 'bg-emerald-100 text-emerald-700' },
  rejected: { label: '✖ 已退件', step: 0, cls: 'bg-red-100 text-red-700' },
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
    const res = await apiPost(`/api/relocation/cases/${item.id}/ai-opinion`);
    aiOpinions[item.id] = res;
    showToast(`Sub2API 已生成《联审核查与调解意见》（${res.latencyMs}ms）`);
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
    showToast(
      res.isTolerance
        ? `申请已受理（${res.caseNo}）！已启用【容缺先行受理】，进入村委会初审环节`
        : `申请已归档受理（${res.caseNo}），进入村委会初审环节`
    );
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
    if (res.certNo) {
      showToast(`公示期满签发成功！证书号：${res.certNo}`);
    } else {
      showToast(`流转成功，当前进入：${stageMap[res.nextStage]?.label || res.nextStage}`);
    }
    await loadCases();
  } catch (err: any) {
    showToast(err.message);
  }
}

async function supplementCase(item: any) {
  await apiPost(`/api/relocation/cases/${item.id}/supplement`);
  showToast('容缺缺失的《第三方工程质量合格报告》已完成在线补正！');
  await loadCases();
}

async function raiseDispute(item: any) {
  await apiPost(`/api/relocation/cases/${item.id}/disputes`, {
    complainantName: '张桂芳（相邻利害关系人）',
    complainantPhone: '138****6120',
    reason: '公示期内对车位随房附赠归属申请乡镇调解核实',
  });
  showToast('公示异议已记录，已自动触发争议分级处置流程并推送乡镇调解委员会！');
  await loadCases();
}

async function resolveDispute(dsp: any, action: 'mediate_close' | 'escalate_arbitration') {
  const res = await apiPost(`/api/disputes/${dsp.id}/resolve`, { action });
  showToast(
    action === 'escalate_arbitration'
      ? `复杂争议已一键转交区级仲裁庭立案（对接回执号：${res.arbitrationDockNo}）`
      : '乡镇调解委员会已完成在线调解结案，解除公示冻结！'
  );
  await loadCases();
}

function openIssuedCert(certId: string) {
  const found = certificates.value.find((c) => c.id === certId) || certificates.value[0];
  if (found) activeCert.value = found;
}

onMounted(() => loadCases());
</script>

<template>
  <div class="grid lg:grid-cols-12 gap-5">
    <div class="lg:col-span-4 space-y-4">
      <div class="bg-slate-900 text-white rounded-[28px] p-4 shadow-xl border-4 border-slate-700">
        <div class="flex justify-between items-center text-[11px] text-slate-300 pb-2 border-b border-slate-700 mb-3">
          <span>📱 掌上农交 · 回建房鉴证双端申报</span>
          <div class="flex gap-1 bg-slate-800 p-0.5 rounded">
            <button
              @click="form.submitChannel = 'miniprogram'"
              :class="form.submitChannel === 'miniprogram' ? 'bg-emerald-500 text-white' : 'text-slate-400'"
              class="px-2 py-0.5 rounded text-[10px] font-bold"
            >
              微信小程序端
            </button>
            <button
              @click="form.submitChannel = 'web'"
              :class="form.submitChannel === 'web' ? 'bg-blue-500 text-white' : 'text-slate-400'"
              class="px-2 py-0.5 rounded text-[10px] font-bold"
            >
              网站扫描件端
            </button>
          </div>
        </div>

        <div class="bg-white text-slate-800 rounded-2xl p-3.5 space-y-2.5 text-xs">
          <div class="font-bold text-slate-900 text-sm">提交安置回建房交易鉴证申请</div>
          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="text-[11px] text-slate-500">申请人(出让方)</label>
              <input v-model="form.applicantName" class="w-full px-2.5 py-1.5 border rounded" />
            </div>
            <div>
              <label class="text-[11px] text-slate-500">受让人(本集体成员)</label>
              <input v-model="form.buyerName" class="w-full px-2.5 py-1.5 border rounded" />
            </div>
          </div>
          <div>
            <label class="text-[11px] text-slate-500">回建房详细坐落房号</label>
            <input v-model="form.houseAddress" class="w-full px-2.5 py-1.5 border rounded" />
          </div>
          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="text-[11px] text-slate-500">建筑面积(㎡)</label>
              <input v-model.number="form.areaSqm" type="number" class="w-full px-2.5 py-1.5 border rounded" />
            </div>
            <div>
              <label class="text-[11px] text-slate-500">转让总价(元)</label>
              <input v-model.number="form.dealAmount" type="number" class="w-full px-2.5 py-1.5 border rounded" />
            </div>
          </div>

          <div class="space-y-1 pt-1">
            <div class="font-semibold text-slate-700">勾选本次上传材料（可测试容缺受理）：</div>
            <label
              v-for="doc in [
                { k: 'id_card', n: '★ 双方身份证及集体成员证明(必交)' },
                { k: 'relocation_agreement', n: '★ 拆迁安置协议及选房单(必交)' },
                { k: 'planning_permit', n: '★ 建设规划许可证(必交·市终审联网核验)' },
                { k: 'quality_report', n: '○ 第三方房屋工程质量报告(可容缺后补)' },
                { k: 'trade_contract_draft', n: '○ 转让合同扫描件(可容缺后补)' },
              ]"
              :key="doc.k"
              class="flex items-center gap-1.5 text-[11px]"
            >
              <input type="checkbox" :value="doc.k" v-model="form.materials" />
              <span>{{ doc.n }}</span>
            </label>
          </div>

          <label class="flex items-center gap-1.5 bg-amber-50 border border-amber-200 p-2 rounded text-[11px] text-amber-900 font-medium">
            <input type="checkbox" v-model="form.allowTolerance" />
            <span>启用【容缺受理】（非关键材料缺失先行受理，限5工作日补正）</span>
          </label>

          <button @click="submitCase" class="w-full py-2 bg-emerald-600 text-white font-bold rounded-xl hover:bg-emerald-700">
            🚀 提交申请并执行 GIS 权属冲突检测
          </button>
        </div>
      </div>

      <div class="bg-red-950 text-amber-200 rounded-2xl p-4 border-2 border-amber-500/60 shadow space-y-2">
        <div class="flex justify-between items-center border-b border-amber-500/30 pb-1.5">
          <span class="font-bold text-sm">📺 村委会电子公告栏同步推送屏</span>
          <span class="text-[10px] bg-red-800 px-2 py-0.5 rounded">实时联网</span>
        </div>
        <div
          v-for="pub in cases.filter((x) => x.village_board_pushed === 1)"
          :key="pub.id"
          class="text-xs bg-red-900/60 p-2.5 rounded border border-amber-500/20 space-y-0.5"
        >
          <div class="font-bold text-amber-300">【回建房流转公示】{{ pub.village_name }} · {{ pub.case_no }}</div>
          <div>出让人：{{ pub.applicant_name }} → 受让人：{{ pub.buyer_name }}（{{ pub.area_sqm }}㎡ / ¥{{ (pub.deal_amount / 10000).toFixed(1) }}万）</div>
          <div class="text-[10px] text-amber-200/80">坐标：({{ pub.center_lng }}, {{ pub.center_lat }}) · 如有异议请于公示期内在线提交</div>
        </div>
      </div>
    </div>

    <div class="lg:col-span-8 space-y-4">
      <div v-for="c in cases" :key="c.id" class="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3.5">
        <div class="flex flex-wrap justify-between items-start gap-2">
          <div>
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <span class="font-mono font-bold text-slate-700">{{ c.case_no }}</span>
              <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                {{ c.submit_channel === 'miniprogram' ? '📱 小程序提交' : '💻 门户网站归档' }}
              </span>
              <span :class="stageMap[c.current_stage]?.cls" class="px-2.5 py-0.5 rounded-full font-bold">
                {{ stageMap[c.current_stage]?.label || c.current_stage }}
              </span>
              <span v-if="c.is_tolerance" class="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">⏳ 容缺受理待补正</span>
              <span v-if="c.sla_warned" class="px-2 py-0.5 rounded bg-red-600 text-white font-bold animate-pulse">🚨 超15工作日限时督办预警</span>
            </div>
            <h3 class="font-bold text-base text-slate-900 mt-1.5">
              {{ c.region_name }}{{ c.village_name }} · {{ c.house_address }}（{{ c.area_sqm }}㎡ / ¥{{ Number(c.deal_amount).toLocaleString() }}）
            </h3>
            <div class="text-xs text-slate-500 mt-0.5">
              出让申请人：<b>{{ c.applicant_name }}</b> → 受让人：<b>{{ c.buyer_name }}</b> ｜ {{ c.gis_conflict_detail }}
            </div>
          </div>

          <div class="flex flex-wrap gap-1.5 text-xs">
            <button
              @click="generateCaseAiOpinion(c)"
              :disabled="aiLoadingId === c.id"
              class="px-3 py-1.5 bg-indigo-700 text-white rounded-lg hover:bg-indigo-800 font-semibold disabled:opacity-50"
            >
              {{ aiLoadingId === c.id ? 'AI起草中...' : '🤖 AI联审/调解意见' }}
            </button>
            <button
              v-if="c.is_tolerance"
              @click="supplementCase(c)"
              class="px-3 py-1.5 bg-amber-600 text-white rounded-lg hover:bg-amber-700 font-semibold"
            >
              📎 一键补齐容缺材料
            </button>
            <button
              v-if="['village_review', 'district_review', 'city_review', 'publicity'].includes(c.current_stage)"
              @click="advanceStage(c, 'approve')"
              class="px-3.5 py-1.5 bg-gov-600 text-white rounded-lg hover:bg-gov-700 font-semibold"
            >
              {{ c.current_stage === 'publicity' ? '📜 公示期满签发《电子鉴证书》' : '✔ 审核通过流转下一级 →' }}
            </button>
            <button
              v-if="c.current_stage === 'publicity'"
              @click="raiseDispute(c)"
              class="px-3 py-1.5 border border-red-500 text-red-600 rounded-lg hover:bg-red-50 font-semibold"
            >
              ⚠ 录入公示异议
            </button>
            <button
              v-if="c.current_stage === 'certificated'"
              @click="openIssuedCert(c.cert_id)"
              class="px-3.5 py-1.5 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 font-semibold"
            >
              🖨 查看/自助打印鉴证书
            </button>
          </div>
        </div>

        <!-- Sub2API 生成的三级联审及调解法律意见书 -->
        <div v-if="aiOpinions[c.id]" class="p-3.5 rounded-xl bg-slate-900 text-slate-100 text-xs space-y-1.5">
          <div class="flex justify-between text-[10px] text-emerald-300 font-mono border-b border-slate-700 pb-1">
            <span>Sub2API 联审与调解文书（{{ aiOpinions[c.id].groupName }} · {{ aiOpinions[c.id].model }}）</span>
            <span>{{ aiOpinions[c.id].latencyMs }}ms · ReqID:{{ aiOpinions[c.id].requestId?.slice(0, 10) }}</span>
          </div>
          <div class="whitespace-pre-wrap leading-relaxed">{{ aiOpinions[c.id].text }}</div>
        </div>

        <div class="grid grid-cols-5 gap-1.5 text-[11px] text-center pt-1">
          <div
            v-for="(label, idx) in ['1.村级初审', '2.区级复审', '3.市级联网终审', '4.双端7日公示', '5.鉴证书归档']"
            :key="label"
            :class="(stageMap[c.current_stage]?.step || 0) >= idx + 1 ? 'bg-gov-600 text-white font-bold' : 'bg-slate-100 text-slate-400'"
            class="py-1.5 rounded"
          >
            {{ label }}
          </div>
        </div>

        <div class="flex flex-wrap gap-3 text-[11px] bg-slate-50 px-3 py-2 rounded-lg border">
          <span
            >🌐 自然资源局土地性质/规划许可接口：<b :class="c.natural_res_check === 'passed' ? 'text-emerald-600' : 'text-slate-500'">{{
              c.natural_res_check === 'passed' ? '已自动核验合规' : '待市终审自动核验'
            }}</b></span
          >
          <span
            >🏗 第三方机构工程质量检测直传：<b :class="c.quality_report_check === 'passed' ? 'text-emerald-600' : 'text-amber-600'">{{
              c.quality_report_check === 'passed' ? '质量合格已归档' : '待核验/容缺补交'
            }}</b></span
          >
        </div>

        <div class="text-xs space-y-1 border-t pt-2">
          <div v-for="(lg, i) in c.logs" :key="i" class="text-slate-600">
            <span class="text-slate-400 font-mono mr-1.5">{{ lg.time?.slice(0, 16).replace('T', ' ') }}</span>
            <b class="text-slate-800">[{{ lg.stage }} · {{ lg.actor }}]</b> {{ lg.note }}
          </div>
        </div>
      </div>

      <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <h3 class="font-bold text-sm text-slate-900">⚖️ 公示异议与争议分级处置中心（乡镇在线调解 → 区级仲裁庭一键移送）</h3>
        <div v-for="d in disputes" :key="d.id" class="p-3.5 rounded-xl border bg-amber-50/40 text-xs space-y-2">
          <div class="flex flex-wrap justify-between items-center gap-2">
            <div>
              <span class="font-bold text-red-700">[关联案件 {{ d.case_no }}]</span>
              异议人：<b>{{ d.complainant_name }}</b>（{{ d.complainant_phone }}） ｜ 当前层级：
              <b class="text-gov-600">{{ d.level === 'district_arbitration' ? '区级产权仲裁庭（已推送卷宗）' : '乡镇产权调解委员会' }}</b>
            </div>
            <span class="px-2 py-0.5 rounded bg-white border font-semibold">状态：{{ d.status }}</span>
          </div>
          <div class="text-slate-700">异议事由：{{ d.reason }}</div>
          <div class="text-slate-500">
            处置进展：{{ d.mediation_note }}
            <span v-if="d.arbitration_dock_no" class="text-purple-700 font-bold">（仲裁立案号：{{ d.arbitration_dock_no }}）</span>
          </div>
          <div v-if="d.status === 'open'" class="flex gap-2 pt-1">
            <button @click="resolveDispute(d, 'mediate_close')" class="px-3 py-1 bg-emerald-600 text-white rounded hover:bg-emerald-700 font-semibold">
              🤝 记录乡镇在线调解达成并结案
            </button>
            <button @click="resolveDispute(d, 'escalate_arbitration')" class="px-3 py-1 bg-purple-600 text-white rounded hover:bg-purple-700 font-semibold">
              🏛 复杂争议一键转交区级仲裁庭
            </button>
          </div>
        </div>
      </div>
    </div>

    <CertificateModal :cert="activeCert" @close="activeCert = null" />
  </div>
</template>
