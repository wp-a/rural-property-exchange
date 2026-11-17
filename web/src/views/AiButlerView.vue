<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { apiGet, apiPost } from '../api/client';
import { showToast } from '../stores/session';

const scenarios = ref<any[]>([]);
const sealSystems = ref<any[]>([]);
const parcels = ref<any[]>([]);

const selectedCode = ref('land_transfer');
const checkedDocs = ref<string[]>(['id_card', 'land_cert', 'collective_consent']);
const auditResult = ref<any | null>(null);

// Sub2API 实质性合规深审 (支持证照扫描图上传 + 补充说明)
const materialNotes = ref('拟受让方为现代种业合作社，流转后计划建设30亩育苗连栋温室与185.6亩鲜食玉米良种繁育基地，已附村民代表签字表。');
const uploadedImageDataUrl = ref('');
const uploadedImageName = ref('');
const deepLoading = ref(false);
const deepReviewResult = ref<any | null>(null);

const tplForm = reactive({
  parcelId: 'P-2026-001',
  transferor: '东泉村股份经济合作社',
  transferee: '绿源现代农业合作社',
  amount: 1810000,
  leaseYears: 10,
  sealCode: 'SEAL_EXCHANGE',
  customDemand: '约定按年度分期先付后用，严禁非粮化与硬化地面，遇市级以上认定的重大洪涝灾害可减免当年20%流转费，期满地上可移动大棚归乙方自行拆除恢复耕作层。',
});
const generatedHtml = ref('');
const generatedNo = ref('');
const draftingClauses = ref(false);
const clauseMeta = ref('');

const currentScenario = computed(() => scenarios.value.find((s) => s.code === selectedCode.value));

async function initData() {
  const [scRes, pRes] = await Promise.all([apiGet('/api/ai-butler/scenarios'), apiGet('/api/parcels')]);
  scenarios.value = scRes.scenarios || [];
  sealSystems.value = scRes.sealSystems || [];
  parcels.value = pRes.parcels || [];
  await runAudit();
  await buildTemplate();
}

function onScenarioChange() {
  const sc = currentScenario.value;
  if (sc) {
    checkedDocs.value = sc.requiredDocs.slice(0, 2).map((d: any) => d.key);
  }
  deepReviewResult.value = null;
  runAudit();
  buildTemplate();
}

async function runAudit() {
  auditResult.value = await apiPost('/api/ai-butler/check-materials', {
    scenarioCode: selectedCode.value,
    submittedKeys: checkedDocs.value,
  });
}

function onImagePicked(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  uploadedImageName.value = file.name;
  const reader = new FileReader();
  reader.onload = () => {
    uploadedImageDataUrl.value = String(reader.result || '');
  };
  reader.readAsDataURL(file);
}

async function runSub2ApiDeepReview() {
  deepLoading.value = true;
  try {
    const res = await apiPost('/api/ai-butler/deep-review', {
      scenarioCode: selectedCode.value,
      submittedKeys: checkedDocs.value,
      materialNotes: materialNotes.value,
      imageDataUrl: uploadedImageDataUrl.value || undefined,
      parcelId: tplForm.parcelId,
    });
    deepReviewResult.value = res;
    showToast(`Sub2API 满血深审完成（${res.latencyMs}ms · ${res.model}）`);
  } catch (err: any) {
    showToast(err.message);
  } finally {
    deepLoading.value = false;
  }
}

async function buildTemplate() {
  const res = await apiPost('/api/ai-butler/generate-template', {
    scenarioCode: selectedCode.value,
    ...tplForm,
  });
  generatedHtml.value = res.html;
  generatedNo.value = res.contractNo;
}

async function generateAndInjectCustomClauses() {
  draftingClauses.value = true;
  try {
    const res = await apiPost('/api/ai-butler/draft-clauses', {
      scenarioCode: selectedCode.value,
      parcelId: tplForm.parcelId,
      customDemand: tplForm.customDemand,
      amount: tplForm.amount,
      leaseYears: tplForm.leaseYears,
    });
    const safeBlock = `<div style="background:#f8fafc;border-left:3px solid #0b5ed7;padding:10px 14px;margin:12px 0;">
      <p><strong>第四条 特别约定与风控责任条款（Sub2API 稳定不降智法务引擎起草）</strong></p>
      <div style="white-space:pre-wrap;font-size:13px;">${res.text}</div>
    </div>`;
    generatedHtml.value = generatedHtml.value.replace(
      '<p><strong>第三条 用途管制与违约责任</strong></p>',
      `<p><strong>第三条 用途管制与违约责任</strong></p>`
    );
    const anchor = '<div style="margin-top:28px;';
    if (generatedHtml.value.includes(anchor)) {
      generatedHtml.value = generatedHtml.value.replace(anchor, `${safeBlock}${anchor}`);
    } else {
      generatedHtml.value += safeBlock;
    }
    clauseMeta.value = `${res.groupName} · ${res.model} · ${res.latencyMs}ms · ReqID:${res.requestId?.slice(0, 12)}`;
    showToast('AI 定制特约法律条款已自动嵌入合同正文！');
  } catch (err: any) {
    showToast(err.message);
  } finally {
    draftingClauses.value = false;
  }
}

