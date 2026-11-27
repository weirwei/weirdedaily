/**
 * 把各来源的条目渲染成一期日报的 HTML。视觉方向：报纸头版 + 宝石色栏目。
 * - 报头是一块深色「墨版」，天气嵌在里面，颜色随天气变化；白字写死，深浅模式下都成立。
 * - 每个栏目有自己的主题色（Source.color），用于版号、色条、徽章、热度条。
 * - 标题用宋体，数字用 Didot 一类的高反差衬线体，正文沿用阅读器字体。
 *
 * 约束来自 NetNewsWire 的文章样式表（Shared/Article Rendering/stylesheet.css）：
 * - 文章里的 <style> 不可靠，全部用行内样式；行内 font-family 用单引号，避免和 style="" 冲突。
 * - `img, div { height: auto !important; margin: 0 auto; max-width: 100% }`：
 *   div 不能定高（色条用 padding 撑高度），img 用 aspect-ratio + object-fit 裁切；div 一律显式写 margin。
 * - `body a, body a * { color: accent }`、macOS 悬停时链接背景变蓝：
 *   链接行内写 color:inherit 和 background:none，链接里不嵌套其他元素。
 * - 正文宽度 macOS 约 36em，iPhone 约 350px；网格用 em 做最小列宽，macOS 两列、iPhone 一列。
 * - 系统自动切换深色模式：正文区不写死文字颜色，次要信息用 opacity，底色用主题色的半透明。
 */
import { config } from './config.ts';
import { escapeHtml as esc } from './lib/html.ts';
import type { Entry, Section } from './types.ts';
import { aqiLevel, type Weather } from './weather.ts';

const HAIRLINE = 'rgba(127,127,127,.2)';
const NEUTRAL_BG = 'rgba(127,127,127,.1)';
const SERIF = "'Songti SC','Noto Serif SC','Source Han Serif SC',STSong,serif";
const NUM = "Didot,'Bodoni 72','New York',ui-serif,Georgia,serif";

const S = {
  link: 'color:inherit;text-decoration:none;background:none;padding:0',
  muted: 'opacity:.62',
  clamp: (lines: number) =>
    `display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:${lines};overflow:hidden`,
  grid: (minEm: number, gap = '1em 1.25em') =>
    `display:grid;grid-template-columns:repeat(auto-fill,minmax(min(${minEm}em,100%),1fr));gap:${gap};margin:0`,
};

/** #rrggbb → rgba(r,g,b,a) */
function tint(hex: string, alpha: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

function a(href: string, inner: string, style = S.link): string {
  return `<a href="${esc(href)}" style="${style}">${inner}</a>`;
}

function img(src: string, style: string, alt = ''): string {
  return `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" referrerpolicy="no-referrer" style="display:block;margin:0;${style}">`;
}

function pill(text: string, style: string): string {
  return `<span style="display:inline-block;padding:.05em .5em;border-radius:99em;font-size:.72em;line-height:1.6;font-weight:600;white-space:nowrap;vertical-align:.12em;${style}">${esc(text)}</span>`;
}

function badge(e: Entry): string {
  return e.badge ? pill(e.badge.text, `margin-left:.4em;background:${e.badge.color};color:#fff;font-size:.62em`) : '';
}

/** 排名徽章：前三名实心圆，其余是衬线数字 */
function rankMark(rank: number, color: string, size = 1.55): string {
  if (rank <= 3) {
    return `<span style="display:inline-block;flex:0 0 ${size}em;width:${size}em;line-height:${size}em;text-align:center;border-radius:50%;background:${color};color:#fff;font-family:${NUM};font-weight:700;font-size:.92em;box-shadow:0 4px 10px -4px ${tint(color, 0.8)}">${rank}</span>`;
  }
  return `<span style="display:inline-block;flex:0 0 ${size}em;width:${size}em;text-align:center;font-family:${NUM};font-style:italic;font-size:1.05em;opacity:.45">${rank}</span>`;
}

const fmtTime = new Intl.DateTimeFormat('zh-CN', { timeZone: config.timezone, hour: '2-digit', minute: '2-digit', hour12: false });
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
  return `<div style="margin:.3em 0 0;font-size:.78em;line-height:1.5;${S.muted}">${items.join('<span style="margin:0 .45em;opacity:.6">·</span>')}</div>`;
}

// ---------- 各版式 ----------

