import { fetchJson, fetchText } from '../lib/http.ts';
import { truncate } from '../lib/html.ts';
import type { Entry, HeaderLink, Source } from '../types.ts';

/**
 * 橘鸦 AI 早报（B 站 toy 页 bilibili.com/toy/juya-ai-daily 的数据源是 daily.juya.uk）。
 * - daily.juya.uk/issues.json：期数列表，第一项是最新一期的日期。
 * - daily.juya.uk/markdown/<date>.md：结构化原文。
 *   「## 概览」下按「### 分类」列出所有条目：`- 标题 [↗](来源链接) \`#序号\``；
 *   正文每条是 `### [标题](链接) \`#序号\``，紧跟一段 `> 摘要` 引用块。
 * 每天北京时间 9 点左右更新；日报 07:30 出刊，所以拿到的是前一天那期。
 * 同一期只收录一次（dedupe），没出新一期时这一栏自动隐藏。
 */
const ORIGIN = 'https://daily.juya.uk';

/** 去掉 Markdown 的加粗和行内代码标记 */
const plain = (s: string) => s.replace(/\*\*/g, '').replace(/`/g, '').trim();

export function parseJuya(md: string, date: string): { entries: Entry[]; links: HeaderLink[] } {
  const video = md.match(/\*\*视频版\*\*[：:]\s*\[哔哩哔哩\]\(([^)]+)\)/)?.[1];

  // 正文里每条的摘要，按序号索引
  const summaries = new Map<string, string>();
  for (const m of md.matchAll(/^### \[[^\]]*\]\([^)]*\)\s*`#(\d+)`\s*\n((?:>.*\n?)+)/gm)) {
    const quote = m[2]
      .split('\n')
      .map((l) => l.replace(/^>\s?/, ''))
      .join('');
    summaries.set(m[1], plain(quote));
  }

  const overview = md.slice(md.indexOf('## 概览'), md.indexOf('\n---', md.indexOf('## 概览')));
  const entries: Entry[] = [];
  let category = '';
  for (const line of overview.split('\n')) {
    const cat = line.match(/^###\s+(.+)/);
    if (cat) {
      category = cat[1].trim();
      continue;
    }
    const item = line.match(/^-\s+(.+?)\s*\[↗\]\(([^)]+)\)\s*`#(\d+)`/);
    if (!item) continue;
    const [, title, link, n] = item;
    const summary = summaries.get(n);
    entries.push({
      id: `juya:${date}#${n}`,
      title: plain(title),
      link,
      summary: summary ? truncate(summary, 120) : undefined,
      tags: category ? [category] : undefined,
    });
  }

  const links: HeaderLink[] = [{ text: date.slice(5).replace('-', '/'), href: `${ORIGIN}/issues/${date}/` }];
  if (video) links.push({ text: '视频版', href: video });
  return { entries, links };
}

export const juya: Source = {
  id: 'juya',
  name: '橘鸦 AI 早报',
  home: ORIGIN,
  icon: 'https://i0.hdslb.com/bfs/static/toy/app/juya-ai-daily/icon_29653_upload.png',
  color: '#12a594',
  layout: 'digest',
  limit: 30,
  dedupe: true,
  recentOnly: false,
  async fetch() {
    const index = await fetchJson<{ issues: { date: string }[] }>(`${ORIGIN}/issues.json`);
    const date = index.issues?.[0]?.date;
    if (!date) throw new Error('橘鸦 issues.json 为空');
    const md = await fetchText(`${ORIGIN}/markdown/${date}.md`);
    const result = parseJuya(md, date);
    if (!result.entries.length) throw new Error('橘鸦早报解析不到条目，Markdown 结构可能变了');
    return result;
  },
};
