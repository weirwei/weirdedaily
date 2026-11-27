import { fetchJson } from '../lib/http.ts';
import type { Entry, Source } from '../types.ts';

interface HotItem {
  word: string;
  note?: string;
  num?: number;
  realpos?: number;
  label_name?: string;
  icon_desc?: string;
  icon_desc_color?: string;
  is_ad?: number;
  flag_desc?: string;
}

function formatHeat(n: number | undefined): string {
  if (!n) return '';
  if (n >= 10_000) return `${Math.round(n / 10_000)}万`;
  return String(n);
}

export const weibo: Source = {
  id: 'weibo',
  name: '微博热搜',
  home: 'https://s.weibo.com/top/summary',
  icon: 'https://weibo.com/favicon.ico',
  color: '#e5484d',
  layout: 'rank',
  limit: 10,
  dedupe: false,
  recentOnly: false,
  async fetch() {
    // 不带 Referer 会返回 403
    const res = await fetchJson<{ ok: number; data: { realtime: HotItem[] } }>(
      'https://weibo.com/ajax/side/hotSearch',
      { headers: { Referer: 'https://weibo.com/' } },
    );
    if (res.ok !== 1) throw new Error('微博接口返回 ok != 1');
    return res.data.realtime
      .filter((x) => !x.is_ad && x.word)
      .map((x, i): Entry => {
        const label = x.label_name || x.icon_desc;
        return {
          id: `weibo:${x.word}`,
          title: x.note || x.word,
          link: `https://s.weibo.com/weibo?q=${encodeURIComponent(`#${x.word}#`)}`,
          rank: x.realpos ?? i + 1,
          score: x.num,
          stats: x.num ? [{ icon: '', text: formatHeat(x.num) }] : [],
          badge: label ? { text: label, color: x.icon_desc_color || '#ff9406' } : undefined,
        };
      });
  },
};
