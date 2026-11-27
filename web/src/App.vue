<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  Bell,
  Search,
  Sparkles,
  ChevronDown,
  ArrowUpRight,
  X,
  ShieldCheck,
  Compass,
  Gavel,
  FolderKanban,
  FileCheck2,
  LayoutGrid,
  Settings,
  FileText,
  BarChart3,
} from 'lucide-vue-next';
import { apiGet, connectRealtime, onRealtime } from './api/client';
import { loadUsersAndSummary, markNotificationRead, refreshWorkbenchSummary, sessionState, showToast, switchRoleUser } from './stores/session';
import Sub2ApiHubDrawer from './components/Sub2ApiHubDrawer.vue';

const route = useRoute();
const router = useRouter();
const showNotifDrawer = ref(false);
const showSub2ApiHub = ref(false);
const sub2apiInitialTab = ref<'chat' | 'channel'>('chat');
const showSpotlight = ref(false);
const showMobileSheet = ref(false);
const mobileSheet = ref<HTMLDialogElement | null>(null);
let desktopNavigation: MediaQueryList | undefined;
const spotlightQuery = ref('');
const spotlightPool = ref<any[]>([]);
const spotlightIdx = ref(0);
const wsConnected = ref(false);

const sub2apiStatus = ref<any>({
  configured: true,
  activeGroupName: 'ChatGPT-Pro 【稳定不降智通道】',
  model: 'gpt-6.2-astra',
});

const navItems = [
  { path: '/', label: '项目大厅', short: '大厅', desc: 'GIS 地图与挂牌检索', icon: Compass },
  { path: '/bidding/L-2026-102', label: '竞价中心', short: '竞价', desc: '实时报价与阶梯走势', icon: Gavel },
  { path: '/property', label: '我的产权', short: '产权', desc: '档案、鉴证与抵押融资', icon: FolderKanban },
  { path: '/relocation', label: '回建房联审', short: '联审', desc: '村区市三级审批与公示', icon: FileCheck2 },
  { path: '/admin', label: '交易管理', short: '管理', desc: '保证金、签章与拓扑核验', icon: Settings },
  { path: '/ai-butler', label: '材料与合同', short: '合同', desc: '12场景要件与示范合同', icon: FileText },
  { path: '/bigscreen', label: '态势看板', short: '看板', desc: '全域数据与空间驾驶舱', icon: BarChart3 },
];

const mobilePrimaryTabs = navItems.slice(0, 4);
const isSecondaryRouteActive = computed(() =>
  ['/admin', '/ai-butler', '/bigscreen'].some((prefix) => route.path.startsWith(prefix))
);

const unreadCount = computed(() => sessionState.notifications.filter((n) => !n.is_read).length);

const filteredSpotlight = computed(() => {
  const q = spotlightQuery.value.trim().toLowerCase();
  if (!q) return spotlightPool.value.slice(0, 7);
  return spotlightPool.value
    .filter((item) => item.title.toLowerCase().includes(q) || item.sub.toLowerCase().includes(q) || item.tag.toLowerCase().includes(q))
    .slice(0, 8);
});

watch(spotlightQuery, () => {
  spotlightIdx.value = 0;
});

function isRouteActive(itemPath: string) {
  if (itemPath === '/') return route.path === '/';
  const section = '/' + itemPath.split('/')[1];
  return route.path === section || route.path.startsWith(section + '/');
}

function openMobileSheet() {
  const dialog = mobileSheet.value;
  if (!dialog || dialog.open) return;
  dialog.showModal();
  showMobileSheet.value = true;
}

function closeMobileSheet() {
  mobileSheet.value?.close();
}

function onDesktopNavigationChange(event: MediaQueryListEvent) {
  if (event.matches) closeMobileSheet();
}

function openHub(tab: 'chat' | 'channel') {
  closeMobileSheet();
  sub2apiInitialTab.value = tab;
  showSub2ApiHub.value = true;
}

