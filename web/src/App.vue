<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Bell, Search, Sparkles, ChevronDown, ArrowUpRight, X, ShieldCheck } from 'lucide-vue-next';
import { apiGet, connectRealtime, onRealtime } from './api/client';
import { loadUsersAndSummary, markNotificationRead, refreshWorkbenchSummary, sessionState, showToast, switchRoleUser } from './stores/session';
import Sub2ApiHubDrawer from './components/Sub2ApiHubDrawer.vue';

const route = useRoute();
const router = useRouter();
const showNotifDrawer = ref(false);
const showSub2ApiHub = ref(false);
const sub2apiInitialTab = ref<'chat' | 'channel'>('chat');
const showSpotlight = ref(false);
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
  { path: '/', label: '项目大厅' },
  { path: '/bidding/L-2026-102', label: '竞价中心' },
  { path: '/property', label: '我的产权' },
  { path: '/admin', label: '交易管理' },
  { path: '/relocation', label: '回建房联审' },
  { path: '/ai-butler', label: '材料与合同' },
  { path: '/bigscreen', label: '态势看板' },
];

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

function openHub(tab: 'chat' | 'channel') {
  sub2apiInitialTab.value = tab;
  showSub2ApiHub.value = true;
}

async function openSpotlightModal() {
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
});
</script>

