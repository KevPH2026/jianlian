/**
 * 贴进来的是品牌官网网址时：打开这些公开页面，只读取页面上真实写出的邮箱和手机号，以及页面上真实出现的产品图与关键词。
 * 找不到就留空并写明（上层标成待补全），绝不按域名拼邮箱，也不猜号码，不编产品信息。
 * 不打开 LinkedIn、Instagram。只访问公网地址，挡掉内网和本机地址。
 */

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { shortBrandName } from "./brand-name";
import {
  emptyPresence,
  extractPresenceFromHtml,
  mergePresence,
  type SitePresence,
} from "./social-presence";

export type SiteLookup = {
  /** 用户贴的原始网址（规范化后） */
  inputUrl: string;
  host: string;
  name: string;
  description: string;
  email: string | null;
  /** 邮箱出现在哪个页面 */
  emailSource: string | null;
  phone: string | null;
  phoneSource: string | null;
  productImageUrl: string | null;
  productImageSource: string | null;
  productKeywords: string[];
  productNote: string;
  wechatId: string | null;
  wechatNote: string;
  whatsappStatus: "unknown" | "confirmed";
  whatsappUrl: string | null;
  whatsappNote: string;
  socials: SitePresence["socials"];
  /** 实际打开成功的页面 */
  openedPages: string[];
  status: "ok" | "failed" | "skipped";
  note: string;
};

const MAX_URLS = 10;
const MAX_PAGES_PER_SITE = 4;
const MAX_BYTES = 6_000_000;
const TIMEOUT_MS = 16000;
const RETRY_TIMEOUT_MS = 22000;
const UA =
  "Mozilla/5.0 (compatible; JianlianBot/1.0; +reading public contact pages pasted by the user)";

const BLOCKED_SOCIAL = [
  "linkedin.com",
  "instagram.com",
  "instagr.am",
  "lnkd.in",
];

function hostMatches(host: string, domain: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  return h === domain || h.endsWith("." + domain);
}

export function isBlockedSocialHost(host: string): boolean {
  return BLOCKED_SOCIAL.some((d) => hostMatches(host, d));
}

const URL_TOKEN_RE =
  /^(?:https?:\/\/)?(?:www\.)?(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}(?::\d{2,5})?(?:[\/?#][^\s]*)?$/i;

/** 把输入拆成网址。只有整段输入都是网址（一个或多个）时才算官网输入。 */
export function extractWebsiteUrls(raw: string): string[] | null {
  const text = raw.trim();
  if (!text) return null;
  if (text.includes("@")) return null;
  const tokens = text
    .split(/[\s,，;；、]+/)
    .map((t) => t.trim().replace(/^[<（(]+|[>)）。]+$/g, ""))
    .filter(Boolean);
  if (!tokens.length || tokens.length > MAX_URLS) return null;
  const urls: string[] = [];
  for (const t of tokens) {
    if (!URL_TOKEN_RE.test(t)) return null;
    // 裸域名至少要有点；纯数字不算
    const withScheme = /^https?:\/\//i.test(t) ? t : "https://" + t;
    let u: URL;
    try {
      u = new URL(withScheme);
    } catch {
      return null;
    }
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (isIP(u.hostname)) return null;
    const norm = u.toString();
    if (!urls.includes(norm)) urls.push(norm);
  }
  return urls.length ? urls : null;
}

function isPrivateIp(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const p = ip.split(".").map(Number);
    if (p[0] === 10 || p[0] === 127 || p[0] === 0) return true;
    if (p[0] === 169 && p[1] === 254) return true;
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
    if (p[0] === 192 && p[1] === 168) return true;
    if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true;
    if (p[0] >= 224) return true;
    return false;
  }
  if (v === 6) {
    const s = ip.toLowerCase();
    if (s === "::1" || s === "::") return true;
    if (s.startsWith("fc") || s.startsWith("fd") || s.startsWith("fe80")) return true;
    const m = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (m) return isPrivateIp(m[1]);
    return false;
  }
  return true;
}

export async function isPublicHttpUrl(raw: string): Promise<boolean> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return false;
  const host = u.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return false;
  }
  if (isIP(host)) return !isPrivateIp(host);
  try {
    const addrs = await lookup(host, { all: true });
    if (!addrs.length) return false;
    return addrs.every((a) => !isPrivateIp(a.address));
  } catch {
    return false;
  }
}

