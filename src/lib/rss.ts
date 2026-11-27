import { XMLParser } from 'fast-xml-parser';
import { fetchText } from './http.ts';

/** 解析后的原始 RSS 条目，交给各来源适配器再加工 */
export interface RawItem {
  title: string;
  link: string;
  guid?: string;
  date?: Date;
  description: string;
  content: string;
  categories: string[];
  author?: string;
  /** 原始节点，适配器需要非标准字段时用（例如爱范儿的 <image>） */
  raw: Record<string, unknown>;
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  textNodeName: '#text',
  processEntities: true,
  htmlEntities: true,
  trimValues: true,
  isArray: (name) => name === 'item' || name === 'entry' || name === 'category',
});

function text(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (Array.isArray(v)) return text(v[0]);
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return text(o['#text'] ?? o['@href'] ?? '');
  }
  return '';
}

function parseDate(s: string): Date | undefined {
  if (!s) return undefined;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export function parseFeed(xml: string): RawItem[] {
  const doc = parser.parse(xml) as Record<string, any>;
  // RSS 2.0
  const rssItems: any[] | undefined = doc.rss?.channel?.item;
  if (rssItems) {
    return rssItems.map((it) => ({
      title: text(it.title),
      link: text(it.link),
      guid: text(it.guid) || undefined,
      date: parseDate(text(it.pubDate) || text(it['dc:date'])),
      description: text(it.description),
      content: text(it['content:encoded']),
      categories: (it.category ?? []).map(text).filter(Boolean),
      author: text(it['dc:creator']) || text(it.author) || undefined,
      raw: it,
    }));
  }
  // Atom
  const entries: any[] | undefined = doc.feed?.entry;
  if (entries) {
    return entries.map((it) => {
      const links = Array.isArray(it.link) ? it.link : [it.link];
      const alt = links.find((l: any) => !l?.['@rel'] || l['@rel'] === 'alternate');
      return {
        title: text(it.title),
        link: alt?.['@href'] ?? '',
        guid: text(it.id) || undefined,
        date: parseDate(text(it.published) || text(it.updated)),
        description: text(it.summary),
        content: text(it.content),
        categories: (it.category ?? []).map((c: any) => c?.['@term'] ?? text(c)).filter(Boolean),
        author: text(it.author?.name) || undefined,
        raw: it,
      };
    });
  }
  throw new Error('无法识别的 feed 格式');
}

export async function fetchFeed(url: string): Promise<RawItem[]> {
  return parseFeed(await fetchText(url));
}
