import { fetchJson, fetchText } from '../lib/http.ts';
import { truncate } from '../lib/html.ts';
import { config } from '../config.ts';
import type { Entry, Source } from '../types.ts';

/**
 * 新浪图床（*.sinaimg.cn）对「浏览器 UA + 没有 Referer」返回 403，阅读器里会裂图，
 * 所以图片走本地服务的 /img 转发（server.ts 里带上 weibo.com 的 Referer 去取）。
 */
const proxied = (url: string) => `${config.siteUrl}/img?u=${encodeURIComponent(url)}`;

/**
 * 昨日热榜：对应微博网页版「热门榜单 → 昨日」tab。
 * 接口是 weibo.com/ajax/feed/hottimeline，group_id / containerid 取自网页版前端代码里的 timeGroup 配置
 * （小时榜 1028039999、昨日 1028038899、前日 1028038799、周榜 1028038698）。
 * 需要 cookie，但游客 cookie 就够，不用登录；游客 cookie 来自 passport.weibo.com/visitor/genvisitor2（JSONP）。
 * 每页 20 条，共 100 条；翻页参数用上一页返回的 max_id。
 *
 * 不用作者头像：头像 URL 带 Expires 签名，过一段时间往期里的头像会变成裂图。
 */
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const GROUP_ID = '1028038899';
const CONTAINER_ID = encodeURIComponent('102803_ctg1_8899_-_ctg1_8899');
const PAGES = 2;

interface Status {
  mblogid: string;
  created_at: string;
  text_raw: string;
  user?: { idstr: string; screen_name: string };
  reposts_count: number;
  comments_count: number;
  attitudes_count: number;
  isAd?: boolean;
  pic_ids?: string[];
  pic_infos?: Record<string, { bmiddle?: { url: string }; thumbnail?: { url: string } }>;
  page_info?: { object_type?: string; page_pic?: string };
  source?: string;
  region_name?: string;
}

async function visitorCookie(): Promise<string> {
  const body = await fetchText('https://passport.weibo.com/visitor/genvisitor2', {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA },
    method: 'POST',
    body: 'cb=visitor_gray_callback&tid=&from=weibo',
  });
  const json = body.match(/\((\{[\s\S]*\})\)/)?.[1];
  const data = json ? (JSON.parse(json) as { data?: { sub?: string; subp?: string } }).data : undefined;
  if (!data?.sub) throw new Error('获取微博游客 cookie 失败');
  return `SUB=${data.sub}; SUBP=${data.subp ?? ''}`;
}

function count(n: number): string {
  return n >= 10_000 ? `${(n / 10_000).toFixed(n >= 100_000 ? 0 : 1)}万` : String(n);
}

function cleanText(s: string): string {
  return s
    .replace(/https?:\/\/t\.cn\/\S+/g, '')
    .replace(/[\u200b\u200c\u200d\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function images(st: Status): { images: string[]; video: boolean } {
  const pics = (st.pic_ids ?? [])
    .map((id) => st.pic_infos?.[id]?.bmiddle?.url ?? st.pic_infos?.[id]?.thumbnail?.url)
    .filter((u): u is string => !!u);
  if (pics.length) return { images: pics, video: false };
  const cover = st.page_info?.page_pic;
  if (cover && st.page_info?.object_type === 'video') return { images: [cover], video: true };
  return { images: [], video: false };
}

export const weiboHot: Source = {
  id: 'weibo-hot',
  name: '昨日热榜',
  home: 'https://weibo.com/hot/list/1028038899',
  icon: 'https://weibo.com/favicon.ico',
  color: '#e93d82',
  layout: 'posts',
  limit: 6,
  dedupe: true,
  // 时间范围由微博的「昨日」榜决定，不再按 windowHours 过滤
  recentOnly: false,
  async fetch() {
    const cookie = await visitorCookie();
    const all: Status[] = [];
    let maxId: string | number = 0;
    for (let page = 0; page < PAGES; page++) {
      const url: string =
        `https://weibo.com/ajax/feed/hottimeline?since_id=0&refresh=0&group_id=${GROUP_ID}&containerid=${CONTAINER_ID}` +
        `&extparam=discover%7Cnew_feed&max_id=${maxId}&count=20`;
      const res: { ok: number; statuses?: Status[]; max_id?: number | string } = await fetchJson(url, {
        headers: { Cookie: cookie, Referer: 'https://weibo.com/', 'User-Agent': UA },
      });
      if (res.ok !== 1 || !res.statuses?.length) break;
      all.push(...res.statuses);
      if (!res.max_id || res.max_id === maxId) break;
      maxId = res.max_id;
    }
    if (!all.length) throw new Error('昨日热榜接口没有返回内容');

    // 保持微博官方榜单顺序，rank 用去重前的名次
    const unique = [...new Map(all.map((s) => [s.mblogid, s])).values()];
    return unique
      .map((s, i) => ({ s, rank: i + 1 }))
      .filter(({ s }) => !s.isAd && s.user)
      .map(({ s, rank }): Entry => {
        const text = cleanText(s.text_raw);
        const { images: imgs, video } = images(s);
        return {
          id: `weibo:${s.mblogid}`,
          title: truncate(text, 40),
          summary: truncate(text, 160),
          link: `https://weibo.com/${s.user!.idstr}/${s.mblogid}`,
          author: s.user!.screen_name,
          date: new Date(s.created_at),
          rank,
          images: imgs.slice(0, 3).map(proxied),
          video,
          stats: [
            { icon: '转', text: count(s.reposts_count) },
            { icon: '评', text: count(s.comments_count) },
            { icon: '赞', text: count(s.attitudes_count) },
          ],
        };
      });
  },
};
