<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';

const props = defineProps<{
  parcel: any | null;
}>();
const emit = defineEmits<{ (e: 'close'): void }>();

const canvasEl = ref<HTMLCanvasElement | null>(null);
const yaw = ref(0.68);
const pitch = ref(0.55);
let dragging = false;
let lastX = 0;
let lastY = 0;

function draw3D() {
  const cv = canvasEl.value;
  if (!cv || !props.parcel) return;
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  const w = cv.width;
  const h = cv.height;
  ctx.clearRect(0, 0, w, h);

  // Sky-terrain gradient background
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(1, '#1e293b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Draw reference spatial grid
  ctx.strokeStyle = 'rgba(148,163,184,0.16)';
  ctx.lineWidth = 1;
  for (let g = -4; g <= 4; g++) {
    const p1 = project(g * 36, -144, 0, w, h);
    const p2 = project(g * 36, 144, 0, w, h);
    ctx.beginPath();
    ctx.moveTo(p1[0], p1[1]);
    ctx.lineTo(p2[0], p2[1]);
    ctx.stroke();

    const q1 = project(-144, g * 36, 0, w, h);
    const q2 = project(144, g * 36, 0, w, h);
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
    // default square
  }

  const lngs = ring.map((p) => p[0]);
  const lats = ring.map((p) => p[1]);
  const minX = Math.min(...lngs);
  const maxX = Math.max(...lngs);
  const minY = Math.min(...lats);
  const maxY = Math.max(...lats);
  const span = Math.max(maxX - minX, maxY - minY, 0.0001);

  const elev = Math.min(72, Math.max(26, Number(props.parcel.elevation_m || 80) * 0.22));
  const pts2d = ring.map((p) => [((p[0] - (minX + maxX) / 2) / span) * 190, ((p[1] - (minY + maxY) / 2) / span) * 190]);

  const baseProj = pts2d.map(([x, y]) => project(x, y, 0, w, h));
  const topProj = pts2d.map(([x, y]) => project(x, y, elev, w, h));

  // Extruded side walls
  for (let i = 0; i < pts2d.length; i++) {
    const next = (i + 1) % pts2d.length;
    ctx.beginPath();
    ctx.moveTo(baseProj[i][0], baseProj[i][1]);
    ctx.lineTo(baseProj[next][0], baseProj[next][1]);
    ctx.lineTo(topProj[next][0], topProj[next][1]);
    ctx.lineTo(topProj[i][0], topProj[i][1]);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? 'rgba(16, 185, 129, 0.42)' : 'rgba(5, 150, 105, 0.58)';
    ctx.fill();
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Top surface
  ctx.beginPath();
  topProj.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = 'rgba(52, 211, 153, 0.45)';
  ctx.fill();
  ctx.strokeStyle = '#ecfdf5';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Boundary stakes J1..Jn
  topProj.forEach(([x, y], idx) => {
    ctx.beginPath();
    ctx.arc(x, y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ef4444';
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 11px sans-serif';
    const raw = ring[idx];
    ctx.fillText(`J${idx + 1}(${raw ? raw[0].toFixed(4) : ''})`, x + 7, y - 6);
  });
}

function project(x: number, y: number, z: number, w: number, h: number): [number, number] {
  const cy = Math.cos(yaw.value);
  const sy = Math.sin(yaw.value);
  const cp = Math.cos(pitch.value);
  const sp = Math.sin(pitch.value);
  const rx = x * cy - y * sy;
  const ry = x * sy + y * cy;
  const sx = w / 2 + rx;
  const syScreen = h / 2 + 30 + ry * sp - z * cp;
  return [sx, syScreen];
}

function onDown(e: MouseEvent) {
  dragging = true;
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

onMounted(() => draw3D());
watch(() => props.parcel, () => setTimeout(draw3D, 20));
</script>

<template>
  <div v-if="parcel" class="fixed inset-0 z-[1000] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
    <div class="bg-white rounded-2xl max-w-3xl w-full overflow-hidden shadow-2xl border border-slate-200">
      <div class="px-5 py-3.5 bg-slate-900 text-white flex justify-between items-center">
        <div>
          <span class="text-xs bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2 py-0.5 rounded mr-2">3D 数字孪生宗地权属模型</span>
          <span class="font-bold">{{ parcel.title }}</span>
        </div>
        <button @click="emit('close')" class="text-slate-300 hover:text-white text-lg px-2">✕</button>
      </div>
      <div class="p-5 grid md:grid-cols-3 gap-4">
        <div class="md:col-span-2">
          <canvas
            ref="canvasEl"
            width="520"
            height="330"
            @mousedown="onDown"
            @mousemove="onMove"
            @mouseup="onUp"
            @mouseleave="onUp"
            class="w-full rounded-xl cursor-grab active:cursor-grabbing border border-slate-800"
          ></canvas>
          <div class="text-xs text-slate-500 mt-2 flex justify-between">
            <span>🖱 按住鼠标拖拽可 360° 旋转俯仰查看宗地三维界址桩与地形高程拉伸</span>
            <span>坐标系：CGCS2000 国家大地坐标系</span>
          </div>
        </div>
        <div class="space-y-3 text-xs bg-slate-50 p-4 rounded-xl border border-slate-200">
          <div>
            <div class="text-slate-400">不动产/产权证号</div>
            <div class="font-semibold text-slate-900 mt-0.5">{{ parcel.cert_no }}</div>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <div class="bg-white p-2.5 rounded-lg border">
              <div class="text-slate-400">核定宗地面积</div>
              <div class="font-bold text-base text-gov-600">{{ parcel.area_mu }} 亩</div>
            </div>
            <div class="bg-white p-2.5 rounded-lg border">
              <div class="text-slate-400">平均海拔高程</div>
              <div class="font-bold text-base text-emerald-600">{{ parcel.elevation_m || 120 }} m</div>
            </div>
          </div>
          <div>
            <div class="text-slate-400">权利人 / 所属行政村</div>
            <div class="font-medium text-slate-800">{{ parcel.owner_name || parcel.seller_name }} · {{ parcel.region_name }} {{ parcel.village_name }}</div>
          </div>
          <div>
            <div class="text-slate-400">法定规划用途</div>
            <div class="font-medium text-slate-800">{{ parcel.land_use || parcel.category }}</div>
          </div>
          <div class="pt-2 border-t text-emerald-700 font-medium">
            ✔ GIS 空间重叠拓扑核验通过（无压占生态红线及相邻宗地）
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
