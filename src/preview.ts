/**
 * 浏览器预览页：近似模拟 NetNewsWire 的文章页样式，方便不开阅读器就检查排版。
 * 只摘了对排版影响最大的规则（正文宽度、div/img 的 !important、链接颜色），
 * 真实效果以 NetNewsWire 为准。?theme=dark 强制深色。
 */
import { config } from './config.ts';
import { escapeHtml as esc } from './lib/html.ts';
import type { Issue } from './types.ts';

const NNW_CSS = `
:root { color-scheme: light dark; --accent-color: rgba(8,106,238,1); --article-text-size: 16px; }
@media (prefers-color-scheme: dark) { :root { --accent-color: rgba(94,158,244,1); } }
:root.dark { color-scheme: dark; --accent-color: rgba(94,158,244,1); }
:root.light { color-scheme: light; }
body { margin: 20px auto 64px; padding: 0 48px; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
  max-width: calc(36 * var(--article-text-size)); word-wrap: break-word; background: Canvas; color: CanvasText; }
@media (max-width: 500px) { body { padding: 0 20px; margin-top: 3px; } :root { --article-text-size: 17px; } }
a { text-decoration: none; }
body a, body a:visited, body a * { color: var(--accent-color); }
.articleTitle h1 { font-size: 1.85rem; line-height: 1.15em; margin-bottom: 5px; }
.articleTitle a { color: CanvasText; }
.articleDateline { font-weight: bold; font-variant-caps: all-small-caps; opacity: .5; margin-bottom: 5px; }
.articleBody { margin-top: 20px; line-height: 1.6em; font-size: var(--article-text-size); }
.articleBody a:link, .articleBody a:visited { text-decoration: underline; text-underline-offset: 3px; }
.articleBody a { padding: 0 1px; }
.articleBody a:hover { border-radius: 2px; background: rgba(60,146,251,1); color: white; text-decoration: none; }
img, figure, video, div, object { max-width: 100%; height: auto !important; margin: 0 auto; }
.nav { font-size: 13px; opacity: .7; margin-bottom: 24px; display: flex; gap: 12px; flex-wrap: wrap; }
.nav a { text-decoration: none !important; }
`;

export function renderPreviewPage(issue: Issue, all?: Issue[]): string {
  const nav = all
    ? `<div class="nav">订阅地址 <a href="${config.siteUrl}/feed.xml">${config.siteUrl}/feed.xml</a>
<span>|</span> 往期 ${all.map((it) => `<a href="issues/${it.date}.html">${it.date.slice(5)}</a>`).join(' ')}
<span>|</span> <a href="?theme=light">浅色</a> <a href="?theme=dark">深色</a></div>`
    : `<div class="nav"><a href="../index.html">← 返回</a> <a href="?theme=light">浅色</a> <a href="?theme=dark">深色</a></div>`;
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(issue.title)} · ${esc(config.title)}</title>
<link rel="alternate" type="application/rss+xml" title="${esc(config.title)}" href="${config.siteUrl}/feed.xml">
<style>${NNW_CSS}</style>
<script>const t=new URLSearchParams(location.search).get('theme');if(t)document.documentElement.classList.add(t);
// 与 NetNewsWire main.js 的 stripStyles 一致：删除行内的颜色、背景、字体等属性，预览才能反映阅读器里的真实效果
document.addEventListener('DOMContentLoaded',()=>{document.querySelectorAll('.articleBody [style]').forEach(el=>{for(const p of ['color','background','font','max-width','max-height','position','aspect-ratio'])el.style.removeProperty(p);});});</script>
</head><body>
${nav}
<div class="articleTitle"><h1><a href="#">${esc(issue.title)}</a></h1></div>
<div class="articleDateline">${esc(config.title)}</div>
<div class="articleBody">
${issue.html}
</div>
</body></html>`;
}
