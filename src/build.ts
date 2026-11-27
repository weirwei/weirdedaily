/**
 * 生成当天这一期：抓取所有来源 → 过滤（时间窗口、往期去重）→ 渲染 → 写 feed.xml。
 * 同一天重复运行会覆盖当天这一期（guid 不变，阅读器里是同一篇文章）。
 *
 * 用法：node src/build.ts
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.ts';
import { renderFeed } from './feed.ts';
import { renderPreviewPage } from './preview.ts';
import { renderDigest, renderIssue } from './render.ts';
import { sources } from './sources/index.ts';
import type { Issue, Section } from './types.ts';
import { fetchWeather } from './weather.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_FILE = join(ROOT, 'data', 'issues.json');
const PUBLIC = join(ROOT, 'public');

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: config.timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
export const today = () => dayFmt.format(new Date());

async function loadIssues(): Promise<Issue[]> {
  try {
    return JSON.parse(await readFile(DATA_FILE, 'utf8')) as Issue[];
  } catch {
    return [];
  }
}

async function collect(seen: Set<string>): Promise<Section[]> {
  const since = Date.now() - config.windowHours * 3_600_000;
  const results = await Promise.allSettled(sources.map((s) => s.fetch()));
  return results.map((r, i): Section => {
    const src = sources[i];
    const source = { id: src.id, name: src.name, home: src.home, icon: src.icon, color: src.color, layout: src.layout };
    if (r.status === 'rejected') {
      const msg = r.reason instanceof Error ? r.reason.message : String(r.reason);
      console.error(`[${src.id}] 失败：${msg}`);
      return { source, entries: [], error: msg };
    }
    const fetched = Array.isArray(r.value) ? { entries: r.value, links: undefined } : r.value;
    const seenInBatch = new Set<string>();
    const entries = fetched.entries
      .filter((e) => !src.recentOnly || !e.date || e.date.getTime() >= since)
      .filter((e) => !src.dedupe || !seen.has(e.id))
      .filter((e) => (seenInBatch.has(e.id) ? false : (seenInBatch.add(e.id), true)))
      .slice(0, src.limit);
    console.log(`[${src.id}] 抓到 ${fetched.entries.length} 条，收录 ${entries.length} 条`);
    return { source, entries, links: fetched.links };
  });
}

export async function build(): Promise<Issue> {
  const date = today();
  const all = await loadIssues();
  const previous = all.filter((it) => it.date !== date);
  const seen = new Set(previous.flatMap((it) => it.entryIds));

  const [sections, weather] = await Promise.all([collect(seen), fetchWeather()]);
  const builtAt = new Date();
  const number = (previous.length ? Math.max(...previous.map((it) => it.number)) : 0) + 1;
  const existing = all.find((it) => it.date === date);
  const issueNumber = existing?.number ?? number;
  const [, m, d] = date.split('-').map(Number);

  const issue: Issue = {
    number: issueNumber,
    date,
    builtAt: builtAt.toISOString(),
    title: `${m}月${d}日 · 第 ${issueNumber} 期`,
    summary:
      (weather ? `${weather.city} ${weather.text ?? ''} ${weather.low ?? ''}°~${weather.high ?? ''}°；`.replace(/\s+/g, ' ') : '') +
      renderDigest(sections),
    html: renderIssue({ date, number: issueNumber, builtAt, sections, weather }),
    entryIds: sections.flatMap((s) => s.entries.map((e) => e.id)),
  };

  const issues = [issue, ...previous].sort((x, y) => y.date.localeCompare(x.date)).slice(0, config.maxIssues);

  await mkdir(dirname(DATA_FILE), { recursive: true });
  await mkdir(join(PUBLIC, 'issues'), { recursive: true });
  await writeFile(DATA_FILE, JSON.stringify(issues, null, 2));
  await writeFile(join(PUBLIC, 'feed.xml'), renderFeed(issues));
  for (const it of issues) {
    await writeFile(join(PUBLIC, 'issues', `${it.date}.html`), renderPreviewPage(it));
  }
  await writeFile(join(PUBLIC, 'index.html'), renderPreviewPage(issues[0], issues));
  console.log(`已生成 ${issue.title}，feed 共 ${issues.length} 期 → ${join(PUBLIC, 'feed.xml')}`);
  return issue;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  build().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