/** 排行：每行背后是一条按热度比例填充的主题色条 */
function renderRank(entries: Entry[], color: string): string {
  const max = Math.max(...entries.map((e) => e.score ?? 0), 1);
  const rows = entries.map((e) => {
    const pct = e.score ? Math.max(8, Math.round((e.score / max) * 100)) : 0;
    const bar = pct
      ? `background:linear-gradient(90deg,${tint(color, 0.16)} 0%,${tint(color, 0.07)} ${pct}%,${tint(color, 0.02)} ${pct}%)`
      : `background:${tint(color, 0.04)}`;
    const heat = e.stats?.[0]?.text ?? '';
    return `<div style="display:flex;align-items:center;gap:.6em;margin:0;padding:.5em .65em;border-radius:.6em;line-height:1.4;${bar}">
${rankMark(e.rank ?? 0, color)}
<span style="flex:1 1 auto;min-width:0;font-weight:${(e.rank ?? 9) <= 3 ? 600 : 500}">${a(e.link, esc(e.title))}${badge(e)}</span>
<span style="flex:0 0 auto;font-size:.74em;font-variant-numeric:tabular-nums;font-weight:600;${S.muted}">${esc(heat)}</span>
</div>`;
  });
  return `<div style="${S.grid(15, '.4em .9em')}">${rows.join('\n')}</div>`;
}

function renderProduct(entries: Entry[], color: string): string {
  const cards = entries.map((e) => {
    const icon = e.image
      ? img(e.image, `width:3.4em;aspect-ratio:1;object-fit:cover;border-radius:.85em;background:${NEUTRAL_BG};box-shadow:0 6px 16px -8px rgba(0,0,0,.45)`, e.title)
      : `<div style="margin:0;width:3.4em;aspect-ratio:1;border-radius:.85em;background:${tint(color, 0.2)}"></div>`;
    const votes = e.stats?.[0] ? pill(`${e.stats[0].icon} ${e.stats[0].text}`, `background:${color};color:#fff`) : '';
    return `<div style="margin:0;padding:.9em;border-radius:1em;border:1px solid ${tint(color, 0.22)};background:linear-gradient(155deg,${tint(color, 0.1)},${tint(color, 0)} 60%);box-shadow:0 14px 28px -22px ${tint(color, 0.9)}">
<div style="margin:0;display:flex;gap:.8em;align-items:flex-start">
<div style="flex:0 0 3.4em;margin:0">${icon}</div>
<div style="flex:1 1 auto;min-width:0;margin:0;line-height:1.45">
<div style="margin:0;display:flex;align-items:baseline;justify-content:space-between;gap:.4em">
<span style="font-family:${NUM};font-style:italic;font-size:.85em;color:${color}">No.${e.rank ?? ''}</span>${votes}
</div>
<div style="margin:.1em 0 0;font-weight:700;font-size:1.02em">${a(e.link, esc(e.title))}</div>
${e.summary ? `<div style="margin:.15em 0 0;font-size:.88em">${esc(e.summary)}</div>` : ''}
</div>
</div>
${e.detail ? `<div style="margin:.6em 0 0;font-size:.8em;line-height:1.55;${S.muted};${S.clamp(3)}">${esc(e.detail)}</div>` : ''}
</div>`;
  });
  return `<div style="${S.grid(15, '.9em .9em')}">${cards.join('\n')}</div>`;
}

function renderList(entries: Entry[], issueDate: string, color: string): string {
  const rows = entries.map((e, i) => {
    const thumb = e.image
      ? `<div style="flex:0 0 5.8em;margin:0">${img(e.image, `width:5.8em;aspect-ratio:4/3;object-fit:cover;border-radius:.7em;background:${NEUTRAL_BG};box-shadow:0 8px 18px -12px rgba(0,0,0,.55)`)}</div>`
      : '';
    const border = i < entries.length - 1 ? `border-bottom:1px solid ${HAIRLINE};` : '';
    const rank = e.rank
      ? `<div style="flex:0 0 1.6em;margin:0;font-family:${NUM};font-style:italic;font-size:1.6em;line-height:1;${e.rank <= 3 ? `color:${color}` : 'opacity:.3'}">${e.rank}</div>`
      : '';
    const stats = (e.stats ?? []).map((s) => `${esc(s.icon)} ${esc(s.text)}`).join('&nbsp;&nbsp;');
    return `<div style="display:flex;gap:.8em;align-items:flex-start;margin:0;padding:.85em 0;${border}">
${rank}
<div style="flex:1 1 auto;min-width:0;margin:0;line-height:1.45">
<div style="margin:0;font-weight:700;font-size:1.02em">${a(e.link, esc(e.title))}${badge(e)}</div>
${e.summary ? `<div style="margin:.3em 0 0;font-size:.86em;line-height:1.55;${S.muted};${S.clamp(2)}">${esc(e.summary)}</div>` : ''}
${metaLine([stats, relTime(e.date, issueDate), e.author ? esc(e.author) : ''])}
</div>
${thumb}
</div>`;
  });
  return `<div style="margin:0">${rows.join('\n')}</div>`;
}

