<script setup lang="ts">
import { ref } from 'vue';
import { ShieldCheck, Printer, X, Send } from 'lucide-vue-next';
import { apiGet, apiPost } from '../api/client';
import { showToast } from '../stores/session';

const props = defineProps<{
  cert: any | null;
}>();
const emit = defineEmits<{ (e: 'close'): void }>();

const verifyMsg = ref('');
const mailAddr = ref('');
const deliveryReceipt = ref('');

async function verifyOnline() {
  if (!props.cert) return;
  const res = await apiGet(`/api/certificates/verify/${encodeURIComponent(props.cert.cert_no)}`);
  verifyMsg.value = `${res.message} · 指纹 ${res.certificate.verify_hash.slice(0, 16)}`;
}

async function submitDelivery(mode: 'electronic' | 'mail') {
  if (!props.cert?.id && !props.cert?.cert_no) return;
  const id = props.cert.id || props.cert.cert_no;
  const res = await apiPost(`/api/certificates/${encodeURIComponent(id)}/delivery`, {
    deliveryMode: mode,
    mailAddress: mailAddr.value || '历城区彩石街道便民服务站代收点',
  });
  deliveryReceipt.value =
    mode === 'mail'
      ? `已生成政务专递寄送单：${res.trackingNo}（政务网归档回执 ${res.govArchiveReceipt}）`
      : `已多端推送并完成政务专网电子归档（回执号 ${res.govArchiveReceipt}）`;
  showToast(deliveryReceipt.value);
}

function printCert() {
  window.print();
}
</script>

