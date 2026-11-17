<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { connectRealtime, onRealtime } from './api/client';
import { loadUsersAndSummary, markNotificationRead, refreshWorkbenchSummary, sessionState, showToast, switchRoleUser } from './stores/session';

const route = useRoute();
const router = useRouter();
const showNotifDrawer = ref(false);

const navItems = [
  { path: '/', label: '门户与公众工作台', badge: '1-18项' },
  { path: '/bidding/L-2026-102', label: '实时竞拍大厅', badge: '动态博弈' },
  { path: '/property', label: '产权工作台', badge: '3D/金融' },
  { path: '/admin', label: '交易管理工作台', badge: 'GIS冲突/签章' },
  { path: '/relocation', label: '回建房三级鉴证', badge: '小程序/容缺' },
  { path: '/ai-butler', label: 'AI智能材料管家', badge: '12场景' },
  { path: '/bigscreen', label: 'GIS交易大屏', badge: 'DataV' },
];

const unreadCount = computed(() => sessionState.notifications.filter((n) => !n.is_read).length);

onMounted(async () => {
  connectRealtime();
  await loadUsersAndSummary();
  onRealtime('notification', (payload) => {
    refreshWorkbenchSummary();
    if (payload?.title) showToast(`🔔 新消息：${payload.title}`);
  });
});
</script>

<template>
  <div class="min-h-screen flex flex-col bg-slate-100">
    <!-- 全局顶部政务导航与多角色权限快速切换栏 -->
    <header class="no-print bg-gov-900 text-white shadow-md sticky top-0 z-[800]">
      <div class="max-w-[1440px] mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div @click="router.push('/')" class="flex items-center gap-2.5 cursor-pointer">
          <div class="w-9 h-9 rounded-lg bg-gradient-to-br from-amber-400 to-red-600 flex items-center justify-center font-extrabold text-lg shadow">
            农
          </div>
          <div>
            <div class="font-bold text-base tracking-wide leading-tight">智农产交 · 农村产权与回建房智慧交易鉴证平台</div>
            <div class="text-[11px] text-blue-200">全链路 GIS 空间权属核验 · 实时电子竞拍 · 村区市三级联审 · AI 材料管家</div>
          </div>
        </div>

        <div class="flex items-center gap-2.5 text-xs">
          <div class="flex items-center gap-1.5 bg-white/10 px-2.5 py-1.5 rounded-lg border border-white/15">
            <span class="text-blue-200">当前演示角色：</span>
            <select
              :value="sessionState.currentUser.id"
              @change="switchRoleUser(($event.target as HTMLSelectElement).value)"
              class="bg-transparent text-white font-semibold focus:outline-none"
            >
              <option v-for="u in sessionState.users" :key="u.id" :value="u.id" class="text-slate-900">
                {{ u.name }} [{{ u.region_name }}]
              </option>
            </select>
          </div>

          <button
            @click="showNotifDrawer = !showNotifDrawer"
            class="relative px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 font-medium"
          >
            🔔 消息通知
            <span v-if="unreadCount > 0" class="ml-1 px-1.5 py-0.2 bg-red-500 text-white rounded-full text-[10px] font-bold">
              {{ unreadCount }}
            </span>
          </button>
        </div>
      </div>

      <!-- 7大核心子系统导航栏 -->
      <nav class="bg-gov-800/95 border-t border-white/10">
        <div class="max-w-[1440px] mx-auto px-4 flex overflow-x-auto gap-1 py-1.5">
          <button
            v-for="item in navItems"
            :key="item.path"
            @click="router.push(item.path)"
            :class="
              (item.path === '/' ? route.path === '/' : route.path.startsWith('/' + item.path.split('/')[1]))
                ? 'bg-white text-gov-900 font-bold shadow-sm'
                : 'text-blue-100 hover:bg-white/10'
            "
            class="px-3.5 py-1.5 rounded-lg text-xs whitespace-nowrap transition flex items-center gap-1.5"
          >
            <span>{{ item.label }}</span>
            <span class="text-[10px] opacity-75 px-1.5 py-0.2 rounded bg-black/10">{{ item.badge }}</span>
          </button>
        </div>
      </nav>
    </header>

    <!-- 全局 Toast 提示 -->
    <div
      v-if="sessionState.toastMessage"
      class="no-print fixed top-24 right-5 z-[1200] bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl border border-blue-400/40 text-xs font-medium max-w-md"
    >
      {{ sessionState.toastMessage }}
    </div>

    <!-- 站内消息提醒抽屉 (第6项) -->
    <div v-if="showNotifDrawer" class="no-print fixed right-4 top-24 z-[1100] w-96 bg-white rounded-2xl shadow-2xl border border-slate-200 p-4 space-y-2.5">
      <div class="flex justify-between items-center border-b pb-2">
        <span class="font-bold text-sm text-slate-900">📨 实时业务与督办通知中心</span>
        <button @click="showNotifDrawer = false" class="text-xs text-slate-400 hover:text-slate-700">关闭 ✕</button>
      </div>
      <div class="max-h-80 overflow-y-auto space-y-2">
        <div
          v-for="n in sessionState.notifications"
          :key="n.id"
          @click="markNotificationRead(n.id)"
          :class="n.is_read ? 'bg-slate-50 opacity-75' : 'bg-blue-50/70 border-blue-200'"
          class="p-2.5 rounded-lg border text-xs cursor-pointer"
        >
          <div class="font-bold text-slate-900">{{ n.title }}</div>
          <div class="text-slate-600 mt-0.5">{{ n.content }}</div>
        </div>
      </div>
    </div>

    <!-- 主内容视图 -->
    <main class="flex-1 max-w-[1440px] w-full mx-auto px-4 py-5">
      <router-view />
    </main>
  </div>
</template>