type Fetched = { finalUrl: string; html: string } | null;

async function fetchPublicPage(startUrl: string): Promise<Fetched> {
  const tryOnce = async (timeoutMs: number): Promise<Fetched> => {

      let current = startUrl;
      for (let hop = 0; hop < 5; hop++) {
        if (!(await isPublicHttpUrl(current))) return null;
        if (isBlockedSocialHost(new URL(current).hostname)) return null;
        let res: Response;
        try {
          res = await fetch(current, {
            redirect: "manual",
            signal: AbortSignal.timeout(timeoutMs),
            headers: {
              "user-agent": UA,
              accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
              "accept-language": "en-US,en;q=0.8,zh-CN;q=0.6",
            },
          });
        } catch {
          return null;
        }
        if (res.status >= 300 && res.status < 400) {
          const loc = res.headers.get("location");
          if (!loc) return null;
          try {
            current = new URL(loc, current).toString();
          } catch {
            return null;
          }
          continue;
        }
        if (!res.ok) return null;
        const type = (res.headers.get("content-type") || "").toLowerCase();
        if (type && !/text\/html|application\/xhtml|text\/plain/.test(type)) return null;
        const buf = await res.arrayBuffer().catch(() => null);
        if (!buf) return null;
        const slice = buf.byteLength > MAX_BYTES ? buf.slice(0, MAX_BYTES) : buf;
        return { finalUrl: current, html: new TextDecoder("utf-8").decode(slice) };
      }
      return null;

  };
  const firstTry = await tryOnce(TIMEOUT_MS);
  if (firstTry) return firstTry;
  return tryOnce(RETRY_TIMEOUT_MS);
}

function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeChar(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safeChar(parseInt(d, 10)))
    .replace(/&commat;/gi, "@")
    .replace(/&period;/gi, ".")
    .replace(/&amp;/gi, "&")
    .replace(/&nbsp;/gi, " ");
}

function safeChar(n: number): string {
  try {
    return String.fromCodePoint(n);
  } catch {
    return "";
  }
}

/** Cloudflare 邮箱保护：页面上写了，只是编码过。 */
function decodeCfEmail(hex: string): string {
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length < 4) return "";
  const key = parseInt(hex.slice(0, 2), 16);
  let out = "";
  for (let i = 2; i < hex.length; i += 2) {
    out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
  }
  return out;
}

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;
const BAD_EMAIL_EXT = /\.(?:png|jpe?g|gif|webp|svg|css|js|ico|bmp|avif|woff2?|ttf)$/i;
const BAD_EMAIL_DOMAIN = /(?:^|\.)(?:sentry\.io|sentry-next\.wixpress\.com|wixpress\.com|example\.invalid)$/i;
const PLACEHOLDER_LOCAL = /^(?:email|your|youremail|your-email|name|user|username|someone|example|test)$/i;

