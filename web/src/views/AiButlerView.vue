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
  <div class="space-y-5 sm:space-y-7">
    <header class="border-b border-[#dce5dc] pb-5">
      <h1 class="work-title">材料预审与合同</h1>
      <p class="work-subtitle">按交易类型核对所需材料，生成可编辑的标准合同。</p>
    </header>

    <div class="grid lg:grid-cols-12 gap-5 sm:gap-6 items-start">
      <section aria-labelledby="material-review-title" class="min-w-0 lg:col-span-5 apple-card p-4 sm:p-6 space-y-5 text-sm">
        <h2 id="material-review-title" class="work-panel-title">交易材料清单</h2>
        <div>
          <label for="material-scenario" class="font-medium block mb-1.5">业务场景</label>
          <select id="material-scenario" v-model="selectedCode" @change="onScenarioChange" class="apple-input font-medium text-[13.5px]">
            <option v-for="s in scenarios" :key="s.code" :value="s.code">{{ s.name }}</option>
          </select>
          <div v-if="currentScenario" class="text-xs text-[#526659] mt-2">
            {{ currentScenario.lawBasis }} · 承诺时限 {{ currentScenario.slaDays }} 个工作日
          </div>
        </div>

        <fieldset v-if="currentScenario" class="min-w-0">
          <legend class="pb-2 font-semibold text-[#173d2e]">勾选已备齐的材料</legend>
          <label
            v-for="doc in currentScenario.requiredDocs"
            :key="doc.key"
            class="flex items-start gap-2.5 border-t border-[#e0e9df] px-2 py-3 hover:bg-[#f5f8f3] cursor-pointer"
          >
            <input type="checkbox" :value="doc.key" v-model="checkedDocs" @change="runAudit" class="mt-0.5 h-4 w-4 shrink-0 accent-[#08644d]" />
            <div class="min-w-0">
              <div class="font-medium text-[#1D1D1F]">
                {{ doc.name }}
                <span :class="doc.critical ? 'text-[#a02219]' : 'text-[#526659]'" class="text-xs ml-1">
                  {{ doc.critical ? '必交' : '可容缺' }}
                </span>
              </div>
              <div class="text-xs text-[#526659] mt-0.5">{{ doc.templateHint }}</div>
            </div>
          </label>
        </fieldset>

        <div role="status">
          <div
            v-if="auditResult"
            :class="{
              'bg-[#EAF7EE] text-[#1D8348]': auditResult.verdict === 'pass',
              'bg-[#FFF4E5] text-[#B45309]': auditResult.verdict === 'tolerance_pass',
              'bg-[#FEECEC] text-[#D92D20]': auditResult.verdict === 'reject',
            }"
            class="p-3 rounded-md text-sm font-medium leading-relaxed"
          >
            <div>要件齐备率 {{ auditResult.completenessScore }}% · {{ auditResult.summary }}</div>
          </div>
        </div>

        <div class="pt-4 border-t border-[#e0e9df] space-y-3">
          <h3 class="text-sm font-semibold text-[#173d2e]">说明与证照复核</h3>
          <label for="material-notes" class="block text-sm">项目说明</label>
          <textarea
            id="material-notes"
            v-model="materialNotes"
            rows="3"
            placeholder="填写项目用途说明、表决情况或粘贴合同摘要..."
            class="apple-input resize-none"
          ></textarea>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <label class="apple-btn-secondary py-1.5 text-xs cursor-pointer relative focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#08644d]">
              <Upload class="w-3.5 h-3.5" />
              <span>上传证照扫描件</span>
              <input type="file" accept="image/*" @change="onImagePicked" class="sr-only" />
            </label>
            <span v-if="uploadedImageName" class="text-[11px] text-[#1D8348] truncate max-w-[140px]">{{ uploadedImageName }}</span>
            <button @click="runSubstantiveReview" :disabled="deepLoading" class="apple-btn-primary py-1.5 text-xs ml-auto">
              <Sparkles class="w-3.5 h-3.5" />
              <span>{{ deepLoading ? '正在复核...' : '智能合规复核' }}</span>
            </button>
          </div>

          <div v-if="deepReviewResult" class="p-4 rounded-md bg-[#f5f8f3] text-[#173d2e] leading-relaxed whitespace-pre-wrap break-words text-sm">
            {{ deepReviewResult.text }}
          </div>

          <button @click="downloadChecklist" class="w-full apple-btn-secondary">
            <Download class="w-3.5 h-3.5" />
            <span>导出补正指引与核查单</span>
          </button>
        </div>
      </section>

      <section aria-labelledby="contract-title" class="min-w-0 lg:col-span-7 apple-card p-4 sm:p-6 space-y-5 text-sm">
        <div class="flex flex-wrap justify-between items-center gap-2">
          <div class="min-w-0">
            <h2 id="contract-title" class="work-panel-title">标准合同</h2>
            <span v-if="generatedNo" class="text-xs tabular-nums text-[#526659] break-words">合同编号 {{ generatedNo }}</span>
          </div>
          <div class="flex flex-wrap gap-2">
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

        <div class="grid sm:grid-cols-2 gap-3 bg-[#f5f8f3] border border-[#e0e9df] p-3 sm:p-4 rounded-md">
          <div class="min-w-0 sm:col-span-2">
            <label for="contract-parcel" class="block mb-1">关联确权宗地</label>
            <select id="contract-parcel" v-model="tplForm.parcelId" @change="buildTemplate" class="apple-input bg-white">
              <option v-for="p in parcels" :key="p.id" :value="p.id">{{ p.title }}</option>
            </select>
          </div>
          <div>
            <label for="contract-recipient" class="block mb-1">受让方名称</label>
            <input id="contract-recipient" v-model="tplForm.transferee" @change="buildTemplate" class="apple-input bg-white" />
          </div>
          <div>
            <label for="contract-amount" class="block mb-1">成交金额（元）</label>
            <input id="contract-amount" v-model.number="tplForm.amount" type="number" @change="buildTemplate" class="apple-input bg-white tabular-nums" />
          </div>
          <div class="min-w-0 sm:col-span-2">
            <label for="contract-seal" class="block mb-1">电子签章通道</label>
            <select id="contract-seal" v-model="tplForm.sealCode" @change="buildTemplate" class="apple-input bg-white">
              <option v-for="ss in sealSystems" :key="ss.code" :value="ss.code">{{ ss.name }}</option>
            </select>
          </div>
          <div class="sm:col-span-2 pt-3 border-t border-[#e0e9df]">
            <label for="contract-terms" class="block mb-1">补充交易约定</label>
            <div class="flex flex-col sm:flex-row gap-2">
            <input id="contract-terms" v-model="tplForm.customDemand" placeholder="填写双方补充约定" class="apple-input bg-white flex-1" />
            <button @click="generateAndInjectCustomClauses" :disabled="draftingClauses" class="apple-btn-secondary py-2 sm:py-1.5 shrink-0">
              <Sparkles class="w-3.5 h-3.5" />
              <span>{{ draftingClauses ? '拟定中...' : '拟定补充条款' }}</span>
            </button>
            </div>
          </div>
        </div>

        <div class="min-w-0">
          <h3 id="contract-preview-title" class="mb-2 font-semibold text-[#173d2e]">合同正文</h3>
          <div
            contenteditable="true"
            role="textbox"
            aria-multiline="true"
            aria-labelledby="contract-preview-title"
            class="bg-[#fcfaf4] rounded-md border border-[#e6decc] min-h-32 max-h-[500px] overflow-auto break-words p-3 sm:p-5 focus:outline-none focus:ring-2 focus:ring-[#08644d]/45"
            v-html="generatedHtml"
          ></div>
        </div>
      </section>
    </div>
  </div>
</template>
