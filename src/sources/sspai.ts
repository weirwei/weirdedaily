import { fetchJson } from '../lib/http.ts';
import { truncate } from '../lib/html.ts';
import type { Entry, Source } from '../types.ts';

/**
 * 少数派：用官网首页的文章列表接口，带点赞数、评论数、摘要和封面（RSS 里都没有）。
 * 在 windowHours 内发布的文章里按「点赞 + 评论」排序。
 * 封面路径要拼 rssfile.sspai.com（cdnfile 对外链返回 403），并转成 jpg 缩略图。
 */
interface Article {
  id: number;
  title: string;
  summary?: string;
  banner?: string;
  like_count: number;
  comment_count: number;
  released_time: number;
  author?: { nickname?: string };
}

/** Matrix 社区文章的摘要开头是一段固定的社区介绍，去掉 */
function cleanSummary(s: string | undefined): string | undefined {
  if (!s) return undefined;
  const text = s
    .replace(/^Matrix\s*首页推荐\s*Matrix\s*是少数派的写作社区.*?文章代表作者个人观点\s*(\.\.\.|…)?/, '')
    .replace(/\s*(\.\.\.|…)$/, '…')
    .trim();
  return text ? truncate(text, 110) : undefined;
}

export const sspai: Source = {
  id: 'sspai',
  name: '少数派',
  home: 'https://sspai.com',
  icon: 'https://cdn-static.sspai.com/favicon/sspai.ico',
  color: '#8e4ec6',
  layout: 'list',
  limit: 6,
  dedupe: true,
  recentOnly: true,
  async fetch() {
    const res = await fetchJson<{ error: number; data?: Article[] }>(
      'https://sspai.com/api/v1/article/index/page/get?limit=30&offset=0',
    );
    if (res.error !== 0 || !res.data) throw new Error('少数派接口返回异常');
    return res.data
      .map(
        (a): Entry => ({
          id: `https://sspai.com/post/${a.id}`,
          title: a.title,
          link: `https://sspai.com/post/${a.id}`,
          summary: cleanSummary(a.summary),
          image: a.banner ? `https://rssfile.sspai.com/${a.banner}?imageMogr2/thumbnail/400x/format/jpg` : undefined,
          date: new Date(a.released_time * 1000),
          author: a.author?.nickname,
          stats: [
            { icon: '👍', text: String(a.like_count) },
            { icon: '💬', text: String(a.comment_count) },
          ],
          rank: a.like_count + a.comment_count,
        }),
      )
      .sort((x, y) => (y.rank ?? 0) - (x.rank ?? 0))
      .map((e) => ({ ...e, rank: undefined }));
  },
};
