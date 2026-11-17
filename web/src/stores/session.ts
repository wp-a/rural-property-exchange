import { reactive } from 'vue';
import { apiGet, apiPost } from '../api/client';

export interface UserProfile {
  id: string;
  name: string;
  role: string;
  region_code: string;
  region_name: string;
  phone: string;
}

export const sessionState = reactive({
  users: [] as UserProfile[],
  currentUser: {
    id: 'u_buyer_1',
    name: '绿源现代农业合作社（竞买人）',
    role: 'user',
    region_code: '370114',
    region_name: '章丘区·双山街道',
    phone: '139****8801',
  } as UserProfile,
  notifications: [] as any[],
  todos: {
    unpaidDeposits: 0,
    pendingContracts: 0,
    pendingEnrollmentAudits: 0,
    pendingRelocationReviews: 0,
  },
  toastMessage: '',
});

export function showToast(msg: string) {
  sessionState.toastMessage = msg;
  setTimeout(() => {
    if (sessionState.toastMessage === msg) {
      sessionState.toastMessage = '';
    }
  }, 4200);
}

export async function loadUsersAndSummary() {
  const { users } = await apiGet('/api/users');
  sessionState.users = users;
  const found = users.find((u: UserProfile) => u.id === sessionState.currentUser.id);
  if (found) sessionState.currentUser = found;
  await refreshWorkbenchSummary();
}

export async function switchRoleUser(userId: string) {
  const found = sessionState.users.find((u) => u.id === userId);
  if (found) {
    sessionState.currentUser = found;
    await refreshWorkbenchSummary();
    showToast(`已切换当前操作身份为：${found.name}`);
  }
}

export async function refreshWorkbenchSummary() {
  const data = await apiGet(`/api/workbench/summary?userId=${encodeURIComponent(sessionState.currentUser.id)}`);
  sessionState.notifications = data.notifications || [];
  sessionState.todos = data.todos || sessionState.todos;
  return data;
}

export async function markNotificationRead(id: string) {
  await apiPost(`/api/notifications/${id}/read`);
  const item = sessionState.notifications.find((n) => n.id === id);
  if (item) item.is_read = 1;
}