async function openSpotlightModal() {
  closeMobileSheet();
  showSpotlight.value = true;
  spotlightQuery.value = '';
  spotlightIdx.value = 0;
  try {
    const [ov, rc] = await Promise.all([apiGet('/api/portal/overview'), apiGet('/api/relocation/cases')]);
    const listItems = (ov.listings || []).map((l: any) => ({
      id: l.id,
      tag: '交易标的',
      title: l.title,
      sub: `${l.code} · ${l.region_name} · ¥${Number(l.current_price).toLocaleString()}`,
      to: `/bidding/${l.id}`,
    }));
    const caseItems = (rc.cases || []).map((c: any) => ({
      id: c.id,
      tag: '回建房鉴证',
      title: `${c.village_name} ${c.house_address}`,
      sub: `${c.case_no} · 出让人 ${c.applicant_name}`,
      to: '/relocation',
    }));
    spotlightPool.value = [...listItems, ...caseItems];
  } catch {
    // ignore
  }
}

function jumpSpotlight(item: any) {
  if (!item) return;
  showSpotlight.value = false;
  router.push(item.to);
}

function onGlobalKeydown(e: KeyboardEvent) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (showSpotlight.value) showSpotlight.value = false;
    else openSpotlightModal();
    return;
  }
  if (showSpotlight.value) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      spotlightIdx.value = Math.min(Math.max(0, filteredSpotlight.value.length - 1), spotlightIdx.value + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      spotlightIdx.value = Math.max(0, spotlightIdx.value - 1);
    } else if (e.key === 'Enter' && filteredSpotlight.value[spotlightIdx.value]) {
      e.preventDefault();
      jumpSpotlight(filteredSpotlight.value[spotlightIdx.value]);
    }
  }
  if (e.key === 'Escape') {
    showSpotlight.value = false;
    showNotifDrawer.value = false;
  }
}

onMounted(async () => {
  window.addEventListener('keydown', onGlobalKeydown);
  desktopNavigation = window.matchMedia('(min-width: 1280px)');
  desktopNavigation.addEventListener('change', onDesktopNavigationChange);
  connectRealtime();
  onRealtime('connected', () => {
    wsConnected.value = true;
  });
  await loadUsersAndSummary();
  wsConnected.value = true;
  try {
    sub2apiStatus.value = await apiGet('/api/sub2api/status');
  } catch {
    // ignore
  }
  onRealtime('notification', (payload) => {
    refreshWorkbenchSummary();
    if (payload?.title) showToast(payload.title);
  });
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKeydown);
  desktopNavigation?.removeEventListener('change', onDesktopNavigationChange);
});
</script>

