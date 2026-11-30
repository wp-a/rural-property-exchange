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
  Compass,
  Gavel,
  FolderKanban,
  FileCheck2,
  LayoutGrid,
  Settings,
  FileText,
  BarChart3,
  Megaphone,
  ListChecks,
  SearchCheck,
} from 'lucide-vue-next';
import { apiGet, connectRealtime, onRealtime } from './api/client';
import { getPublicProjects } from './api/publicPortal';
import { loadUsersAndSummary, markNotificationRead, refreshWorkbenchSummary, sessionState, showToast, switchRoleUser } from './stores/session';
import Sub2ApiHubDrawer from './components/Sub2ApiHubDrawer.vue';

const route = useRoute();
const router = useRouter();
const showNotifDrawer = ref(false);
const notificationTrigger = ref<HTMLButtonElement | null>(null);
const showSub2ApiHub = ref(false);
const sub2apiInitialTab = ref<'chat' | 'channel'>('chat');
const showSpotlight = ref(false);
const showMobileSheet = ref(false);
const searchDialog = ref<HTMLDialogElement | null>(null);
const moduleDialog = ref<HTMLDialogElement | null>(null);
const searchInput = ref<HTMLInputElement | null>(null);
const searchState = ref<'loading' | 'ready' | 'error'>('loading');
let searchRequest = 0;
let desktopLayout: MediaQueryList | undefined;
const spotlightQuery = ref('');
const spotlightPool = ref<{ id: string; tag: string; title: string; sub: string; to: string }[]>([]);
const spotlightIdx = ref(0);
const wsConnected = ref(false);

const sub2apiStatus = ref<any>({
  configured: true,
  activeGroupName: 'ChatGPT-Pro 【稳定不降智通道】',
  model: 'gpt-6.2-astra',
});

const navItems = [
  { path: '/', label: '项目大厅', short: '大厅', desc: 'GIS 地图与挂牌检索', icon: Compass },
  { path: '/projects', label: '交易项目', short: '项目', desc: '挂牌列表与项目详情', icon: SearchCheck },
  { path: '/auctions', label: '竞价中心', short: '竞价', desc: '查询竞价项目与截止时间', icon: Gavel },
  { path: '/results', label: '成交结果', short: '成交', desc: '查询已成交项目', icon: ListChecks },
  { path: '/notices', label: '交易公告', short: '公告', desc: '查询平台公告', icon: Megaphone },
  { path: '/property', label: '我的产权', short: '产权', desc: '档案、鉴证与抵押融资', icon: FolderKanban },
  { path: '/relocation', label: '回建房联审', short: '联审', desc: '村区市三级审批与公示', icon: FileCheck2 },
  { path: '/admin', label: '交易管理', short: '管理', desc: '保证金、签章与拓扑核验', icon: Settings },
  { path: '/ai-butler', label: '材料与合同', short: '合同', desc: '12场景要件与示范合同', icon: FileText },
  { path: '/bigscreen', label: '态势看板', short: '看板', desc: '全域数据与空间驾驶舱', icon: BarChart3 },
];

const mobilePrimaryTabs = navItems.filter((item) => ['/', '/projects', '/auctions', '/results'].includes(item.path));
const isSecondaryRouteActive = computed(() =>
  navItems.some((item) => !mobilePrimaryTabs.includes(item) && isRouteActive(item.path))
);

const unreadCount = computed(() => sessionState.notifications.filter((n) => !n.is_read).length);

watch([showSpotlight, spotlightQuery], ([open, query], _, onCleanup) => {
  if (!open) return;
  const controller = new AbortController();
  spotlightIdx.value = 0;
  spotlightPool.value = [];
  searchState.value = 'loading';
  const timer = window.setTimeout(() => loadSpotlight(query, controller.signal), 180);
  onCleanup(() => {
    window.clearTimeout(timer);
    controller.abort();
  });
});

watch(() => route.path, () => {
  moduleDialog.value?.close();
  searchDialog.value?.close();
  showNotifDrawer.value = false;
});

