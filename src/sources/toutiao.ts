import { fetchJson } from '../lib/http.ts';
import type { Entry, Source } from '../types.ts';

/**
 * 今日头条热榜：www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc，不需要 cookie。
 * 每条有标题、热度值、标签和配图。配图 URL 带签名，约一个月后过期（x-expires），
 * feed 只保留 14 期，不影响。
 */
interface Hot {
  ClusterIdStr: string;
  Title: string;
  Url: string;
  HotValue?: string;
  Label?: string;
  Image?: { url?: string };
}

const LABELS: Record<string, { text: string; color: string }> = {
  hot: { text: '热', color: '#ff9406' },
  new: { text: '新', color: '#ff3852' },
  onSite: { text: '现场', color: '#2f80ed' },
  interpretation: { text: '解读', color: '#7b61ff' },
  refuteRumors: { text: '辟谣', color: '#27ae60' },
};

function formatHeat(v: string | undefined): string {
  const n = Number(v);
  if (!n) return '';
  return n >= 10_000 ? `${Math.round(n / 10_000)}万` : String(n);
}

/** 链接里带一长串 log_pb 追踪参数，只保留路径 */
function cleanLink(url: string): string {
  try {
    const u = new URL(url);
    return `${u.origin}${u.pathname}`;
  } catch {
    return url;
  }
}

export const toutiao: Source = {
  id: 'toutiao',
  name: '今日头条热榜',
  home: 'https://www.toutiao.com',
  icon: 'https://www.toutiao.com/favicon.ico',
  color: '#f76b15',
  layout: 'rank',
  limit: 10,
  dedupe: false,
  recentOnly: false,
  async fetch() {
    const res = await fetchJson<{ status: string; data?: Hot[] }>(
      'https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc',
    );
    if (res.status !== 'success' || !res.data?.length) throw new Error('头条热榜接口返回异常');
    return res.data.map((x, i): Entry => {
      const heat = formatHeat(x.HotValue);
      return {
        id: `toutiao:${x.ClusterIdStr}`,
        title: x.Title,
        link: cleanLink(x.Url),
        rank: i + 1,
        score: Number(x.HotValue) || undefined,
        badge: x.Label ? LABELS[x.Label] : undefined,
        stats: heat ? [{ icon: '🔥', text: heat }] : [],
      };
    });
  },
};
