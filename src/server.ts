/**
 * 本地部署：托管 public/（feed.xml 和预览页），并按 config.publishTimes 定时重新生成当期。
 * 启动时如果当天还没有出刊会立即生成一次。
 *
 * 用法：node src/server.ts
 *   GET /feed.xml      订阅地址
 *   GET /              浏览器预览
 *   GET /img?u=...     新浪图床图片转发（补 Referer，否则阅读器里 403）
 *   POST /rebuild      立即重新生成当期（curl -X POST http://localhost:8787/rebuild）
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, today } from './build.ts';
import { config } from './config.ts';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const TYPES: Record<string, string> = {
  '.xml': 'application/rss+xml; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

let building: Promise<unknown> | null = null;
function rebuild(reason: string) {
  if (building) return building;
  console.log(`[${new Date().toISOString()}] 开始生成（${reason}）`);
  building = build()
    .catch((err) => console.error('生成失败', err))
    .finally(() => (building = null));
  return building;
}

const hhmm = new Intl.DateTimeFormat('en-GB', { timeZone: config.timezone, hour: '2-digit', minute: '2-digit', hour12: false });
let lastFired = '';
setInterval(() => {
  const now = hhmm.format(new Date());
  const key = `${today()} ${now}`;
  if (config.publishTimes.includes(now) && key !== lastFired) {
    lastFired = key;
    void rebuild(`定时 ${now}`);
  }
}, 20_000);

async function hasTodayIssue(): Promise<boolean> {
  try {
    await stat(join(PUBLIC, 'issues', `${today()}.html`));
    return true;
  } catch {
    return false;
  }
}

/** 图片转发白名单：只转发这些域名，避免变成开放代理 */
const IMG_HOSTS = [/\.sinaimg\.cn$/];

async function proxyImage(target: string | null, res: import('node:http').ServerResponse) {
  let url: URL;
  try {
    url = new URL(target ?? '');
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (url.protocol !== 'https:' || !IMG_HOSTS.some((re) => re.test(url.hostname))) {
    res.writeHead(403).end();
    return;
  }
  try {
    const upstream = await fetch(url, { headers: { Referer: 'https://weibo.com/' }, signal: AbortSignal.timeout(15_000) });
    if (!upstream.ok) {
      res.writeHead(upstream.status).end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': upstream.headers.get('content-type') ?? 'image/jpeg',
      'Cache-Control': 'public, max-age=604800, immutable',
    });
    res.end(Buffer.from(await upstream.arrayBuffer()));
  } catch {
    res.writeHead(502).end();
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname === '/img') {
    await proxyImage(url.searchParams.get('u'), res);
    return;
  }
  if (url.pathname === '/rebuild' && req.method === 'POST') {
    await rebuild('手动');
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }).end('ok\n');
    return;
  }
  const rel = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
  const file = join(PUBLIC, rel.endsWith('/') ? join(rel, 'index.html') : rel);
  if (!file.startsWith(PUBLIC)) {
    res.writeHead(403).end();
    return;
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('not found\n');
  }
});

server.listen(config.port, '0.0.0.0', async () => {
  console.log(`Weirde Daily 已启动：${config.siteUrl}/feed.xml（本机也可用 http://localhost:${config.port}/feed.xml）`);
  console.log(`每天 ${config.publishTimes.join(', ')}（${config.timezone}）自动出刊`);
  if (!(await hasTodayIssue())) void rebuild('启动时当天还没有出刊');
});