function isRouteActive(itemPath: string) {
  if (itemPath === '/') return route.path === '/';
  if (itemPath === '/auctions' && /^\/bidding(?:\/|$)/.test(route.path)) return true;
  const section = '/' + itemPath.split('/')[1];
  return route.path === section || route.path.startsWith(section + '/');
}

function openHub(tab: 'chat' | 'channel') {
  moduleDialog.value?.close();
  showNotifDrawer.value = false;
  sub2apiInitialTab.value = tab;
  showSub2ApiHub.value = true;
}

function openSpotlightModal() {
  moduleDialog.value?.close();
  showNotifDrawer.value = false;
  if (!searchDialog.value?.open) searchDialog.value?.showModal();
  showSpotlight.value = true;
  searchInput.value?.focus();
  spotlightQuery.value = '';
}

async function loadSpotlight(query: string, signal: AbortSignal) {
  const request = ++searchRequest;
  try {
    const params = new URLSearchParams();
    if (query.trim()) params.set('keyword', query.trim());
    const { projects } = await getPublicProjects(params, signal);
    if (signal.aborted || request !== searchRequest) return;
    spotlightPool.value = projects.slice(0, 8).map((l) => ({
      id: l.id,
      tag: '交易标的',
      title: l.title,
      sub: `${l.code} · ${l.region_name} · ¥${Number(l.current_price).toLocaleString()}`,
      to: `/projects/${encodeURIComponent(l.id)}`,
    }));
    searchState.value = 'ready';
  } catch {
    if (!signal.aborted && request === searchRequest) searchState.value = 'error';
  }
}

function openModules() {
  showNotifDrawer.value = false;
  moduleDialog.value?.showModal();
  showMobileSheet.value = true;
}

function closeDesktopSheet() {
  if (desktopLayout?.matches) moduleDialog.value?.close();
}

function closeNotifications() {
  showNotifDrawer.value = false;
  notificationTrigger.value?.focus();
}

function jumpSpotlight(item: any) {
  if (!item) return;
  searchDialog.value?.close();
  router.push(item.to);
}

function onGlobalKeydown(e: KeyboardEvent) {
  if (showSpotlight.value && e.key === 'Escape' && !e.isComposing) {
    e.preventDefault();
    searchDialog.value?.close();
    return;
  }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    if (!showSpotlight.value && document.querySelector('dialog[open]') && !moduleDialog.value?.open) return;
    e.preventDefault();
    if (showSpotlight.value) searchDialog.value?.close();
    else openSpotlightModal();
    return;
  }
  if (showSpotlight.value && e.target === searchInput.value && !e.isComposing) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      spotlightIdx.value = Math.min(Math.max(0, spotlightPool.value.length - 1), spotlightIdx.value + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      spotlightIdx.value = Math.max(0, spotlightIdx.value - 1);
    } else if (e.key === 'Enter' && spotlightPool.value[spotlightIdx.value]) {
      e.preventDefault();
      jumpSpotlight(spotlightPool.value[spotlightIdx.value]);
    }
  }
  if (e.key === 'Escape' && showNotifDrawer.value) {
    closeNotifications();
  }
}

onMounted(async () => {
  window.addEventListener('keydown', onGlobalKeydown);
  desktopLayout = window.matchMedia('(min-width: 1280px)');
  desktopLayout.addEventListener('change', closeDesktopSheet);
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
  desktopLayout?.removeEventListener('change', closeDesktopSheet);
});
</script>