function cleanEmail(raw: string): string | null {
  let e = raw.trim().replace(/^mailto:/i, "").split("?")[0];
  try {
    e = decodeURIComponent(e);
  } catch {
    /* keep */
  }
  e = e.replace(/^[<("'\s]+|[>)"'\s.,;:]+$/g, "").toLowerCase();
  if (!/^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(e)) return null;
  if (BAD_EMAIL_EXT.test(e)) return null;
  const [local, domain] = e.split("@");
  if (BAD_EMAIL_DOMAIN.test(domain)) return null;
  if (/^[0-9a-f]{16,}$/.test(local)) return null; // 追踪用的哈希
  if (domain === "example.com" || domain === "domain.com" || domain === "email.com" || domain === "yourdomain.com") {
    if (PLACEHOLDER_LOCAL.test(local)) return null;
  }
  if (/^(?:sentry|no-?reply)$/.test(local) && /sentry/.test(domain)) return null;
  return e;
}

function emailScore(email: string, siteHost: string): number {
  const domain = email.split("@")[1] || "";
  const host = siteHost.replace(/^www\./, "");
  let score = 0;
  if (domain === host || host.endsWith("." + domain) || domain.endsWith("." + host)) score += 4;
  if (/^(?:partner|partnerships?|wholesale|collab|business|bd|press|hello|contact|info|sales|support|hi|team)/.test(email)) score += 2;
  if (/^(?:privacy|legal|dpo|abuse|jobs|careers|hr)/.test(email)) score -= 2;
  return score;
}

export function extractEmailsFromHtml(html: string): string[] {
  const found: string[] = [];
  const add = (raw: string) => {
    const e = cleanEmail(decodeEntities(raw));
    if (e && !found.includes(e)) found.push(e);
  };
  for (const m of html.matchAll(/mailto:([^"'?>\s]+)/gi)) add(m[1]);
  for (const m of html.matchAll(/data-cfemail="([0-9a-f]+)"/gi)) add(decodeCfEmail(m[1]));
  for (const m of html.matchAll(/\/cdn-cgi\/l\/email-protection#([0-9a-f]+)/gi)) add(decodeCfEmail(m[1]));
  const visible = decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  );
  for (const m of visible.matchAll(EMAIL_RE)) add(m[0]);
  // 结构化数据里的 email 字段
  for (const m of html.matchAll(/"email"\s*:\s*"([^"]+)"/gi)) add(m[1]);
  return found;
}

function normalizePhone(raw: string): string | null {
  const t = raw.trim();
  const plus = t.startsWith("+");
  const digits = t.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  if (/^(\d)\1+$/.test(digits)) return null;
  return plus ? "+" + digits : digits;
}

export function extractPhonesFromHtml(html: string): string[] {
  const found: string[] = [];
  const add = (raw: string) => {
    const p = normalizePhone(decodeEntities(raw));
    if (p && !found.some((f) => f.replace(/\D/g, "") === p.replace(/\D/g, ""))) found.push(p);
  };
  for (const m of html.matchAll(/href\s*=\s*["']tel:([^"']+)["']/gi)) add(m[1]);
  for (const m of html.matchAll(/"telephone"\s*:\s*"([^"]+)"/gi)) add(m[1]);
  const visible = decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  );
  // 只认带标签的写法，或中国大陆手机号，避免把订单号、日期当成电话
  const labeled =
    /(?:tel|telephone|phone|mobile|cell|call us|whats\s*app|电话|手机|联系电话| Tel)\s*[:：]?\s*(\+?\d[\d\s().-]{5,20}\d)/gi;
  for (const m of visible.matchAll(labeled)) add(m[1]);
  for (const m of visible.matchAll(/(?<!\d)(?:\+?86[\s-]?)?1[3-9]\d{9}(?!\d)/g)) add(m[0]);
  for (const m of visible.matchAll(/(?<![\d-])\+\d{1,3}[\s.-]?\(?\d{1,4}\)?[\s.-]?\d{2,4}[\s.-]?\d{2,4}(?:[\s.-]?\d{1,4})?(?!\d)/g)) {
    add(m[0]);
  }
  return found;
}

function extractTitle(html: string, host: string): string {
  const site = html.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i);
  const titled = site?.[1]?.trim()
    ? decodeEntities(site[1].trim())
    : (() => {
        const t = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        return t?.[1] ? decodeEntities(t[1]).replace(/\s+/g, " ").trim() : "";
      })();
  return shortBrandName(titled, host);
}

function extractDescription(html: string): string {
  const m =
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) ||
    html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']*)["']/i);
  return m?.[1] ? decodeEntities(m[1]).replace(/\s+/g, " ").trim().slice(0, 220) : "";
}

const CONTACT_LINK_RE =
  /contact|about|impressum|kontakt|support|help|wholesale|partner|faq|联系|关于|聯絡|關於|微信|weixin|whatsapp/i;

export function isUnusablePage(html: string): boolean {
  const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  return /404 Not Found|域名出售|域名转让|正在出售或转让/i.test(text);
}

export function candidateSiteUrls(inputUrl: string): string[] {
  let u: URL;
  try {
    u = new URL(inputUrl);
  } catch {
    return [];
  }
  const host = u.hostname.toLowerCase();
  const apex = host.replace(/^www\./, "").replace(/^m\./, "");
  const hosts = [...new Set([host, host.startsWith("www.") ? apex : `www.${apex}`, apex, `m.${apex}`])];
  const urls: string[] = [];
  const add = (raw: string) => {
    if (raw && !urls.includes(raw)) urls.push(raw);
  };
  add(u.toString());
  for (const h of hosts) {
    add(`https://${h}/`);
    add(`http://${h}/`);
  }
  return urls;
}

function findContactLinks(html: string, baseUrl: string): string[] {
  const base = new URL(baseUrl);
  const baseHost = base.hostname.replace(/^www\./, "");
  const out: string[] = [];
  for (const m of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = decodeEntities(m[1]).trim();
    const text = m[2].replace(/<[^>]+>/g, " ");
    if (/^(?:mailto:|tel:|javascript:)/i.test(href)) continue;
    if (!CONTACT_LINK_RE.test(href) && !CONTACT_LINK_RE.test(text)) continue;
    let u: URL;
    try {
      u = new URL(href, baseUrl);
    } catch {
      continue;
    }
    if (u.protocol !== "http:" && u.protocol !== "https:") continue;
    const h = u.hostname.replace(/^www\./, "");
    if (h !== baseHost && !h.endsWith("." + baseHost)) continue;
    if (isBlockedSocialHost(u.hostname)) continue;
    u.hash = "";
    const s = u.toString();
    if (s !== baseUrl && !out.includes(s)) out.push(s);
  }
  // 联系页优先
  out.sort((a, b) => Number(/contact|kontakt|联系|聯絡/i.test(b)) - Number(/contact|kontakt|联系|聯絡/i.test(a)));
  return out.slice(0, MAX_PAGES_PER_SITE - 1);
}

function metaTagContent(html: string, key: string): string {
  const re1 = new RegExp(
    `<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']*)["'][^>]*>`,
    "i",
  );
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${key}["'][^>]*>`,
    "i",
  );
  const m = html.match(re1) || html.match(re2);
  return m?.[1] ? decodeEntities(m[1]).trim() : "";
}

function absolutizeUrl(raw: string, pageUrl: string): string | null {
  const s = decodeEntities(raw).trim();
  if (!s || s.startsWith("data:") || s.startsWith("blob:") || s.startsWith("javascript:")) return null;
  try {
    const u = new URL(s, pageUrl);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.hash = "";
    return u.toString();
  } catch {
    return null;
  }
}

const LOGO_HINT =
  /logo|icon|avatar|sprite|favicon|badge|payment|visa|mastercard|paypal|facebook|twitter|instagram|youtube|pinterest|tiktok|apple-touch|placeholder|spinner|loading|1x1|pixel|tracking|banner-ad/i;

function scoreProductImage(src: string, alt: string, className: string, pageUrl: string): number {
  let score = 0;
  const blob = `${src} ${alt} ${className}`.toLowerCase();
  if (LOGO_HINT.test(blob)) score -= 8;
  if (/\.(svg)(?:$|\?)/i.test(src)) score -= 4;
  if (/product|products|cdn\.shopify|cloudinary|imgix|\/cdn\/|goods|item|sku|merch|footwear|apparel|shoe|sneaker|bag|watch/i.test(blob)) {
    score += 5;
  }
  if (/og:|twitter:|hero|featured|gallery|primary/i.test(blob)) score += 2;
  if (/\.(jpe?g|webp|avif|png)(?:$|\?)/i.test(src)) score += 1;
  try {
    const host = new URL(pageUrl).hostname.replace(/^www\./, "");
    const imgHost = new URL(src, pageUrl).hostname.replace(/^www\./, "");
    if (imgHost === host || imgHost.endsWith("." + host) || /shopify|cloudinary|imgix|akamai|fastly|cloudfront/.test(imgHost)) {
      score += 1;
    }
  } catch {
    /* ignore */
  }
  return score;
}

/** 从页面真实 HTML 取产品图：优先 og:image / twitter:image，再看商品图。 */
export function extractProductImageFromHtml(
  html: string,
  pageUrl: string,
): { url: string; source: string } | null {
  const candidates: { url: string; score: number }[] = [];
  const push = (raw: string, score: number) => {
    const abs = absolutizeUrl(raw, pageUrl);
    if (!abs) return;
    if (LOGO_HINT.test(abs)) return;
    candidates.push({ url: abs, score });
  };

  const og = metaTagContent(html, "og:image") || metaTagContent(html, "og:image:url");
  if (og) push(og, 12);
  const tw = metaTagContent(html, "twitter:image") || metaTagContent(html, "twitter:image:src");
  if (tw) push(tw, 10);

  for (const m of html.matchAll(/<img\b([^>]*)>/gi)) {
    const attrs = m[1];
    const src =
      attrs.match(/\bsrc=["']([^"']+)["']/i)?.[1] ||
      attrs.match(/\bdata-src=["']([^"']+)["']/i)?.[1] ||
      attrs.match(/\bdata-original=["']([^"']+)["']/i)?.[1] ||
      "";
    if (!src) continue;
    const alt = attrs.match(/\balt=["']([^"']*)["']/i)?.[1] || "";
    const className = attrs.match(/\bclass=["']([^"']*)["']/i)?.[1] || "";
    const abs = absolutizeUrl(src, pageUrl);
    if (!abs) continue;
    const score = scoreProductImage(abs, alt, className, pageUrl);
    if (score >= 4) candidates.push({ url: abs, score });
  }

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  if (!best || best.score < 4) return null;
  return { url: best.url, source: pageUrl };
}

const STOP_EN = new Set(
  "the a an and or of for to in on with from by our your their this that these those is are was were be been being it its we you they as at into over under about more most free new best shop buy sale home page official website store online shipping returns welcome discover explore learn read more click here domain example examples brand brands company companies contact about amp world worlds made like natural materials material planet created comfiest actually wear follow flock".split(
    " ",
  ),
);
const STOP_ZH = new Set(
  "我们 你们 他们 一个 一些 可以 以及 还有 进行 通过 官网 首页 关于 联系 公司 品牌 官方 网站 在线 商城 旗舰店 欢迎 了解 更多 点击 这里 查看 立即".split(
    " ",
  ),
);
const WEAK_SINGLE = new Set("comfortable sustainable world made".split(" "));
const HEADING_SKIP =
  /^(customer favorites|popular picks|new arrivals|best sellers|added to cart|men'?s|women'?s|mens|womens|follow the flock|refund policy|privacy policy|shipping policy|terms of service|table of contents|questions or concerns)$/i;
const PRODUCT_HINT =
  /shoe|shoes|sock|socks|flat|flats|apparel|clothing|runner|cruiser|slip|sneaker|boot|sandal|bag|wear|collection|merino|wool|eucalyptus|男|女|鞋|袜|服|衣|包/i;

function cleanPhrase(raw: string): string {
  let w = decodeEntities(raw).replace(/\s+/g, " ").trim();
  w = w.replace(/^[,，、|;；:：.\-–—'"“”‘’]+|[,，、|;；:：.\-–—'"“”‘’]+$/g, "");
  w = w.replace(/^(the|a|an|our|your)\s+/i, "");
  w = w.replace(/^world[’']s\s+/i, "");
  w = w.replace(/^most\s+/i, "");
  w = w.replace(/\s+made\s+(with|from|of)\b.*$/i, "");
  return w.replace(/\s+/g, " ").trim();
}

function pushKeyword(out: string[], raw: string) {
  const w = cleanPhrase(raw);
  if (!w) return;
  if (w.length < 2 || w.length > 42) return;
  if (/^https?:/i.test(w)) return;
  if (/^\d+$/.test(w)) return;
  if (/[{}=<>]|item\.|productName/i.test(w)) return;
  const lower = w.toLowerCase().replace(/[’']/g, "");
  if (STOP_EN.has(lower) || STOP_ZH.has(w)) return;
  const words = lower.split(/\s+/);
  if (words.length === 1 && (STOP_EN.has(words[0]) || WEAK_SINGLE.has(words[0]))) return;
  if (words.every((x) => STOP_EN.has(x.replace(/[’']/g, "")))) return;
  if (!out.some((x) => x.toLowerCase() === w.toLowerCase())) out.push(w);
}

function splitListPhrases(text: string): string[] {
  const cleaned = decodeEntities(text).replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  const parts = cleaned.split(/\s*(?:,|，|、|;|；|\||\/)\s*|\s+\band\b\s+/i);
  const out: string[] = [];
  for (const part of parts) {
    const phrase = cleanPhrase(part);
    if (phrase) out.push(phrase);
    const like = part.match(/\blike\s+(.+)$/i);
    if (like) {
      for (const bit of like[1].split(/\s+\band\b\s+|,/i)) {
        const m = cleanPhrase(bit);
        if (m) out.push(m);
      }
    }
  }
  return out;
}

function collectProductNames(html: string): string[] {
  const names: string[] = [];
  const decoded = html;
  const patterns = [
    /data-product-name=["']([^"']+)["']/gi,
    /"productName"\s*:\s*"([^"]+)"/gi,
    /"product_name"\s*:\s*"([^"]+)"/gi,
  ];
  for (const re of patterns) {
    for (const m of decoded.matchAll(re)) {
      const name = cleanPhrase(m[1]);
      if (!name || name.includes(".") || /^item\b/i.test(name)) continue;
      if (!names.some((x) => x.toLowerCase() === name.toLowerCase())) names.push(name);
    }
  }
  return names;
}

function scorePhrase(k: string): number {
  const low = k.toLowerCase();
  let score = 0;
  const words = low.split(/\s+/);
  if (words.length >= 2) score += 4;
  if (words.length >= 3) score += 1;
  if (PRODUCT_HINT.test(k)) score += 3;
  if (/runner|cruiser|slip on|sock/i.test(k)) score += 4;
  if (/men'?s|women'?s/i.test(k) && PRODUCT_HINT.test(k)) score += 2;
  if (words.length === 1) score -= 1;
  if (/^(comfortable|sustainable|apparel|clothing|flats|shoes)$/i.test(k)) score -= 3;
  return score;
}

function stripBrandPrefix(text: string, brandName: string): string {
  const t = decodeEntities(text).replace(/\s+/g, " ").trim();
  const b = brandName.trim();
  if (!b) return t;
  const re = new RegExp("^" + b.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*[:：|\\-–—]\\s*", "i");
  return t.replace(re, "");
}

/** 关键词只来自页面标题、描述、商品名、可见文案，不编造。优先能说明具体产品的短语。 */
export function extractProductKeywordsFromHtml(html: string, brandName: string): string[] {
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").replace(/\s+/g, " ");
  const desc = extractDescription(html);
  const ogTitle = metaTagContent(html, "og:title");
  const ogDesc = metaTagContent(html, "og:description");
  const siteName = metaTagContent(html, "og:site_name");

  const phrases: string[] = [];
  for (const n of collectProductNames(html)) pushKeyword(phrases, n);

  for (const m of html.matchAll(/<(?:h1|h2|h3)[^>]*>([\s\S]*?)<\/(?:h1|h2|h3)>/gi)) {
    const text = decodeEntities(m[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    if (!text || text.length > 42) continue;
    if (HEADING_SKIP.test(text)) continue;
    if (!PRODUCT_HINT.test(text) && !/[\u4e00-\u9fff]/.test(text)) continue;
    if (/policy|terms|privacy|cookie|shipping/i.test(text)) continue;
    pushKeyword(phrases, text);
  }

  for (const chunkRaw of [desc, ogDesc, ogTitle, title]) {
    if (!chunkRaw) continue;
    const chunk = stripBrandPrefix(chunkRaw, brandName || siteName);
    for (const phrase of splitListPhrases(chunk)) {
      if (/^(men'?s|women'?s)$/i.test(phrase)) continue;
      pushKeyword(phrases, phrase);
    }
    for (const part of chunk.split(/[,，、|;；|\n]+/)) {
      const zh = part.match(/[\u4e00-\u9fff]{2,12}/g);
      if (zh) for (const z of zh) pushKeyword(phrases, z);
    }
  }

  const nameLower = brandName.toLowerCase();
  const nameParts = new Set(
    [nameLower, siteName.toLowerCase(), ...brandName.toLowerCase().split(/\s+/), ...siteName.toLowerCase().split(/\s+/)].filter(Boolean),
  );
  const filtered = phrases.filter((k) => !nameParts.has(k.toLowerCase()));
  const ranked = [...filtered].sort((a, b) => scorePhrase(b) - scorePhrase(a));
  const dedup: string[] = [];
  for (const k of ranked) {
    if (!dedup.some((x) => x.toLowerCase() === k.toLowerCase())) dedup.push(k);
  }
  return dedup.slice(0, 8);
}

export function extractProductInfoFromHtml(
  html: string,
  pageUrl: string,
  brandName: string,
): {
  productImageUrl: string | null;
  productImageSource: string | null;
  productKeywords: string[];
  productNote: string;
} {
  const img = extractProductImageFromHtml(html, pageUrl);
  const keywords = extractProductKeywordsFromHtml(html, brandName);
  let productNote = "";
  if (!img && keywords.length === 0) {
    productNote = "还不知道做什么产品：打开的页面上没有读到可用的产品图或关键词。";
  } else if (!img) {
    productNote = "页面上读到了关键词，但没有可用的产品图。";
  } else if (keywords.length === 0) {
    productNote = "读到了产品图，但页面上没有抽出明确的产品关键词。";
  }
  return {
    productImageUrl: img?.url ?? null,
    productImageSource: img?.source ?? null,
    productKeywords: keywords,
    productNote,
  };
}


export async function lookupBrandSite(inputUrl: string): Promise<SiteLookup> {
  const u = new URL(inputUrl);
  const host = u.hostname;
  const base: SiteLookup = {
    inputUrl,
    host,
    name: host.replace(/^www\./, ""),
    description: "",
    email: null,
    emailSource: null,
    phone: null,
    phoneSource: null,
    productImageUrl: null,
    productImageSource: null,
    productKeywords: [],
    productNote: "还不知道做什么产品：这个网址没有打开，无法读取产品信息。",
    ...emptyPresence(),
    openedPages: [],
    status: "failed",
    note: "",
  };

  if (isBlockedSocialHost(host)) {
    return {
      ...base,
      status: "skipped",
      productNote: "还不知道做什么产品：LinkedIn / Instagram 链接按规则不打开。",
      note: "这是 LinkedIn 或 Instagram 的链接，按规则不去打开这类页面。联系方式待补全。",
    };
  }

  let first: Fetched = null;
  for (const url of candidateSiteUrls(inputUrl)) {
    const page = await fetchPublicPage(url);
    if (page && !isUnusablePage(page.html)) {
      first = page;
      break;
    }
  }
  if (!first) {
    return {
      ...base,
      note: "这个网址这次没能打开（超时或无法读取），没有读到页面内容。联系方式待补全。",
      productNote: "还不知道做什么产品：页面没打开，没有读到产品图或关键词。",
    };
  }

  const pages: { url: string; html: string }[] = [{ url: first.finalUrl, html: first.html }];
  const links = findContactLinks(first.html, first.finalUrl);
  for (const link of links) {
    if (pages.length >= MAX_PAGES_PER_SITE) break;
    const p = await fetchPublicPage(link);
    if (p && !pages.some((x) => x.url === p.finalUrl)) pages.push({ url: p.finalUrl, html: p.html });
  }

  let bestEmail: { email: string; source: string; score: number } | null = null;
  let phone: { phone: string; source: string } | null = null;
  let presence = emptyPresence();
  for (const p of pages) {
    for (const e of extractEmailsFromHtml(p.html)) {
      const score = emailScore(e, new URL(p.url).hostname);
      if (!bestEmail || score > bestEmail.score) bestEmail = { email: e, source: p.url, score };
    }
    if (!phone) {
      const phones = extractPhonesFromHtml(p.html);
      if (phones[0]) phone = { phone: phones[0], source: p.url };
    }
    presence = mergePresence(presence, extractPresenceFromHtml(p.html, p.url));
  }

  const name = extractTitle(first.html, host);
  let product = extractProductInfoFromHtml(first.html, first.finalUrl, name);
  if (!product.productImageUrl || product.productKeywords.length === 0) {
    for (const p of pages.slice(1)) {
      const alt = extractProductInfoFromHtml(p.html, p.url, name);
      if (!product.productImageUrl && alt.productImageUrl) {
        product = {
          ...product,
          productImageUrl: alt.productImageUrl,
          productImageSource: alt.productImageSource,
        };
      }
      if (!product.productKeywords.length && alt.productKeywords.length) {
        product = { ...product, productKeywords: alt.productKeywords };
      }
      if (product.productImageUrl && product.productKeywords.length) break;
    }
  }
  if (product.productImageUrl && product.productKeywords.length) product = { ...product, productNote: "" };
  else if (product.productImageUrl && !product.productKeywords.length) product = { ...product, productNote: "读到了产品图，但页面上没有抽出明确的产品关键词。" };
  else if (!product.productImageUrl && product.productKeywords.length) product = { ...product, productNote: "页面上读到了关键词，但没有可用的产品图。" };
  else product = { ...product, productNote: "还不知道做什么产品：打开的页面上没有读到可用的产品图或关键词。" };

  return {
    ...base,
    name,
    description: extractDescription(first.html),
    email: bestEmail?.email ?? null,
    emailSource: bestEmail?.source ?? null,
    phone: phone?.phone ?? null,
    phoneSource: phone?.source ?? null,
    productImageUrl: product.productImageUrl,
    productImageSource: product.productImageSource,
    productKeywords: product.productKeywords,
    productNote: product.productNote,
    ...presence,
    openedPages: pages.map((p) => p.url),
    status: "ok",
    note: "",
  };
}

export async function lookupBrandSites(urls: string[]): Promise<SiteLookup[]> {
  const out: SiteLookup[] = [];
  // 顺序打开，控制并发
  for (const url of urls.slice(0, MAX_URLS)) {
    out.push(await lookupBrandSite(url));
  }
  return out;
}
