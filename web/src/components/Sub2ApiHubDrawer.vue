<script setup lang="ts">
import { onMounted, reactive, ref, watch } from 'vue';
import { X, Send, Settings2, MessageSquare, CheckCircle2, Activity } from 'lucide-vue-next';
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
watch(
  () => props.initialTab,
  (val) => {
    if (val) activeTab.value = val;
  }
);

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
    content: '已同步当前平台挂牌宗地、竞拍动态及回建房联审台账。需要协助测算租金、核查政策条款或梳理督办案件吗？',
  },
]);

const quickPrompts = [
  '对比当前在拍农地与林权标的折合亩均年租金',
  '梳理 HJF-202610-019 超期督办案的办结建议',
  '农村集体经营性建设用地入市与宅基地流转的核心区别',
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
  showToast(`已更新智能服务配置（${res.model}）`);
}

async function runProbe() {
  probing.value = true;
  probeOutput.value = null;
  try {
    const res = await apiPost('/api/sub2api/probe');
    probeOutput.value = res;
    await refreshStatus();
    showToast(`连通性与推理精度核验通过（${res.latencyMs}ms）`);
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

    if (!res.body) throw new Error('流式响应连接未就绪');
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
            messages.value[assistantIdx].meta = `${evt.model} · ${evt.latencyMs}ms`;
          } else if (evt.type === 'error') {
            messages.value[assistantIdx].content = `服务暂不可用：${evt.error}`;
          }
        } catch {
          // ignore
        }
      }
    }
    refreshStatus();
  } catch (err: any) {
    messages.value[assistantIdx].content = `请求未完成：${err.message}`;
  } finally {
    streaming.value = false;
  }
}

onMounted(() => refreshStatus());
</script>