<template>
  <div class="min-h-screen flex flex-col">
    <a href="#portal-main" class="skip-link no-print">跳至主要内容</a>
    <header class="no-print sticky top-0 z-[800] border-b border-[#d7e4da] bg-[#fcfdfa]">
      <div class="mx-auto flex h-[54px] max-w-[1400px] items-center justify-between gap-2 px-3.5 sm:h-[58px] sm:px-5">
        <RouterLink to="/" class="group flex min-w-0 items-center gap-2 rounded-sm sm:gap-3" aria-label="农村产权与回建房交易平台首页">
          <span class="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#08644d] text-white">
            <svg viewBox="0 0 24 24" class="h-6 w-6" fill="none" aria-hidden="true">
              <path d="M4.5 17.5L12 5L19.5 17.5H4.5Z M8.5 17.5L12 11.5L15.5 17.5" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
              <circle cx="12" cy="14.6" r="1.4" fill="#e7cd8e" />
            </svg>
          </span>
          <span class="min-w-0 font-semibold leading-tight text-[#17392e]">
            <span class="block truncate text-[14px] sm:hidden">产权与回建房平台</span>
            <span class="hidden text-lg sm:block">农村产权与回建房交易鉴证平台</span>
          </span>
        </RouterLink>
        <div class="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button class="header-control" @click="openSpotlightModal" aria-label="全局检索" title="全局检索">
            <Search class="h-4 w-4" aria-hidden="true" /><span class="hidden lg:inline">全局检索</span>
            <kbd class="hidden rounded border border-[#d2e0d6] px-1 text-[10px] lg:inline">⌘K</kbd>
          </button>
          <label class="header-control hidden sm:flex">
            <span class="sr-only">切换演示角色</span>
            <select :value="sessionState.currentUser.id" @change="switchRoleUser(($event.target as HTMLSelectElement).value)" class="max-w-[148px] cursor-pointer truncate bg-transparent text-xs">
              <option v-for="u in sessionState.users" :key="u.id" :value="u.id">{{ u.name }}</option>
            </select>
          </label>
          <button ref="notificationTrigger" @click="showNotifDrawer = !showNotifDrawer" :aria-expanded="showNotifDrawer" aria-controls="portal-notifications" aria-label="通知中心" title="通知中心" class="header-control relative">
            <Bell class="h-4 w-4" aria-hidden="true" />
            <span v-if="unreadCount" class="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#c74835]"></span>
          </button>
          <button @click="openHub('chat')" class="header-control header-advisor" aria-label="打开顾问">
            <Sparkles class="h-4 w-4" aria-hidden="true" /><span>顾问</span>
          </button>
        </div>
      </div>
      <nav aria-label="门户导航" class="hidden bg-[#08644d] xl:block">
        <div class="mx-auto grid max-w-[1400px] grid-cols-10 px-5">
          <RouterLink v-for="item in navItems" :key="item.path" :to="item.path"
            :aria-current="isRouteActive(item.path) ? 'page' : undefined"
            class="flex h-[46px] items-center justify-center border-b-[3px] border-transparent pt-[3px] text-sm text-white hover:bg-white/10 focus-visible:outline-white"
            :class="{ 'portal-nav-selected': isRouteActive(item.path) }">
            {{ item.label }}
          </RouterLink>
        </div>
      </nav>
    </header>

    <Transition name="fade">
      <div v-if="sessionState.toastMessage" role="status" class="no-print fixed left-1/2 top-[calc(var(--portal-header-height)+0.5rem)] z-[1200] w-max max-w-[calc(100vw-24px)] -translate-x-1/2 rounded-md bg-[#17392e] px-4 py-2.5 text-sm text-white shadow-md">
        {{ sessionState.toastMessage }}
      </div>
    </Transition>

    <Transition name="fade">
      <section v-if="showNotifDrawer" id="portal-notifications" aria-labelledby="notification-title" class="no-print fixed inset-x-3 top-[calc(var(--portal-header-height)+0.5rem)] z-[1100] rounded-lg border border-[#cbdccf] bg-white p-4 shadow-lg sm:left-auto sm:right-5 sm:w-96">
        <div class="mb-3 flex items-center justify-between gap-2 border-b border-[#dce6de] pb-3">
          <h2 id="notification-title" class="work-panel-title">通知中心 <span v-if="unreadCount" class="text-xs font-normal text-[#637568]">{{ unreadCount }} 条未读</span></h2>
          <button class="icon-button" @click="closeNotifications" aria-label="关闭通知"><X class="h-4 w-4" /></button>
        </div>
        <div class="max-h-[55dvh] space-y-1.5 overflow-y-auto">
          <p v-if="!sessionState.notifications.length" class="p-4 text-center text-sm text-[#536b5e]">暂无通知</p>
          <button v-for="n in sessionState.notifications" :key="n.id" @click="markNotificationRead(n.id)" class="block w-full rounded-md border p-3 text-left"
            :class="n.is_read ? 'border-[#e2e8e2] bg-white' : 'border-[#bed9c7] bg-[#edf5ef]'">
            <span class="block text-sm font-semibold">{{ n.title }}</span>
            <span class="mt-1 block text-xs leading-relaxed text-[#536b5e]">{{ n.content }}</span>
          </button>
        </div>
      </section>
    </Transition>

    <dialog ref="searchDialog" aria-labelledby="search-title" class="portal-dialog search-dialog" @click.self="searchDialog?.close()" @close="showSpotlight = false">
      <div class="p-4 sm:p-5">
        <div class="mb-3 flex items-center justify-between">
          <h2 id="search-title" class="work-panel-title">全局检索</h2>
          <button @click="searchDialog?.close()" class="icon-button" aria-label="关闭检索"><X class="h-4 w-4" /></button>
        </div>
        <div class="relative">
          <Search class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#536b5e]" />
          <input ref="searchInput" v-model="spotlightQuery" type="search" autocomplete="off" aria-label="检索交易项目" autofocus placeholder="搜索项目名称、编号或村镇" class="apple-input pl-9" />
        </div>
        <div class="mt-3 max-h-[50dvh] space-y-1 overflow-y-auto">
          <button v-for="(item, i) in spotlightPool" :key="item.id" @click="jumpSpotlight(item)" @mouseenter="spotlightIdx = i" @focus="spotlightIdx = i"
            :class="spotlightIdx === i ? 'bg-[#eaf4ed]' : 'hover:bg-[#f5f8f4]'" class="flex w-full items-center justify-between gap-2 rounded-md p-2.5 text-left">
            <span class="min-w-0">
              <span class="block truncate text-sm font-medium">{{ item.title }}</span>
              <span class="mt-1 block truncate text-xs text-[#536b5e]">{{ item.tag }} · {{ item.sub }}</span>
            </span>
            <ArrowUpRight class="h-4 w-4 shrink-0 text-[#08644d]" />
          </button>
          <p v-if="!spotlightPool.length" class="p-5 text-center text-sm text-[#536b5e]" role="status">
            {{ searchState === 'loading' ? '正在加载…' : searchState === 'error' ? '检索暂不可用，请稍后重新打开。' : '没有匹配的交易项目' }}
          </p>
        </div>
        <p class="mt-3 hidden border-t border-[#dce6de] pt-2 text-xs text-[#536b5e] sm:block">↑↓ 选择　Enter 打开　Esc 关闭</p>
      </div>
    </dialog>

    <main id="portal-main" tabindex="-1" class="mx-auto w-full max-w-[1400px] flex-1 scroll-mt-[var(--portal-header-height)] px-3.5 pb-20 pt-4 sm:px-5 sm:pt-7 xl:pb-12">
      <router-view v-slot="{ Component }">
        <Transition name="page" mode="out-in"><component :is="Component" /></Transition>
      </router-view>
    </main>

    <footer class="no-print border-t border-[#d4dfd5] bg-[#eaf0e9] pb-[calc(4.5rem+env(safe-area-inset-bottom))] xl:pb-0">
      <div class="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-[#506759] sm:px-5">
        <span>农村产权与回建房交易鉴证平台</span>
        <span class="flex items-center gap-1.5">
          <span class="h-2 w-2 rounded-full" :class="wsConnected ? 'bg-[#258258]' : 'bg-[#ac7419]'"></span>
          {{ wsConnected ? '实时服务已连接' : '实时服务连接中' }}
        </span>
      </div>
    </footer>

    <nav aria-label="快捷导航" class="no-print fixed inset-x-0 bottom-0 z-[850] border-t border-[#cddbd1] bg-[#fcfdfa] pb-[env(safe-area-inset-bottom)] xl:hidden">
      <div class="mx-auto grid max-w-xl grid-cols-5 px-1">
        <RouterLink v-for="item in mobilePrimaryTabs" :key="item.path" :to="item.path" :aria-label="item.label"
          :aria-current="isRouteActive(item.path) ? 'page' : undefined"
          class="dock-item" :class="{ 'dock-active': isRouteActive(item.path) }">
          <component :is="item.icon" class="h-[18px] w-[18px]" /><span>{{ item.short }}</span>
        </RouterLink>
        <button @click="openModules" aria-haspopup="dialog" aria-controls="module-sheet" :aria-expanded="showMobileSheet"
          class="dock-item" :class="{ 'dock-active': showMobileSheet || isSecondaryRouteActive }">
          <LayoutGrid class="h-[18px] w-[18px]" /><span>全部</span>
        </button>
      </div>
    </nav>

    <dialog id="module-sheet" ref="moduleDialog" class="portal-dialog module-dialog" aria-labelledby="modules-title" @click.self="moduleDialog?.close()" @close="showMobileSheet = false">
      <div class="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div class="mb-3 flex items-center justify-between gap-3">
          <h2 id="modules-title" class="work-panel-title">全部功能</h2>
          <button class="icon-button" autofocus @click="moduleDialog?.close()" aria-label="关闭全部功能"><X class="h-4 w-4" /></button>
        </div>
        <nav aria-label="全部功能" class="grid grid-cols-1 gap-1.5 min-[360px]:grid-cols-2">
          <RouterLink v-for="item in navItems" :key="item.path" :to="item.path" @click="moduleDialog?.close()"
            :aria-current="isRouteActive(item.path) ? 'page' : undefined"
            :class="isRouteActive(item.path) ? 'border-[#94bca5] bg-[#e7f2e9]' : 'border-[#dce6de] hover:bg-[#f5f8f3]'"
            class="flex min-h-14 items-center gap-2 rounded-md border p-2.5">
            <component :is="item.icon" class="h-4 w-4 shrink-0 text-[#08644d]" />
            <span class="min-w-0">
              <span class="block text-sm font-semibold">{{ item.label }}</span>
              <span class="block text-xs leading-snug text-[#536b5e]">{{ item.desc }}</span>
            </span>
          </RouterLink>
        </nav>
        <label class="mt-4 flex items-center justify-between gap-2 border-t border-[#dce6de] pt-3 text-xs">
          <span class="shrink-0">当前演示角色</span>
          <select :value="sessionState.currentUser.id" @change="switchRoleUser(($event.target as HTMLSelectElement).value)" class="apple-input max-w-[210px]">
            <option v-for="u in sessionState.users" :key="u.id" :value="u.id">{{ u.name }}</option>
          </select>
        </label>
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

