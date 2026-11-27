/**
 * 把各来源的条目渲染成一期日报的 HTML。
 *
 * 约束来自 NetNewsWire 的文章样式表（Shared/Article Rendering/stylesheet.css）：
 * - 文章里的 <style> 不可靠，全部用行内样式。
 * - `img, div { height: auto !important; margin: 0 auto; max-width: 100% }`：
 *   不能用固定 height 裁图，改用 aspect-ratio + object-fit；div 一律显式写 margin。
 * - `body a, body a * { color: accent }`、macOS 悬停时链接背景变蓝：
 *   标题链接行内写 color:inherit 和 background:none，链接里不嵌套其他元素。
 * - 正文宽度 macOS 约 36em（576px），iPhone 约 350px；网格用 em 做最小列宽，
 *   macOS 两列、iPhone 自动变一列。
 * - 系统自动切换深色模式：不写死文字颜色，次要信息用 opacity，底色用半透明灰。
 */
import { config } from './config.ts';
import { escapeHtml as esc } from './lib/html.ts';
import type { Entry, Section } from './types.ts';
import { aqiLevel, type Weather } from './weather.ts';

const ACCENT = '#e5484d';
const HAIRLINE = 'rgba(127,127,127,.22)';
const CHIP_BG = 'rgba(127,127,127,.13)';

const S = {
  link: 'color:inherit;text-decoration:none;background:none;padding:0',
  muted: 'opacity:.6',
  clamp: (lines: number) =>
    `display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:${lines};overflow:hidden`,
  grid: (minEm: number, gap = '1em 1.25em') =>
    `display:grid;grid-template-columns:repeat(auto-fill,minmax(min(${minEm}em,100%),1fr));gap:${gap};margin:0`,
};

function a(href: string, inner: string, style = S.link): string {
  return `<a href="${esc(href)}" style="${style}">${inner}</a>`;
}

function img(src: string, style: string, alt = ''): string {
  return `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" referrerpolicy="no-referrer" style="display:block;margin:0;${style}">`;
}

function chip(text: string, extra = ''): string {
  return `<span style="display:inline-block;padding:0 .45em;border-radius:.4em;background:${CHIP_BG};font-size:.78em;line-height:1.6;white-space:nowrap;${extra}">${esc(text)}</span>`;
}