<template>
  <div class="min-h-screen flex flex-col text-[#1D1D1F]">
    <!-- Apple Frosted Translucent Navigation Bar -->
    <header class="no-print apple-glass border-b border-black/[0.06] sticky top-0 z-[800]">
      <div class="max-w-[1400px] mx-auto px-3.5 sm:px-5 h-[54px] sm:h-[58px] flex items-center justify-between gap-2 sm:gap-4">
        <!-- Geometric Architectural Brand Mark -->
        <RouterLink to="/" class="flex items-center gap-2 sm:gap-3 min-w-0 rounded-xl group" aria-label="农村产权与回建房交易平台首页">
          <div
            class="w-8 h-8 sm:w-9 sm:h-9 rounded-[10px] sm:rounded-[11px] bg-[#1D1D1F] text-white flex items-center justify-center shrink-0 shadow-[0_2px_8px_rgba(0,0,0,0.16),inset_0_1px_0_rgba(255,255,255,0.18)] group-hover:bg-[#0071E3] transition-colors duration-300"
          >
            <svg viewBox="0 0 24 24" class="w-[16px] h-[16px] sm:w-[18px] sm:h-[18px]" fill="none">
              <path d="M4.5 17.5L12 5L19.5 17.5H4.5Z" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" />
              <path d="M8.5 17.5L12 11.5L15.5 17.5" stroke="currentColor" stroke-opacity="0.55" stroke-width="1.4" stroke-linejoin="round" />
              <circle cx="12" cy="14.6" r="1.5" fill="#64D2FF" />
            </svg>
          </div>
          <div class="min-w-0">
            <div class="font-semibold text-[13.5px] sm:text-[14.5px] tracking-[-0.02em] text-[#1D1D1F] leading-none truncate">
              <span class="sm:hidden">产权与回建房平台</span>
              <span class="hidden sm:inline">农村产权与回建房交易平台</span>
            </div>
            <div class="hidden sm:block text-[10.5px] text-[#86868B] tracking-[0.02em] mt-1 font-medium">
              CGCS2000 Spatial Exchange &amp; Registry
            </div>
          </div>
        </RouterLink>

        <!-- Center Capsule Navigation (Desktop) -->
        <nav aria-label="主导航" class="hidden xl:flex shrink-0 items-center gap-0.5 bg-black/[0.038] p-1 rounded-full border border-black/[0.03]">
          <RouterLink
            v-for="item in navItems"
            :key="item.path"
            :to="item.path"
            :aria-current="isRouteActive(item.path) ? 'page' : undefined"
            :class="
              isRouteActive(item.path)
                ? 'bg-white text-[#1D1D1F] font-medium shadow-[0_1px_4px_rgba(0,0,0,0.08)]'
                : 'text-[#6E6E73] hover:text-[#1D1D1F]'
            "
            class="px-3.5 py-1.5 rounded-full text-[13px] whitespace-nowrap transition-all duration-200"
          >
            {{ item.label }}
          </RouterLink>
        </nav>

        <!-- Right System Controls -->
        <div class="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <!-- Mobile Search Button -->
          <button
            @click="openSpotlightModal"
            class="lg:hidden w-8 h-8 rounded-full bg-black/[0.04] active:bg-black/[0.09] flex items-center justify-center text-[#1D1D1F] transition"
            title="全局检索"
          >
            <Search class="w-4 h-4" />
          </button>

          <!-- Desktop Spotlight Search Trigger -->
          <button
            @click="openSpotlightModal"
            class="hidden lg:inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/[0.04] hover:bg-black/[0.07] border border-black/[0.03] text-[#6E6E73] text-xs transition"
          >
            <Search class="w-3.5 h-3.5" />
            <span>全局检索</span>
            <kbd class="text-[10px] font-sans text-[#86868B] bg-white/90 px-1.5 py-0.5 rounded-md border border-black/[0.06] shadow-sm">⌘K</kbd>
          </button>

          <!-- Role Selector (Desktop & Tablet; Mobile also accessible in sheet) -->
          <div class="hidden sm:flex relative items-center bg-black/[0.04] hover:bg-black/[0.07] border border-black/[0.03] rounded-full px-2.5 sm:px-3 py-1.5 transition">
            <span class="w-1.5 h-1.5 rounded-full bg-[#30D158] mr-1.5 sm:mr-2 shrink-0"></span>
            <select
              aria-label="切换演示角色"
              :value="sessionState.currentUser.id"
              @change="switchRoleUser(($event.target as HTMLSelectElement).value)"
              class="appearance-none bg-transparent pr-3.5 text-xs font-medium text-[#1D1D1F] cursor-pointer max-w-[142px] truncate"
            >
              <option v-for="u in sessionState.users" :key="u.id" :value="u.id">
                {{ u.name }}
              </option>
            </select>
            <ChevronDown class="w-3.5 h-3.5 text-[#86868B] pointer-events-none -ml-3" />
          </div>

          <!-- Notifications -->
          <button
            @click="showNotifDrawer = !showNotifDrawer"
            class="relative w-8 h-8 rounded-full bg-black/[0.04] hover:bg-black/[0.08] flex items-center justify-center text-[#1D1D1F] transition"
            title="通知中心"
          >
            <Bell class="w-4 h-4" />
            <span v-if="unreadCount > 0" class="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#FF3B30] ring-2 ring-white"></span>
          </button>

          <!-- Intelligent Advisor Trigger -->
          <button
            @click="openHub('chat')"
            class="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-full bg-[#1D1D1F] hover:bg-[#2C2C2E] text-white text-xs font-medium transition active:scale-[0.98] shadow-[0_2px_8px_rgba(0,0,0,0.14)]"
          >
            <Sparkles class="w-3.5 h-3.5 text-[#64D2FF]" />
            <span>顾问</span>
          </button>
        </div>
      </div>
    </header>

    <!-- Subtle Floating Pill Toast -->
    <Transition name="fade">
      <div
        v-if="sessionState.toastMessage"
        class="no-print fixed top-16 left-1/2 -translate-x-1/2 z-[1200] max-w-[calc(100vw-24px)] bg-[#1D1D1F]/92 backdrop-blur-xl text-white px-4 sm:px-5 py-2.5 rounded-full shadow-[0_14px_36px_rgba(0,0,0,0.2)] border border-white/10 text-[12.5px] sm:text-[13px] font-medium flex items-center gap-2"
      >
        <span class="w-1.5 h-1.5 rounded-full bg-[#30D158] shrink-0"></span>
        <span class="truncate">{{ sessionState.toastMessage }}</span>
      </div>
    </Transition>

    <!-- Notification Popover (Responsive Width on Mobile) -->
    <Transition name="fade">
      <div
        v-if="showNotifDrawer"
        class="no-print fixed inset-x-3 sm:left-auto sm:right-5 top-14 sm:top-16 z-[1100] sm:w-96 bg-white/96 backdrop-blur-2xl rounded-[24px] shadow-[0_24px_56px_rgba(0,0,0,0.16)] border border-black/[0.06] p-4 space-y-3"
      >
        <div class="flex justify-between items-center px-1">
          <span class="font-semibold text-[13px] text-[#1D1D1F]">站内与政务邮件回执</span>
          <button @click="showNotifDrawer = false" class="text-xs text-[#0071E3] font-medium">完成</button>
        </div>
        <div class="max-h-72 sm:max-h-80 overflow-y-auto space-y-2 pr-0.5">
          <div
            v-for="n in sessionState.notifications"
            :key="n.id"
            @click="markNotificationRead(n.id)"
            :class="n.is_read ? 'bg-[#F5F5F7]/70 opacity-75' : 'bg-[#0071E3]/[0.05] border-[#0071E3]/15'"
            class="p-3 rounded-2xl border border-transparent text-xs cursor-pointer transition hover:bg-[#F5F5F7]"
          >
            <div class="flex justify-between items-center gap-2">
              <span class="font-semibold text-[#1D1D1F] truncate">{{ n.title }}</span>
              <span class="text-[10px] text-[#86868B] shrink-0">双通道已送达</span>
            </div>
            <div class="text-[#6E6E73] mt-0.5 leading-relaxed">{{ n.content }}</div>
          </div>
        </div>
      </div>
    </Transition>

    <!-- ⌘K Spotlight Search Modal -->
    <Transition name="fade">
      <div
        v-if="showSpotlight"
        class="no-print fixed inset-0 z-[1250] bg-black/30 backdrop-blur-sm flex items-start justify-center pt-14 sm:pt-24 p-3 sm:p-4"
        @click.self="showSpotlight = false"
      >
        <div class="bg-white/96 backdrop-blur-2xl rounded-[22px] sm:rounded-[24px] max-w-xl w-full shadow-[0_28px_72px_rgba(0,0,0,0.22)] border border-black/[0.08] overflow-hidden">
          <div class="flex items-center gap-3 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-black/[0.06]">
            <Search class="w-4 h-4 text-[#86868B] shrink-0" />
            <input
              v-model="spotlightQuery"
              autofocus
              placeholder="搜索挂牌项目、证号、村镇或回建房案件..."
              class="flex-1 bg-transparent text-[15px] text-[#1D1D1F] placeholder-[#86868B] outline-none min-w-0"
            />
            <button @click="showSpotlight = false" class="text-[#86868B] hover:text-[#1D1D1F] p-1">
              <X class="w-4 h-4" />
            </button>
          </div>
          <div class="max-h-[60vh] sm:max-h-80 overflow-y-auto p-2">
            <div
              v-for="(item, i) in filteredSpotlight"
              :key="item.id"
              @click="jumpSpotlight(item)"
              @mouseenter="spotlightIdx = i"
              :class="spotlightIdx === i ? 'bg-[#F5F5F7]' : ''"
              class="px-3 sm:px-3.5 py-2.5 rounded-2xl cursor-pointer flex justify-between items-center gap-2 transition"
            >
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <span class="text-[10.5px] px-2 py-0.5 rounded-full bg-black/[0.05] text-[#6E6E73] font-medium shrink-0">{{ item.tag }}</span>
                  <span class="text-[13px] font-medium text-[#1D1D1F] truncate">{{ item.title }}</span>
                </div>
                <div class="text-[11.5px] text-[#86868B] mt-0.5 tabular-nums truncate">{{ item.sub }}</div>
              </div>
              <ArrowUpRight class="w-4 h-4 text-[#86868B] shrink-0" />
            </div>
            <div v-if="filteredSpotlight.length === 0" class="py-8 text-center text-xs text-[#86868B]">
              未检索到匹配的挂牌标的或联审案件
            </div>
          </div>
          <div class="hidden sm:flex px-5 py-2.5 bg-[#F5F5F7]/70 border-t border-black/[0.05] justify-between items-center text-[11px] text-[#86868B]">
            <span>↑↓ 选择条目 · Enter 直达详情</span>
            <span>ESC 关闭</span>
          </div>
        </div>
      </div>
    </Transition>

    <!-- Main Content with Apple Spring Route Transition -->
    <main class="flex-1 max-w-[1400px] w-full mx-auto px-3.5 sm:px-5 pt-4 sm:pt-7 pb-16 xl:pb-12">
      <router-view v-slot="{ Component }">
        <Transition name="page" mode="out-in">
          <component :is="Component" />
        </Transition>
      </router-view>
    </main>

    <!-- Architectural Compliance Footer -->
    <footer class="no-print border-t border-black/[0.055] bg-white/55 backdrop-blur-md pb-[calc(4.5rem+env(safe-area-inset-bottom))] xl:pb-0">
      <div class="max-w-[1400px] mx-auto px-4 sm:px-5 py-4 sm:py-5 flex flex-col sm:flex-row items-center justify-between gap-2.5 text-[11px] sm:text-[11.5px] text-[#86868B] text-center sm:text-left">
        <div class="flex flex-wrap items-center justify-center sm:justify-start gap-x-3 gap-y-1">
          <span class="inline-flex items-center gap-1.5 text-[#1D1D1F] font-medium">
            <span class="w-2 h-2 rounded-full" :class="wsConnected ? 'bg-[#30D158]' : 'bg-[#FF9F0A]'"></span>
            <span>{{ wsConnected ? '实时竞价与政务联审总线在线' : '实时链路连接中' }}</span>
          </span>
          <span class="hidden sm:inline text-black/15">|</span>
          <span>CGCS2000 国家大地坐标系核验</span>
          <span class="hidden md:inline text-black/15">|</span>
          <span class="hidden md:inline-flex items-center gap-1">
            <ShieldCheck class="w-3.5 h-3.5 text-[#1D8348]" />
            <span>SHA-256 电子交易鉴证书防伪存证</span>
          </span>
        </div>
        <div class="tabular-nums text-[#86868B]">
          农村综合产权与安置回建房阳光流转平台
        </div>
      </div>
    </footer>

    <!-- Mobile iOS Translucent Floating Tab Bar (4 Core Modules + All-Modules Sheet) -->
    <nav
      aria-label="快捷导航"
      style="bottom: max(0.6rem, env(safe-area-inset-bottom));"
      class="no-print xl:hidden fixed inset-x-3 z-[850] sm:mx-auto sm:max-w-xl apple-glass rounded-[22px] border border-black/[0.08] shadow-[0_12px_36px_rgba(0,0,0,0.15)] px-1.5 py-1.5 grid grid-cols-5 gap-1"
    >
      <RouterLink
        v-for="item in mobilePrimaryTabs"
        :key="item.path"
        :to="item.path"
        :aria-label="item.label"
        :aria-current="isRouteActive(item.path) ? 'page' : undefined"
        :class="isRouteActive(item.path) ? 'bg-[#1D1D1F] text-white font-medium shadow-sm' : 'text-[#6E6E73] active:bg-black/[0.05]'"
        class="min-h-11 py-1.5 rounded-[16px] flex flex-col items-center justify-center gap-0.5 transition"
      >
        <component :is="item.icon" class="w-4 h-4" />
        <span class="text-[10.5px] leading-none">{{ item.short }}</span>
      </RouterLink>

      <button
        type="button"
        aria-haspopup="dialog"
        aria-controls="module-sheet"
        :aria-expanded="showMobileSheet"
        @click="openMobileSheet"
        :class="showMobileSheet || isSecondaryRouteActive ? 'bg-[#0071E3] text-white font-medium shadow-sm' : 'text-[#6E6E73] active:bg-black/[0.05]'"
        class="min-h-11 py-1.5 rounded-[16px] flex flex-col items-center justify-center gap-0.5 transition"
      >
        <LayoutGrid class="w-4 h-4" />
        <span class="text-[10.5px] leading-none">全部</span>
      </button>
    </nav>

    <!-- Mobile All-Modules & Role Switcher iOS Sheet -->
    <dialog
      id="module-sheet"
      ref="mobileSheet"
      aria-labelledby="module-sheet-title"
      class="no-print fixed inset-x-0 bottom-0 top-auto mx-auto mb-0 w-full max-w-none sm:max-w-xl max-h-[85dvh] overflow-y-auto overscroll-contain rounded-t-[28px] bg-white p-0 shadow-[0_-16px_48px_rgba(0,0,0,0.16)] backdrop:bg-black/35"
      @click.self="closeMobileSheet"
      @close="showMobileSheet = false"
    >
      <div
        style="padding-bottom: calc(1.25rem + env(safe-area-inset-bottom));"
        class="p-5 border-t border-black/[0.06] space-y-4"
      >
        <div class="flex justify-between items-center gap-2">
          <h2 id="module-sheet-title" class="font-semibold text-[15px] text-[#1D1D1F]">全部功能模块与身份切换</h2>
          <button type="button" autofocus aria-label="关闭功能模块" @click="closeMobileSheet" class="w-11 h-11 shrink-0 rounded-full bg-[#F5F5F7] flex items-center justify-center text-[#6E6E73]">
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- Role Switcher on Mobile -->
        <div class="bg-[#F5F5F7] p-3 rounded-2xl flex items-center justify-between gap-3 text-xs">
          <label for="mobile-demo-role" class="text-[#6E6E73] shrink-0">当前演示角色</label>
          <select
            id="mobile-demo-role"
            :value="sessionState.currentUser.id"
            @change="switchRoleUser(($event.target as HTMLSelectElement).value)"
            class="apple-input bg-white py-1.5 text-xs font-medium max-w-[200px]"
          >
            <option v-for="u in sessionState.users" :key="u.id" :value="u.id">
              {{ u.name }}
            </option>
          </select>
        </div>

        <!-- 7 Module Cards Grid -->
        <nav aria-label="全部功能模块" class="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2.5">
          <RouterLink
            v-for="item in navItems"
            :key="item.path"
            :to="item.path"
            :aria-current="isRouteActive(item.path) ? 'page' : undefined"
            @click="closeMobileSheet"
            :class="isRouteActive(item.path) ? 'bg-[#0071E3]/[0.08] border-[#0071E3]/30' : 'bg-[#F5F5F7]/85 border-transparent'"
            class="p-3.5 rounded-2xl border text-left flex items-start gap-2.5 active:scale-[0.98] transition"
          >
            <div
              :class="isRouteActive(item.path) ? 'bg-[#0071E3] text-white' : 'bg-white text-[#1D1D1F]'"
              class="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 shadow-2xs"
            >
              <component :is="item.icon" class="w-4 h-4" />
            </div>
            <div class="min-w-0">
              <div class="text-[13px] font-semibold text-[#1D1D1F] truncate">{{ item.label }}</div>
              <div class="text-[11px] text-[#86868B] truncate mt-0.5">{{ item.desc }}</div>
            </div>
          </RouterLink>
        </nav>
      </div>
    </dialog>

    <Sub2ApiHubDrawer
      :open="showSub2ApiHub"
      :initial-tab="sub2apiInitialTab"
      @close="showSub2ApiHub = false"
      @status-updated="(st) => (sub2apiStatus = st)"
    />
  </div>
</template>
