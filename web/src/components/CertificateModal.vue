<script setup lang="ts">
import { ref } from 'vue';
import { apiGet } from '../api/client';

const props = defineProps<{
  cert: any | null;
}>();
const emit = defineEmits<{ (e: 'close'): void }>();

const verifyMsg = ref('');

async function verifyOnline() {
  if (!props.cert) return;
  const res = await apiGet(`/api/certificates/verify/${encodeURIComponent(props.cert.cert_no)}`);
  verifyMsg.value = `${res.message}（数字指纹前16位：${res.certificate.verify_hash.slice(0, 16)}）`;
}

function printCert() {
  window.print();
}
</script>

<template>
  <div v-if="cert" class="fixed inset-0 z-[1000] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
    <div class="bg-white rounded-2xl max-w-3xl w-full shadow-2xl border-4 border-amber-600/80 p-6 md:p-8 relative">
      <div class="no-print flex justify-end gap-2 mb-3">
        <button @click="verifyOnline" class="px-3 py-1.5 text-xs bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 font-medium">
          🛡 在线防伪哈希验真
        </button>
        <button @click="printCert" class="px-3 py-1.5 text-xs bg-gov-600 text-white rounded-lg hover:bg-gov-700 font-medium">
          🖨 窗口自助打印 / 导出 PDF
        </button>
        <button @click="emit('close')" class="px-2.5 py-1.5 text-xs bg-slate-200 text-slate-700 rounded-lg hover:bg-slate-300">关闭</button>
      </div>

      <div v-if="verifyMsg" class="no-print mb-4 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-medium">
        ✔ {{ verifyMsg }}
      </div>

      <div class="border-2 border-red-700 p-6 bg-amber-50/20 rounded">
        <div class="text-center border-b-2 border-red-700 pb-4 mb-5">
          <div class="text-xs tracking-[0.28em] text-red-700 font-semibold">农村集体产权与安置回建房流转法定凭证</div>
          <h2 class="text-2xl md:text-3xl font-serif font-bold text-red-700 mt-1 tracking-widest">农村产权交易鉴证书</h2>
          <div class="text-xs text-slate-600 mt-2">鉴证书编号：<strong class="text-slate-900">{{ cert.cert_no }}</strong></div>
        </div>

        <div class="grid md:grid-cols-3 gap-5 text-sm">
          <div class="md:col-span-2 space-y-2.5 text-slate-800">
            <div><span class="text-slate-500">项目名称：</span><strong>{{ cert.title }}</strong></div>
            <div class="grid grid-cols-2 gap-2">
              <div><span class="text-slate-500">转让方（流出方）：</span><strong>{{ cert.transferor }}</strong></div>
              <div><span class="text-slate-500">受让方（流入方）：</span><strong>{{ cert.transferee }}</strong></div>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div><span class="text-slate-500">成交金额：</span><strong class="text-red-700">¥{{ Number(cert.amount).toLocaleString() }} 元</strong></div>
              <div><span class="text-slate-500">核定规模：</span><strong>{{ cert.area_info }}</strong></div>
            </div>
            <div><span class="text-slate-500">所属行政区：</span>{{ cert.region_name }}</div>
            <div class="text-xs bg-white p-2.5 rounded border border-slate-200">
              <div class="text-slate-500 mb-0.5">关联 GIS 地块边界拐点坐标（CGCS2000）：</div>
              <code class="text-slate-700 break-all">{{ cert.coords_summary }}</code>
            </div>
            <div class="text-[11px] text-slate-500">
              签发时间：{{ cert.issued_at?.slice(0, 19).replace('T', ' ') }} ｜ 有效状态：<b class="text-emerald-700">生效中（政务网已归档）</b>
            </div>
          </div>

          <div class="space-y-3 flex flex-col items-center justify-between bg-white p-3 rounded-lg border border-slate-200">
            <div class="w-full" v-html="cert.boundarySvg"></div>
            <div class="flex flex-col items-center">
              <img v-if="cert.qrDataUrl" :src="cert.qrDataUrl" alt="防伪二维码" class="w-28 h-28 border p-1 rounded" />
              <span class="text-[10px] text-slate-500 mt-1">扫码核验电子鉴证书真伪</span>
            </div>
          </div>
        </div>

        <div class="mt-5 pt-3 border-t border-dashed border-red-300 flex justify-between items-center text-xs text-slate-600">
          <span>SHA-256 防伪签名摘要：{{ cert.verify_hash?.slice(0, 32) }}...</span>
          <span class="px-3 py-1 border-2 border-red-600 text-red-700 font-bold rounded-full -rotate-3">
            ★ 市农村综合产权交易中心鉴证专用章 ★
          </span>
        </div>
      </div>
    </div>
  </div>
</template>
