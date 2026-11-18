<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue';
import L from 'leaflet';
import { PenTool, Check, X, Compass } from 'lucide-vue-next';

const props = defineProps<{
  listings?: any[];
  parcels?: any[];
  serviceCenters?: any[];
  highlightUnpaidAlert?: boolean;
  heightClass?: string;
  enableDraw?: boolean;
  focusCoords?: [number, number] | null;
  darkTheme?: boolean;
}>();

const emit = defineEmits<{
  (e: 'selectListing', item: any): void;
  (e: 'open3d', item: any): void;
  (e: 'quickEnroll', item: any): void;
  (e: 'polygonDrawn', geojsonStr: string): void;
}>();

const mapEl = ref<HTMLElement | null>(null);
const baseMode = ref<'vec' | 'sat'>('sat');
const showHeatmap = ref(false);
const isDrawing = ref(false);
const drawPoints = ref<Array<[number, number]>>([]);
const cursorCoord = ref('117.2600°E · 36.6300°N');

let map: L.Map | null = null;
let tileLayer: L.TileLayer | null = null;
let labelLayer: L.TileLayer | null = null;
let geoGroup: L.LayerGroup | null = null;
let drawGroup: L.LayerGroup | null = null;
let hasFittedInitial = false;

const TILE_URLS = {
  sat: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  satLabels: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
  vec: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
};

const liveDrawnMu = computed(() => {
  const pts = drawPoints.value;
  if (pts.length < 3) return '0.0';
  let areaDeg = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    areaDeg += x1 * y2 - x2 * y1;
  }
  const latRad = (pts[0][1] * Math.PI) / 180;
  const sqm = (Math.abs(areaDeg) / 2) * 111319.5 * 111319.5 * Math.cos(latRad);
  return (sqm / 666.6667).toFixed(1);
});

function setTiles() {
  if (!map) return;
  if (tileLayer) map.removeLayer(tileLayer);
  if (labelLayer) {
    map.removeLayer(labelLayer);
    labelLayer = null;
  }
  tileLayer = L.tileLayer(TILE_URLS[baseMode.value], {
    maxZoom: 19,
    attribution: 'CGCS2000 Spatial Service',
  }).addTo(map);
  if (baseMode.value === 'sat') {
    labelLayer = L.tileLayer(TILE_URLS.satLabels, { maxZoom: 19, opacity: 0.85 }).addTo(map);
  }
}

function resetFullView() {
  hasFittedInitial = false;
  renderOverlays();
}

function categoryColor(cat: string, unpaidWarning: boolean) {
  if (unpaidWarning && props.highlightUnpaidAlert) return '#ff3b30';
  if (cat.includes('林')) return '#30d158';
  if (cat.includes('水')) return '#32ade6';
  if (cat.includes('宅') || cat.includes('回建房')) return '#ff9f0a';
  if (cat.includes('集体')) return '#bf5af2';
  return '#0071e3';
}

