/**
 * 按一句话去公开网页找品牌官网。
 * 有 PUBLIC_SEARCH_API_KEY 时走 Brave 或 SerpAPI；没有 key 时先走 DuckDuckGo 公开 HTML。
 * DuckDuckGo 打不开或没有可核对官网时，再走 360 公开结果页。
 * 只保留可以打开核对的官网候选，丢掉 LinkedIn / Instagram 和常见非官网站点。
 * 找不到或打不开时返回空，由上层诚实说明，不编造品牌。
 */

import { isNonDtcTitle, shortBrandName } from "./brand-name";
import { isBlockedSocialHost, isPublicHttpUrl } from "./site-contacts";

export type SearchHit = {
  title: string;
  url: string;
  snippet: string;
};

export type SearchOutcome = {
  ok: boolean;
  provider: "brave" | "serpapi" | "duckduckgo" | "so360" | "none";
  hits: SearchHit[];
  note: string;
};

const MAX_HITS = 8;
const TIMEOUT_MS = 10000;
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const MOBILE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const SKIP_HOSTS = [
  "linkedin.com",
  "instagram.com",
  "instagr.am",
  "lnkd.in",
  "facebook.com",
  "fb.com",
  "twitter.com",
  "x.com",
  "tiktok.com",
  "youtube.com",
  "youtu.be",
  "reddit.com",
  "quora.com",
  "wikipedia.org",
  "wikidata.org",
  "crunchbase.com",
  "amazon.com",
  "amazon.co.uk",
  "ebay.com",
  "etsy.com",
  "aliexpress.com",
  "walmart.com",
  "google.com",
  "bing.com",
  "yahoo.com",
  "duckduckgo.com",
  "brave.com",
  "apple.com",
  "microsoft.com",
  "github.com",
  "medium.com",
  "pinterest.com",
  "baidu.com",
  "zhihu.com",
  "sohu.com",
  "sina.com.cn",
  "163.com",
  "qq.com",
  "so.com",
  "360.com",
  "360.cn",
  "360kan.com",
  "sogou.com",
  "sm.cn",
  "quark.cn",
  "toutiao.com",
  "1688.com",
  "alibaba.com",
  "taobao.com",
  "tmall.com",
  "jd.com",
  "pinduoduo.com",
  "chinapp.com",
  "chongwunet.com",
  "zhongchong365.com",
  "china.cn",
  "cnpp.cn",
  "maigoo.com",
  "ppsj.com.cn",
  "cambridge.org",
  "merriam-webster.com",
  "iciba.com",
  "britannica.com",
  "thepaper.cn",
  "jiemian.com",
  "huaban.com",
  "xiaohongshu.com",
  "weibo.com",
  "bilibili.com",
  "douyin.com",
  "178good.com",
];

function hostMatches(host: string, domain: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  return h === domain || h.endsWith("." + domain);
}

export function publicSearchConfigured(): boolean {
  return Boolean(process.env.PUBLIC_SEARCH_API_KEY && process.env.PUBLIC_SEARCH_API_KEY.trim());
}

export function searchProvider(): "brave" | "serpapi" | "duckduckgo" {
  if (!publicSearchConfigured()) return "duckduckgo";
  const raw = (process.env.PUBLIC_SEARCH_PROVIDER || "brave").trim().toLowerCase();
  return raw === "serpapi" ? "serpapi" : "brave";
}

export function isSearchableBrandUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return false;
  const host = u.hostname.toLowerCase();
  if (isBlockedSocialHost(host)) return false;
  if (SKIP_HOSTS.some((d) => hostMatches(host, d))) return false;
  return true;
}

export function homepageUrl(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (!isSearchableBrandUrl(u.toString())) return null;
    u.hash = "";
    u.search = "";
    // 搜索结果常落到内页；核对联系方式从官网首页开始。公开官网优先走 https。
    return `https://${u.host}/`;
  } catch {
    return null;
  }
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ");
}

