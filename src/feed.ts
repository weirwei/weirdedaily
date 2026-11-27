import { config } from './config.ts';
import { escapeHtml } from './lib/html.ts';
import type { Issue } from './types.ts';

const cdata = (s: string) => `<![CDATA[${s.replace(/]]>/g, ']]]]><![CDATA[>')}]]>`;

export function renderFeed(issues: Issue[]): string {
  const site = config.siteUrl;
  const items = issues
    .map(
      (it) => `    <item>
      <title>${escapeHtml(it.title)}</title>
      <link>${site}/issues/${it.date}.html</link>
      <guid isPermaLink="false">${escapeHtml(config.title)}:${it.date}</guid>
      <pubDate>${new Date(it.builtAt).toUTCString()}</pubDate>
      <description>${cdata(it.summary)}</description>
      <content:encoded>${cdata(it.html)}</content:encoded>
    </item>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeHtml(config.title)}</title>
    <link>${site}/</link>
    <atom:link href="${site}/feed.xml" rel="self" type="application/rss+xml"/>
    <description>${escapeHtml(config.description)}</description>
    <language>zh-CN</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
    <ttl>60</ttl>
${items}
  </channel>
</rss>
`;
}