const fmtTime = new Intl.DateTimeFormat('zh-CN', {
  timeZone: config.timezone,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const fmtDay = new Intl.DateTimeFormat('en-CA', { timeZone: config.timezone, year: 'numeric', month: '2-digit', day: '2-digit' });

function relTime(d: Date | undefined, issueDate: string): string {
  if (!d || Number.isNaN(d.getTime())) return '';
  const day = fmtDay.format(d);
  const t = fmtTime.format(d);
  if (day === issueDate) return t;
  const diff = Math.round((Date.parse(issueDate) - Date.parse(day)) / 86_400_000);
  return diff === 1 ? `昨天 ${t}` : `${day.slice(5).replace('-', '/')} ${t}`;
}

function metaLine(parts: string[]): string {
  const items = parts.filter(Boolean);
  if (!items.length) return '';
  return `<div style="margin:.25em 0 0;font-size:.8em;line-height:1.5;${S.muted}">${items.join('<span style="margin:0 .4em">·</span>')}</div>`;
}

function tagsText(tags: string[] | undefined): string {
  return tags?.length ? esc(tags.map((t) => `#${t}`).join(' ')) : '';
}

// ---------- 各版式 ----------

function renderRank(entries: Entry[]): string {
  const rows = entries.map((e) => {
    const r = e.rank ?? 0;
    const rankStyle = r <= 3 ? `color:${ACCENT};font-weight:700` : 'opacity:.45;font-weight:600';
    const badge = e.badge
      ? chip(e.badge.text, `background:${e.badge.color};color:#fff;font-size:.68em;padding:0 .35em;margin-left:.35em;vertical-align:.1em`)
      : '';
    const heat = e.stats?.[0]?.text ?? '';
    return `<div style="display:flex;align-items:baseline;gap:.6em;margin:0;padding:.42em 0;border-bottom:1px solid ${HAIRLINE};line-height:1.4">
<span style="flex:0 0 1.4em;text-align:right;font-variant-numeric:tabular-nums;${rankStyle}">${r}</span>
<span style="flex:1 1 auto;min-width:0">${a(e.link, esc(e.title))}${badge}</span>
<span style="flex:0 0 auto;font-size:.78em;font-variant-numeric:tabular-nums;${S.muted}">${esc(heat)}</span>
</div>`;
  });
  return `<div style="${S.grid(15, '0 1.5em')}">${rows.join('\n')}</div>`;
}

function renderProduct(entries: Entry[]): string {
  const cards = entries.map((e) => {
    const icon = e.image
      ? img(e.image, `width:3.2em;aspect-ratio:1;object-fit:cover;border-radius:.7em;background:${CHIP_BG}`, e.title)
      : `<div style="width:3.2em;aspect-ratio:1;border-radius:.7em;background:${CHIP_BG};margin:0"></div>`;
    const votes = e.stats?.[0] ? chip(`${e.stats[0].icon} ${e.stats[0].text}`, `color:${ACCENT};font-weight:600`) : '';
    return `<div style="display:flex;gap:.8em;align-items:flex-start;margin:0">
<div style="flex:0 0 3.2em;margin:0">${icon}</div>
<div style="flex:1 1 auto;min-width:0;margin:0;line-height:1.45">
<div style="margin:0;display:flex;align-items:center;gap:.5em;flex-wrap:wrap"><span style="font-weight:600;font-size:1.02em">${a(e.link, esc(e.title))}</span>${votes}</div>
${e.summary ? `<div style="margin:.2em 0 0;font-size:.92em">${esc(e.summary)}</div>` : ''}
${e.detail ? `<div style="margin:.25em 0 0;font-size:.8em;${S.muted};${S.clamp(3)}">${esc(e.detail)}</div>` : ''}
</div>
</div>`;
  });
  return `<div style="${S.grid(15, '1.2em 1.5em')}">${cards.join('\n')}</div>`;
}

function renderList(entries: Entry[], issueDate: string): string {
  const rows = entries.map((e, i) => {
    const thumb = e.image
      ? `<div style="flex:0 0 5.6em;margin:0">${img(e.image, `width:5.6em;aspect-ratio:4/3;object-fit:cover;border-radius:.5em;background:${CHIP_BG}`)}</div>`
      : '';
    const border = i < entries.length - 1 ? `border-bottom:1px solid ${HAIRLINE};` : '';
    const rank = e.rank
      ? `<span style="font-variant-numeric:tabular-nums;margin-right:.35em;${e.rank <= 3 ? `color:${ACCENT}` : 'opacity:.45'}">${e.rank}</span>`
      : '';
    const badge = e.badge
      ? chip(e.badge.text, `background:${e.badge.color};color:#fff;font-size:.66em;padding:0 .35em;margin-left:.35em;vertical-align:.12em;font-weight:500`)
      : '';
    const stats = (e.stats ?? []).map((s) => `${esc(s.icon)} ${esc(s.text)}`).join('&nbsp;&nbsp;');
    return `<div style="display:flex;gap:.9em;align-items:flex-start;margin:0;padding:.75em 0;${border}">
<div style="flex:1 1 auto;min-width:0;margin:0;line-height:1.45">
<div style="margin:0;font-weight:600;font-size:1.02em">${rank}${a(e.link, esc(e.title))}${badge}</div>
${e.summary ? `<div style="margin:.25em 0 0;font-size:.88em;${S.muted};${S.clamp(2)}">${esc(e.summary)}</div>` : ''}
${metaLine([stats, relTime(e.date, issueDate), e.author ? esc(e.author) : '', tagsText(e.tags)])}
</div>
${thumb}
</div>`;
  });
  return `<div style="margin:0">${rows.join('\n')}</div>`;
}

function renderCards(entries: Entry[], issueDate: string): string {
  const cards = entries.map((e) => {
    const cover = e.image
      ? a(e.link, img(e.image, `width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:.6em;background:${CHIP_BG}`), 'display:block;background:none;padding:0')
      : '';
    return `<div style="margin:0;line-height:1.45">
${cover}
<div style="margin:.55em 0 0;font-weight:600;font-size:1.02em;${S.clamp(2)}">${a(e.link, esc(e.title))}</div>
${e.summary ? `<div style="margin:.2em 0 0;font-size:.88em;${S.muted};${S.clamp(2)}">${esc(e.summary)}</div>` : ''}
${metaLine([relTime(e.date, issueDate), e.author ? esc(e.author) : '', tagsText(e.tags)])}
</div>`;
  });
  return `<div style="${S.grid(15, '1.4em 1.25em')}">${cards.join('\n')}</div>`;
}

function renderPosts(entries: Entry[], issueDate: string): string {
  const cards = entries.map((e) => {
    const imgs = e.images ?? [];
    const gallery = imgs.length
      ? `<div style="display:grid;grid-template-columns:repeat(${imgs.length === 1 ? 1 : 3},1fr);gap:.3em;margin:.6em 0 0">${imgs
          .map((src) =>
            a(
              e.link,
              img(src, `width:100%;aspect-ratio:${imgs.length === 1 ? '16/9' : '1'};object-fit:cover;border-radius:.45em;background:${CHIP_BG}`),
              'display:block;background:none;padding:0',
            ),
          )
          .join('')}</div>`
      : '';
    const stats = (e.stats ?? [])
      .map((s) => `<span style="white-space:nowrap">${esc(s.icon)} ${esc(s.text)}</span>`)
      .join('<span style="margin:0 .5em;opacity:.5">·</span>');
    return `<div style="margin:0;padding:.75em .9em .7em;border:1px solid ${HAIRLINE};border-radius:.8em;line-height:1.5">
<div style="margin:0;display:flex;align-items:baseline;gap:.5em;flex-wrap:wrap;font-size:.85em">
${e.rank ? `<span style="font-weight:700;font-variant-numeric:tabular-nums;${e.rank <= 3 ? `color:${ACCENT}` : 'opacity:.45'}">${e.rank}</span>` : ''}
<span style="font-weight:600">${esc(e.author ?? '')}</span>
<span style="${S.muted}">${esc(relTime(e.date, issueDate))}</span>
${e.video ? chip('▶ 视频', 'font-size:.85em') : ''}
</div>
<div style="margin:.3em 0 0;font-size:.93em;${S.clamp(5)}">${a(e.link, esc(e.summary ?? e.title))}</div>
${gallery}
<div style="margin:.55em 0 0;font-size:.78em;font-variant-numeric:tabular-nums;${S.muted}">${stats}</div>
</div>`;
  });
  return `<div style="${S.grid(15, '1em 1em')}">${cards.join('\n')}</div>`;
}

function renderDigest_(entries: Entry[]): string {
  const groups: { name: string; items: Entry[] }[] = [];
  for (const e of entries) {
    const name = e.tags?.[0] ?? '';
    const last = groups.at(-1);
    if (last && last.name === name) last.items.push(e);
    else groups.push({ name, items: [e] });
  }
  return groups
    .map(
      (g) => `${g.name ? `<div style="margin:1em 0 .2em;font-size:.78em;font-weight:700;letter-spacing:.04em;color:${ACCENT}">${esc(g.name)}</div>` : ''}
${g.items
  .map(
    (e) => `<div style="margin:0;padding:.45em 0;border-bottom:1px solid ${HAIRLINE};line-height:1.45">
<div style="margin:0;font-weight:600;font-size:.98em">${a(e.link, esc(e.title))}</div>
${e.summary ? `<div style="margin:.2em 0 0;font-size:.85em;${S.muted};${S.clamp(2)}">${esc(e.summary)}</div>` : ''}
</div>`,
  )
  .join('\n')}`,
    )
    .join('\n');
}

// ---------- 整期 ----------

function sectionHeader(s: Section): string {
  const { name, home, icon } = s.source;
  return `<div style="display:flex;align-items:center;gap:.5em;margin:2.2em 0 .6em;padding:0 0 .4em;border-bottom:2px solid ${HAIRLINE}">
${img(icon, `width:1.3em;aspect-ratio:1;border-radius:.35em;object-fit:cover`)}
<span style="font-size:1.22em;font-weight:700;line-height:1.3">${a(home, esc(name))}</span>
<span style="font-size:.8em;${S.muted}">${s.entries.length || ''}</span>
${(s.links ?? [])
  .map((l) => `<span style="font-size:.8em;margin-left:.2em">${a(l.href, `${esc(l.text)} ↗`, `${S.link};opacity:.7`)}</span>`)
  .join('\n')}
</div>`;
}

function renderSection(s: Section, issueDate: string): string {
  if (s.error) {
    return `${sectionHeader(s)}<div style="margin:0;font-size:.85em;${S.muted}">本期抓取失败：${esc(s.error)}</div>`;
  }
  const body =
    s.source.layout === 'rank'
      ? renderRank(s.entries)
      : s.source.layout === 'product'
        ? renderProduct(s.entries)
        : s.source.layout === 'cards'
          ? renderCards(s.entries, issueDate)
          : s.source.layout === 'posts'
            ? renderPosts(s.entries, issueDate)
            : s.source.layout === 'digest'
              ? renderDigest_(s.entries)
              : renderList(s.entries, issueDate);
  return sectionHeader(s) + '\n' + body;
}

function renderWeather(w: Weather | undefined): string {
  if (!w) return '';
  const temp = w.low != null && w.high != null ? `${w.low}° / ${w.high}°` : '';
  const details = [
    w.aqi != null ? `空气 ${w.aqi} ${aqiLevel(w.aqi)}` : '',
    w.wind ?? '',
    w.rainChance != null ? `降水概率 ${w.rainChance}%` : '',
    w.umbrella ?? '',
  ]
    .filter(Boolean)
    .map(esc)
    .join('<span style="margin:0 .4em">·</span>');
  const alarms = w.alarms.length
    ? `<div style="margin:.3em 0 0;font-size:.85em;font-weight:600;color:${ACCENT}">⚠️ ${esc(w.alarms.join('、'))}</div>`
    : '';
  return `<div style="margin:.2em 0 .9em;padding:.65em .9em;border-radius:.8em;background:${CHIP_BG};line-height:1.5">
<div style="margin:0;display:flex;align-items:center;gap:.55em;flex-wrap:wrap">
<span style="font-size:1.5em;line-height:1">${w.icon}</span>
<span style="font-weight:600;font-size:1.05em">${esc(w.city)}${w.text ? ` · ${esc(w.text)}` : ''}</span>
${temp ? `<span style="font-size:1.05em;font-variant-numeric:tabular-nums">${temp}</span>` : ''}
</div>
${details ? `<div style="margin:.3em 0 0;font-size:.82em;${S.muted}">${details}</div>` : ''}
${w.clothing ? `<div style="margin:.15em 0 0;font-size:.82em;${S.muted}">👔 ${esc(w.clothing)}</div>` : ''}
${alarms}
</div>`;
}

const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

export function renderIssue(opts: { date: string; number: number; builtAt: Date; sections: Section[]; weather?: Weather }): string {
  const { date, builtAt, sections, weather } = opts;
  const [y, m, d] = date.split('-').map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const visible = sections.filter((s) => s.entries.length || s.error);
  const toc = visible
    .filter((s) => s.entries.length)
    .map((s) => `${esc(s.source.name)} ${s.entries.length}`)
    .join('<span style="margin:0 .45em;opacity:.5">/</span>');

  const masthead = `<div style="display:flex;align-items:center;gap:.55em;margin:.4em 0 .5em">
<div style="font-size:3.4em;font-weight:600;line-height:1;letter-spacing:-.03em;font-variant-numeric:tabular-nums">${d}</div>
<div style="margin:0;line-height:1.3">
<div style="margin:0;color:${ACCENT};font-weight:600;font-size:1.15em">${weekday}</div>
<div style="margin:0;font-size:1.02em;${S.muted}">${y}年${m}月</div>
</div>
</div>
${renderWeather(weather)}
<div style="margin:0 0 .5em;font-size:.8em;line-height:1.6;${S.muted}">${toc}</div>`;

  const footer = `<div style="margin:2.5em 0 0;padding:.8em 0 0;border-top:1px solid ${HAIRLINE};font-size:.75em;${S.muted}">
生成于 ${fmtDay.format(builtAt)} ${fmtTime.format(builtAt)} · ${esc(config.title)}
</div>`;

  return [masthead, ...visible.map((s) => renderSection(s, date)), footer].join('\n').replace(
    // NetNewsWire 给所有 div 加了 margin: 0 auto，在 flex 里会把元素挤到中间，统一补 margin:0
    /<div style="([^"]*)">/g,
    (m, style: string) => (/(^|;)\s*margin\s*:/.test(style) ? m : `<div style="margin:0;${style}">`),
  );
}

/** 给阅读器列表用的纯文本摘要：每栏取第一条 */
export function renderDigest(sections: Section[]): string {
  return sections
    .filter((s) => s.entries.length)
    .map((s) => `${s.source.name}：${s.entries[0].title}`)
    .join('；');
}