function unwrapDuckDuckGoUrl(href: string): string | null {
  const raw = decodeEntities(href).trim();
  if (!raw) return null;
  try {
    const abs = raw.startsWith("//") ? "https:" + raw : raw;
    const u = new URL(abs, "https://duckduckgo.com");
    const uddg = u.searchParams.get("uddg");
    if (uddg) return uddg;
    if (u.hostname.endsWith("duckduckgo.com")) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** 解析 DuckDuckGo HTML 结果页。导出给测试。 */
export function parseDuckDuckGoHtml(html: string): SearchHit[] {
  const hits: SearchHit[] = [];
  const seen = new Set<string>();
  const re =
    /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  for (const m of html.matchAll(re)) {
    const url = unwrapDuckDuckGoUrl(m[1]);
    if (!url || !isSearchableBrandUrl(url)) continue;
    const home = homepageUrl(url);
    if (!home || seen.has(home)) continue;
    seen.add(home);
    const title = decodeEntities(m[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    hits.push({ title: title || home, url: home, snippet: "" });
    if (hits.length >= MAX_HITS) break;
  }
  return hits;
}

function unwrapSo360Url(raw: string): string | null {
  const href = decodeEntities(raw).trim();
  if (!href) return null;
  try {
    const abs = href.startsWith("//") ? "https:" + href : href;
    const u = new URL(abs, "https://www.so.com");
    const jumped = u.searchParams.get("u");
    if (jumped && (u.hostname.endsWith("so.com") || u.pathname.includes("/jump") || u.pathname.includes("/link"))) {
      return jumped;
    }
    if (u.hostname.endsWith("so.com") || u.hostname.endsWith("360.com")) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** 解析 360 公开结果页。桌面页用 data-mdurl，移动页用 data-pcurl。导出给测试。 */
export function parseSo360Html(html: string): SearchHit[] {
  const rows: SearchHit[] = [];
  const titleRe = /<h3[^>]*class="[^"]*res-title[^"]*"[^>]*>([\s\S]*?)<\/h3>/gi;
  const titles = [...html.matchAll(titleRe)].map((m) =>
    decodeEntities(m[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim()
  );
  const urlRe = /(?:data-mdurl|data-pcurl)="([^"]+)"/gi;
  let i = 0;
  for (const m of html.matchAll(urlRe)) {
    const url = unwrapSo360Url(m[1]);
    if (!url) continue;
    rows.push({ title: titles[i] || url, url, snippet: "" });
    i += 1;
  }
  if (!rows.length) {
    for (const m of html.matchAll(/href="([^"]*(?:\/jump\?u=|\/link\?m=)[^"]+)"/gi)) {
      const url = unwrapSo360Url(m[1]);
      if (url) rows.push({ title: url, url, snippet: "" });
    }
  }
  return normalizeHits(rows);
}

export function parseBraveResults(data: unknown): SearchHit[] {
  const results = (data as { web?: { results?: { title?: string; url?: string; description?: string }[] } })
    ?.web?.results;
  if (!Array.isArray(results)) return [];
  return normalizeHits(
    results.map((r) => ({
      title: String(r.title || ""),
      url: String(r.url || ""),
      snippet: String(r.description || ""),
    }))
  );
}

export function parseSerpApiResults(data: unknown): SearchHit[] {
  const results = (data as { organic_results?: { title?: string; link?: string; snippet?: string }[] })
    ?.organic_results;
  if (!Array.isArray(results)) return [];
  return normalizeHits(
    results.map((r) => ({
      title: String(r.title || ""),
      url: String(r.link || ""),
      snippet: String(r.snippet || ""),
    }))
  );
}

function normalizeHits(rows: SearchHit[]): SearchHit[] {
  const hits: SearchHit[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const home = homepageUrl(row.url);
    if (!home || seen.has(home)) continue;
    const title = row.title.trim();
    if (isNonDtcTitle(title)) continue;
    seen.add(home);
    let host = "";
    try {
      host = new URL(home).host;
    } catch {
      host = "";
    }
    hits.push({
      title: shortBrandName(title || home, host),
      url: home,
      snippet: row.snippet.trim(),
    });
    if (hits.length >= MAX_HITS) break;
  }
  return hits;
}

async function fetchText(url: string, headers: Record<string, string> = {}): Promise<string | null> {
  if (!(await isPublicHttpUrl(url))) return null;
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        "user-agent": UA,
        accept: "text/html,application/json;q=0.9,*/*;q=0.5",
        "accept-language": "en-US,en;q=0.8,zh-CN;q=0.6",
        ...headers,
      },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

async function searchBrave(query: string, key: string): Promise<SearchOutcome> {
  const url =
    "https://api.search.brave.com/res/v1/web/search?q=" +
    encodeURIComponent(query) +
    "&count=10";
  const text = await fetchText(url, {
    accept: "application/json",
    "x-subscription-token": key,
  });
  if (!text) {
    return { ok: false, provider: "brave", hits: [], note: "公开搜索这次没有返回结果。" };
  }
  try {
    const hits = parseBraveResults(JSON.parse(text));
    return {
      ok: hits.length > 0,
      provider: "brave",
      hits,
      note: hits.length ? "" : "公开搜索没有找到可以打开核对的品牌官网。",
    };
  } catch {
    return { ok: false, provider: "brave", hits: [], note: "公开搜索返回的内容读不懂。" };
  }
}

async function searchSerpApi(query: string, key: string): Promise<SearchOutcome> {
  const url =
    "https://serpapi.com/search.json?engine=google&q=" +
    encodeURIComponent(query) +
    "&num=10&api_key=" +
    encodeURIComponent(key);
  const text = await fetchText(url, { accept: "application/json" });
  if (!text) {
    return { ok: false, provider: "serpapi", hits: [], note: "公开搜索这次没有返回结果。" };
  }
  try {
    const hits = parseSerpApiResults(JSON.parse(text));
    return {
      ok: hits.length > 0,
      provider: "serpapi",
      hits,
      note: hits.length ? "" : "公开搜索没有找到可以打开核对的品牌官网。",
    };
  } catch {
    return { ok: false, provider: "serpapi", hits: [], note: "公开搜索返回的内容读不懂。" };
  }
}

async function searchDuckDuckGo(query: string): Promise<SearchOutcome> {
  const url = "https://html.duckduckgo.com/html/?q=" + encodeURIComponent(query);
  const html = await fetchText(url);
  if (!html || (/anomaly/i.test(html) && !/result__a/i.test(html))) {
    return { ok: false, provider: "duckduckgo", hits: [], note: "公开网页这次没能打开。" };
  }
  const hits = parseDuckDuckGoHtml(html);
  return {
    ok: hits.length > 0,
    provider: "duckduckgo",
    hits,
    note: hits.length ? "" : "公开搜索没有找到可以打开核对的品牌官网。",
  };
}

async function searchSo360(query: string): Promise<SearchOutcome> {
  const encoded = encodeURIComponent(query);
  // 桌面结果页更容易触发访问异常；移动公开结果页目前更稳。
  const pages: { url: string; headers: Record<string, string> }[] = [
    {
      url: "https://m.so.com/s?q=" + encoded,
      headers: { "user-agent": MOBILE_UA, "accept-language": "zh-CN,zh;q=0.9,en;q=0.6" },
    },
    {
      url: "https://www.so.com/s?q=" + encoded,
      headers: { "accept-language": "zh-CN,zh;q=0.9,en;q=0.6", referer: "https://www.so.com/" },
    },
  ];
  let sawPage = false;
  for (const page of pages) {
    const html = await fetchText(page.url, page.headers);
    if (!html || /访问异常/.test(html)) continue;
    sawPage = true;
    const hits = parseSo360Html(html);
    if (hits.length) {
      return { ok: true, provider: "so360", hits, note: "" };
    }
  }
  if (!sawPage) {
    return { ok: false, provider: "so360", hits: [], note: "公开网页这次没能打开。" };
  }
  return {
    ok: false,
    provider: "so360",
    hits: [],
    note: "公开搜索没有找到可以打开核对的品牌官网。",
  };
}

/** 把用户那句话收成更偏向品牌官网的查询，不改用户原意。 */
export function buildSearchQuery(userQuery: string): string {
  const original = userQuery.trim().replace(/\s+/g, " ");
  if (!original) return original;
  let q = original
    .replace(/^(请|麻烦)?(帮我|我想|我要|给我)?(找一下|找找|寻找|搜索|搜一下|找)/, "")
    .trim();
  if (!q) q = original;
  if (/官网|官方网站|官方網|official site|official website/i.test(q)) return q;
  if (/[\u4e00-\u9fff]/.test(q)) {
    // 「独立站」是渠道偏好，放在句首时搜索引擎容易只搜「独立」；品类词留在前面。
    const withoutChannel = q.replace(/独立站/g, " ").replace(/\s+/g, " ").trim();
    if (withoutChannel) q = withoutChannel;
    return /品牌/.test(q) ? `${q} 官网` : `${q} 品牌官网`;
  }
  return `${q} official site`;
}

export async function searchPublicWeb(userQuery: string): Promise<SearchOutcome> {
  const query = buildSearchQuery(userQuery);
  if (!query) {
    return { ok: false, provider: "none", hits: [], note: "没有可搜索的话。" };
  }
  const provider = searchProvider();
  const key = (process.env.PUBLIC_SEARCH_API_KEY || "").trim();
  if (provider === "brave" && key) return searchBrave(query, key);
  if (provider === "serpapi" && key) return searchSerpApi(query, key);

  const duck = await searchDuckDuckGo(query);
  if (duck.hits.length) return duck;
  const so = await searchSo360(query);
  if (so.hits.length) return so;
  if (!duck.ok && !so.ok) {
    return { ok: false, provider: so.provider, hits: [], note: so.note || duck.note };
  }
  return {
    ok: false,
    provider: so.hits.length ? so.provider : duck.provider,
    hits: [],
    note: so.note || duck.note || "公开搜索没有找到可以打开核对的品牌官网。",
  };
}
