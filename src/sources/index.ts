import type { Source } from '../types.ts';
import { ithome } from './ithome.ts';
import { juya } from './juya.ts';
import { producthunt } from './producthunt.ts';
import { sspai } from './sspai.ts';
import { toutiao } from './toutiao.ts';
import { weibo } from './weibo.ts';
import { weiboHot } from './weiboHot.ts';

/** 数组顺序就是日报里各栏目的顺序 */
export const sources: Source[] = [weibo, toutiao, producthunt, juya, ithome, sspai, weiboHot];
