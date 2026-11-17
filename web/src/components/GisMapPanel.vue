<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import L from 'leaflet';

const props = defineProps<{
  listings?: any[];
  parcels?: any[];
  serviceCenters?: any[];
  highlightUnpaidAlert?: boolean;
  heightClass?: string;
  enableDraw?: boolean;
}>();

const emit = defineEmits<{
  (e: 'selectListing', item: any): void;
  (e: 'open3d', item: any): void;
  (e: 'quickEnroll', item: any): void;
  (e: 'polygonDrawn', geojsonStr: string): void;
}>();

const mapEl = ref<HTMLElement | null>(null);
const baseMode = ref<'vec' | 'sat'>('sat');
const isDrawing = ref(false);
const drawPoints = ref<Array<[number, number]>>([]);

let map: L.Map | null = null;
let tileLayer: L.TileLayer | null = null;
let geoGroup: L.LayerGroup | null = null;
let drawGroup: L.LayerGroup | null = null;

const TILE_URLS = {
  sat: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  vec: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
};

function setTiles() {
  if (!map) return;
  if (tileLayer) map.removeLayer(tileLayer);
  tileLayer = L.tileLayer(TILE_URLS[baseMode.value], {
    maxZoom: 18,
    attribution: baseMode.value === 'sat' ? '空间遥感影像底图 · CGCS2000' : '政务标准电子底图',
  }).addTo(map);
}

function categoryColor(cat: string, unpaidWarning: boolean) {
  if (unpaidWarning && props.highlightUnpaidAlert) return '#ef4444';
  if (cat.includes('林')) return '#10b981';
  if (cat.includes('水')) return '#06b6d4';
  if (cat.includes('宅') || cat.includes('回建房')) return '#f59e0b';
  if (cat.includes('集体')) return '#8b5cf6';
  return '#3b82f6';
}

function renderDrawPreview() {
  if (!drawGroup) return;
  drawGroup.clearLayers();
  if (drawPoints.value.length === 0) return;

  drawPoints.value.forEach(([lng, lat], idx) => {
    const stake = L.divIcon({
      className: 'stake-pin',
      html: `<div style="background:#f97316;color:#fff;font-size:10px;font-weight:700;padding:1px 5px;border-radius:999px;border:1.5px solid #fff;">J${idx + 1}</div>`,
      iconSize: [26, 18],
      iconAnchor: [13, 9],
    });
    L.marker([lat, lng], { icon: stake }).addTo(drawGroup!);
  });

  if (drawPoints.value.length >= 2) {
    const latlngs = drawPoints.value.map(([lng, lat]) => [lat, lng] as [number, number]);
    if (drawPoints.value.length >= 3) {
      L.polygon(latlngs, { color: '#f97316', weight: 2.5, fillColor: '#fb923c', fillOpacity: 0.35, dashArray: '5, 4' }).addTo(drawGroup);
    } else {
      L.polyline(latlngs, { color: '#f97316', weight: 2.5, dashArray: '5, 4' }).addTo(drawGroup);
    }
  }
}

function startDraw() {
  isDrawing.value = true;
  drawPoints.value = [];
  renderDrawPreview();
}

function finishDraw() {
  if (drawPoints.value.length < 3) {
    isDrawing.value = false;
    drawPoints.value = [];
    renderDrawPreview();
    return;
  }
  const closed = [...drawPoints.value, drawPoints.value[0]];
  const geo = JSON.stringify(
    {
      type: 'Polygon',
      coordinates: [closed],
    },
    null,
    2
  );
  isDrawing.value = false;
  emit('polygonDrawn', geo);
}

function clearDraw() {
  isDrawing.value = false;
  drawPoints.value = [];
  renderDrawPreview();
}

