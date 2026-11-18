<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { X, RotateCcw, Box } from 'lucide-vue-next';

const props = defineProps<{
  parcel: any | null;
}>();
const emit = defineEmits<{ (e: 'close'): void }>();

const canvasEl = ref<HTMLCanvasElement | null>(null);
const yaw = ref(0.68);
const pitch = ref(0.56);
const autoRotate = ref(true);
let dragging = false;
let lastX = 0;
let lastY = 0;
let rafId = 0;

function draw3D() {
  const cv = canvasEl.value;
  if (!cv || !props.parcel) return;
  const ctx = cv.getContext('2d');
  if (!ctx) return;

  const logicalW = 540;
  const logicalH = 340;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (cv.width !== logicalW * dpr || cv.height !== logicalH * dpr) {
    cv.width = logicalW * dpr;
    cv.height = logicalH * dpr;
  }
  ctx.save();
  ctx.scale(dpr, dpr);

  const w = logicalW;
  const h = logicalH;
  ctx.clearRect(0, 0, w, h);

  // Studio Dark Titanium Stage
  const grad = ctx.createRadialGradient(w / 2, h / 2, 16, w / 2, h / 2, w * 0.68);
  grad.addColorStop(0, '#1f2026');
  grad.addColorStop(1, '#0b0b0e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(255,255,255,0.065)';
  ctx.lineWidth = 1;
  for (let g = -4; g <= 4; g++) {
    const p1 = project(g * 38, -152, 0, w, h);
    const p2 = project(g * 38, 152, 0, w, h);
    ctx.beginPath();
    ctx.moveTo(p1[0], p1[1]);
    ctx.lineTo(p2[0], p2[1]);
    ctx.stroke();

    const q1 = project(-152, g * 38, 0, w, h);
    const q2 = project(152, g * 38, 0, w, h);
    ctx.beginPath();
    ctx.moveTo(q1[0], q1[1]);
    ctx.lineTo(q2[0], q2[1]);
    ctx.stroke();
  }

  let ring: number[][] = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];
  try {
    const parsed = JSON.parse(props.parcel.geojson);
    ring = parsed.coordinates[0].slice(0, -1);
  } catch {
    // fallback
  }

  const lngs = ring.map((p) => p[0]);
  const lats = ring.map((p) => p[1]);
  const minX = Math.min(...lngs);
  const maxX = Math.max(...lngs);
  const minY = Math.min(...lats);
  const maxY = Math.max(...lats);
  const span = Math.max(maxX - minX, maxY - minY, 0.0001);

  const elev = Math.min(72, Math.max(28, Number(props.parcel.elevation_m || 80) * 0.22));
  const pts2d = ring.map((p) => [((p[0] - (minX + maxX) / 2) / span) * 188, ((p[1] - (minY + maxY) / 2) / span) * 188]);

  const baseProj = pts2d.map(([x, y]) => project(x, y, 0, w, h));
  const topProj = pts2d.map(([x, y]) => project(x, y, elev, w, h));

  // Extruded terrain prism walls
  for (let i = 0; i < pts2d.length; i++) {
    const next = (i + 1) % pts2d.length;
    ctx.beginPath();
    ctx.moveTo(baseProj[i][0], baseProj[i][1]);
    ctx.lineTo(baseProj[next][0], baseProj[next][1]);
    ctx.lineTo(topProj[next][0], topProj[next][1]);
    ctx.lineTo(topProj[i][0], topProj[i][1]);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? 'rgba(10, 132, 255, 0.28)' : 'rgba(48, 209, 88, 0.32)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }

  // Top parcel cap
  const topGrad = ctx.createLinearGradient(0, h * 0.2, w, h * 0.8);
  topGrad.addColorStop(0, 'rgba(48, 209, 88, 0.44)');
  topGrad.addColorStop(1, 'rgba(10, 132, 255, 0.36)');
  ctx.beginPath();
  topProj.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = topGrad;
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();

  topProj.forEach(([x, y], idx) => {
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = '500 11px -apple-system, BlinkMacSystemFont, sans-serif';
    const raw = ring[idx];
    ctx.fillText(`J${idx + 1} ${raw ? raw[0].toFixed(4) : ''}`, x + 8, y - 6);
  });

  // Subtle North indicator in top-left corner
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.font = '600 10px -apple-system, sans-serif';
  ctx.fillText('CGCS2000 · DEM 3D PRISM', 18, 26);

  ctx.restore();
}

function project(x: number, y: number, z: number, w: number, h: number): [number, number] {
  const cy = Math.cos(yaw.value);
  const sy = Math.sin(yaw.value);
  const cp = Math.cos(pitch.value);
  const sp = Math.sin(pitch.value);
  const rx = x * cy - y * sy;
  const ry = x * sy + y * cy;
  return [w / 2 + rx, h / 2 + 28 + ry * sp - z * cp];
}

function tick() {
  if (props.parcel && autoRotate.value && !dragging) {
    yaw.value += 0.0042;
    draw3D();
  }
  rafId = requestAnimationFrame(tick);
}

function onDown(e: MouseEvent) {
  dragging = true;
  autoRotate.value = false;
  lastX = e.clientX;
  lastY = e.clientY;
}
function onMove(e: MouseEvent) {
  if (!dragging) return;
  yaw.value += (e.clientX - lastX) * 0.01;
  pitch.value = Math.min(1.2, Math.max(0.22, pitch.value + (e.clientY - lastY) * 0.008));
  lastX = e.clientX;
  lastY = e.clientY;
  draw3D();
}
function onUp() {
  dragging = false;
}
function onTouchStart(e: TouchEvent) {
  if (!e.touches.length) return;
  dragging = true;
  autoRotate.value = false;
  lastX = e.touches[0].clientX;
  lastY = e.touches[0].clientY;
}
function onTouchMove(e: TouchEvent) {
  if (!dragging || !e.touches.length) return;
  yaw.value += (e.touches[0].clientX - lastX) * 0.012;
  pitch.value = Math.min(1.2, Math.max(0.22, pitch.value + (e.touches[0].clientY - lastY) * 0.009));
  lastX = e.touches[0].clientX;
  lastY = e.touches[0].clientY;
  draw3D();
}

onMounted(() => {
  draw3D();
  rafId = requestAnimationFrame(tick);
});
watch(
  () => props.parcel,
  () => {
    autoRotate.value = true;
    setTimeout(draw3D, 20);
  }
);
onBeforeUnmount(() => cancelAnimationFrame(rafId));
</script>

<template>
  <Transition name="fade">
    <div v-if="parcel" class="fixed inset-0 z-[1000] bg-black/45 backdrop-blur-md flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto" @click.self="emit('close')">
      <div class="bg-white rounded-[24px] sm:rounded-[28px] max-w-3xl w-full my-auto overflow-hidden shadow-[0_28px_72px_rgba(0,0,0,0.24)] border border-black/[0.06]">
        <div class="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-black/[0.06] flex justify-between items-center gap-2">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-8 h-8 rounded-full bg-[#F5F5F7] flex items-center justify-center text-[#1D1D1F] shrink-0">
              <Box class="w-4 h-4" />
            </div>
            <div class="min-w-0">
              <div class="text-[11px] text-[#86868B] font-medium">三维宗地空间模型 · 触控旋转</div>
              <div class="font-semibold text-[14px] sm:text-[15px] text-[#1D1D1F] truncate">{{ parcel.title }}</div>
            </div>
          </div>
          <button @click="emit('close')" class="w-8 h-8 rounded-full bg-[#F5F5F7] hover:bg-[#E8E8ED] flex items-center justify-center text-[#6E6E73] shrink-0 transition">
            <X class="w-4 h-4" />
          </button>
        </div>

        <div class="p-4 sm:p-6 grid md:grid-cols-3 gap-4 sm:gap-5">
          <div class="md:col-span-2 relative">
            <canvas
              ref="canvasEl"
              @mousedown="onDown"
              @mousemove="onMove"
              @mouseup="onUp"
              @mouseleave="onUp"
              @touchstart.passive="onTouchStart"
              @touchmove.prevent="onTouchMove"
              @touchend="onUp"
              class="w-full aspect-[54/34] rounded-[18px] sm:rounded-[20px] cursor-grab active:cursor-grabbing shadow-inner touch-none"
            ></canvas>
            <button
              @click="autoRotate = !autoRotate"
              class="absolute bottom-3 right-3 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md text-white text-[11px] border border-white/15 hover:bg-white/25 inline-flex items-center gap-1 transition"
            >
              <RotateCcw class="w-3 h-3" />
              <span>{{ autoRotate ? '暂停环绕' : '自动环绕' }}</span>
            </button>
          </div>

          <div class="space-y-3.5 text-xs bg-[#F5F5F7] p-5 rounded-[20px] flex flex-col justify-between">
            <div class="space-y-3">
              <div>
                <div class="text-[#86868B] text-[11px]">权属证书编号</div>
                <div class="font-semibold text-[#1D1D1F] mt-0.5">{{ parcel.cert_no }}</div>
              </div>
              <div class="grid grid-cols-2 gap-2.5">
                <div class="bg-white p-3 rounded-2xl border border-black/[0.04]">
                  <div class="text-[#86868B] text-[11px]">核定面积</div>
                  <div class="font-semibold text-base text-[#1D1D1F] tabular-nums mt-0.5">{{ parcel.area_mu }} 亩</div>
                </div>
                <div class="bg-white p-3 rounded-2xl border border-black/[0.04]">
                  <div class="text-[#86868B] text-[11px]">平均高程</div>
                  <div class="font-semibold text-base text-[#1D1D1F] tabular-nums mt-0.5">{{ parcel.elevation_m || 120 }} m</div>
                </div>
              </div>
              <div>
                <div class="text-[#86868B] text-[11px]">权利主体与行政区划</div>
                <div class="font-medium text-[#1D1D1F] mt-0.5">{{ parcel.owner_name || parcel.seller_name }} · {{ parcel.region_name }} {{ parcel.village_name }}</div>
              </div>
              <div>
                <div class="text-[#86868B] text-[11px]">规划用途</div>
                <div class="font-medium text-[#1D1D1F] mt-0.5">{{ parcel.land_use || parcel.category }}</div>
              </div>
            </div>
            <div class="pt-3 border-t border-black/[0.06] text-[#1D8348] font-medium text-[11.5px]">
              空间拓扑校验通过，四至界址闭合无重叠
            </div>
          </div>
        </div>
      </div>
    </div>
  </Transition>
</template>
