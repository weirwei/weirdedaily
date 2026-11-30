/**
 * 把各来源的条目渲染成一期日报的 HTML。视觉方向：报纸头版 + 宝石色栏目。
 *
 * NetNewsWire 的约束（Shared/Article Rendering/main.js 的 stripStyles + stylesheet.css）：
 * - 文章里的 <style> 会被删掉；每个元素行内样式里的 color、background*、font*（含 font-size、
 *   font-weight、font-family、line-height）、max-width、max-height、position、aspect-ratio 会被删掉。
 *   保留的有：margin/padding、border*、border-image、border-radius、box-shadow、opacity、zoom、
 *   display/flex/grid、width、overflow、object-fit、letter-spacing、-webkit-text-fill-color 等。
 * - 所以这里用替代手段：
 *   · 底色 → box-shadow: inset 0 0 0 99em <色>（多层 inset 阴影叠出光晕）
 *   · 文字颜色 → -webkit-text-fill-color（可继承；正文色用 CanvasText，随深浅模式变化）
 *   · 字号 → zoom
 *   · 粗体 / 斜体 → <b> / <i> 标签
 *   · 渐变线 → border-image
 *   · 图片裁切（aspect-ratio 被删、img 高度被强制 auto）→ 固定行高的 grid 容器 + overflow:hidden
 * - `img, div { margin: 0 auto }`：div 一律显式写 margin（renderIssue 末尾统一补）。
 * - 链接默认是强调色：标题链接用 CanvasText 填色，去掉下划线。
 * - 正文宽度 macOS 约 36em，iPhone 约 350px；网格用 em 做最小列宽，macOS 两列、iPhone 一列。
 */
import { config } from './config.ts';
import { escapeHtml as esc } from './lib/html.ts';
import type { Entry, Section } from './types.ts';
import { aqiLevel, type Weather } from './weather.ts';

const HAIRLINE = 'rgba(127,127,127,.22)';
const NEUTRAL = 'rgba(127,127,127,.12)';

