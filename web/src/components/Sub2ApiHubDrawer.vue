<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { apiGet, apiPost } from '../api/client';
import { showToast } from '../stores/session';

const props = defineProps<{
  open: boolean;
  initialTab?: 'chat' | 'channel';
}>();
const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'statusUpdated', st: any): void;
}>();

const activeTab = ref<'chat' | 'channel'>(props.initialTab || 'chat');
const status = ref<any>({
  configured: false,
  baseUrl: 'https://api.wpironman.top/v1',
  activeGroup: 'stable_pro',
  activeGroupName: 'ChatGPT-Pro 【稳定不降智通道】',
  model: 'gpt-6.2-astra',
  wireProtocol: 'responses',
  reasoningEffort: 'medium',
  primaryKeyMasked: '未配置',
  enterpriseBackupKeyMasked: '未配置',
  availableModels: ['gpt-6.2-astra', 'gpt-5.6-sol', 'gpt-6.2-sol', 'gpt-6.1-sol'],
  groups: [],
  telemetry: [],
});

const cfgForm = reactive({
  baseUrl: 'https://api.wpironman.top/v1',
  activeGroup: 'stable_pro',
  primaryApiKey: '',
  enterpriseBackupKey: '',
  model: 'gpt-6.2-astra',
  wireProtocol: 'responses',
  reasoningEffort: 'medium',
});

const probing = ref(false);
const probeOutput = ref<any | null>(null);

const chatInput = ref('');
const streaming = ref(false);
const messages = ref<Array<{ role: 'user' | 'assistant'; content: string; meta?: string }>>([
  {
    role: 'assistant',
    content:
      '您好！我是接入 **Sub2API 稳定不降智通道** 的智农产交 AI 总顾问，已实时同步全库在拍宗地、保证金台账及回建房三级联审数据。您可以直接向我提问或点击下方快捷指令。',
  },
]);

const quickPrompts = [
  '盘点当前在拍农地与林权项目的折合亩均年租金及竞价建议',
  'HJF-202610-019 为什么触发了15工作日督办预警？给出市级终审处置方案',
  '农村集体经营性建设用地入市与宅基地流转的核心红线区别是什么？',
];

async function refreshStatus() {
  const res = await apiGet('/api/sub2api/status');
  status.value = res;
  cfgForm.baseUrl = res.baseUrl;
  cfgForm.activeGroup = res.activeGroup;
  cfgForm.model = res.model;
  cfgForm.wireProtocol = res.wireProtocol;
  cfgForm.reasoningEffort = res.reasoningEffort;
  emit('statusUpdated', res);
}

async function saveConfig() {
  const res = await apiPost('/api/sub2api/config', cfgForm);
  status.value = res;
  cfgForm.primaryApiKey = '';
  cfgForm.enterpriseBackupKey = '';
  emit('statusUpdated', res);
  showToast(`已保存 Sub2API 通道配置：${res.activeGroupName} (${res.model})`);
}

async function runProbe() {
  probing.value = true;
  probeOutput.value = null;
  try {
    const res = await apiPost('/api/sub2api/probe');
    probeOutput.value = res;
    await refreshStatus();
    showToast(`通道基准探针通过！延迟 ${res.latencyMs}ms`);
  } catch (err: any) {
    probeOutput.value = { ok: false, error: err.message };
    showToast(err.message);
  } finally {
    probing.value = false;
  }
}

async function sendChat(customQuestion?: string) {
  const q = (customQuestion || chatInput.value).trim();
  if (!q || streaming.value) return;
  chatInput.value = '';

  const historySnapshot = messages.value.slice(-6).map((m) => ({ role: m.role, content: m.content }));
  messages.value.push({ role: 'user', content: q });
  const assistantIdx = messages.value.push({ role: 'assistant', content: '' }) - 1;
  streaming.value = true;

  try {
    const res = await fetch('/api/sub2api/chat-stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: q, history: historySnapshot }),
    });

    if (!res.body) throw new Error('浏览器未获取到流式响应通道');
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const raw of lines) {
        const line = raw.trim();
        if (!line.startsWith('data:')) continue;
        const dataStr = line.slice(5).trim();
        if (dataStr === '[DONE]') continue;
        try {
          const evt = JSON.parse(dataStr);
          if (evt.type === 'delta') {
            messages.value[assistantIdx].content += evt.content;
          } else if (evt.type === 'meta') {
            messages.value[assistantIdx].meta = `${evt.groupName} · ${evt.model} · ${evt.latencyMs}ms${
              evt.requestId ? ` · ReqID:${evt.requestId.slice(0, 12)}` : ''
            }`;
          } else if (evt.type === 'error') {
            messages.value[assistantIdx].content = `⚠️ 调用异常：${evt.error}`;
          }
        } catch {
          // ignore
        }
      }
    }
    refreshStatus();
  } catch (err: any) {
    messages.value[assistantIdx].content = `⚠️ 请求失败：${err.message}`;
  } finally {
    streaming.value = false;
  }
}

