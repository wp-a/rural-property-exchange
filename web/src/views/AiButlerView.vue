<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { Upload, Download, Printer, Sparkles, RefreshCw } from 'lucide-vue-next';
import { apiGet, apiPost } from '../api/client';
import { showToast } from '../stores/session';

const scenarios = ref<any[]>([]);
const sealSystems = ref<any[]>([]);
const parcels = ref<any[]>([]);

const selectedCode = ref('land_transfer');
const checkedDocs = ref<string[]>(['id_card', 'land_cert', 'collective_consent']);
const auditResult = ref<any | null>(null);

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
  customDemand: '按年度分期先付后用，严禁非粮化与硬化地面，遇重大自然灾害可协商减免当年20%流转费，期满可移动设施由乙方自行拆除恢复耕作。',
});
const generatedHtml = ref('');
const generatedNo = ref('');
const draftingClauses = ref(false);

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

async function runSubstantiveReview() {
  deepLoading.value = true;
  try {
    deepReviewResult.value = await apiPost('/api/ai-butler/deep-review', {
      scenarioCode: selectedCode.value,
      submittedKeys: checkedDocs.value,
      materialNotes: materialNotes.value,
      imageDataUrl: uploadedImageDataUrl.value || undefined,
      parcelId: tplForm.parcelId,
    });
    showToast('已完成材料实质性合规审查');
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
    const safeBlock = `<div style="background:#f5f5f7;border-radius:12px;padding:12px 16px;margin:14px 0;">
      <p><strong>第四条 特别约定与风控责任条款</strong></p>
      <div style="white-space:pre-wrap;font-size:13px;">${res.text}</div>
    </div>`;
    const anchor = '<div style="margin-top:28px;';
    if (generatedHtml.value.includes(anchor)) {
      generatedHtml.value = generatedHtml.value.replace(anchor, `${safeBlock}${anchor}`);
    } else {
      generatedHtml.value += safeBlock;
    }
    showToast('补充条款已拟定并写入合同正文');
  } catch (err: any) {
    showToast(err.message);
  } finally {
    draftingClauses.value = false;
  }
}

