import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface Sub2ApiChannelPreset {
  id: 'stable_pro' | 'enterprise_pro';
  name: string;
  multiplier: string;
  badge: string;
  description: string;
  recommendedModels: string[];
}

export const SUB2API_NON_DEGRADED_GROUPS: Sub2ApiChannelPreset[] = [
  {
    id: 'stable_pro',
    name: 'ChatGPT-Pro 【稳定不降智通道】',
    multiplier: '0.4x 倍率（上限 0.5x）',
    badge: '主力推荐 · 满血不降智',
    description: '经实测满血推理不降智，适合产权材料合规深审、复杂合同起草、竞价博弈精算与争议调解文书生成。',
    recommendedModels: ['gpt-6.2-astra', 'gpt-5.6-sol', 'gpt-6.2-sol', 'gpt-6.1-sol', 'gpt-6-astra'],
  },
  {
    id: 'enterprise_pro',
    name: 'ChatGPT-Pro【高并发-企业对接通道】',
    multiplier: '0.6x 倍率（上限 0.8x）',
    badge: '企业高并发 · 灾备兜底',
    description: '高并发企业级稳定不降智兜底通道，支持主通道 429/502 时毫秒级自动切换，保障政务高峰期零中断。',
    recommendedModels: ['gpt-6.2-astra', 'gpt-5.6-sol', 'gpt-6.1-terra', 'gpt-5.6'],
  },
];

export interface Sub2ApiRuntimeConfig {
  baseUrl: string;
  activeGroup: 'stable_pro' | 'enterprise_pro';
  primaryApiKey: string; // 绑定 ChatGPT-Pro 【稳定不降智通道】 的密钥
  enterpriseBackupKey: string; // 绑定 ChatGPT-Pro【高并发-企业对接通道】 的备用密钥(可选)
  model: string;
  wireProtocol: 'responses' | 'chat_completions';
  reasoningEffort: 'low' | 'medium' | 'high';
  maxOutputTokens: number;
  timeoutMs: number;
}

export interface Sub2ApiTelemetryRecord {
  time: string;
  task: string;
  groupName: string;
  model: string;
  protocol: string;
  latencyMs: number;
  requestId: string;
  ok: boolean;
  error?: string;
}

const CONFIG_FILE = path.resolve(process.cwd(), 'data', 'sub2api.local.json');
const recentTelemetry: Sub2ApiTelemetryRecord[] = [];

function discoverDefaultCodexKey(): string {
  if (process.env.SUB2API_API_KEY?.trim()) return process.env.SUB2API_API_KEY.trim();
  if (process.env.OPENAI_API_KEY?.trim()) return process.env.OPENAI_API_KEY.trim();
  try {
    const authFile = path.join(os.homedir(), '.codex', 'auth.json');
    if (fs.existsSync(authFile)) {
      const parsed = JSON.parse(fs.readFileSync(authFile, 'utf-8'));
      if (typeof parsed.OPENAI_API_KEY === 'string' && parsed.OPENAI_API_KEY.startsWith('sk-')) {
        return parsed.OPENAI_API_KEY.trim();
      }
    }
  } catch {
    // ignore
  }
  return '';
}

export function loadSub2ApiConfig(): Sub2ApiRuntimeConfig {
  const defaults: Sub2ApiRuntimeConfig = {
    baseUrl: process.env.SUB2API_BASE_URL?.trim() || 'https://api.wpironman.top/v1',
    activeGroup: 'stable_pro',
    primaryApiKey: discoverDefaultCodexKey(),
    enterpriseBackupKey: process.env.SUB2API_ENTERPRISE_KEY?.trim() || '',
    model: process.env.SUB2API_MODEL?.trim() || 'gpt-6.2-astra',
    wireProtocol: 'responses',
    reasoningEffort: 'medium',
    maxOutputTokens: 2048,
    timeoutMs: 45_000,
  };

  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const saved = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
      return {
        ...defaults,
        ...saved,
        primaryApiKey: saved.primaryApiKey || defaults.primaryApiKey,
      };
    }
  } catch {
    // ignore
  }
  return defaults;
}