<template>
  <Transition name="slide-right">
    <div v-if="open" class="no-print fixed inset-0 z-[1150] bg-black/25 backdrop-blur-xs flex justify-end" @click.self="emit('close')">
      <div class="bg-white/95 backdrop-blur-2xl w-full max-w-[460px] h-[100dvh] shadow-[-16px_0_48px_rgba(0,0,0,0.1)] border-l border-black/[0.06] flex flex-col">
        <!-- Cupertino 极简抽屉顶栏 -->
        <div class="px-5 py-4 border-b border-black/[0.06] flex justify-between items-center">
          <div class="apple-segmented">
            <button
              @click="activeTab = 'chat'"
              :class="activeTab === 'chat' ? 'apple-seg-btn-active' : ''"
              class="apple-seg-btn inline-flex items-center gap-1.5"
            >
              <MessageSquare class="w-3.5 h-3.5" />
              <span>业务咨询</span>
            </button>
            <button
              @click="activeTab = 'channel'"
              :class="activeTab === 'channel' ? 'apple-seg-btn-active' : ''"
              class="apple-seg-btn inline-flex items-center gap-1.5"
            >
              <Settings2 class="w-3.5 h-3.5" />
              <span>通道设置</span>
            </button>
          </div>
          <button @click="emit('close')" class="w-8 h-8 rounded-full bg-[#F5F5F7] hover:bg-[#E8E8ED] flex items-center justify-center text-[#6E6E73] transition">
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- 业务顾问流式对话 -->
        <div v-if="activeTab === 'chat'" class="flex-1 flex flex-col min-h-0">
          <div class="flex-1 overflow-y-auto p-5 space-y-4">
            <div class="space-y-1.5">
              <div class="text-[11px] text-[#86868B] font-medium px-1">快捷提问</div>
              <div class="flex flex-col gap-1.5">
                <button
                  v-for="qp in quickPrompts"
                  :key="qp"
                  @click="sendChat(qp)"
                  class="text-left text-[12.5px] px-3.5 py-2 rounded-2xl bg-[#F5F5F7] hover:bg-[#E8E8ED] text-[#1D1D1F] transition"
                >
                  {{ qp }}
                </button>
              </div>
            </div>

            <div v-for="(m, idx) in messages" :key="idx" :class="m.role === 'user' ? 'flex justify-end' : 'flex justify-start'">
              <div
                :class="
                  m.role === 'user'
                    ? 'bg-[#0071E3] text-white rounded-[20px] rounded-br-md'
                    : 'bg-[#F5F5F7] text-[#1D1D1F] rounded-[20px] rounded-bl-md'
                "
                class="max-w-[88%] px-4 py-3 text-[13px] leading-relaxed whitespace-pre-wrap"
              >
                <div>{{ m.content || (streaming && idx === messages.length - 1 ? '正在思考...' : '') }}</div>
                <div v-if="m.meta" class="mt-2 pt-1.5 border-t border-black/[0.06] text-[10.5px] text-[#86868B] tabular-nums">
                  {{ m.meta }}
                </div>
              </div>
            </div>
          </div>

          <div style="padding-bottom: max(1rem, env(safe-area-inset-bottom));" class="p-4 border-t border-black/[0.06] bg-white/80">
            <div class="flex items-center gap-2 bg-[#F5F5F7] rounded-full pl-4 pr-1.5 py-1.5 border border-black/[0.04] focus-within:bg-white focus-within:border-[#0071E3]/40 transition">
              <input
                v-model="chatInput"
                @keyup.enter="sendChat()"
                :disabled="streaming"
                placeholder="询问标的估值、政策依据或流程进度..."
                class="flex-1 bg-transparent text-[13px] text-[#1D1D1F] placeholder-[#86868B] outline-none"
              />
              <button
                @click="sendChat()"
                :disabled="streaming || !chatInput.trim()"
                class="w-8 h-8 rounded-full bg-[#0071E3] text-white flex items-center justify-center hover:bg-[#0077ED] disabled:opacity-35 transition"
              >
                <Send class="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        <!-- Sub2API 稳定不降智通道精细配置 -->
        <div v-else class="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          <div class="space-y-2">
            <div class="text-[11px] font-medium text-[#86868B] uppercase tracking-wider">Sub2API 服务分组</div>
            <div
              v-for="g in status.groups"
              :key="g.id"
              @click="cfgForm.activeGroup = g.id"
              :class="cfgForm.activeGroup === g.id ? 'border-[#0071E3] bg-[#0071E3]/[0.04] ring-1 ring-[#0071E3]' : 'border-black/[0.08] bg-white hover:border-black/20'"
              class="p-3.5 rounded-2xl border cursor-pointer transition"
            >
              <div class="flex justify-between items-center">
                <span class="font-semibold text-[13px] text-[#1D1D1F]">{{ g.name }}</span>
                <span class="text-[11px] text-[#0071E3] font-medium">{{ g.multiplier }}</span>
              </div>
              <div class="text-[11.5px] text-[#6E6E73] mt-1 leading-relaxed">{{ g.description }}</div>
            </div>
          </div>

          <div class="space-y-3 bg-[#F5F5F7] p-4 rounded-2xl">
            <div>
              <label class="text-[11px] font-medium text-[#6E6E73] block mb-1">网关地址</label>
              <input v-model="cfgForm.baseUrl" class="apple-input bg-white font-mono text-xs" />
            </div>
            <div class="grid grid-cols-2 gap-2.5">
              <div>
                <label class="text-[11px] font-medium text-[#6E6E73] block mb-1">模型</label>
                <select v-model="cfgForm.model" class="apple-input bg-white font-mono text-xs">
                  <option v-for="m in status.availableModels" :key="m" :value="m">{{ m }}</option>
                </select>
              </div>
              <div>
                <label class="text-[11px] font-medium text-[#6E6E73] block mb-1">推理深度</label>
                <select v-model="cfgForm.reasoningEffort" class="apple-input bg-white text-xs">
                  <option value="medium">标准均衡 (medium)</option>
                  <option value="high">深度推演 (high)</option>
                  <option value="low">快速响应 (low)</option>
                </select>
              </div>
            </div>

            <div>
              <label class="text-[11px] font-medium text-[#6E6E73] flex justify-between mb-1">
                <span>稳定不降智通道密钥</span>
                <span class="font-mono text-[#1D8348]">{{ status.primaryKeyMasked }}</span>
              </label>
              <input
                v-model="cfgForm.primaryApiKey"
                type="password"
                placeholder="留空保持当前本机密钥，或填入新 sk-..."
                class="apple-input bg-white font-mono text-xs"
              />
            </div>

            <div>
              <label class="text-[11px] font-medium text-[#6E6E73] flex justify-between mb-1">
                <span>企业高并发备用密钥（可选自动容灾）</span>
                <span class="font-mono text-[#86868B]">{{ status.enterpriseBackupKeyMasked }}</span>
              </label>
              <input
                v-model="cfgForm.enterpriseBackupKey"
                type="password"
                placeholder="主通道繁忙时自动无感切换"
                class="apple-input bg-white font-mono text-xs"
              />
            </div>

            <div class="flex gap-2 pt-1">
              <button @click="saveConfig" class="flex-1 apple-btn-primary">保存配置</button>
              <button @click="runProbe" :disabled="probing" class="apple-btn-secondary bg-white">
                <Activity class="w-3.5 h-3.5 text-[#0071E3]" />
                <span>{{ probing ? '检测中...' : '连通性校核' }}</span>
              </button>
            </div>
          </div>

          <div v-if="probeOutput" :class="probeOutput.ok ? 'bg-[#EAF7EE] text-[#1D8348]' : 'bg-[#FEECEC] text-[#D92D20]'" class="p-3.5 rounded-2xl space-y-1">
            <div class="font-semibold flex items-center gap-1.5">
              <CheckCircle2 v-if="probeOutput.ok" class="w-4 h-4" />
              <span>{{ probeOutput.ok ? `校核通过 · ${probeOutput.latencyMs}ms` : probeOutput.error }}</span>
            </div>
            <div v-if="probeOutput.text" class="text-[11.5px] opacity-90">{{ probeOutput.text }}</div>
          </div>

          <div v-if="status.telemetry?.length" class="space-y-2">
            <div class="text-[11px] font-medium text-[#86868B] uppercase tracking-wider">最近请求诊断</div>
            <div v-for="(t, i) in status.telemetry" :key="i" class="p-3 rounded-2xl border border-black/[0.05] bg-white flex justify-between items-center">
              <div>
                <div class="font-medium text-[#1D1D1F]">{{ t.task }}</div>
                <div class="text-[10.5px] text-[#86868B] font-mono">{{ t.model }} · {{ t.requestId?.slice(0, 14) || '-' }}</div>
              </div>
              <span class="tabular-nums font-medium text-[#6E6E73]">{{ t.latencyMs }}ms</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Transition>
</template>