function downloadChecklist() {
  if (!auditResult.value) return;
  const extraAi = deepReviewResult.value ? `\n\n## 三、Sub2API 稳定不降智实质合规深审意见\n${deepReviewResult.value.text}\n` : '';
  const blob = new Blob([auditResult.value.remediationChecklistMarkdown + extraAi], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${selectedCode.value}_缺失材料与AI深审指引单.md`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('已导出含 AI 实质深审意见的《补正指引单》');
}

function printDoc() {
  window.print();
}

onMounted(() => initData());
</script>

<template>
  <div class="space-y-5">
    <div class="bg-gradient-to-r from-indigo-950 via-gov-800 to-slate-900 text-white p-5 rounded-2xl shadow flex flex-wrap justify-between items-center gap-4">
      <div>
        <div class="text-xs text-emerald-300 font-semibold">⚡ 已直联 WPIRONMAN Sub2API【ChatGPT-Pro 稳定不降智通道】+ 多模态证照审查</div>
        <h2 class="text-xl font-bold mt-1">🤖 智能交易助手 & 12类场景智能材料管家（第62–70项升级版）</h2>
      </div>
      <div class="flex flex-wrap gap-2 text-xs">
        <span class="px-3 py-1.5 rounded-lg bg-white/10">✔ 12类规则秒级比对</span>
        <span class="px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/30 text-emerald-200">✔ Sub2API 满血法务深审 & 图片多模态核验</span>
        <span class="px-3 py-1.5 rounded-lg bg-white/10">✔ AI 定制合同条款嵌入</span>
      </div>
    </div>

    <div class="grid lg:grid-cols-12 gap-5">
      <!-- 左侧: 规则比对 + Sub2API 多模态实质合规深审 -->
      <div class="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4 text-xs">
        <div>
          <label class="font-bold text-sm text-slate-900 block mb-2">1. 选择交易业务场景（12类法定场景库）</label>
          <select v-model="selectedCode" @change="onScenarioChange" class="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold text-sm">
            <option v-for="s in scenarios" :key="s.code" :value="s.code">{{ s.name }}</option>
          </select>
          <div v-if="currentScenario" class="text-[11px] text-slate-500 mt-1.5">
            法规依据：{{ currentScenario.lawBasis }} ｜ 法定办结时限：{{ currentScenario.slaDays }} 个工作日
          </div>
        </div>

        <div v-if="currentScenario" class="space-y-2">
          <div class="font-bold text-slate-800">2. 勾选已提交材料要件：</div>
          <label
            v-for="doc in currentScenario.requiredDocs"
            :key="doc.key"
            class="flex items-start gap-2 p-2.5 rounded-lg border hover:bg-slate-50 cursor-pointer"
          >
            <input type="checkbox" :value="doc.key" v-model="checkedDocs" @change="runAudit" class="mt-0.5" />
            <div>
              <div class="font-semibold text-slate-900">
                <span :class="doc.critical ? 'text-red-600' : 'text-amber-600'">{{ doc.critical ? '[必交核心]' : '[可容缺项]' }}</span>
                {{ doc.name }}
              </div>
              <div class="text-[11px] text-slate-500">{{ doc.templateHint }}</div>
            </div>
          </label>
        </div>

        <!-- Sub2API 实质深审输入区 -->
        <div class="p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-200 space-y-2.5">
          <div class="font-bold text-indigo-950">3. Sub2API【稳定不降智】实质内容与证照扫描件深审</div>
          <textarea
            v-model="materialNotes"
            rows="3"
            placeholder="输入申报项目用途说明、村民决议摘要或合同关键约定供法务大模型核验..."
            class="w-full p-2.5 border rounded-lg bg-white text-xs"
          ></textarea>
          <div class="flex items-center justify-between gap-2">
            <label class="px-2.5 py-1.5 rounded-lg border border-indigo-300 bg-white text-indigo-800 cursor-pointer hover:bg-indigo-50 font-medium">
              📷 上传权属证/身份证扫描图(可选)
              <input type="file" accept="image/*" @change="onImagePicked" class="hidden" />
            </label>
            <span v-if="uploadedImageName" class="text-[11px] text-emerald-700 truncate max-w-[180px]">已载入：{{ uploadedImageName }}</span>
          </div>
          <button
            @click="runSub2ApiDeepReview"
            :disabled="deepLoading"
            class="w-full py-2 bg-gradient-to-r from-indigo-700 to-gov-700 text-white font-bold rounded-xl hover:opacity-95 disabled:opacity-50"
          >
            {{ deepLoading ? '🧠 正在通过稳定不降智通道深度审查...' : '🧠 启动 Sub2API 满血合规深审 (high 推理档)' }}
          </button>
        </div>

        <div v-if="deepReviewResult" class="p-3.5 rounded-xl bg-slate-900 text-slate-100 space-y-2">
          <div class="flex justify-between items-center text-[10px] text-emerald-300 font-mono border-b border-slate-700 pb-1.5">
            <span>{{ deepReviewResult.groupName }} · {{ deepReviewResult.model }}</span>
            <span>{{ deepReviewResult.latencyMs }}ms · ReqID:{{ deepReviewResult.requestId?.slice(0, 10) }}</span>
          </div>
          <div class="whitespace-pre-wrap leading-relaxed text-[11.5px]">{{ deepReviewResult.text }}</div>
        </div>

        <div v-if="auditResult" class="space-y-2.5 pt-2 border-t">
          <div
            :class="{
              'bg-emerald-50 border-emerald-300 text-emerald-800': auditResult.verdict === 'pass',
              'bg-amber-50 border-amber-300 text-amber-900': auditResult.verdict === 'tolerance_pass',
              'bg-red-50 border-red-300 text-red-800': auditResult.verdict === 'reject',
            }"
            class="p-3 rounded-xl border font-semibold leading-relaxed"
          >
            <div>规则库齐备度：{{ auditResult.completenessScore }}% ｜ {{ auditResult.summary }}</div>
          </div>
          <button @click="downloadChecklist" class="w-full py-2 bg-slate-900 text-white font-bold rounded-xl hover:bg-slate-800">
            📥 下载《缺失材料补正与 AI 深审意见单》
          </button>
        </div>
      </div>

      <!-- 右侧: GIS 坐标合同模板 + Sub2API 定制特约条款起草 + 3政务签章 -->
      <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4 text-xs">
        <div class="flex flex-wrap justify-between items-center gap-2">
          <h3 class="font-bold text-sm text-slate-900">📝 智能合同生成与 Sub2API 定制法律条款嵌入系统（第70项）</h3>
          <span class="font-mono text-slate-400">{{ generatedNo }}</span>
        </div>

        <div class="grid sm:grid-cols-3 gap-2.5 bg-slate-50 p-3.5 rounded-xl border">
          <div>
            <label class="text-[11px] text-slate-500">关联 GIS 权属宗地</label>
            <select v-model="tplForm.parcelId" @change="buildTemplate" class="w-full px-2 py-1.5 border rounded bg-white mt-0.5">
              <option v-for="p in parcels" :key="p.id" :value="p.id">{{ p.title }}</option>
            </select>
          </div>
          <div>
            <label class="text-[11px] text-slate-500">受让方名称</label>
            <input v-model="tplForm.transferee" @change="buildTemplate" class="w-full px-2 py-1.5 border rounded bg-white mt-0.5" />
          </div>
          <div>
            <label class="text-[11px] text-slate-500">成交金额(元)</label>
            <input v-model.number="tplForm.amount" type="number" @change="buildTemplate" class="w-full px-2 py-1.5 border rounded bg-white mt-0.5" />
          </div>
          <div class="sm:col-span-2">
            <label class="text-[11px] text-slate-500">集成政务电子签章通道（3套政务签章系统）</label>
            <select v-model="tplForm.sealCode" @change="buildTemplate" class="w-full px-2 py-1.5 border rounded bg-white mt-0.5 font-medium">
              <option v-for="ss in sealSystems" :key="ss.code" :value="ss.code">{{ ss.name }}</option>
            </select>
          </div>
          <div class="flex items-end">
            <button @click="buildTemplate" class="w-full py-1.5 bg-gov-600 text-white font-bold rounded hover:bg-gov-700">
              🔄 重置标准模板与签章
            </button>
          </div>

          <div class="sm:col-span-3 pt-2 border-t space-y-1.5">
            <label class="font-semibold text-indigo-900 block">✨ 当事人补充诉求（由 Sub2API 稳定不降智通道起草严谨法律条款并自动写入合同）：</label>
            <div class="flex gap-2">
              <input v-model="tplForm.customDemand" class="flex-1 px-2.5 py-1.5 border rounded-lg bg-white" />
              <button
                @click="generateAndInjectCustomClauses"
                :disabled="draftingClauses"
                class="px-3.5 py-1.5 bg-indigo-700 text-white font-bold rounded-lg hover:bg-indigo-800 shrink-0 disabled:opacity-50"
              >
                {{ draftingClauses ? 'AI起草中...' : '✍ AI起草特约条款写入合同' }}
              </button>
            </div>
            <div v-if="clauseMeta" class="text-[10px] text-emerald-700 font-mono">✔ {{ clauseMeta }}</div>
          </div>
        </div>

        <div class="text-[11px] text-slate-500 flex justify-between">
          <span>💡 下方合同支持在线富文本直接点击修订，可直接打印或盖章归档：</span>
          <button @click="printDoc" class="text-gov-600 font-semibold underline">🖨 打印当前合同</button>
        </div>

        <div
          contenteditable="true"
          class="border-2 border-slate-200 rounded-xl bg-white max-h-[470px] overflow-y-auto shadow-inner focus:outline-none focus:border-gov-600"
          v-html="generatedHtml"
        ></div>
      </div>
    </div>
  </div>
</template>