function renderPosts(entries: Entry[], issueDate: string, color: string): string {
  const cards = entries.map((e) => {
    const imgs = e.images ?? [];
    const gallery = imgs.length
      ? `<div style="display:grid;grid-template-columns:repeat(${imgs.length === 1 ? 1 : 3},1fr);gap:.3em;margin:.65em 0 0">${imgs
          .map((src) =>
            a(
              e.link,
              img(src, `width:100%;aspect-ratio:${imgs.length === 1 ? '16/9' : '1'};object-fit:cover;border-radius:.55em;background:${NEUTRAL_BG}`),
              'display:block;background:none;padding:0',
            ),
          )
          .join('')}</div>`
      : '';
    const stats = (e.stats ?? [])
      .map((s) => `<span style="white-space:nowrap">${esc(s.icon)} <b style="font-weight:600">${esc(s.text)}</b></span>`)
      .join('<span style="margin:0 .55em;opacity:.4">|</span>');
    return `<div style="margin:0;padding:.85em .95em .75em;border:1px solid ${HAIRLINE};border-top:3px solid ${color};border-radius:.9em;line-height:1.5;background:linear-gradient(180deg,${tint(color, 0.07)},${tint(color, 0)} 35%)">
<div style="margin:0;display:flex;align-items:center;gap:.5em;flex-wrap:wrap;font-size:.85em">
${e.rank ? rankMark(e.rank, color, 1.45) : ''}
<span style="font-weight:700">${esc(e.author ?? '')}</span>
<span style="${S.muted}">${esc(relTime(e.date, issueDate))}</span>
${e.video ? pill('▶ 视频', `background:${tint(color, 0.14)};color:${color}`) : ''}
</div>
<div style="margin:.4em 0 0;font-size:.93em;${S.clamp(5)}">${a(e.link, esc(e.summary ?? e.title))}</div>
${gallery}
<div style="margin:.6em 0 0;font-size:.76em;font-variant-numeric:tabular-nums;${S.muted}">${stats}</div>
</div>`;
  });
  return `<div style="${S.grid(15, '.9em .9em')}">${cards.join('\n')}</div>`;
}

/** 分组简报：分类是主题色胶囊，条目左侧一条细色线 */
function renderDigestLayout(entries: Entry[], color: string): string {
  const groups: { name: string; items: Entry[] }[] = [];
  for (const e of entries) {
    const name = e.tags?.[0] ?? '';
    const last = groups.at(-1);
    if (last && last.name === name) last.items.push(e);
    else groups.push({ name, items: [e] });
  }
  return groups
    .map(
      (g, gi) => `${g.name ? `<div style="margin:${gi ? '1.2em' : '.2em'} 0 .5em">${pill(g.name, `font-size:.74em;letter-spacing:.12em;background:${tint(color, 0.14)};color:${color};padding:.15em .8em`)}</div>` : ''}
${g.items
  .map(
    (e) => `<div style="margin:0 0 .55em;padding:.1em 0 .1em .85em;border-left:2px solid ${tint(color, 0.55)};line-height:1.45">
<div style="margin:0;font-weight:700;font-size:.98em">${a(e.link, esc(e.title))}</div>
${e.summary ? `<div style="margin:.2em 0 0;font-size:.85em;line-height:1.55;${S.muted};${S.clamp(2)}">${esc(e.summary)}</div>` : ''}
</div>`,
  )
  .join('\n')}`,
    )
    .join('\n');
}

// ---------- 栏目 ----------

