export const projectStatuses = {
  pre_public: { label: '预挂牌公示', badge: 'bg-[#f4eedb] text-[#775515]' },
  enrolling: { label: '报名中', badge: 'bg-[#e7f3eb] text-[#08644d]' },
  bidding: { label: '竞价中', badge: 'bg-[#f9ece3] text-[#8c3a1c]' },
  deal_closed: { label: '已成交', badge: 'bg-[#e7f3eb] text-[#08644d]' },
} as const;

export const publicDirectoryPaths = ['/projects', '/auctions', '/results'] as const;

export interface PublicProject {
  id: string;
  code: string;
  title: string;
  category: string;
  region_name: string;
  village_name: string | null;
  area_mu: number;
  lease_years: number;
  trade_mode: string;
  status: keyof typeof projectStatuses;
  start_price: number;
  current_price: number;
  deposit_amount: number;
  deposit_deadline: string | null;
  auction_end_time: string | null;
  created_at: string;
}

export interface PublicProjectPage {
  projects: PublicProject[];
  total: number;
  page: number;
  pageSize: number;
}

export const directoryQueryKeys = ['keyword', 'category', 'region', 'status', 'page'] as const;

const tradeModes: Record<string, string> = {
  auction: '电子竞价',
  agreement: '协议流转',
  pre_listing: '预挂牌',
};

export function tradeModeLabel(mode: string) {
  return tradeModes[mode] ?? '交易方式待公布';
}

const numberFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });

export function formatProjectNumber(value: number) {
  return numberFormat.format(value);
}

const chinaTimeFormat = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function formatProjectTime(value: string | null) {
  if (!value) return '未公布';
  const time = new Date(value);
  return Number.isFinite(time.getTime()) ? chinaTimeFormat.format(time) : '未公布';
}

export async function getPublicProjects(params: URLSearchParams, signal: AbortSignal) {
  const res = await fetch(`/api/public/projects?${params}`, { signal });
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return res.json() as Promise<PublicProjectPage>;
}

export async function getPublicProject(id: string, signal: AbortSignal) {
  const res = await fetch(`/api/public/projects/${encodeURIComponent(id)}`, { signal });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  const result: { project: PublicProject } = await res.json();
  return result.project;
}
