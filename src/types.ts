/** 版式：决定一个来源在日报里长什么样 */
export type Layout =
  | 'rank' // 排行榜：序号 + 词条 + 标签 + 热度（微博热搜）
  | 'product' // 产品卡片：图标 + 名称 + 票数 + 一句话介绍（Product Hunt）
  | 'list' // 文章列表：标题 + 摘要 + 元信息 + 右侧缩略图
  | 'posts' // 社交帖子：作者 + 正文 + 多图 + 互动数（热门微博）
  | 'digest'; // 分组简报：按 tags[0] 分组，标题 + 摘要（AI 早报）

export interface HeaderLink {
  text: string;
  href: string;
}

export interface Stat {
  icon: string;
  text: string;
}

/** 各来源适配器统一输出的条目格式 */
export interface Entry {
  /** 去重用的唯一键，通常是规范化后的链接 */
  id: string;
  title: string;
  link: string;
  summary?: string;
  /** 比 summary 更长的补充说明，只有部分版式展示 */
  detail?: string;
  image?: string;
  /** 多图（微博帖子用），最多展示 3 张 */
  images?: string[];
  /** 图片是视频封面 */
  video?: boolean;
  date?: Date;
  author?: string;
  tags?: string[];
  stats?: Stat[];
  badge?: { text: string; color: string };
  rank?: number;
  /** 原始热度数值，排行版式用来画热度条 */
  score?: number;
}

export interface Source {
  id: string;
  name: string;
  home: string;
  icon: string;
  /** 栏目主题色，用于编号、色条、徽章和热度条 */
  color: string;
  layout: Layout;
  /** 每期最多展示几条 */
  limit: number;
  /** 是否跳过往期已收录过的条目；热搜这种快照类来源不需要 */
  dedupe: boolean;
  /** 是否只收录 windowHours 内发布的条目 */
  recentOnly: boolean;
  /** 也可以额外返回栏目标题旁的链接（例如当期原文、视频版） */
  fetch(): Promise<Entry[] | { entries: Entry[]; links?: HeaderLink[] }>;
}

export interface Section {
  source: Pick<Source, 'id' | 'name' | 'home' | 'icon' | 'color' | 'layout'>;
  entries: Entry[];
  links?: HeaderLink[];
  error?: string;
}

export interface Issue {
  /** 期号，从 1 开始 */
  number: number;
  /** YYYY-MM-DD（按配置时区） */
  date: string;
  /** 生成时间 ISO 字符串 */
  builtAt: string;
  title: string;
  summary: string;
  html: string;
  /** 本期收录的条目 id，用于后续去重 */
  entryIds: string[];
}