function sectionHeader(s: Section, index: number): string {
  const { name, home, icon, color } = s.source;
  const links = (s.links ?? [])
    .map((l) =>
      a(
        l.href,
        esc(`${l.text} ↗`),
        `${S.link};display:inline-block;padding:.05em .6em;border-radius:99em;background:${tint(color, 0.12)};color:${color};font-size:.72em;line-height:1.6;white-space:nowrap`,
      ),
    )
    .join(' ');
  return `<div id="sec-${index}" style="margin:2.8em 0 1em">
<div style="margin:0;display:flex;align-items:flex-end;gap:.65em">
<div style="margin:0;font-family:${NUM};font-style:italic;font-size:2.6em;line-height:.82;color:${color}">${String(index).padStart(2, '0')}</div>
<div style="margin:0;flex:1 1 auto;min-width:0">
<div style="margin:0 0 .25em;display:flex;justify-content:space-between;align-items:baseline;gap:.5em;font-size:.68em;letter-spacing:.3em">
<span style="${S.muted}">第 ${index} 版${s.entries.length ? ` · ${s.entries.length} 条` : ''}</span>
${a('#toc', '↑ 目录', `${S.link};letter-spacing:.1em;opacity:.5;white-space:nowrap`)}
</div>
<div style="margin:0;display:flex;align-items:center;gap:.45em;flex-wrap:wrap">
${img(icon, `width:1.25em;aspect-ratio:1;border-radius:.35em;object-fit:cover`)}
<span style="font-family:${SERIF};font-size:1.38em;font-weight:900;line-height:1.2;letter-spacing:.02em">${a(home, esc(name))}</span>
${links}
</div>
</div>
</div>
<div style="margin:.65em 0 0;padding:3px 0 0;border-radius:3px;background:linear-gradient(90deg,${color},${tint(color, 0.25)} 45%,${tint(color, 0)})"></div>
</div>`;
}

function renderSection(s: Section, index: number, issueDate: string): string {
  const c = s.source.color;
  if (s.error) {
    return `${sectionHeader(s, index)}<div style="margin:0;padding:.7em .9em;border-radius:.6em;background:${NEUTRAL_BG};font-size:.85em;${S.muted}">本期抓取失败：${esc(s.error)}</div>`;
  }
  const body =
    s.source.layout === 'rank'
      ? renderRank(s.entries, c)
      : s.source.layout === 'product'
        ? renderProduct(s.entries, c)
        : s.source.layout === 'posts'
          ? renderPosts(s.entries, issueDate, c)
          : s.source.layout === 'digest'
            ? renderDigestLayout(s.entries, c)
            : renderList(s.entries, issueDate, c);
  return sectionHeader(s, index) + '\n' + body;
}

// ---------- 报头 ----------

/** 报头墨版的光晕色随天气变化 */
function heroGlow(icon: string | undefined): { glow: string; base: string } {
  switch (icon) {
    case '☀️':
      return { glow: 'rgba(255,176,59,.55)', base: 'linear-gradient(150deg,#1d1a2b 0%,#2b1d18 55%,#4a2412 100%)' };
    case '⛅':
      return { glow: 'rgba(255,196,120,.38)', base: 'linear-gradient(150deg,#1a1d2b 0%,#252536 55%,#3a2c28 100%)' };
    case '🌧️':
    case '⛈️':
      return { glow: 'rgba(90,150,255,.45)', base: 'linear-gradient(150deg,#0f1726 0%,#17233a 55%,#1d2f4d 100%)' };
    case '🌨️':
      return { glow: 'rgba(190,225,255,.5)', base: 'linear-gradient(150deg,#141b26 0%,#1e2a3a 55%,#2d3e52 100%)' };
    default:
      return { glow: 'rgba(160,170,200,.35)', base: 'linear-gradient(150deg,#16181f 0%,#22252f 55%,#2f3340 100%)' };
  }
}

const CN_MONTH = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

function weatherChips(w: Weather): string {
  const chips = [
    w.aqi != null ? `空气 ${w.aqi} · ${aqiLevel(w.aqi)}` : '',
    w.wind ?? '',
    w.rainChance != null ? `降水 ${w.rainChance}%` : '',
    w.umbrella ?? '',
  ].filter(Boolean);
  return chips
    .map(
      (t) =>
        `<span style="display:inline-block;margin:0 .35em .35em 0;padding:.1em .6em;border-radius:99em;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.14);font-size:.74em;white-space:nowrap">${esc(t)}</span>`,
    )
    .join('');
}