function renderDrawPreview() {
  if (!drawGroup) return;
  drawGroup.clearLayers();
  if (drawPoints.value.length === 0) return;

  drawPoints.value.forEach(([lng, lat], idx) => {
    const stake = L.divIcon({
      className: 'stake-pin',
      html: `<div style="background:#1d1d1f;color:#fff;font-size:10px;font-weight:600;padding:2px 6px;border-radius:999px;border:1.5px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.25);">J${idx + 1}</div>`,
      iconSize: [28, 20],
      iconAnchor: [14, 10],
    });
    L.marker([lat, lng], { icon: stake }).addTo(drawGroup!);
  });

  if (drawPoints.value.length >= 2) {
    const latlngs = drawPoints.value.map(([lng, lat]) => [lat, lng] as [number, number]);
    if (drawPoints.value.length >= 3) {
      L.polygon(latlngs, { color: '#0071e3', weight: 2.5, fillColor: '#0071e3', fillOpacity: 0.28, dashArray: '6, 4' }).addTo(drawGroup);
    } else {
      L.polyline(latlngs, { color: '#0071e3', weight: 2.5, dashArray: '6, 4' }).addTo(drawGroup);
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
    clearDraw();
    return;
  }
  const closed = [...drawPoints.value, drawPoints.value[0]];
  const geo = JSON.stringify({ type: 'Polygon', coordinates: [closed] }, null, 2);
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
          color: hasUnpaid && props.highlightUnpaidAlert ? '#ff3b30' : color,
          weight: hasUnpaid && props.highlightUnpaidAlert ? 3 : 2.2,
          dashArray: hasUnpaid && props.highlightUnpaidAlert ? '6, 4' : undefined,
          fillColor: color,
          fillOpacity: 0.3,
        },
      });

      layer.on('mouseover', () => {
        (layer as any).setStyle?.({ fillOpacity: 0.52, weight: 3.2 });
      });
      layer.on('mouseout', () => {
        (layer as any).setStyle?.({ fillOpacity: 0.3, weight: hasUnpaid && props.highlightUnpaidAlert ? 3 : 2.2 });
      });

      const priceStr = item.current_price
        ? `¥${(Number(item.current_price) / 10000).toFixed(2)} 万`
        : `估值 ¥${(Number(item.assessed_value || 0) / 10000).toFixed(1)} 万`;

      const popupDiv = document.createElement('div');
      popupDiv.className = 'text-xs space-y-2 min-w-[196px] sm:min-w-[240px] max-w-[250px] p-1 text-[#1d1d1f]';
      popupDiv.innerHTML = `
        <div class="text-[10px] font-mono text-[#86868b] tracking-wide">${item.cert_no || '空间权属已备案'}</div>
        <div class="font-semibold text-[13.5px] leading-snug text-[#1d1d1f]">${item.title}</div>
        <div class="flex justify-between text-[12px] text-[#6e6e73] pt-0.5">
          <span>${item.category}</span>
          <span class="font-medium text-[#1d1d1f] tabular-nums">${item.area_mu} 亩</span>
        </div>
        <div class="text-[#0071e3] font-semibold text-[13.5px] tabular-nums">${priceStr}</div>
        ${
          hasUnpaid
            ? '<div class="text-[#ff3b30] text-[11px] font-medium bg-[#ff3b30]/10 px-2.5 py-1 rounded-lg">存在临近截止未缴保证金记录</div>'
            : ''
        }
        <div class="flex gap-2 pt-1">
          ${
            item.code
              ? '<button data-act="enroll" class="flex-1 py-1.5 bg-[#0071e3] text-white rounded-full font-medium hover:bg-[#0077ed] transition">项目详情</button>'
              : ''
          }
          <button data-act="3d" class="flex-1 py-1.5 bg-[#f5f5f7] text-[#1d1d1f] border border-black/10 rounded-full font-medium hover:bg-[#e8e8ed] transition">三维地形</button>
        </div>
      `;

      popupDiv.querySelector('[data-act="enroll"]')?.addEventListener('click', () => emit('quickEnroll', item));
      popupDiv.querySelector('[data-act="3d"]')?.addEventListener('click', () => emit('open3d', item));

      layer.bindPopup(popupDiv);
      layer.on('click', () => {
        if (!isDrawing.value) emit('selectListing', item);
      });
      layer.addTo(geoGroup);

      if (item.center_lat && item.center_lng) {
        boundsPts.push([Number(item.center_lat), Number(item.center_lng)]);
        if (showHeatmap.value) {
          const val = Number(item.current_price || item.assessed_value || 500000);
          const radius = Math.min(4800, Math.max(1400, Math.sqrt(val) * 1.4));
          L.circle([Number(item.center_lat), Number(item.center_lng)], {
            radius,
            color: 'transparent',
            fillColor: '#ff3b30',
            fillOpacity: 0.22,
          }).addTo(geoGroup);
          L.circle([Number(item.center_lat), Number(item.center_lng)], {
            radius: radius * 0.55,
            color: 'transparent',
            fillColor: '#ff9f0a',
            fillOpacity: 0.32,
          }).addTo(geoGroup);
        }
        const badge = L.divIcon({
          className: 'gis-pin-label',
          html: `<div style="background:rgba(20,20,23,0.84);backdrop-filter:blur(10px);color:#fff;padding:3px 9px;border-radius:999px;font-size:11px;font-weight:500;white-space:nowrap;box-shadow:0 6px 16px rgba(0,0,0,0.24);border:1px solid rgba(255,255,255,0.2);display:inline-flex;align-items:center;gap:5px;">
            <span style="width:7px;height:7px;border-radius:99px;background:${color};display:inline-block;"></span>
            <span>${item.region_name || ''} · ${item.area_mu}亩</span>
          </div>`,
          iconSize: [110, 24],
          iconAnchor: [55, 12],
        });
        const m = L.marker([Number(item.center_lat), Number(item.center_lng)], { icon: badge });
        m.bindPopup(popupDiv);
        m.addTo(geoGroup);
      }
    } catch {
      // ignore
    }
  }

  for (const sc of props.serviceCenters || []) {
    const icon = L.divIcon({
      className: 'sc-marker',
      html: `<div style="background:rgba(255,255,255,0.92);backdrop-filter:blur(10px);color:#1d1d1f;padding:2px 8px;border-radius:999px;font-size:10.5px;font-weight:600;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.18);border:1px solid rgba(0,0,0,0.08);">${sc.name.slice(0, 7)}</div>`,
      iconSize: [96, 22],
    });
    L.marker([sc.lat, sc.lng], { icon })
      .bindPopup(
        `<div class="text-xs space-y-1.5 p-1 text-[#1d1d1f]">
          <div class="text-[10px] text-[#86868b]">${sc.level}</div>
          <div class="font-semibold text-[13px]">${sc.name}</div>
          <div class="text-[#6e6e73]">${sc.address}</div>
          <div class="tabular-nums font-medium">${sc.phone}</div>
          <div class="text-[11px] text-[#86868b]">${sc.work_hours}</div>
          <a target="_blank" href="https://uri.amap.com/marker?position=${sc.lng},${sc.lat}&name=${encodeURIComponent(sc.name)}" class="inline-block pt-1 text-[#0071e3] font-medium hover:underline">路线导航 ↗</a>
        </div>`
      )
      .addTo(geoGroup);
  }

  if (!hasFittedInitial && boundsPts.length >= 2) {
    map.fitBounds(L.latLngBounds(boundsPts).pad(0.22));
    hasFittedInitial = true;
  } else if (!hasFittedInitial && boundsPts.length === 1) {
    map.setView(boundsPts[0], 14);
    hasFittedInitial = true;
  }
}

