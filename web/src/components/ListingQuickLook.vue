<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Box, ArrowRight, FileText, MapPin, ShieldCheck } from 'lucide-vue-next';
import CivicDialog from './CivicDialog.vue';
import { apiGet } from '../api/client';

const props = defineProps<{
  listing: any | null;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'open3d', item: any): void;
  (e: 'enterHall', item: any): void;
}>();

const bids = ref<any[]>([]);
const loading = ref(false);

watch(
  () => props.listing?.id,
  async (id) => {
    if (!id) return;
    loading.value = true;
    try {
      const res = await apiGet(`/api/listings/${id}/detail`);
      bids.value = (res.bids || []).slice().reverse();
    } finally {
      loading.value = false;
    }
  },
  { immediate: true }
);

const coordsList = computed(() => {
  if (!props.listing?.geojson) return [];
  try {
    const poly = JSON.parse(props.listing.geojson);
    return (poly.coordinates?.[0] || []).slice(0, 4);
  } catch {
    return [];
  }
});

const sparklinePath = computed(() => {
  if (!props.listing) return '';
  const pts = [Number(props.listing.start_price), ...bids.value.map((b) => Number(b.amount))];
  if (pts.length < 2) pts.push(Number(props.listing.current_price));
  const min = Math.min(...pts) * 0.985;
  const max = Math.max(...pts) * 1.01;
  const span = Math.max(1, max - min);
  return pts
    .map((v, idx) => {
      const x = 12 + (idx / Math.max(1, pts.length - 1)) * 296;
      const y = 76 - ((v - min) / span) * 60;
      return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
});

const stepIndex = computed(() => {
  const st = props.listing?.status;
  if (st === 'pre_public') return 1;
  if (st === 'enrolling') return 2;
  if (st === 'bidding') return 3;
  if (st === 'deal_closed') return 5;
  return 2;
});
</script>

<template>
  <CivicDialog v-if="listing" title="项目速览" :detail="listing.code" drawer @close="emit('close')">
        <div class="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:p-6 space-y-5 text-sm">
          <div>
            <span class="apple-badge bg-[#eaf5ed] text-[#08644d] mb-2">{{ listing.category }}</span>
            <h2 class="text-lg font-semibold text-[#1D1D1F] leading-snug">{{ listing.title }}</h2>
            <div class="flex items-center gap-1.5 text-[#6E6E73] mt-1.5">
              <MapPin class="w-3.5 h-3.5" />
              <span>{{ listing.region_name }} · {{ listing.village_name }} · 权证 {{ listing.cert_no }}</span>
            </div>
          </div>

          <!-- 5-Step Flow Progress -->
          <div class="space-y-2">
            <h3 class="font-semibold text-[#224736]">交易进度</h3>
            <div class="grid grid-cols-5 gap-1.5">
              <div v-for="(name, i) in ['挂牌公示', '实名报名', '保证金激活', '电子竞价', '合同鉴证']" :key="name" class="space-y-1">
                <div class="h-1.5 rounded" :class="stepIndex >= i + 1 ? 'bg-[#087957]' : 'bg-[#e4ebe5]'"></div>
                <div class="text-[10.5px] text-center" :class="stepIndex >= i + 1 ? 'text-[#1D1D1F] font-medium' : 'text-[#86868B]'">
                  {{ name }}
                </div>
              </div>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-[#d6e2d8] bg-[#d6e2d8]">
            <div class="p-3 bg-[#eef6ef]">
              <div class="text-[#466451] text-xs">当前最高价</div>
              <div class="break-all text-lg font-semibold text-[#08644d] tabular-nums mt-1 sm:text-xl">¥{{ Number(listing.current_price).toLocaleString() }}</div>
            </div>
            <div class="p-3 bg-[#eef6ef]">
              <div class="text-[#466451] text-xs">折合亩均年成本</div>
              <div class="break-all text-lg font-semibold text-[#08644d] tabular-nums mt-1 sm:text-xl">
                ¥{{ (Number(listing.current_price) / Math.max(0.1, listing.area_mu) / Math.max(1, listing.lease_years)).toFixed(0) }}
                <span class="text-xs font-normal text-[#6E6E73]">/亩/年</span>
              </div>
            </div>
            <div class="p-3 bg-white">
              <div class="text-[#86868B] text-[11px]">确权面积与年限</div>
              <div class="font-semibold text-[13.5px] text-[#1D1D1F] tabular-nums mt-0.5">{{ listing.area_mu }} 亩 · {{ listing.lease_years }} 年</div>
            </div>
            <div class="p-3 bg-white">
              <div class="text-[#86868B] text-[11px]">法定交易保证金</div>
              <div class="font-semibold text-[13.5px] text-[#1D1D1F] tabular-nums mt-0.5">¥{{ Number(listing.deposit_amount).toLocaleString() }}</div>
            </div>
          </div>

          <!-- Bid Sparkline -->
          <div class="p-3 rounded-lg border border-[#d8e5db] bg-[#f6faf5] space-y-2">
            <div class="flex justify-between items-center">
              <span class="font-semibold text-[#1D1D1F]">价格阶梯走势</span>
              <span class="text-[11px] text-[#86868B] tabular-nums">{{ bids.length }} 次报价记录</span>
            </div>
            <svg viewBox="0 0 320 88" class="w-full h-20">
              <path :d="sparklinePath" fill="none" stroke="#087957" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </div>

          <!-- CGCS2000 Boundary Stakes -->
          <div class="space-y-2">
            <div class="flex justify-between items-center">
              <span class="font-semibold text-[#1D1D1F]">CGCS2000 界址拐点坐标</span>
              <span class="text-[11px] text-[#1D8348] flex items-center gap-1"><ShieldCheck class="w-3.5 h-3.5" /> 无重叠冲突</span>
            </div>
            <div class="grid grid-cols-2 gap-2 font-mono text-[11px] tabular-nums">
              <div v-for="(pt, idx) in coordsList" :key="idx" class="px-3 py-2 rounded-xl bg-[#F5F5F7] text-[#6E6E73]">
                J{{ idx + 1 }}: {{ pt[0]?.toFixed(5) }}E, {{ pt[1]?.toFixed(5) }}N
              </div>
            </div>
          </div>

          <!-- Attachments -->
          <div v-if="listing.attachments_json" class="space-y-2">
            <div class="font-semibold text-[#1D1D1F]">备案要件清单</div>
            <div
              v-for="att in JSON.parse(listing.attachments_json || '[]')"
              :key="att"
              class="px-3.5 py-2.5 rounded-xl bg-[#F5F5F7] flex items-center gap-2 text-[#1D1D1F]"
            >
              <FileText class="w-3.5 h-3.5 text-[#86868B]" />
              <span class="truncate">{{ att }}</span>
            </div>
          </div>
        </div>

        <!-- Bottom Action Bar -->
        <div style="padding-bottom: max(1rem, env(safe-area-inset-bottom));" class="p-3 sm:p-4 border-t border-[#d9e5da] bg-white flex flex-wrap gap-2">
          <button @click="emit('open3d', listing)" class="apple-btn-secondary flex-1">
            <Box class="w-4 h-4" />
            <span>三维宗地模型</span>
          </button>
          <button @click="emit('enterHall', listing)" class="apple-btn-primary flex-1">
            <span>{{ listing.status === 'bidding' ? '进入竞价大厅' : '办理报名/详情' }}</span>
            <ArrowRight class="w-4 h-4" />
          </button>
        </div>
  </CivicDialog>
</template>