function renderMasthead(date: string, number: number, weather: Weather | undefined): string {
  const [y, m, d] = date.split('-').map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const { glow, base } = heroGlow(weather?.icon);
  const temp = weather && weather.low != null && weather.high != null ? `${weather.low}°<span style="opacity:.5;margin:0 .12em">/</span>${weather.high}°` : '';

  const weatherBlock = weather
    ? `<div style="margin:0;flex:1 1 11em;min-width:0;text-align:right">
<div style="margin:0;font-size:2.2em;line-height:1">${weather.icon}</div>
${temp ? `<div style="margin:.15em 0 0;font-family:${NUM};font-size:1.7em;line-height:1.1;font-variant-numeric:lining-nums">${temp}</div>` : ''}
<div style="margin:.1em 0 0;font-family:${SERIF};font-weight:700;font-size:.95em;opacity:.9">${esc(weather.city)}${weather.text ? ` · ${esc(weather.text)}` : ''}</div>
</div>`
    : '';

  const weatherFooter = weather
    ? `<div style="margin:1em 0 0;padding:.85em 0 0;border-top:1px solid rgba(255,255,255,.16)">
<div style="margin:0">${weatherChips(weather)}</div>
${weather.clothing ? `<div style="margin:.15em 0 0;font-size:.8em;opacity:.78">👔 ${esc(weather.clothing)}</div>` : ''}
${weather.alarms.length ? `<div style="margin:.35em 0 0;font-size:.82em;font-weight:700;color:#ffb4a2">⚠️ ${esc(weather.alarms.join('、'))}</div>` : ''}
</div>`
    : '';

  return `<div style="margin:.3em 0 1.1em;padding:1.15em 1.25em 1.1em;border-radius:1.3em;color:#fff;line-height:1.4;background:radial-gradient(110% 85% at 100% 0%,${glow},rgba(0,0,0,0) 58%),radial-gradient(70% 60% at 0% 100%,rgba(229,72,77,.28),rgba(0,0,0,0) 60%),${base};box-shadow:0 22px 44px -28px rgba(0,0,0,.75)">
<div style="margin:0;display:flex;justify-content:space-between;align-items:baseline;gap:1em;font-size:.68em;letter-spacing:.32em;opacity:.72">
<span>${esc(config.title.toUpperCase())}</span>
<span style="font-family:${NUM};letter-spacing:.12em">№ ${String(number).padStart(3, '0')}</span>
</div>
<div style="margin:.55em 0 0;padding:1px 0 0;background:linear-gradient(90deg,rgba(255,255,255,.5),rgba(255,255,255,.06))"></div>
<div style="margin:.9em 0 0;display:flex;align-items:flex-end;justify-content:space-between;gap:1em;flex-wrap:wrap">
<div style="margin:0;display:flex;align-items:flex-end;gap:.55em">
<div style="margin:0;font-family:${NUM};font-size:5.2em;line-height:.8;font-weight:700;letter-spacing:-.02em">${d}</div>
<div style="margin:0 0 .15em;line-height:1.25">
<div style="margin:0;font-family:${SERIF};font-weight:900;font-size:1.35em;color:#ffcf8a">${weekday}</div>
<div style="margin:.15em 0 0;font-family:${SERIF};font-size:.92em;opacity:.75">${y} · ${CN_MONTH[m - 1]}月</div>
</div>
</div>
${weatherBlock}
</div>
${weatherFooter}
</div>`;
}

/** 目录：每个胶囊是跳到对应栏目（id="sec-N"）的页内链接；N 与栏目版号一致 */
function renderToc(sections: Section[]): string {
  const items = sections
    .map((s, i) => ({ s, n: i + 1 }))
    .filter(({ s }) => s.entries.length)
    .map(
      ({ s, n }) =>
        `<a href="#sec-${n}" style="display:inline-block;margin:0 .4em .45em 0;padding:.15em .7em .15em .55em;border-radius:99em;background:${tint(s.source.color, 0.1)};border:1px solid ${tint(s.source.color, 0.22)};font-size:.76em;white-space:nowrap;color:inherit;text-decoration:none"><span style="font-family:${NUM};font-style:italic;color:${s.source.color};margin-right:.35em">${String(n).padStart(2, '0')}</span>${esc(s.source.name)}<span style="margin-left:.35em;opacity:.5;color:inherit">${s.entries.length}</span></a>`,
    )
    .join('');
  return `<div id="toc" style="margin:0 0 .4em;line-height:1.5">${items}</div>`;
}

export function renderIssue(opts: { date: string; number: number; builtAt: Date; sections: Section[]; weather?: Weather }): string {
  const { date, number, builtAt, sections, weather } = opts;
  const visible = sections.filter((s) => s.entries.length || s.error);

  const footer = `<div style="margin:3em 0 0;text-align:center;line-height:1.7">
<div style="margin:0 0 .4em;font-family:${SERIF};font-size:1.3em;opacity:.35;letter-spacing:.6em">❦</div>
<div style="margin:0;font-family:${SERIF};font-size:.85em;letter-spacing:.3em;${S.muted}">本期完</div>
<div style="margin:.3em 0 0;font-size:.7em;letter-spacing:.08em;opacity:.45">${esc(config.title)} · 第 ${number} 期 · 生成于 ${fmtDay.format(builtAt)} ${fmtTime.format(builtAt)}</div>
</div>`;

  return [renderMasthead(date, number, weather), renderToc(visible), ...visible.map((s, i) => renderSection(s, i + 1, date)), footer]
    .join('\n')
    .replace(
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