function renderOverlays() {
  if (!map || !geoGroup) return;
  geoGroup.clearLayers();

  const items = props.listings && props.listings.length > 0 ? props.listings : props.parcels || [];
  const boundsPts: L.LatLngExpression[] = [];

  for (const item of items) {
    if (!item.geojson) continue;
    try {
      const poly = JSON.parse(item.geojson);
      const hasUnpaid = Number(item.unpaid_deposit_count || 0) > 0;
      const color = categoryColor(item.category || '', hasUnpaid);

      const layer = L.geoJSON(poly as any, {
        style: {
          color: hasUnpaid && props.highlightUnpaidAlert ? '#dc2626' : color,
          weight: hasUnpaid && props.highlightUnpaidAlert ? 4 : 2.5,
          dashArray: hasUnpaid && props.highlightUnpaidAlert ? '6, 4' : undefined,
          fillColor: color,
          fillOpacity: 0.38,
        },
      });

      const priceStr = item.current_price
        ? `¥${(Number(item.current_price) / 10000).toFixed(2)} 万`
        : `估值 ¥${(Number(item.assessed_value || 0) / 10000).toFixed(1)} 万`;

      const popupDiv = document.createElement('div');
      popupDiv.className = 'text-xs space-y-1.5 min-w-[230px]';
      popupDiv.innerHTML = `
        <div class="font-bold text-slate-900 text-sm">${item.title}</div>
        <div class="text-slate-600">权证号：${item.cert_no || '已归档'}</div>
        <div class="flex justify-between text-slate-700">
          <span>品种：<b>${item.category}</b></span>
          <span>面积：<b>${item.area_mu} 亩</b></span>
        </div>
        <div class="text-blue-700 font-semibold">当前报价/价值：${priceStr}</div>
        ${
          hasUnpaid
            ? '<div class="text-red-600 font-semibold bg-red-50 px-2 py-0.5 rounded">⚠ 预警：存在临近截止未缴保证金报名单</div>'
            : ''
        }
        <div class="flex gap-1.5 pt-1">
          ${
            item.code
              ? '<button data-act="enroll" class="px-2 py-1 bg-blue-600 text-white rounded hover:bg-blue-700">快速报名/竞价</button>'
              : ''
          }
          <button data-act="3d" class="px-2 py-1 bg-emerald-600 text-white rounded hover:bg-emerald-700">3D地块模型</button>
        </div>
      `;

      popupDiv.querySelector('[data-act="enroll"]')?.addEventListener('click', () => {
        emit('quickEnroll', item);
      });
      popupDiv.querySelector('[data-act="3d"]')?.addEventListener('click', () => {
        emit('open3d', item);
      });

      layer.bindPopup(popupDiv);
      layer.on('click', () => {
        if (!isDrawing.value) emit('selectListing', item);
      });
      layer.addTo(geoGroup);

      if (item.center_lat && item.center_lng) {
        boundsPts.push([Number(item.center_lat), Number(item.center_lng)]);
        const badge = L.divIcon({
          className: 'gis-pin-label',
          html: `<div style="background:${color};color:#fff;padding:2px 7px;border-radius:999px;font-size:11px;font-weight:600;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.35);border:1.5px solid #fff;">${item.region_name || ''} · ${item.area_mu}亩</div>`,
          iconSize: [96, 22],
          iconAnchor: [48, 11],
        });
        const m = L.marker([Number(item.center_lat), Number(item.center_lng)], { icon: badge });
        m.bindPopup(popupDiv);
        m.addTo(geoGroup);
      }
    } catch {
      // ignore invalid geojson
    }
  }

  for (const sc of props.serviceCenters || []) {
    const icon = L.divIcon({
      className: 'sc-marker',
      html: `<div style="background:#dc2626;color:#fff;padding:2px 6px;border-radius:4px;font-size:10px;font-weight:700;white-space:nowrap;border:1px solid #fff;">🏛 ${sc.name.slice(0, 7)}</div>`,
      iconSize: [90, 20],
    });
    L.marker([sc.lat, sc.lng], { icon })
      .bindPopup(
        `<div class="text-xs space-y-1">
          <div class="font-bold text-red-700">${sc.name}（${sc.level}）</div>
          <div>地址：${sc.address}</div>
          <div>咨询电话：<b>${sc.phone}</b></div>
          <div class="text-slate-500">${sc.work_hours}</div>
          <a target="_blank" href="https://uri.amap.com/marker?position=${sc.lng},${sc.lat}&name=${encodeURIComponent(sc.name)}" class="inline-block mt-1 text-blue-600 underline">📍 一键开启地图导航 →</a>
        </div>`
      )
      .addTo(geoGroup);
  }

  if (boundsPts.length >= 2) {
    map.fitBounds(L.latLngBounds(boundsPts).pad(0.22));
  } else if (boundsPts.length === 1) {
    map.setView(boundsPts[0], 14);
  }
}