/** #rrggbb → rgba(r,g,b,a) */
function tint(hex: string, alpha: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

const fill = (c: string) => `box-shadow:inset 0 0 0 99em ${c}`;
const ink = (c: string) => `-webkit-text-fill-color:${c}`;
const zoom = (z: number) => `zoom:${z}`;

const S = {
  link: `text-decoration:none;padding:0;${ink('CanvasText')}`,
  plainLink: 'text-decoration:none;padding:0;-webkit-text-fill-color:inherit',
  muted: 'opacity:.62',
  clamp: (lines: number) => `display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:${lines};overflow:hidden`,
  grid: (minEm: number, gap = '1em 1.25em') =>
    `display:grid;grid-template-columns:repeat(auto-fill,minmax(min(${minEm}em,100%),1fr));gap:${gap};margin:0`,
};

function a(href: string, inner: string, style = S.link): string {
  return `<a href="${esc(href)}" style="${style}">${inner}</a>`;
}

function img(src: string, style: string, alt = ''): string {
  return `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" referrerpolicy="no-referrer" style="display:block;margin:0;${style}">`;
}

/** 固定高度裁切的图片：grid 的固定行高 + overflow:hidden，图片至少填满并居中裁切 */
function crop(src: string, width: string, height: string, radius: string, extra = ''): string {
  return `<div style="margin:0;display:grid;grid-template-rows:${height};width:${width};overflow:hidden;border-radius:${radius};${fill(NEUTRAL)};${extra}">${img(src, 'width:100%;min-height:100%;object-fit:cover;align-self:center')}</div>`;
}

function pill(text: string, bg: string, fg: string, extra = ''): string {
  return `<span style="display:inline-block;padding:0 .55em;border-radius:99em;${fill(bg)};${ink(fg)};${zoom(0.72)};white-space:nowrap;vertical-align:.15em;${extra}"><b>${esc(text)}</b></span>`;
}

function badge(e: Entry): string {
  return e.badge ? pill(e.badge.text, e.badge.color, '#fff', 'margin-left:.5em') : '';
}

/** 排名：前三名实心圆，其余是淡色斜体数字 */
function rankMark(rank: number, color: string): string {
  if (rank <= 3) {
    return `<span style="display:inline-block;flex:0 0 auto;width:1.7em;text-align:center;border-radius:50%;${fill(color)};${ink('#fff')};${zoom(0.85)};box-shadow:inset 0 0 0 99em ${color},0 4px 10px -4px ${tint(color, 0.8)}"><b>${rank}</b></span>`;
  }
  return `<span style="display:inline-block;flex:0 0 auto;width:1.7em;text-align:center;${zoom(0.85)};opacity:.45"><i><b>${rank}</b></i></span>`;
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

function small(html: string, extra = ''): string {
  return `<div style="margin:.15em 0 0;${zoom(0.82)};${S.muted};${extra}">${html}</div>`;
}

function metaLine(parts: string[]): string {
  const items = parts.filter(Boolean);
  if (!items.length) return '';
  return `<div style="margin:.2em 0 0;${zoom(0.76)};opacity:.55">${items.join('<span style="margin:0 .45em;opacity:.6">·</span>')}</div>`;
}

// ---------- 各版式 ----------

/** 排行：浅色底卡片，底部一条按热度比例的主题色进度线 */
function renderRank(entries: Entry[], color: string): string {
  const max = Math.max(...entries.map((e) => e.score ?? 0), 1);
  const rows = entries.map((e) => {
    const pct = e.score ? Math.max(6, Math.round((e.score / max) * 100)) : 0;
    const top3 = (e.rank ?? 9) <= 3;
    const title = top3 ? `<b>${esc(e.title)}</b>` : esc(e.title);
    const heat = e.stats?.[0]?.text ?? '';
    return `<div style="margin:0;padding:.45em .6em .35em;border-radius:.65em;${fill(tint(color, top3 ? 0.09 : 0.045))}">
<div style="margin:0;display:flex;align-items:center;gap:.55em">
${rankMark(e.rank ?? 0, color)}
<div style="margin:0;flex:1 1 auto;min-width:0">${a(e.link, title)}${badge(e)}</div>
<div style="margin:0;flex:0 0 auto;${zoom(0.74)};opacity:.55"><b>${esc(heat)}</b></div>
</div>
${pct ? `<div style="margin:.35em 0 0;width:${pct}%;border-top:2px solid ${tint(color, top3 ? 0.75 : 0.35)};border-radius:2px"></div>` : ''}
</div>`;
  });
  return `<div style="${S.grid(15, '.45em .8em')}">${rows.join('\n')}</div>`;
}

function renderProduct(entries: Entry[], color: string): string {
  const cards = entries.map((e) => {
    const icon = e.image
      ? crop(e.image, '3.4em', '3.4em', '.85em', 'box-shadow:0 6px 16px -8px rgba(0,0,0,.45),inset 0 0 0 99em rgba(127,127,127,.12)')
      : `<div style="margin:0;width:3.4em;padding:1.7em 0;border-radius:.85em;${fill(tint(color, 0.2))}"></div>`;
    const votes = e.stats?.[0] ? pill(`${e.stats[0].icon} ${e.stats[0].text}`, color, '#fff') : '';
    return `<div style="margin:0;padding:.85em .9em;border-radius:1em;border:1px solid ${tint(color, 0.25)};box-shadow:inset -40px 40px 80px -50px ${tint(color, 0.35)},0 14px 28px -24px ${tint(color, 0.9)}">
<div style="margin:0;display:flex;gap:.8em;align-items:flex-start">
<div style="flex:0 0 3.4em;margin:0">${icon}</div>
<div style="flex:1 1 auto;min-width:0;margin:0">
<div style="margin:0;display:flex;align-items:center;justify-content:space-between;gap:.4em">
<span style="${zoom(0.8)};${ink(color)}"><i><b>No.${e.rank ?? ''}</b></i></span>${votes}
</div>
<div style="margin:.05em 0 0">${a(e.link, `<b>${esc(e.title)}</b>`)}</div>
${e.summary ? small(esc(e.summary), 'opacity:.85') : ''}
</div>
</div>
${e.detail ? `<div style="margin:.55em 0 0;${zoom(0.78)};opacity:.55;${S.clamp(3)}">${esc(e.detail)}</div>` : ''}
</div>`;
  });
  return `<div style="${S.grid(15, '.9em .9em')}">${cards.join('\n')}</div>`;
}

function renderList(entries: Entry[], issueDate: string, color: string): string {
  const rows = entries.map((e, i) => {
    const thumb = e.image
      ? `<div style="flex:0 0 5.8em;margin:0">${crop(e.image, '5.8em', '4.35em', '.7em', 'box-shadow:0 8px 18px -12px rgba(0,0,0,.55),inset 0 0 0 99em rgba(127,127,127,.12)')}</div>`
      : '';
    const border = i < entries.length - 1 ? `border-bottom:1px solid ${HAIRLINE};` : '';
    const rank = e.rank
      ? `<div style="flex:0 0 1.2em;margin:0;${zoom(1.5)};${e.rank <= 3 ? ink(color) : 'opacity:.28'}"><i><b>${e.rank}</b></i></div>`
      : '';
    const stats = (e.stats ?? []).map((s) => `${esc(s.icon)} ${esc(s.text)}`).join('&nbsp;&nbsp;');
    return `<div style="display:flex;gap:.75em;align-items:flex-start;margin:0;padding:.8em 0;${border}">
${rank}
<div style="flex:1 1 auto;min-width:0;margin:0">
<div style="margin:0">${a(e.link, `<b>${esc(e.title)}</b>`)}${badge(e)}</div>
${e.summary ? `<div style="margin:.25em 0 0;${zoom(0.84)};opacity:.62;${S.clamp(2)}">${esc(e.summary)}</div>` : ''}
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
    const one = imgs.length === 1;
    const gallery = imgs.length
      ? `<div style="display:grid;grid-template-columns:repeat(${one ? 1 : 3},1fr);gap:.3em;margin:.6em 0 0">${imgs
          .map((src) => a(e.link, crop(src, '100%', one ? '9em' : '5em', '.55em'), 'display:block;padding:0'))
          .join('')}</div>`
      : '';
    const stats = (e.stats ?? [])
      .map((s) => `<span style="white-space:nowrap">${esc(s.icon)} <b>${esc(s.text)}</b></span>`)
      .join('<span style="margin:0 .55em;opacity:.4">|</span>');
    return `<div style="margin:0;padding:.8em .9em .7em;border:1px solid ${HAIRLINE};border-top:3px solid ${color};border-radius:.9em;box-shadow:inset 0 50px 60px -50px ${tint(color, 0.22)}">
<div style="margin:0;display:flex;align-items:center;gap:.45em;flex-wrap:wrap">
${e.rank ? rankMark(e.rank, color) : ''}
<span style="${zoom(0.86)}"><b>${esc(e.author ?? '')}</b></span>
<span style="${zoom(0.8)};opacity:.55">${esc(relTime(e.date, issueDate))}</span>
${e.video ? pill('▶ 视频', tint(color, 0.16), color) : ''}
</div>
<div style="margin:.35em 0 0;${zoom(0.92)};${S.clamp(5)}">${a(e.link, esc(e.summary ?? e.title))}</div>
${gallery}
<div style="margin:.55em 0 0;${zoom(0.74)};opacity:.6">${stats}</div>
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
      (g, gi) => `${g.name ? `<div style="margin:${gi ? '1.1em' : '.1em'} 0 .45em">${pill(g.name, tint(color, 0.15), color, 'letter-spacing:.12em;padding:0 .9em')}</div>` : ''}
${g.items
  .map(
    (e) => `<div style="margin:0 0 .6em;padding:0 0 0 .85em;border-left:2px solid ${tint(color, 0.6)}">
<div style="margin:0">${a(e.link, `<b>${esc(e.title)}</b>`)}</div>
${e.summary ? `<div style="margin:.15em 0 0;${zoom(0.84)};opacity:.62;${S.clamp(2)}">${esc(e.summary)}</div>` : ''}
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
        `<b>${esc(`${l.text} ↗`)}</b>`,
        `text-decoration:none;display:inline-block;padding:0 .7em;border-radius:99em;${fill(tint(color, 0.13))};${ink(color)};${zoom(0.72)};white-space:nowrap`,
      ),
    )
    .join(' ');
  return `<div id="sec-${index}" style="margin:2.6em 0 .9em">
<div style="margin:0;display:flex;align-items:flex-end;gap:.6em">
<div style="margin:0;${zoom(2.4)};${ink(color)};letter-spacing:-.02em"><i><b>${String(index).padStart(2, '0')}</b></i></div>
<div style="margin:0;flex:1 1 auto;min-width:0">
<div style="margin:0;display:flex;justify-content:space-between;align-items:baseline;gap:.5em;${zoom(0.68)};letter-spacing:.3em">
<span style="opacity:.55">第 ${index} 版${s.entries.length ? ` · ${s.entries.length} 条` : ''}</span>
${a('#toc', '↑ 目录', `${S.plainLink};letter-spacing:.1em;opacity:.5;white-space:nowrap`)}
</div>
<div style="margin:0;display:flex;align-items:center;gap:.45em;flex-wrap:wrap">
${img(icon, 'width:1.3em;border-radius:.35em')}
<span style="${zoom(1.3)};letter-spacing:.02em">${a(home, `<b>${esc(name)}</b>`)}</span>
${links}
</div>
</div>
</div>
<div style="margin:.6em 0 0;border-top:3px solid ${color};border-image:linear-gradient(90deg,${color},${tint(color, 0.25)} 45%,${tint(color, 0)}) 1"></div>
</div>`;
}

function renderSection(s: Section, index: number, issueDate: string): string {
  const c = s.source.color;
  if (s.error) {
    return `${sectionHeader(s, index)}<div style="margin:0;padding:.7em .9em;border-radius:.6em;${fill(NEUTRAL)};${zoom(0.85)};${S.muted}">本期抓取失败：${esc(s.error)}</div>`;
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

/** 报头墨版：底色 + 右上角天气光晕 + 左下角暖红光，全部用 inset 阴影叠出来 */
function heroShadow(icon: string | undefined): string {
  const [glow, base] = ((): [string, string] => {
    switch (icon) {
      case '☀️':
        return ['rgba(255,166,48,.75)', '#211a24'];
      case '⛅':
        return ['rgba(255,190,110,.55)', '#1d1e2b'];
      case '🌧️':
      case '⛈️':
        return ['rgba(80,145,255,.65)', '#111a2b'];
      case '🌨️':
        return ['rgba(190,225,255,.6)', '#16202d'];
      default:
        return ['rgba(160,170,210,.5)', '#1a1c24'];
    }
  })();
  return [
    `inset -90px 90px 140px -60px ${glow}`,
    'inset 80px -70px 120px -70px rgba(229,72,77,.45)',
    `inset 0 0 0 99em ${base}`,
    '0 22px 44px -28px rgba(0,0,0,.75)',
  ].join(',');
}

const CN_MONTH = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

function weatherChips(w: Weather): string {
  return [
    w.aqi != null ? `空气 ${w.aqi} · ${aqiLevel(w.aqi)}` : '',
    w.wind ?? '',
    w.rainChance != null ? `降水 ${w.rainChance}%` : '',
    w.umbrella ?? '',
  ]
    .filter(Boolean)
    .map(
      (t) =>
        `<span style="display:inline-block;margin:0 .4em .4em 0;padding:0 .7em;border-radius:99em;border:1px solid rgba(255,255,255,.18);${fill('rgba(255,255,255,.1)')};${zoom(0.76)};white-space:nowrap">${esc(t)}</span>`,
    )
    .join('');
}

function renderMasthead(date: string, number: number, weather: Weather | undefined): string {
  const [y, m, d] = date.split('-').map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const temp =
    weather && weather.low != null && weather.high != null ? `${weather.low}°<span style="opacity:.45;margin:0 .1em">/</span>${weather.high}°` : '';

  const weatherBlock = weather
    ? `<div style="margin:0;text-align:right">
<div style="margin:0;${zoom(2.2)}">${weather.icon}</div>
${temp ? `<div style="margin:0;${zoom(1.5)}"><b>${temp}</b></div>` : ''}
<div style="margin:0;${zoom(0.85)};opacity:.85">${esc(weather.city)}${weather.text ? ` · ${esc(weather.text)}` : ''}</div>
</div>`
    : '';

  const weatherFooter = weather
    ? `<div style="margin:.9em 0 0;padding:.8em 0 0;border-top:1px solid rgba(255,255,255,.16)">
<div style="margin:0">${weatherChips(weather)}</div>
${weather.clothing ? `<div style="margin:.1em 0 0;${zoom(0.8)};opacity:.78">👔 ${esc(weather.clothing)}</div>` : ''}
${weather.alarms.length ? `<div style="margin:.3em 0 0;${zoom(0.85)};${ink('#ffb4a2')}"><b>⚠️ ${esc(weather.alarms.join('、'))}</b></div>` : ''}
</div>`
    : '';

  return `<div style="margin:.3em 0 1em;padding:1.1em 1.2em 1em;border-radius:1.3em;${ink('#fff')};box-shadow:${heroShadow(weather?.icon)}">
<div style="margin:0;display:flex;justify-content:space-between;align-items:baseline;gap:1em;${zoom(0.68)};letter-spacing:.32em;opacity:.72">
<span>${esc(config.title.toUpperCase())}</span>
<span style="letter-spacing:.12em">№ ${String(number).padStart(3, '0')}</span>
</div>
<div style="margin:.5em 0 0;border-top:1px solid rgba(255,255,255,.4);border-image:linear-gradient(90deg,rgba(255,255,255,.55),rgba(255,255,255,.04)) 1"></div>
<div style="margin:.6em 0 0;display:flex;align-items:center;justify-content:space-between;gap:1em;flex-wrap:wrap">
<div style="margin:0;display:flex;align-items:center;gap:.5em">
<div style="margin:0 0 0 -.05em;${zoom(4.2)};letter-spacing:-.04em"><b>${d}</b></div>
<div style="margin:0">
<div style="margin:0;${zoom(1.3)};${ink('#ffcf8a')}"><b>${weekday}</b></div>
<div style="margin:0;${zoom(0.88)};opacity:.72">${y} · ${CN_MONTH[m - 1]}月</div>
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
        `<a href="#sec-${n}" style="display:inline-block;margin:0 .45em .5em 0;padding:0 .8em 0 .65em;border-radius:99em;border:1px solid ${tint(s.source.color, 0.3)};${fill(tint(s.source.color, 0.09))};${zoom(0.8)};white-space:nowrap;text-decoration:none;${ink('CanvasText')}"><span style="${ink(s.source.color)};margin-right:.4em"><i><b>${String(n).padStart(2, '0')}</b></i></span>${esc(s.source.name)}<span style="margin-left:.4em;opacity:.45">${s.entries.length}</span></a>`,
    )
    .join('');
  return `<div id="toc" style="margin:0 0 .4em">${items}</div>`;
}

export function renderIssue(opts: { date: string; number: number; builtAt: Date; sections: Section[]; weather?: Weather }): string {
  const { date, number, builtAt, sections, weather } = opts;
  const visible = sections.filter((s) => s.entries.length || s.error);

  const footer = `<div style="margin:3em 0 0;text-align:center">
<div style="margin:0;${zoom(1.4)};opacity:.3;letter-spacing:.6em">❦</div>
<div style="margin:.2em 0 0;${zoom(0.85)};letter-spacing:.35em;opacity:.55">本期完</div>
<div style="margin:.2em 0 0;${zoom(0.7)};letter-spacing:.08em;opacity:.42">${esc(config.title)} · 第 ${number} 期 · 生成于 ${fmtDay.format(builtAt)} ${fmtTime.format(builtAt)}</div>
</div>`;

  return [renderMasthead(date, number, weather), renderToc(visible), ...visible.map((s, i) => renderSection(s, i + 1, date)), footer]
    .join('\n')
    .replace(
      // NetNewsWire 给所有 div 加了 margin: 0 auto，在 flex 里会把元素挤到中间，统一补 margin:0
      /<div( id="[^"]*")? style="([^"]*)">/g,
      (m, id: string | undefined, style: string) =>
        /(^|;)\s*margin\s*:/.test(style) ? m : `<div${id ?? ''} style="margin:0;${style}">`,
    );
}

/** 给阅读器列表用的纯文本摘要：每栏取第一条 */
export function renderDigest(sections: Section[]): string {
  return sections
    .filter((s) => s.entries.length)
    .map((s) => `${s.source.name}：${s.entries[0].title}`)
    .join('；');
}
