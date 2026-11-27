import { networkInterfaces } from 'node:os';

function lanIp(): string {
  for (const list of Object.values(networkInterfaces())) {
    for (const net of list ?? []) {
      if (net.family === 'IPv4' && !net.internal) return net.address;
    }
  }
  return '127.0.0.1';
}

const port = Number(process.env.PORT ?? 8787);

export const config = {
  title: process.env.DAILY_TITLE ?? 'Weirde Daily',
  description: '每天一期，聚合科技资讯、产品与热搜',
  timezone: 'Asia/Shanghai',
  /** 每天出刊时间（timezone 下的 HH:mm），server 会在这些时间点重新生成当期 */
  publishTimes: (process.env.PUBLISH_TIMES ?? '07:30').split(','),
  /** feed 里保留最近几期 */
  maxIssues: 14,
  /** 只收录多少小时内发布的条目 */
  windowHours: 30,
  port,
  /** 顶部天气的城市：code 是中国天气网城市编码，lat/lon 给 Open-Meteo 用 */
  weather: { city: '杭州', code: '101210101', lat: 30.27, lon: 120.15 },
  /** 写进 feed 的站点地址；iPhone 订阅需要用局域网 IP 访问 */
  siteUrl: (process.env.SITE_URL ?? `http://${lanIp()}:${port}`).replace(/\/$/, ''),
};
