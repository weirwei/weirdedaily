import { mapLimit, fetchText } from '../lib/http.ts';
import { cleanUrl, decodeEntities, firstImage, stripTags, truncate } from '../lib/html.ts';
import { fetchFeed, type RawItem } from '../lib/rss.ts';
import type { Entry, Source } from '../types.ts';

/**
 * IT之家：按官网排行页 www.ithome.com/block/rank.html 的「日榜」排序（<ul id="d-1">，12 条）。
 * 日榜只有标题和链接，摘要和配图优先从 RSS 里取（RSS 只覆盖最近约 4 小时的 60 条）；
 * RSS 里没有的，抓文章页：<meta name="description">、正文第一张图的 data-original、#pubtime_baidu。
 */
function summarize(html: string): string {
  const firstP = html.match(/<p[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? html;
  const text = stripTags(firstP)
    .replace(/^IT之家\s*\d+\s*月\s*\d+\s*日[^，,]{0,6}消息[，,]\s*/, '')
    .replace(/（IT之家注：[^）]*）/g, '');
  return truncate(text, 110);
}

/** 去掉百度云的水印处理参数，取原图 */
const cleanImage = (url: string | undefined) => url?.replace(/^\/\//, 'https://').replace(/\?x-bce-process=.*$/, '');

async function fetchRank(): Promise<{ title: string; link: string }[]> {
  const html = await fetchText('https://www.ithome.com/block/rank.html');
  const day = html.slice(html.indexOf('id="d-1"'), html.indexOf('id="d-2"'));
  return [...day.matchAll(/<a[^>]*title="([^"]*)"[^>]*href="([^"]+)"/g)].map((m) => ({
    title: decodeEntities(m[1]).trim(),
    link: m[2],
  }));
}

/** 「2026/11/25 8:39:03」这种北京时间字符串，小时可能不补零 */
function parseBeijingTime(s: string | undefined): Date | undefined {
  const m = s?.match(/(\d{4})\D(\d{1,2})\D(\d{1,2})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return undefined;
  const [, y, mo, d, h, mi, sec = '0'] = m;
  return new Date(Date.UTC(+y, +mo - 1, +d, +h - 8, +mi, +sec));
}

async function fromArticlePage(link: string): Promise<Pick<Entry, 'summary' | 'image' | 'date'>> {
  try {
    const html = await fetchText(link, { timeoutMs: 10_000, retries: 1 });
    const desc = html.match(/<meta name="description" content="([^"]*)"/)?.[1];
    const img = html.match(/data-original="(https:\/\/img\.ithome\.com\/newsuploadfiles\/[^"]+)"/)?.[1];
    const time = html.match(/id="pubtime_baidu"[^>]*>\s*([^<]+)/)?.[1]?.trim();
    return {
      // 摘要末尾常挂着一串 #话题#，去掉
      summary: desc ? truncate(decodeEntities(desc).trim().replace(/(\s*#[^#]+#)+$/, '').trim(), 110) : undefined,
      image: cleanImage(img),
      // 页面时间是北京时间，不带时区
      date: parseBeijingTime(time),
    };
  } catch {
    return {};
  }
}

export const ithome: Source = {
  id: 'ithome',
  name: 'IT之家 · 日榜',
  home: 'https://www.ithome.com',
  icon: 'https://www.ithome.com/img/t.png',
  color: '#3e63dd',
  layout: 'list',
  limit: 10,
  dedupe: true,
  // 范围由日榜决定
  recentOnly: false,
  async fetch() {
    const [rank, feed] = await Promise.all([fetchRank(), fetchFeed('https://www.ithome.com/rss/').catch(() => [] as RawItem[])]);
    if (!rank.length) throw new Error('IT之家日榜为空，排行页结构可能变了');
    const byLink = new Map(feed.map((it) => [cleanUrl(it.link), it]));
    return mapLimit(rank, 4, async (r, i): Promise<Entry> => {
      const rss = byLink.get(cleanUrl(r.link));
      const extra = rss
        ? { summary: summarize(rss.description), image: cleanImage(firstImage(rss.description)), date: rss.date }
        : await fromArticlePage(r.link);
      return {
        id: cleanUrl(r.link),
        title: r.title,
        link: r.link,
        rank: i + 1,
        ...extra,
      };
    });
  },
};
