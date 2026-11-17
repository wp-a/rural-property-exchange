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

const tplForm = reactive({
  parcelId: 'P-2026-001',
  transferor: '东泉村股份经济合作社',
  transferee: '绿源现代农业合作社',
  amount: 1810000,
  leaseYears: 10,
  sealCode: 'SEAL_EXCHANGE',
});
const generatedHtml = ref('');
const generatedNo = ref('');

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
    // 默认勾选前两项核心材料，方便直观看到智能缺失比对与容缺提示
    checkedDocs.value = sc.requiredDocs.slice(0, 2).map((d: any) => d.key);
  }
  runAudit();
  buildTemplate();
}

async function runAudit() {
  auditResult.value = await apiPost('/api/ai-butler/check-materials', {
    scenarioCode: selectedCode.value,
    submittedKeys: checkedDocs.value,
  });
}

async function buildTemplate() {
  const res = await apiPost('/api/ai-butler/generate-template', {
    scenarioCode: selectedCode.value,
    ...tplForm,
  });
  generatedHtml.value = res.html;
  generatedNo.value = res.contractNo;
}

function downloadChecklist() {
  if (!auditResult.value) return;
  const blob = new Blob([auditResult.value.remediationChecklistMarkdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${selectedCode.value}_缺失材料补正指引单.md`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('已导出含法规依据的《缺失材料补正指引单》');
}

onMounted(() => initData());
</script>

<template>
  <div class="space-y-5">
    <!-- 顶部智能助手能力矩阵说明 (第62-70项) -->
    <div class="bg-gradient-to-r from-indigo-900 via-gov-800 to-slate-900 text-white p-5 rounded-2xl shadow flex flex-wrap justify-between items-center gap-4">
      <div>
        <div class="text-xs text-indigo-200 font-semibold">AI 政务规则引擎 + 自然资源空间库直联 + 3大政务签章集成</div>
        <h2 class="text-xl font-bold mt-1">🤖 智能交易助手 & 12类场景智能材料管家（第62–70项）</h2>
      </div>
      <div class="flex gap-2 text-xs">
        <span class="px-3 py-1.5 rounded-lg bg-white/10">✔ 12类法定场景必交清单自动比对</span>
        <span class="px-3 py-1.5 rounded-lg bg-white/10">✔ 容缺受理自动识别</span>
        <span class="px-3 py-1.5 rounded-lg bg-white/10">✔ GIS拐点坐标动态填合同</span>
      </div>
    </div>

    <div class="grid lg:grid-cols-12 gap-5">
      <!-- 左侧: 12类交易场景材料缺失自动识别与补正指引生成 (第62/63/69项) -->
      <div class="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4 text-xs">
        <div>
          <label class="font-bold text-sm text-slate-900 block mb-2">1. 选择交易业务场景（内置12类政策法规库）</label>
          <select v-model="selectedCode" @change="onScenarioChange" class="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold text-sm">
            <option v-for="s in scenarios" :key="s.code" :value="s.code">{{ s.name }}</option>
          </select>
          <div v-if="currentScenario" class="text-[11px] text-slate-500 mt-1.5">
            法规依据：{{ currentScenario.lawBasis }} ｜ 法定办结时限：{{ currentScenario.slaDays }} 个工作日
          </div>
        </div>

        <div v-if="currentScenario" class="space-y-2">
          <div class="font-bold text-slate-800">2. 勾选申请人已上传材料（实时触发AI缺失比对）：</div>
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

        <div v-if="auditResult" class="space-y-3 pt-2 border-t">
          <div
            :class="{
              'bg-emerald-50 border-emerald-300 text-emerald-800': auditResult.verdict === 'pass',
              'bg-amber-50 border-amber-300 text-amber-900': auditResult.verdict === 'tolerance_pass',
              'bg-red-50 border-red-300 text-red-800': auditResult.verdict === 'reject',
            }"
            class="p-3.5 rounded-xl border font-semibold leading-relaxed"
          >
            <div>材料齐备度：{{ auditResult.completenessScore }}%</div>
            <div class="mt-1">{{ auditResult.summary }}</div>
          </div>
          <button @click="downloadChecklist" class="w-full py-2 bg-slate-900 text-white font-bold rounded-xl hover:bg-slate-800">
            📥 下载《缺失材料清单与补正模板指引单》
          </button>
        </div>
      </div>

      <!-- 右侧: 智能合同模板动态填充 GIS 坐标 + 在线编辑 + 3个政务签章系统盖章 (第70项) -->
      <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4 text-xs">
        <div class="flex flex-wrap justify-between items-center gap-2">
          <h3 class="font-bold text-sm text-slate-900">📝 智能合同模板生成系统（自动关联自然资源库GIS坐标 & 在线编辑签章）</h3>
          <span class="font-mono text-slate-400">{{ generatedNo }}</span>
        </div>

        <div class="grid sm:grid-cols-3 gap-2.5 bg-slate-50 p-3 rounded-xl border">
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
            <label class="text-[11px] text-slate-500">选择集成的政务电子签章系统（对接3套政务签章）</label>
            <select v-model="tplForm.sealCode" @change="buildTemplate" class="w-full px-2 py-1.5 border rounded bg-white mt-0.5 font-medium">
              <option v-for="ss in sealSystems" :key="ss.code" :value="ss.code">{{ ss.name }}</option>
            </select>
          </div>
          <div class="flex items-end">
            <button @click="buildTemplate" class="w-full py-1.5 bg-gov-600 text-white font-bold rounded hover:bg-gov-700">
              ⚡ 重新填充并加盖电子章
            </button>
          </div>
        </div>

        <div class="text-[11px] text-slate-500 flex justify-between">
          <span>💡 下方合同正文开启在线富文本编辑（`contenteditable`），可直接修订补充条款后打印或归档：</span>
          <button @click="window.print()" class="text-gov-600 font-semibold underline">🖨 打印当前合同</button>
        </div>

        <div
          contenteditable="true"
          class="border-2 border-slate-200 rounded-xl bg-white max-h-[450px] overflow-y-auto shadow-inner focus:outline-none focus:border-gov-600"
          v-html="generatedHtml"
        ></div>
      </div>
    </div>
  </div>
</template>