function downloadChecklist() {
  if (!auditResult.value) return;
  const extra = deepReviewResult.value ? `\n\n## 实质合规审查意见\n${deepReviewResult.value.text}\n` : '';
  const blob = new Blob([auditResult.value.remediationChecklistMarkdown + extra], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${selectedCode.value}_材料补正指引单.md`;
  a.click();
  URL.revokeObjectURL(url);
}

function printDoc() {
  window.print();
}

onMounted(() => initData());
</script>

<template>
  <div class="space-y-6">
    <div>
      <h1 class="text-2xl font-semibold tracking-tight text-[#1D1D1F]">材料合规预审与标准合同</h1>
      <p class="text-xs text-[#86868B] mt-0.5">覆盖 12 类法定产权交易场景要件核对、容缺识别、空间坐标自动回填与电子签章</p>
    </div>

    <div class="grid lg:grid-cols-12 gap-5 sm:gap-6 items-start">
      <!-- Left: 12-Scenario Checklist & Substantive Review -->
      <div class="lg:col-span-5 apple-card p-4.5 sm:p-6 space-y-5 text-xs">
        <div>
          <label class="text-[#86868B] font-medium block mb-1.5">选择业务场景</label>
          <select v-model="selectedCode" @change="onScenarioChange" class="apple-input font-medium text-[13.5px]">
            <option v-for="s in scenarios" :key="s.code" :value="s.code">{{ s.name }}</option>
          </select>
          <div v-if="currentScenario" class="text-[11.5px] text-[#86868B] mt-2">
            {{ currentScenario.lawBasis }} · 承诺时限 {{ currentScenario.slaDays }} 个工作日
          </div>
        </div>

        <div v-if="currentScenario" class="space-y-2">
          <div class="text-[#86868B] font-medium">已备齐要件勾选</div>
          <label
            v-for="doc in currentScenario.requiredDocs"
            :key="doc.key"
            class="flex items-start gap-2.5 p-3 rounded-2xl bg-[#F5F5F7]/70 hover:bg-[#F5F5F7] cursor-pointer transition"
          >
            <input type="checkbox" :value="doc.key" v-model="checkedDocs" @change="runAudit" class="mt-0.5 accent-[#0071E3]" />
            <div>
              <div class="font-medium text-[#1D1D1F]">
                {{ doc.name }}
                <span :class="doc.critical ? 'text-[#D92D20]' : 'text-[#86868B]'" class="text-[11px] ml-1">
                  {{ doc.critical ? '必交' : '可容缺' }}
                </span>
              </div>
              <div class="text-[11px] text-[#86868B] mt-0.5">{{ doc.templateHint }}</div>
            </div>
          </label>
        </div>

        <div v-if="auditResult" class="space-y-3">
          <div
            :class="{
              'bg-[#EAF7EE] text-[#1D8348]': auditResult.verdict === 'pass',
              'bg-[#FFF4E5] text-[#B45309]': auditResult.verdict === 'tolerance_pass',
              'bg-[#FEECEC] text-[#D92D20]': auditResult.verdict === 'reject',
            }"
            class="p-4 rounded-2xl font-medium leading-relaxed"
          >
            <div>要件齐备率 {{ auditResult.completenessScore }}% · {{ auditResult.summary }}</div>
          </div>
        </div>

        <!-- Substantive & Scan Check -->
        <div class="pt-3 border-t border-black/[0.06] space-y-3">
          <div class="font-semibold text-[13px] text-[#1D1D1F]">实质内容与证照扫描件复核</div>
          <textarea
            v-model="materialNotes"
            rows="3"
            placeholder="填写项目用途说明、表决情况或粘贴合同摘要..."
            class="apple-input resize-none"
          ></textarea>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <label class="apple-btn-secondary py-1.5 text-xs cursor-pointer">
              <Upload class="w-3.5 h-3.5" />
              <span>上传证照扫描件</span>
              <input type="file" accept="image/*" @change="onImagePicked" class="hidden" />
            </label>
            <span v-if="uploadedImageName" class="text-[11px] text-[#1D8348] truncate max-w-[140px]">{{ uploadedImageName }}</span>
            <button @click="runSubstantiveReview" :disabled="deepLoading" class="apple-btn-dark py-1.5 text-xs ml-auto">
              <Sparkles class="w-3.5 h-3.5 text-[#64D2FF]" />
              <span>{{ deepLoading ? '正在复核...' : '智能合规复核' }}</span>
            </button>
          </div>

          <div v-if="deepReviewResult" class="p-4 rounded-2xl bg-[#F5F5F7] text-[#1D1D1F] leading-relaxed whitespace-pre-wrap text-[12px]">
            {{ deepReviewResult.text }}
          </div>

          <button @click="downloadChecklist" class="w-full apple-btn-secondary">
            <Download class="w-3.5 h-3.5" />
            <span>导出补正指引与核查单</span>
          </button>
        </div>
      </div>

      <!-- Right: Pages-style Contract Studio -->
      <div class="lg:col-span-7 apple-card p-4.5 sm:p-6 space-y-5 text-xs">
        <div class="flex flex-wrap justify-between items-center gap-2">
          <div>
            <h3 class="font-semibold text-[15px] text-[#1D1D1F]">标准合同自动填充与签章工作台</h3>
            <span class="font-mono text-[11px] text-[#86868B]">{{ generatedNo }}</span>
          </div>
          <div class="flex gap-2">
            <button @click="buildTemplate" class="apple-btn-secondary py-1.5 text-xs">
              <RefreshCw class="w-3.5 h-3.5" />
              <span>重置正文</span>
            </button>
            <button @click="printDoc" class="apple-btn-primary py-1.5 text-xs">
              <Printer class="w-3.5 h-3.5" />
              <span>打印归档</span>
            </button>
          </div>
        </div>

        <div class="grid sm:grid-cols-3 gap-3 bg-[#F5F5F7] p-4 rounded-[20px]">
          <div>
            <label class="text-[11px] text-[#86868B] block mb-1">关联确权宗地</label>
            <select v-model="tplForm.parcelId" @change="buildTemplate" class="apple-input bg-white py-1.5">
              <option v-for="p in parcels" :key="p.id" :value="p.id">{{ p.title }}</option>
            </select>
          </div>
          <div>
            <label class="text-[11px] text-[#86868B] block mb-1">受让方名称</label>
            <input v-model="tplForm.transferee" @change="buildTemplate" class="apple-input bg-white py-1.5" />
          </div>
          <div>
            <label class="text-[11px] text-[#86868B] block mb-1">成交金额(元)</label>
            <input v-model.number="tplForm.amount" type="number" @change="buildTemplate" class="apple-input bg-white py-1.5 tabular-nums" />
          </div>
          <div class="sm:col-span-3">
            <label class="text-[11px] text-[#86868B] block mb-1">政务电子签章通道</label>
            <select v-model="tplForm.sealCode" @change="buildTemplate" class="apple-input bg-white py-1.5">
              <option v-for="ss in sealSystems" :key="ss.code" :value="ss.code">{{ ss.name }}</option>
            </select>
          </div>
          <div class="sm:col-span-3 pt-2 border-t border-black/[0.06] flex flex-col sm:flex-row gap-2">
            <input v-model="tplForm.customDemand" placeholder="输入双方补充交易约定，自动拟定合同专款..." class="apple-input bg-white py-1.5 flex-1" />
            <button @click="generateAndInjectCustomClauses" :disabled="draftingClauses" class="apple-btn-dark py-2 sm:py-1.5 shrink-0">
              <Sparkles class="w-3.5 h-3.5 text-[#64D2FF]" />
              <span>{{ draftingClauses ? '拟定中...' : '拟定补充条款' }}</span>
            </button>
          </div>
        </div>

        <!-- Paper Sheet Canvas -->
        <div class="bg-[#F5F5F7]/90 p-4 md:p-5 rounded-[22px] border border-black/[0.04]">
          <div
            contenteditable="true"
            class="bg-white rounded-2xl shadow-[0_8px_30px_rgba(0,0,0,0.06)] border border-black/[0.05] max-h-[500px] overflow-y-auto p-4 md:p-6 focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30"
            v-html="generatedHtml"
          ></div>
        </div>
      </div>
    </div>
  </div>
</template>