<style scoped>
.skip-link {
  @apply fixed -top-24 left-2 z-[1400] rounded-md bg-white px-4 py-2 text-[#08644d] focus:top-2;
}
.header-control, .icon-button {
  @apply items-center justify-center gap-1.5 rounded-md border border-[#d8e3da] bg-white px-2 py-1.5 text-xs font-medium text-[#345747] hover:bg-[#edf5ef];
  min-height: 36px;
}
button.header-control, .icon-button { display: inline-flex; }
.icon-button { width: 36px; }
.header-advisor { @apply border-[#08644d] bg-[#08644d] text-white hover:bg-[#074f3e]; }
.portal-nav-selected { border-color: #e7ce90; background: #145540; font-weight: 650; }
.portal-dialog {
  @apply m-auto max-h-[85dvh] w-[calc(100%-1.5rem)] max-w-xl overflow-y-auto rounded-xl border border-[#c4d6c9] bg-white p-0 text-[#17392e] shadow-xl;
}
.portal-dialog::backdrop { background: #102d25a6; }
.search-dialog { margin-top: clamp(1rem, 12dvh, 7rem); }
.module-dialog { margin-bottom: 0; border-bottom-left-radius: 0; border-bottom-right-radius: 0; }
.dock-item { @apply flex min-h-[52px] flex-col items-center justify-center gap-1 border-t-2 border-transparent text-[11px] font-medium text-[#536b5e]; }
.dock-active { @apply border-[#08644d] bg-[#edf5ef] text-[#08644d]; }
</style>
