const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

export async function fetchText(
  url: string,
  opts: { headers?: Record<string, string>; timeoutMs?: number; retries?: number; method?: string; body?: string } = {},
): Promise<string> {
  const { headers = {}, timeoutMs = 20_000, retries = 2, method = 'GET', body } = opts;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        method,
        body,
        headers: { 'User-Agent': UA, Accept: '*/*', ...headers },
        signal: AbortSignal.timeout(timeoutMs),
        redirect: 'follow',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
      return await res.text();
    } catch (err) {
      lastErr = err;
      if (attempt < retries) await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }
  }
  throw lastErr;
}

export async function fetchJson<T>(url: string, opts?: Parameters<typeof fetchText>[1]): Promise<T> {
  return JSON.parse(await fetchText(url, opts)) as T;
}

/** 并发受限的 map，避免对同一站点一次性打太多请求 */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

/** 从 HTML 页面里取 og:image */
export async function fetchOgImage(url: string): Promise<string | undefined> {
  try {
    const html = await fetchText(url, { timeoutMs: 10_000, retries: 1 });
    const m =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ??
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
    return m?.[1];
  } catch {
    return undefined;
  }
}