onMounted(() => {
  if (!mapEl.value) return;
  map = L.map(mapEl.value, { zoomControl: true }).setView([36.63, 117.26], 10);
  geoGroup = L.layerGroup().addTo(map);
  drawGroup = L.layerGroup().addTo(map);
  setTiles();
  renderOverlays();

  map.on('mousemove', (e: L.LeafletMouseEvent) => {
    cursorCoord.value = `${e.latlng.lng.toFixed(4)}°E · ${e.latlng.lat.toFixed(4)}°N`;
  });

  map.on('click', (e: L.LeafletMouseEvent) => {
    if (!isDrawing.value) return;
    drawPoints.value.push([Number(e.latlng.lng.toFixed(6)), Number(e.latlng.lat.toFixed(6))]);
    renderDrawPreview();
  });
});

watch(baseMode, () => setTiles());
watch(
  () => props.focusCoords,
  (coords) => {
    if (coords && map) {
      map.flyTo([coords[1], coords[0]], 14, { duration: 0.85 });
    }
  }
);
watch(() => [props.listings, props.parcels, props.serviceCenters, props.highlightUnpaidAlert, showHeatmap.value], () => renderOverlays(), {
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
  <div
    class="relative rounded-[24px] overflow-hidden shadow-[0_8px_28px_-6px_rgba(15,23,42,0.08)]"
    :class="darkTheme ? 'border border-white/10 bg-[#141417]' : 'border border-black/[0.06] bg-[#E8E8ED]'"
  >
    <div ref="mapEl" :class="[heightClass || 'h-[440px]', isDrawing ? 'cursor-crosshair' : '']" class="w-full z-0"></div>

    <!-- 手绘测亩浮层工具条 -->
    <div
      v-if="enableDraw"
      class="absolute bottom-12 left-2.5 sm:bottom-auto sm:top-3.5 sm:left-14 z-[500] flex items-center gap-1.5 bg-white/92 backdrop-blur-xl rounded-full shadow-[0_6px_20px_rgba(0,0,0,0.12)] border border-black/[0.06] px-2 py-1 text-xs max-w-[calc(100%-20px)]"
    >
      <button
        v-if="!isDrawing"
        @click="startDraw"
        class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1D1D1F] text-white font-medium hover:bg-[#2C2C2E] transition"
      >
        <PenTool class="w-3.5 h-3.5" />
        <span>手绘宗地边界</span>
      </button>
      <template v-else>
        <span class="px-2 text-[#1D1D1F] font-medium tabular-nums truncate">
          已落桩 {{ drawPoints.length }} 点
          <template v-if="drawPoints.length >= 3"> · 约 {{ liveDrawnMu }} 亩</template>
        </span>
        <button
          @click="finishDraw"
          class="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1 rounded-full bg-[#0071E3] text-white font-medium hover:bg-[#0077ED] transition shrink-0"
        >
          <Check class="w-3.5 h-3.5" />
          <span>闭合</span>
        </button>
        <button @click="clearDraw" class="p-1 rounded-full hover:bg-black/5 text-[#6E6E73] shrink-0">
          <X class="w-3.5 h-3.5" />
        </button>
      </template>
    </div>

    <!-- Apple Maps 风格图层分段切换器 -->
    <div class="absolute top-2.5 sm:top-3.5 right-2.5 sm:right-3.5 z-[500] bg-white/90 backdrop-blur-xl rounded-full shadow-[0_6px_20px_rgba(0,0,0,0.12)] border border-black/[0.06] p-1 flex text-[11.5px] sm:text-[12px]">
      <button
        @click="baseMode = 'sat'"
        :class="baseMode === 'sat' ? 'bg-[#1D1D1F] text-white shadow-xs' : 'text-[#6E6E73] hover:text-[#1D1D1F]'"
        class="px-2.5 sm:px-3 py-1 rounded-full font-medium transition-all"
      >
        <span class="sm:hidden">卫星</span><span class="hidden sm:inline">卫星影像</span>
      </button>
      <button
        @click="baseMode = 'vec'"
        :class="baseMode === 'vec' ? 'bg-[#1D1D1F] text-white shadow-xs' : 'text-[#6E6E73] hover:text-[#1D1D1F]'"
        class="px-2.5 sm:px-3 py-1 rounded-full font-medium transition-all"
      >
        <span class="sm:hidden">标准</span><span class="hidden sm:inline">标准地图</span>
      </button>
      <button
        @click="showHeatmap = !showHeatmap"
        :class="showHeatmap ? 'bg-[#FF3B30] text-white shadow-xs' : 'text-[#6E6E73] hover:text-[#1D1D1F]'"
        class="px-2.5 sm:px-3 py-1 rounded-full font-medium transition-all"
      >
        <span class="sm:hidden">热力</span><span class="hidden sm:inline">热力图层</span>
      </button>
      <button
        @click="resetFullView"
        title="复位全域视角"
        class="px-2 sm:px-2.5 py-1 rounded-full text-[#6E6E73] hover:text-[#1D1D1F] transition-all flex items-center"
      >
        <Compass class="w-3.5 h-3.5" />
      </button>
    </div>

    <!-- 底部极简毛玻璃图例 -->
    <div class="absolute bottom-2.5 sm:bottom-3.5 left-2.5 sm:left-3.5 max-w-[calc(100%-20px)] z-[500] bg-[#141417]/82 backdrop-blur-xl text-white/92 text-[10.5px] sm:text-[11px] px-3 sm:px-3.5 py-1.5 rounded-full flex flex-nowrap overflow-x-auto no-scrollbar whitespace-nowrap gap-3 sm:gap-3.5 items-center border border-white/12 shadow-lg">
      <span class="flex items-center gap-1.5 shrink-0"><i class="w-2 h-2 rounded-full bg-[#0071e3] inline-block"></i>农地</span>
      <span class="flex items-center gap-1.5 shrink-0"><i class="w-2 h-2 rounded-full bg-[#30d158] inline-block"></i>林权</span>
      <span class="flex items-center gap-1.5 shrink-0"><i class="w-2 h-2 rounded-full bg-[#ff9f0a] inline-block"></i>宅基地/回建房</span>
      <span class="flex items-center gap-1.5 shrink-0"><i class="w-2 h-2 rounded-full bg-[#32ade6] inline-block"></i>养殖水面</span>
      <span class="flex items-center gap-1.5 shrink-0"><i class="w-2 h-2 rounded-full bg-[#ff3b30] inline-block"></i>待核预警</span>
    </div>

    <!-- 实时 CGCS2000 经纬坐标浮标 -->
    <div
      class="hidden sm:flex absolute bottom-7 right-3.5 z-[500] bg-[#141417]/75 backdrop-blur-xl text-white/85 font-mono text-[10.5px] tabular-nums px-3 py-1 rounded-full border border-white/10"
    >
      {{ cursorCoord }}
    </div>
  </div>
</template>
