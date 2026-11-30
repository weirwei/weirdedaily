/**
 * 顶部天气：两个免费、不需要 key 的数据源互相补位。
 * - 中国天气网 d1.weather.com.cn/weather_index/<城市编码>.html（要带 weather.com.cn 的 Referer）：
 *   返回几段 JS 变量。cityDZ = 今日天气文字和风力，dataSK = 实况和 AQI，dataZS = 生活指数，alarmDZ = 预警。
 * - Open-Meteo：当天最高 / 最低气温和降水概率，温度优先用它（中国天气网傍晚后最高温会变成 999）。
 *   Open-Meteo 在国内服务器上偶尔超时，这时退回中国天气网的 temp / tempn。
 * 两个都失败时返回 undefined，日报照常出刊，只是不显示天气。
 */
import { config } from './config.ts';
import { fetchJson, fetchText } from './lib/http.ts';

export interface Weather {
  city: string;
  text?: string;
  icon: string;
  high?: number;
  low?: number;
  rainChance?: number;
  wind?: string;
  aqi?: number;
  clothing?: string;
  umbrella?: string;
  alarms: string[];
}

function jsVar<T>(src: string, name: string): T | undefined {
  const m = src.match(new RegExp(`var ${name}\\s*=\\s*(\\{[\\s\\S]*?\\});`));
  if (!m) return undefined;
  try {
    return JSON.parse(m[1]) as T;
  } catch {
    return undefined;
  }
}

async function fromWeatherComCn() {
  const src = await fetchText(`http://d1.weather.com.cn/weather_index/${config.weather.code}.html?_=${Date.now()}`, {
    headers: { Referer: 'http://www.weather.com.cn/' },
    timeoutMs: 10_000,
  });
  const dz = jsVar<{ weatherinfo: { weather?: string; wd?: string; ws?: string; temp?: string; tempn?: string } }>(src, 'cityDZ')?.weatherinfo;
  const sk = jsVar<{ aqi?: string; weather?: string }>(src, 'dataSK');
  const zs = jsVar<{ zs: Record<string, string> }>(src, 'dataZS')?.zs;
  const alarm = jsVar<{ w: Array<Record<string, string>> }>(src, 'alarmDZ');
  // cityDZ 的 temp 是当日最高温，傍晚后会变成 999；tempn 是最低温
  const num = (v: string | undefined) => (v && v !== '999' && Number.isFinite(Number(v)) ? Math.round(Number(v)) : undefined);
  return {
    high: num(dz?.temp),
    low: num(dz?.tempn),
    text: dz?.weather || sk?.weather,
    wind: dz?.wd ? `${dz.wd} ${dz.ws ?? ''}`.trim() : undefined,
    aqi: sk?.aqi ? Number(sk.aqi) : undefined,
    clothing: zs?.ct_hint ? `${zs.ct_hint}，${(zs.ct_des_s ?? '').replace(/。$/, '')}` : undefined,
    umbrella: zs?.ys_hint,
    // w5 = 预警类型，w7 = 颜色等级，例如「大风」「蓝色」
    alarms: (alarm?.w ?? []).map((w) => `${w.w5 ?? ''}${w.w7 ?? ''}预警`).filter((s) => s !== '预警'),
  };
}

async function fromOpenMeteo() {
  const { lat, lon } = config.weather;
  const res = await fetchJson<{
    daily: { weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_probability_max: number[] };
  }>(
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
      `&timezone=${encodeURIComponent(config.timezone)}&forecast_days=1`,
    { timeoutMs: 25_000 },
  );
  const d = res.daily;
  return {
    code: d.weather_code[0],
    high: Math.round(d.temperature_2m_max[0]),
    low: Math.round(d.temperature_2m_min[0]),
    rainChance: d.precipitation_probability_max[0],
  };
}

/** WMO 天气代码 → 中文，只在中国天气网失败时兜底用 */
function wmoText(code: number | undefined): string | undefined {
  if (code == null) return undefined;
  if (code === 0) return '晴';
  if (code <= 2) return '多云';
  if (code === 3) return '阴';
  if (code <= 48) return '雾';
  if (code <= 57) return '毛毛雨';
  if (code <= 67) return '雨';
  if (code <= 77) return '雪';
  if (code <= 82) return '阵雨';
  if (code <= 86) return '阵雪';
  return '雷阵雨';
}

/** 按天气文字的第一个天气挑图标（「阴转多云」取「阴」） */
function iconFor(text: string | undefined): string {
  const t = text?.split('转')[0] ?? '';
  if (/雷/.test(t)) return '⛈️';
  if (/雪/.test(t)) return '🌨️';
  if (/雨/.test(t)) return '🌧️';
  if (/雾|霾|沙|尘/.test(t)) return '🌫️';
  if (/阴/.test(t)) return '☁️';
  if (/多云/.test(t)) return '⛅';
  if (/晴/.test(t)) return '☀️';
  return '🌡️';
}

export function aqiLevel(aqi: number): string {
  if (aqi <= 50) return '优';
  if (aqi <= 100) return '良';
  if (aqi <= 150) return '轻度污染';
  if (aqi <= 200) return '中度污染';
  if (aqi <= 300) return '重度污染';
  return '严重污染';
}

export async function fetchWeather(): Promise<Weather | undefined> {
  const [cn, om] = await Promise.allSettled([fromWeatherComCn(), fromOpenMeteo()]);
  const a = cn.status === 'fulfilled' ? cn.value : undefined;
  const b = om.status === 'fulfilled' ? om.value : undefined;
  if (cn.status === 'rejected') console.error('[weather] 中国天气网失败：', cn.reason);
  if (om.status === 'rejected') console.error('[weather] Open-Meteo 失败：', om.reason);
  if (!a && !b) return undefined;
  const text = a?.text ?? wmoText(b?.code);
  return {
    city: config.weather.city,
    text,
    icon: iconFor(text),
    high: b?.high ?? a?.high,
    low: b?.low ?? a?.low,
    rainChance: b?.rainChance,
    wind: a?.wind,
    aqi: a?.aqi,
    clothing: a?.clothing,
    umbrella: a?.umbrella,
    alarms: a?.alarms ?? [],
  };
}