onMounted(() => {
  refreshStatus();
});
</script>

<template>
  <div v-if="open" class="no-print fixed inset-0 z-[1150] bg-slate-950/50 backdrop-blur-xs flex justify-end">
    <div class="bg-white w-full max-w-xl h-full shadow-2xl border-l border-slate-200 flex flex-col">
      <!-- 顶部栏 -->
      <div class="bg-gradient-to-r from-slate-900 via-gov-900 to-indigo-950 text-white px-5 py-4 flex justify-between items-center">
        <div>
          <div class="flex items-center gap-2">
            <span class="w-2.5 h-2.5 rounded-full" :class="status.configured ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'"></span>
            <span class="font-bold text-sm">Sub2API 稳定不降智中枢</span>
            <span class="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 font-mono">
              {{ status.model }}
            </span>
          </div>
          <div class="text-[11px] text-blue-200 mt-0.5">{{ status.activeGroupName }} · {{ status.baseUrl }}</div>
        </div>
        <button @click="emit('close')" class="text-slate-300 hover:text-white px-2 py-1 text-base">✕</button>
      </div>

      <!-- 双页签切换 -->
      <div class="flex border-b border-slate-200 bg-slate-50 px-4 pt-2 gap-2 text-xs font-semibold">
        <button
          @click="activeTab = 'chat'"
          :class="activeTab === 'chat' ? 'bg-white text-gov-700 border-t border-x border-slate-200 -mb-px' : 'text-slate-600 hover:text-slate-900'"
          class="px-4 py-2 rounded-t-lg"
        >
          💬 智农 AI 流式政务顾问
        </button>
        <button
          @click="activeTab = 'channel'"
          :class="activeTab === 'channel' ? 'bg-white text-gov-700 border-t border-x border-slate-200 -mb-px' : 'text-slate-600 hover:text-slate-900'"
          class="px-4 py-2 rounded-t-lg"
        >
          ⚙️ 稳定不降智分组与探针监控
        </button>
      </div>

      <!-- 页签1: 实时流式问答 -->
      <div v-if="activeTab === 'chat'" class="flex-1 flex flex-col min-h-0">
        <div class="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/50">
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="qp in quickPrompts"
              :key="qp"
              @click="sendChat(qp)"
              class="text-left text-[11px] px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 hover:bg-indigo-100 transition"
            >
              ✨ {{ qp }}
            </button>
          </div>

          <div v-for="(m, idx) in messages" :key="idx" :class="m.role === 'user' ? 'flex justify-end' : 'flex justify-start'">
            <div
              :class="
                m.role === 'user'
                  ? 'bg-gov-600 text-white rounded-2xl rounded-br-sm'
                  : 'bg-white text-slate-800 border border-slate-200 rounded-2xl rounded-bl-sm shadow-xs'
              "
              class="max-w-[88%] px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap"
            >
              <div>{{ m.content || (streaming && idx === messages.length - 1 ? '正在通过稳定不降智通道深度推演...' : '') }}</div>
              <div v-if="m.meta" class="mt-2 pt-1.5 border-t border-slate-100 text-[10px] text-emerald-700 font-mono">
                ✔ {{ m.meta }}
              </div>
            </div>
          </div>
        </div>

        <div class="p-3.5 border-t bg-white flex gap-2">
          <input
            v-model="chatInput"
            @keyup.enter="sendChat()"
            :disabled="streaming"
            placeholder="输入政策法规、标的估值对比、回建房督办问题..."
            class="flex-1 px-3.5 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:border-gov-600"
          />
          <button
            @click="sendChat()"
            :disabled="streaming"
            class="px-4 py-2 bg-gov-600 text-white text-xs font-bold rounded-xl hover:bg-gov-700 disabled:opacity-50"
          >
            {{ streaming ? '推演中...' : '发送' }}
          </button>
        </div>
      </div>

      <!-- 页签2: Sub2API 稳定不降智通道配置与探针 -->
      <div v-else class="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
        <div class="grid grid-cols-1 gap-2.5">
          <div
            v-for="g in status.groups"
            :key="g.id"
            @click="cfgForm.activeGroup = g.id"
            :class="cfgForm.activeGroup === g.id ? 'border-gov-600 bg-blue-50/60 ring-1 ring-gov-600' : 'border-slate-200 hover:border-slate-300'"
            class="p-3.5 rounded-xl border cursor-pointer transition"
          >
            <div class="flex justify-between items-center">
              <span class="font-bold text-slate-900">{{ g.name }}</span>
              <span class="text-[10px] px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">{{ g.multiplier }}</span>
            </div>
            <div class="text-[11px] text-slate-600 mt-1">{{ g.description }}</div>
          </div>
        </div>

        <div class="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Sub2API 网关地址（默认 /v1）</label>
            <input v-model="cfgForm.baseUrl" class="w-full px-3 py-1.5 border rounded-lg bg-white font-mono" />
          </div>
          <div class="grid grid-cols-2 gap-2.5">
            <div>
              <label class="font-semibold text-slate-700 block mb-1">满血模型选择</label>
              <select v-model="cfgForm.model" class="w-full px-2.5 py-1.5 border rounded-lg bg-white font-mono">
                <option v-for="m in status.availableModels" :key="m" :value="m">{{ m }}</option>
              </select>
            </div>
            <div>
              <label class="font-semibold text-slate-700 block mb-1">防降智推理档位 (`reasoning.effort`)</label>
              <select v-model="cfgForm.reasoningEffort" class="w-full px-2.5 py-1.5 border rounded-lg bg-white">
                <option value="medium">medium（均衡满血·推荐）</option>
                <option value="high">high（深度法务/精算推演）</option>
                <option value="low">low（极速响应）</option>
              </select>
            </div>
          </div>

          <div>
            <label class="font-semibold text-slate-700 block mb-1">
              主力分组密钥（ChatGPT-Pro 【稳定不降智通道】）
              <span class="text-emerald-700 font-mono font-normal">当前：{{ status.primaryKeyMasked }}</span>
            </label>
            <input
              v-model="cfgForm.primaryApiKey"
              type="password"
              placeholder="留空保持已加载的本机密钥，或粘贴专门绑定【稳定不降智通道】的 sk-..."
              class="w-full px-3 py-1.5 border rounded-lg bg-white font-mono"
            />
          </div>

          <div>
            <label class="font-semibold text-slate-700 block mb-1">
              高并发企业灾备密钥（ChatGPT-Pro【高并发-企业对接通道】· 可选主备切换）
              <span class="text-slate-500 font-mono font-normal">当前：{{ status.enterpriseBackupKeyMasked }}</span>
            </label>
            <input
              v-model="cfgForm.enterpriseBackupKey"
              type="password"
              placeholder="可选：主通道 429/502 时自动零中断切换至此企业通道 sk-..."
              class="w-full px-3 py-1.5 border rounded-lg bg-white font-mono"
            />
          </div>

          <div class="flex gap-2 pt-1">
            <button @click="saveConfig" class="flex-1 py-2 bg-gov-600 text-white font-bold rounded-lg hover:bg-gov-700">
              💾 保存分组与防降智配置
            </button>
            <button
              @click="runProbe"
              :disabled="probing"
              class="px-4 py-2 bg-emerald-600 text-white font-bold rounded-lg hover:bg-emerald-700 disabled:opacity-50"
            >
              {{ probing ? '核验中...' : '🩺 运行不降智探针' }}
            </button>
          </div>
        </div>

        <div v-if="probeOutput" :class="probeOutput.ok ? 'bg-emerald-50 border-emerald-300 text-emerald-900' : 'bg-red-50 border-red-300 text-red-800'" class="p-3.5 rounded-xl border space-y-1">
          <div class="font-bold">
            {{ probeOutput.ok ? `✅ 探针核验通过（${probeOutput.latencyMs}ms · 协议 ${probeOutput.protocol}）` : `❌ 探针异常：${probeOutput.error}` }}
          </div>
          <div v-if="probeOutput.text" class="text-[11px] leading-relaxed">{{ probeOutput.text }}</div>
          <div v-if="probeOutput.requestId" class="text-[10px] font-mono text-emerald-700">X-Request-Id: {{ probeOutput.requestId }}</div>
        </div>

        <!-- 实时调用遥测日志 (含 Request ID 方便按 PDF 第6页规范排查) -->
        <div class="space-y-2">
          <div class="font-bold text-slate-800">📊 最近通道调用遥测记录（含 X-Request-Id 审计）</div>
          <div v-if="!status.telemetry?.length" class="text-slate-400 text-[11px]">暂无调用记录，点击上方探针或使用任一 AI 功能即可生成。</div>
          <div v-for="(t, i) in status.telemetry" :key="i" class="p-2.5 rounded-lg border bg-white flex justify-between items-center text-[11px]">
            <div>
              <div class="font-semibold text-slate-800">
                <span :class="t.ok ? 'text-emerald-600' : 'text-red-600'">●</span> {{ t.task }} · <span class="font-mono">{{ t.model }}</span>
              </div>
              <div class="text-[10px] text-slate-400 font-mono">
                {{ t.groupName }} ｜ ReqID: {{ t.requestId || '-' }}
              </div>
            </div>
            <div class="font-mono font-bold text-gov-600">{{ t.latencyMs }}ms</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