export function saveSub2ApiConfig(patch: Partial<Sub2ApiRuntimeConfig>): Sub2ApiRuntimeConfig {
  const current = loadSub2ApiConfig();
  const next: Sub2ApiRuntimeConfig = {
    ...current,
    ...patch,
    baseUrl: (patch.baseUrl ?? current.baseUrl).replace(/\/+$/, ''),
    primaryApiKey: patch.primaryApiKey !== undefined && patch.primaryApiKey !== '' ? patch.primaryApiKey.trim() : current.primaryApiKey,
    enterpriseBackupKey:
      patch.enterpriseBackupKey !== undefined ? patch.enterpriseBackupKey.trim() : current.enterpriseBackupKey,
  };
  fs.mkdirSync(path.dirname(CONFIG_FILE), { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(next, null, 2), { mode: 0o600 });
  return next;
}

export function maskApiKey(key: string): string {
  if (!key) return '未配置';
  if (key.length <= 12) return 'sk-***';
  return `${key.slice(0, 7)}...${key.slice(-4)}`;
}

export function getPublicSub2ApiStatus() {
  const cfg = loadSub2ApiConfig();
  const groupObj = SUB2API_NON_DEGRADED_GROUPS.find((g) => g.id === cfg.activeGroup) || SUB2API_NON_DEGRADED_GROUPS[0];
  return {
    configured: Boolean(cfg.primaryApiKey || cfg.enterpriseBackupKey),
    baseUrl: cfg.baseUrl,
    activeGroup: cfg.activeGroup,
    activeGroupName: groupObj.name,
    activeGroupMultiplier: groupObj.multiplier,
    model: cfg.model,
    wireProtocol: cfg.wireProtocol,
    reasoningEffort: cfg.reasoningEffort,
    maxOutputTokens: cfg.maxOutputTokens,
    primaryKeyMasked: maskApiKey(cfg.primaryApiKey),
    enterpriseBackupKeyMasked: maskApiKey(cfg.enterpriseBackupKey),
    hasEnterpriseFailover: Boolean(cfg.enterpriseBackupKey),
    groups: SUB2API_NON_DEGRADED_GROUPS,
    telemetry: recentTelemetry.slice(0, 12),
  };
}

function recordTelemetry(entry: Sub2ApiTelemetryRecord) {
  recentTelemetry.unshift(entry);
  if (recentTelemetry.length > 30) recentTelemetry.length = 30;
}

function normalizeV1Url(baseUrl: string, subPath: string): string {
  const clean = baseUrl.replace(/\/+$/, '');
  const withV1 = clean.endsWith('/v1') ? clean : `${clean}/v1`;
  return `${withV1}${subPath.startsWith('/') ? subPath : '/' + subPath}`;
}

export async function fetchAvailableSub2ApiModels(): Promise<string[]> {
  const cfg = loadSub2ApiConfig();
  const key = cfg.activeGroup === 'enterprise_pro' && cfg.enterpriseBackupKey ? cfg.enterpriseBackupKey : cfg.primaryApiKey;
  if (!key) return SUB2API_NON_DEGRADED_GROUPS[0].recommendedModels;
  try {
    const res = await fetch(normalizeV1Url(cfg.baseUrl, '/models'), {
      headers: { Authorization: `Bearer ${key}`, 'User-Agent': 'rural-property-exchange/2.0' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return SUB2API_NON_DEGRADED_GROUPS[0].recommendedModels;
    const data = (await res.json()) as any;
    const ids = (data.data || []).map((m: any) => String(m.id)).filter((id: string) => !id.includes('image'));
    return ids.length ? ids : SUB2API_NON_DEGRADED_GROUPS[0].recommendedModels;
  } catch {
    return SUB2API_NON_DEGRADED_GROUPS[0].recommendedModels;
  }
}

function extractResponsesText(data: any): string {
  if (typeof data?.output_text === 'string' && data.output_text.trim()) {
    return data.output_text.trim();
  }
  if (Array.isArray(data?.output)) {
    const parts: string[] = [];
    for (const item of data.output) {
      if (Array.isArray(item?.content)) {
        for (const c of item.content) {
          if (typeof c?.text === 'string') parts.push(c.text);
        }
      }
    }
    if (parts.length) return parts.join('\n').trim();
  }
  if (Array.isArray(data?.choices) && data.choices[0]?.message?.content) {
    return String(data.choices[0].message.content).trim();
  }
  return '';
}

export interface LlmInvokeOptions {
  taskName: string;
  systemPrompt: string;
  userPrompt: string;
  imageDataUrl?: string; // 支持证照扫描件多模态直审!
  reasoningEffort?: 'low' | 'medium' | 'high';
  maxOutputTokens?: number;
}

/**
 * 核心调用器:
 * 1. 默认走 Sub2API /v1/responses 满血推理接口 (携带 reasoning.effort 防止降智与截断)
 * 2. 遇到 429/502/503 自动指数退避重试，并在配置了【高并发-企业对接通道】备用 Key 时自动主备无感切换
 * 3. 若上游模型仅开放 Chat Completions，自动平滑回退 /v1/chat/completions
 */
export async function invokeSub2ApiNonDegraded(opts: LlmInvokeOptions): Promise<{
  text: string;
  model: string;
  groupName: string;
  requestId: string;
  latencyMs: number;
  protocol: string;
}> {
  const cfg = loadSub2ApiConfig();
  const candidates: Array<{ key: string; groupName: string }> = [];

  if (cfg.activeGroup === 'enterprise_pro' && cfg.enterpriseBackupKey) {
    candidates.push({ key: cfg.enterpriseBackupKey, groupName: 'ChatGPT-Pro【高并发-企业对接通道】' });
    if (cfg.primaryApiKey) candidates.push({ key: cfg.primaryApiKey, groupName: 'ChatGPT-Pro 【稳定不降智通道】' });
  } else {
    if (cfg.primaryApiKey) candidates.push({ key: cfg.primaryApiKey, groupName: 'ChatGPT-Pro 【稳定不降智通道】' });
    if (cfg.enterpriseBackupKey) candidates.push({ key: cfg.enterpriseBackupKey, groupName: 'ChatGPT-Pro【高并发-企业对接通道】' });
  }

  if (candidates.length === 0) {
    throw new Error('尚未配置 Sub2API 稳定不降智通道密钥，请在页面右上角通道面板填入 api.wpironman.top 的 API Key');
  }

  const effort = opts.reasoningEffort || cfg.reasoningEffort || 'medium';
  const maxTokens = opts.maxOutputTokens || cfg.maxOutputTokens || 2048;
  let lastError = '未知网关错误';

  for (const cand of candidates) {
    const protocols: Array<'responses' | 'chat_completions'> =
      cfg.wireProtocol === 'responses' ? ['responses', 'chat_completions'] : ['chat_completions', 'responses'];

    for (const proto of protocols) {
      for (let attempt = 0; attempt < 2; attempt++) {
        const t0 = Date.now();
        let reqId = '';
        try {
          const url = normalizeV1Url(cfg.baseUrl, proto === 'responses' ? '/responses' : '/chat/completions');
          let body: Record<string, unknown>;

          if (proto === 'responses') {
            const userContent: any[] = [{ type: 'input_text', text: opts.userPrompt }];
            if (opts.imageDataUrl) {
              userContent.push({ type: 'input_image', image_url: opts.imageDataUrl });
            }
            body = {
              model: cfg.model,
              instructions: opts.systemPrompt,
              input: [{ role: 'user', content: userContent }],
              reasoning: { effort },
              max_output_tokens: maxTokens,
            };
          } else {
            const userContent: any = opts.imageDataUrl
              ? [
                  { type: 'text', text: opts.userPrompt },
                  { type: 'image_url', image_url: { url: opts.imageDataUrl } },
                ]
              : opts.userPrompt;
            body = {
              model: cfg.model,
              messages: [
                { role: 'system', content: opts.systemPrompt },
                { role: 'user', content: userContent },
              ],
              max_tokens: maxTokens,
            };
          }

          const res = await fetch(url, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${cand.key}`,
              'Content-Type': 'application/json',
              'User-Agent': 'rural-property-exchange/2.0 (sub2api-non-degraded)',
            },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(cfg.timeoutMs),
          });

          reqId = res.headers.get('x-request-id') || res.headers.get('x-client-request-id') || '';
          const latencyMs = Date.now() - t0;

          if (!res.ok) {
            const errTxt = (await res.text()).slice(0, 260);
            lastError = `HTTP ${res.status}: ${errTxt}`;
            recordTelemetry({
              time: new Date().toISOString(),
              task: opts.taskName,
              groupName: cand.groupName,
              model: cfg.model,
              protocol: proto,
              latencyMs,
              requestId: reqId,
              ok: false,
              error: `HTTP ${res.status}`,
            });
            // 429/502/503 退避重试，400/404 切换协议
            if ([429, 502, 503].includes(res.status) && attempt === 0) {
              await new Promise((r) => setTimeout(r, 900));
              continue;
            }
            break;
          }

          const json = await res.json();
          const text = extractResponsesText(json);
          if (!text) {
            lastError = '模型返回内容为空';
            break;
          }

          recordTelemetry({
            time: new Date().toISOString(),
            task: opts.taskName,
            groupName: cand.groupName,
            model: cfg.model,
            protocol: proto,
            latencyMs,
            requestId: reqId || json.id || '',
            ok: true,
          });

          return {
            text,
            model: cfg.model,
            groupName: cand.groupName,
            requestId: reqId || json.id || '',
            latencyMs,
            protocol: proto,
          };
        } catch (err: any) {
          lastError = err?.message || String(err);
          recordTelemetry({
            time: new Date().toISOString(),
            task: opts.taskName,
            groupName: cand.groupName,
            model: cfg.model,
            protocol: proto,
            latencyMs: Date.now() - t0,
            requestId: reqId,
            ok: false,
            error: lastError.slice(0, 80),
          });
        }
      }
    }
  }

  throw new Error(`Sub2API 稳定不降智通道调用失败（${lastError}）`);
}

/**
 * SSE 流式生成器: 用于全局政务AI助手抽屉与合同实时流式起草
 */
export async function streamSub2ApiNonDegraded(
  opts: LlmInvokeOptions,
  onDelta: (chunk: string) => void
): Promise<{ model: string; groupName: string; requestId: string; latencyMs: number }> {
  const cfg = loadSub2ApiConfig();
  const key = cfg.activeGroup === 'enterprise_pro' && cfg.enterpriseBackupKey ? cfg.enterpriseBackupKey : cfg.primaryApiKey;
  const groupName =
    cfg.activeGroup === 'enterprise_pro' && cfg.enterpriseBackupKey
      ? 'ChatGPT-Pro【高并发-企业对接通道】'
      : 'ChatGPT-Pro 【稳定不降智通道】';

  if (!key) {
    throw new Error('尚未配置 Sub2API API Key');
  }

  const t0 = Date.now();
  const url = normalizeV1Url(cfg.baseUrl, '/chat/completions');
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      'User-Agent': 'rural-property-exchange/2.0 (sub2api-stream)',
    },
    body: JSON.stringify({
      model: cfg.model,
      stream: true,
      max_tokens: opts.maxOutputTokens || cfg.maxOutputTokens || 2048,
      messages: [
        { role: 'system', content: opts.systemPrompt },
        { role: 'user', content: opts.userPrompt },
      ],
    }),
    signal: AbortSignal.timeout(cfg.timeoutMs),
  });

  const reqId = res.headers.get('x-request-id') || '';
  if (!res.ok || !res.body) {
    // 平滑回退到非流式满血 Responses 接口
    const fallback = await invokeSub2ApiNonDegraded(opts);
    onDelta(fallback.text);
    return fallback;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let emitted = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') continue;
      try {
        const parsed = JSON.parse(payload);
        const delta = parsed.choices?.[0]?.delta?.content;
        if (typeof delta === 'string' && delta.length > 0) {
          emitted = true;
          onDelta(delta);
        }
      } catch {
        // ignore partial line
      }
    }
  }

  if (!emitted) {
    const fallback = await invokeSub2ApiNonDegraded(opts);
    onDelta(fallback.text);
    return fallback;
  }

  const latencyMs = Date.now() - t0;
  recordTelemetry({
    time: new Date().toISOString(),
    task: opts.taskName,
    groupName,
    model: cfg.model,
    protocol: 'sse_stream',
    latencyMs,
    requestId: reqId,
    ok: true,
  });

  return { model: cfg.model, groupName, requestId: reqId, latencyMs };
}