onMounted(() => {
  if (!mapEl.value) return;
  map = L.map(mapEl.value, { zoomControl: true }).setView([36.63, 117.26], 10);
  geoGroup = L.layerGroup().addTo(map);
  drawGroup = L.layerGroup().addTo(map);
  setTiles();
  renderOverlays();

  map.on('click', (e: L.LeafletMouseEvent) => {
    if (!isDrawing.value) return;
    drawPoints.value.push([Number(e.latlng.lng.toFixed(6)), Number(e.latlng.lat.toFixed(6))]);
    renderDrawPreview();
  });
});

watch(baseMode, () => setTiles());
watch(() => [props.listings, props.parcels, props.serviceCenters, props.highlightUnpaidAlert], () => renderOverlays(), {
  deep: true,
});

onBeforeUnmount(() => {
  if (map) {
    map.remove();
    map = null;
  }
});
</script>

<template>
  <div class="relative rounded-xl overflow-hidden border border-slate-200 shadow-sm bg-slate-900">
    <div ref="mapEl" :class="[heightClass || 'h-[430px]', isDrawing ? 'cursor-crosshair' : '']" class="w-full z-0"></div>

    <!-- 手绘圈地工具栏 -->
    <div v-if="enableDraw" class="absolute top-3 left-12 z-[500] flex items-center gap-1.5 bg-white/95 backdrop-blur rounded-lg shadow border border-slate-200 p-1 text-xs">
      <button
        v-if="!isDrawing"
        @click="startDraw"
        class="px-2.5 py-1 rounded bg-orange-600 text-white font-semibold hover:bg-orange-700"
      >
        ✏️ 地图手绘圈地打桩
      </button>
      <template v-else>
        <span class="px-2 text-orange-700 font-semibold">点击地图落桩（已选 {{ drawPoints.length }} 点）</span>
        <button @click="finishDraw" class="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold hover:bg-emerald-700">
          ✔ 闭合生成坐标并核验冲突
        </button>
        <button @click="clearDraw" class="px-2 py-1 rounded bg-slate-200 text-slate-700 hover:bg-slate-300">取消</button>
      </template>
    </div>

    <div class="absolute top-3 right-3 z-[500] flex bg-white/95 backdrop-blur rounded-lg shadow border border-slate-200 p-1 text-xs">
      <button
        @click="baseMode = 'sat'"
        :class="baseMode === 'sat' ? 'bg-gov-600 text-white' : 'text-slate-700 hover:bg-slate-100'"
        class="px-2.5 py-1 rounded font-medium transition"
      >
        卫星遥感影像
      </button>
      <button
        @click="baseMode = 'vec'"
        :class="baseMode === 'vec' ? 'bg-gov-600 text-white' : 'text-slate-700 hover:bg-slate-100'"
        class="px-2.5 py-1 rounded font-medium transition"
      >
        政务标准底图
      </button>
    </div>
    <div class="absolute bottom-3 left-3 z-[500] bg-slate-900/85 text-white text-[11px] px-3 py-1.5 rounded-lg flex flex-wrap gap-3 items-center backdrop-blur">
      <span class="flex items-center gap-1"><i class="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block"></i>农地流转</span>
      <span class="flex items-center gap-1"><i class="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block"></i>集体林权</span>
      <span class="flex items-center gap-1"><i class="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block"></i>宅基地/回建房</span>
      <span class="flex items-center gap-1"><i class="w-2.5 h-2.5 rounded-full bg-cyan-500 inline-block"></i>养殖水面</span>
      <span class="flex items-center gap-1"><i class="w-2.5 h-2.5 rounded-full bg-red-600 inline-block"></i>交易中心/红框预警</span>
    </div>
  </div>
</template>
