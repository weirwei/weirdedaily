import { fetchText, mapLimit } from '../lib/http.ts';
import { decodeEntities, stripTags } from '../lib/html.ts';
import { fetchFeed } from '../lib/rss.ts';
import type { Entry, Source } from '../types.ts';

/**
 * decohack 每天发一篇「PH今日热榜」，一篇里是当天 Product Hunt 前若干名产品。
 * 正文结构：<h3>1. <a href=产品页>名称</a> ▲票数</h3><p><strong>一句话</strong></p><p>介绍</p>
 * 图标不在 feed 里，要到 decohack 的产品页取 ph-files.imgix.net 的 64px 图。
 */
async function fetchIcon(productUrl: string): Promise<string | undefined> {
  try {
    const html = await fetchText(productUrl, { timeoutMs: 10_000, retries: 1 });
    const m = html.match(/<img[^>]+src="(https:\/\/ph-files\.imgix\.net\/[^"]+)"[^>]*width="64"/);
    return m ? decodeEntities(m[1]).replace(/w=\d+/, 'w=128') : undefined;
  } catch {
    return undefined;
  }
}

export const producthunt: Source = {
  id: 'producthunt',
  name: 'Product Hunt 今日热榜',
  home: 'https://decohack.com',
  icon: 'https://decohack.com/apple-icon.png',
  color: '#d6409f',
  layout: 'product',
  limit: 10,
  dedupe: true,
  recentOnly: true,
  async fetch() {
    const items = await fetchFeed('https://decohack.com/feed/');
    const daily = items.find((it) => /producthunt-daily/.test(it.link));
    if (!daily) return [];
    const html = daily.content || daily.description;
    const blocks = html.split(/(?=<h3>)/).filter((b) => b.startsWith('<h3>'));
    const entries = blocks.map((b, i): Entry | undefined => {
      const head = b.match(/<h3>\s*(\d+)\.\s*<a href="([^"]+)">([\s\S]*?)<\/a>\s*(?:▲\s*(\d+))?/);
      if (!head) return undefined;
      const tagline = b.match(/<strong>([\s\S]*?)<\/strong>/)?.[1];
      const paras = [...b.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((m) => stripTags(m[1]));
      const desc = paras.find((p) => p && p !== stripTags(tagline ?? ''));
      return {
        // 同一产品可能连续几天上榜，用「日报链接 + 产品」做 id，按天去重
        id: `${daily.link}#${head[2]}`,
        title: stripTags(head[3]),
        link: head[2],
        rank: Number(head[1]) || i + 1,
        summary: tagline ? stripTags(tagline) : undefined,
        detail: desc,
        date: daily.date,
        stats: head[4] ? [{ icon: '▲', text: head[4] }] : [],
      };
    });
    const top = entries.filter((e): e is Entry => !!e).slice(0, this.limit);
    await mapLimit(top, 4, async (e) => {
      e.image = await fetchIcon(e.link);
    });
    return top;
  },
};
