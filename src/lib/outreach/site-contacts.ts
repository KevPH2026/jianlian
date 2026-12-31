/**
 * 贴进来的是品牌官网网址时：打开这些公开页面，只读取页面上真实写出的邮箱和手机号。
 * 找不到就留空（上层标成待补全），绝不按域名拼邮箱，也不猜号码。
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
const TIMEOUT_MS = 9000;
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
  let current = startUrl;
  for (let hop = 0; hop < 5; hop++) {
    if (!(await isPublicHttpUrl(current))) return null;
    if (isBlockedSocialHost(new URL(current).hostname)) return null;
    let res: Response;
    try {
      res = await fetch(current, {
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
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
    ...emptyPresence(),
    openedPages: [],
    status: "failed",
    note: "",
  };

  if (isBlockedSocialHost(host)) {
    return {
      ...base,
      status: "skipped",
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
    return { ...base, note: "这个网址这次没能打开，没有读到页面内容。联系方式待补全。" };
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

  return {
    ...base,
    name: extractTitle(first.html, host),
    description: extractDescription(first.html),
    email: bestEmail?.email ?? null,
    emailSource: bestEmail?.source ?? null,
    phone: phone?.phone ?? null,
    phoneSource: phone?.source ?? null,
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