<template>
  <Transition name="fade">
    <div v-if="cert" class="fixed inset-0 z-[1000] bg-black/45 backdrop-blur-md flex items-start sm:items-center justify-center p-2.5 sm:p-4 overflow-y-auto" @click.self="emit('close')">
      <div class="bg-white rounded-[22px] sm:rounded-[28px] max-w-3xl w-full my-auto shadow-[0_24px_64px_rgba(0,0,0,0.22)] border border-black/[0.06] p-4 sm:p-6 md:p-8">
        <div class="no-print flex flex-wrap justify-between items-center gap-2 mb-4 sm:mb-5">
          <div class="text-xs text-[#86868B] font-medium">电子证照档案预览</div>
          <div class="flex items-center gap-1.5 sm:gap-2">
            <button @click="verifyOnline" class="apple-btn-secondary py-1.5 px-2.5 sm:px-3.5 text-xs">
              <ShieldCheck class="w-3.5 h-3.5 text-[#1D8348]" />
              <span>指纹验真</span>
            </button>
            <button @click="printCert" class="apple-btn-primary py-1.5 px-3 sm:px-4 text-xs">
              <Printer class="w-3.5 h-3.5" />
              <span>打印/PDF</span>
            </button>
            <button @click="emit('close')" class="w-8 h-8 rounded-full bg-[#F5F5F7] hover:bg-[#E8E8ED] flex items-center justify-center text-[#6E6E73]">
              <X class="w-4 h-4" />
            </button>
          </div>
        </div>

        <div v-if="verifyMsg" class="no-print mb-4 px-4 py-2.5 rounded-2xl bg-[#EAF7EE] text-[#1D8348] text-xs font-medium flex items-center gap-2">
          <ShieldCheck class="w-4 h-4 shrink-0" />
          <span>{{ verifyMsg }}</span>
        </div>

        <div v-if="deliveryReceipt" class="no-print mb-4 px-4 py-2.5 rounded-2xl bg-[#0071E3]/[0.08] text-[#0071E3] text-xs font-medium">
          {{ deliveryReceipt }}
        </div>

        <div v-if="cert.id" class="no-print mb-5 p-3 rounded-2xl bg-[#F5F5F7] flex flex-wrap items-center justify-between gap-2 text-xs">
          <input v-model="mailAddr" placeholder="如需纸质证照邮寄送达，填写收件地址..." class="apple-input bg-white py-1.5 flex-1 min-w-[200px]" />
          <div class="flex gap-2">
            <button @click="submitDelivery('electronic')" class="apple-btn-secondary bg-white py-1.5 text-xs">政务网电子归档送达</button>
            <button @click="submitDelivery('mail')" class="apple-btn-dark py-1.5 text-xs">
              <Send class="w-3 h-3" />
              <span>登记邮寄送达</span>
            </button>
          </div>
        </div>

        <div class="border border-[#B91C1C]/45 p-4 sm:p-7 bg-[#FFFCF7] rounded-2xl">
          <div class="text-center border-b border-[#B91C1C]/30 pb-4 sm:pb-5 mb-4 sm:mb-6">
            <div class="text-[10px] sm:text-[11px] tracking-[0.12em] sm:tracking-[0.25em] text-[#B91C1C] font-medium">农村集体产权与安置回建房流转法定凭证</div>
            <h2 class="text-xl sm:text-2xl md:text-[28px] font-serif font-bold text-[#B91C1C] mt-1.5 tracking-[0.08em] sm:tracking-[0.18em]">农村产权交易鉴证书</h2>
            <div class="text-xs text-[#6E6E73] mt-2 tabular-nums">证照编号：<strong class="text-[#1D1D1F]">{{ cert.cert_no }}</strong></div>
          </div>

          <div class="grid md:grid-cols-3 gap-5 sm:gap-6 text-[13px]">
            <div class="md:col-span-2 space-y-2.5 sm:space-y-3 text-[#1D1D1F]">
              <div><span class="text-[#86868B]">标的名称：</span><strong class="font-semibold">{{ cert.title }}</strong></div>
              <div class="grid sm:grid-cols-2 gap-2 sm:gap-3">
                <div><span class="text-[#86868B]">转让方：</span><strong class="font-semibold">{{ cert.transferor }}</strong></div>
                <div><span class="text-[#86868B]">受让方：</span><strong class="font-semibold">{{ cert.transferee }}</strong></div>
              </div>
              <div class="grid sm:grid-cols-2 gap-2 sm:gap-3">
                <div>
                  <span class="text-[#86868B]">成交价款：</span>
                  <strong class="text-[#B91C1C] tabular-nums font-semibold">¥{{ Number(cert.amount).toLocaleString() }} 元</strong>
                </div>
                <div><span class="text-[#86868B]">核定规模：</span><strong class="font-semibold">{{ cert.area_info }}</strong></div>
              </div>
              <div><span class="text-[#86868B]">所属区域：</span>{{ cert.region_name }}</div>
              <div class="text-xs bg-white p-3 rounded-xl border border-black/[0.06]">
                <div class="text-[#86868B] mb-1">CGCS2000 界址拐点坐标：</div>
                <code class="text-[#1D1D1F] break-all text-[11px] tabular-nums">{{ cert.coords_summary }}</code>
              </div>
              <div class="text-[11px] text-[#86868B] tabular-nums">
                签发时间：{{ cert.issued_at?.slice(0, 19).replace('T', ' ') }} ｜ 状态：<span class="text-[#1D8348] font-medium">有效（政务网已归档）</span>
              </div>
            </div>

            <div class="space-y-3 flex flex-col items-center justify-between bg-white p-3.5 rounded-2xl border border-black/[0.06]">
              <div class="w-full rounded-lg overflow-hidden" v-html="cert.boundarySvg"></div>
              <div class="flex flex-col items-center">
                <img v-if="cert.qrDataUrl" :src="cert.qrDataUrl" alt="防伪核验码" class="w-28 h-28 p-1.5 border border-black/[0.06] rounded-xl" />
                <span class="text-[10px] text-[#86868B] mt-1.5">扫码在线核验证书真伪</span>
              </div>
            </div>
          </div>

          <div class="mt-6 pt-4 border-t border-dashed border-[#B91C1C]/25 flex flex-wrap justify-between items-center gap-2 text-[11px] text-[#6E6E73]">
            <span class="font-mono">SHA-256: {{ cert.verify_hash?.slice(0, 32) }}...</span>
            <span class="px-3.5 py-1 border border-[#B91C1C] text-[#B91C1C] font-semibold rounded-full">
              市农村综合产权交易中心鉴证专用章
            </span>
          </div>
        </div>
      </div>
    </div>
  </Transition>
</template>