<template>
  <div class="min-h-screen flex flex-col text-[#1D1D1F]">
    <!-- Apple Frosted Translucent Navigation Bar -->
    <header class="no-print apple-glass border-b border-black/[0.06] sticky top-0 z-[800]">
      <div class="max-w-[1400px] mx-auto px-5 h-[58px] flex items-center justify-between gap-4">
        <!-- Geometric Architectural Brand Mark -->
        <div @click="router.push('/')" class="flex items-center gap-3 cursor-pointer shrink-0 group">
          <div
            class="w-9 h-9 rounded-[11px] bg-[#1D1D1F] text-white flex items-center justify-center shadow-[0_2px_8px_rgba(0,0,0,0.16),inset_0_1px_0_rgba(255,255,255,0.18)] group-hover:bg-[#0071E3] transition-colors duration-300"
          >
            <svg viewBox="0 0 24 24" class="w-[18px] h-[18px]" fill="none">
              <path d="M4.5 17.5L12 5L19.5 17.5H4.5Z" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" />
              <path d="M8.5 17.5L12 11.5L15.5 17.5" stroke="currentColor" stroke-opacity="0.55" stroke-width="1.4" stroke-linejoin="round" />
              <circle cx="12" cy="14.6" r="1.5" fill="#64D2FF" />
            </svg>
          </div>
          <div class="hidden sm:block">
            <div class="font-semibold text-[14.5px] tracking-[-0.02em] text-[#1D1D1F] leading-none">农村产权与回建房交易平台</div>
            <div class="text-[10.5px] text-[#86868B] tracking-[0.02em] mt-1 font-medium">CGCS2000 Spatial Exchange &amp; Registry</div>
          </div>
        </div>

        <!-- Center Capsule Navigation -->
        <nav class="hidden md:flex items-center gap-0.5 bg-black/[0.038] p-1 rounded-full border border-black/[0.03]">
          <button
            v-for="item in navItems"
            :key="item.path"
            @click="router.push(item.path)"
            :class="
              (item.path === '/' ? route.path === '/' : route.path.startsWith('/' + item.path.split('/')[1]))
                ? 'bg-white text-[#1D1D1F] font-medium shadow-[0_1px_4px_rgba(0,0,0,0.08)]'
                : 'text-[#6E6E73] hover:text-[#1D1D1F]'
            "
            class="px-3.5 py-1.5 rounded-full text-[13px] whitespace-nowrap transition-all duration-200"
          >
            {{ item.label }}
          </button>
        </nav>

        <!-- Right System Controls -->
        <div class="flex items-center gap-2 shrink-0">
          <!-- Spotlight Search Trigger -->
          <button
            @click="openSpotlightModal"
            class="hidden lg:inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/[0.04] hover:bg-black/[0.07] border border-black/[0.03] text-[#6E6E73] text-xs transition"
          >
            <Search class="w-3.5 h-3.5" />
            <span>全局检索</span>
            <kbd class="text-[10px] font-sans text-[#86868B] bg-white/90 px-1.5 py-0.2 rounded-md border border-black/[0.06] shadow-2xs">⌘K</kbd>
          </button>

          <!-- Role Selector -->
          <div class="relative flex items-center bg-black/[0.04] hover:bg-black/[0.07] border border-black/[0.03] rounded-full px-3 py-1.5 transition">
            <span class="w-1.5 h-1.5 rounded-full bg-[#30D158] mr-2 shrink-0"></span>
            <select
              :value="sessionState.currentUser.id"
              @change="switchRoleUser(($event.target as HTMLSelectElement).value)"
              class="appearance-none bg-transparent pr-4 text-xs font-medium text-[#1D1D1F] focus:outline-none cursor-pointer max-w-[142px] truncate"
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
            class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#1D1D1F] hover:bg-[#2C2C2E] text-white text-xs font-medium transition active:scale-[0.98] shadow-[0_2px_8px_rgba(0,0,0,0.14)]"
          >
            <Sparkles class="w-3.5 h-3.5 text-[#64D2FF]" />
            <span class="hidden sm:inline">顾问</span>
          </button>
        </div>
      </div>
    </header>

    <!-- Subtle Floating Pill Toast -->
    <Transition name="fade">
      <div
        v-if="sessionState.toastMessage"
        class="no-print fixed top-18 left-1/2 -translate-x-1/2 z-[1200] bg-[#1D1D1F]/92 backdrop-blur-xl text-white px-5 py-2.5 rounded-full shadow-[0_14px_36px_rgba(0,0,0,0.2)] border border-white/10 text-[13px] font-medium flex items-center gap-2.5"
      >
        <span class="w-1.5 h-1.5 rounded-full bg-[#30D158]"></span>
        <span>{{ sessionState.toastMessage }}</span>
      </div>
    </Transition>

    <!-- Notification Popover -->
    <Transition name="fade">
      <div
        v-if="showNotifDrawer"
        class="no-print fixed right-5 top-16 z-[1100] w-92 bg-white/95 backdrop-blur-2xl rounded-[24px] shadow-[0_24px_56px_rgba(0,0,0,0.14)] border border-black/[0.06] p-4 space-y-3"
      >
        <div class="flex justify-between items-center px-1">
          <span class="font-semibold text-[13px] text-[#1D1D1F]">站内与政务邮件回执</span>
          <button @click="showNotifDrawer = false" class="text-xs text-[#0071E3] font-medium">完成</button>
        </div>
        <div class="max-h-80 overflow-y-auto space-y-2 pr-0.5">
          <div
            v-for="n in sessionState.notifications"
            :key="n.id"
            @click="markNotificationRead(n.id)"
            :class="n.is_read ? 'bg-[#F5F5F7]/70 opacity-75' : 'bg-[#0071E3]/[0.05] border-[#0071E3]/15'"
            class="p-3 rounded-2xl border border-transparent text-xs cursor-pointer transition hover:bg-[#F5F5F7]"
          >
            <div class="flex justify-between items-center gap-2">
              <span class="font-semibold text-[#1D1D1F]">{{ n.title }}</span>
              <span class="text-[10px] text-[#86868B] shrink-0">双通道已送达</span>
            </div>
            <div class="text-[#6E6E73] mt-0.5 leading-relaxed">{{ n.content }}</div>
          </div>
        </div>
      </div>
    </Transition>

    <!-- ⌘K Spotlight Search Modal with Keyboard Navigation -->
    <Transition name="fade">
      <div
        v-if="showSpotlight"
        class="no-print fixed inset-0 z-[1250] bg-black/30 backdrop-blur-sm flex items-start justify-center pt-24 p-4"
        @click.self="showSpotlight = false"
      >
        <div class="bg-white/96 backdrop-blur-2xl rounded-[24px] max-w-xl w-full shadow-[0_28px_72px_rgba(0,0,0,0.22)] border border-black/[0.08] overflow-hidden">
          <div class="flex items-center gap-3 px-5 py-4 border-b border-black/[0.06]">
            <Search class="w-4 h-4 text-[#86868B]" />
            <input
              v-model="spotlightQuery"
              autofocus
              placeholder="搜索挂牌项目、证号、村镇或回建房联审案件..."
              class="flex-1 bg-transparent text-[15px] text-[#1D1D1F] placeholder-[#86868B] outline-none"
            />
            <button @click="showSpotlight = false" class="text-[#86868B] hover:text-[#1D1D1F]">
              <X class="w-4 h-4" />
            </button>
          </div>
          <div class="max-h-80 overflow-y-auto p-2">
            <div
              v-for="(item, i) in filteredSpotlight"
              :key="item.id"
              @click="jumpSpotlight(item)"
              @mouseenter="spotlightIdx = i"
              :class="spotlightIdx === i ? 'bg-[#F5F5F7]' : ''"
              class="px-3.5 py-2.5 rounded-2xl cursor-pointer flex justify-between items-center transition"
            >
              <div>
                <div class="flex items-center gap-2">
                  <span class="text-[10.5px] px-2 py-0.5 rounded-full bg-black/[0.05] text-[#6E6E73] font-medium">{{ item.tag }}</span>
                  <span class="text-[13px] font-medium text-[#1D1D1F]">{{ item.title }}</span>
                </div>
                <div class="text-[11.5px] text-[#86868B] mt-0.5 tabular-nums">{{ item.sub }}</div>
              </div>
              <ArrowUpRight class="w-4 h-4 text-[#86868B]" />
            </div>
            <div v-if="filteredSpotlight.length === 0" class="py-8 text-center text-xs text-[#86868B]">
              未检索到匹配的挂牌标的或联审案件
            </div>
          </div>
          <div class="px-5 py-2.5 bg-[#F5F5F7]/70 border-t border-black/[0.05] flex justify-between items-center text-[11px] text-[#86868B]">
            <span>↑↓ 选择条目 · Enter 直达详情</span>
            <span>ESC 关闭</span>
          </div>
        </div>
      </div>
    </Transition>

    <!-- Main Content with Apple Spring Route Transition -->
    <main class="flex-1 max-w-[1400px] w-full mx-auto px-5 pt-7 pb-24 md:pb-12">
      <router-view v-slot="{ Component }">
        <Transition name="page" mode="out-in">
          <component :is="Component" />
        </Transition>
      </router-view>
    </main>

    <!-- Architectural Compliance Footer -->
    <footer class="no-print border-t border-black/[0.055] bg-white/55 backdrop-blur-md">
      <div class="max-w-[1400px] mx-auto px-5 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11.5px] text-[#86868B]">
        <div class="flex flex-wrap items-center gap-4">
          <span class="inline-flex items-center gap-1.5 text-[#1D1D1F] font-medium">
            <span class="w-2 h-2 rounded-full" :class="wsConnected ? 'bg-[#30D158]' : 'bg-[#FF9F0A]'"></span>
            <span>{{ wsConnected ? '实时竞价与政务联审总线在线' : '实时链路连接中' }}</span>
          </span>
          <span class="hidden sm:inline text-black/15">|</span>
          <span>CGCS2000 国家大地坐标系空间拓扑核验</span>
          <span class="hidden md:inline text-black/15">|</span>
          <span class="hidden md:inline-flex items-center gap-1">
            <ShieldCheck class="w-3.5 h-3.5 text-[#1D8348]" />
            <span>SHA-256 电子交易鉴证书防伪存证</span>
          </span>
        </div>
        <div class="tabular-nums text-[#86868B]">
          农村综合产权与安置回建房阳光流转平台 · 全流程闭环监管
        </div>
      </div>
    </footer>

    <!-- Mobile iOS Translucent Floating Dock -->
    <nav class="no-print md:hidden fixed bottom-3 inset-x-3 z-[850] apple-glass rounded-full border border-black/[0.08] shadow-[0_12px_36px_rgba(0,0,0,0.14)] px-2 py-1.5 flex justify-around">
      <button
        v-for="item in navItems.slice(0, 5)"
        :key="item.path"
        @click="router.push(item.path)"
        :class="
          (item.path === '/' ? route.path === '/' : route.path.startsWith('/' + item.path.split('/')[1]))
            ? 'bg-[#1D1D1F] text-white font-medium'
            : 'text-[#6E6E73]'
        "
        class="px-3 py-1.5 rounded-full text-[11.5px] transition"
      >
        {{ item.label.slice(0, 4) }}
      </button>
    </nav>

    <Sub2ApiHubDrawer
      :open="showSub2ApiHub"
      :initial-tab="sub2apiInitialTab"
      @close="showSub2ApiHub = false"
      @status-updated="(st) => (sub2apiStatus = st)"
    />
  </div>
</template>
