/**
 * 只从品牌自己的公开页面读取他们写出的微信、WhatsApp 和社媒入口。
 * 不打开 LinkedIn、Instagram、小红书、抖音的站内页，也不走非官方 WhatsApp / 微信协议去查号。
 * 页面没写就标未知，不猜、不编。
 */

export type SocialNetwork =
  | "xiaohongshu"
  | "douyin"
  | "linkedin"
  | "instagram"
  | "weibo"
  | "tiktok"
  | "facebook"
  | "youtube"
  | "x";

export type SocialLink = {
  network: SocialNetwork;
  label: string;
  url: string | null;
  note: string;
  source: string;
};

export type SitePresence = {
  wechatId: string | null;
  wechatNote: string;
  whatsappStatus: "unknown" | "confirmed";
  whatsappUrl: string | null;
  whatsappNote: string;
  socials: SocialLink[];
};

const NETWORKS: {
  network: SocialNetwork;
  label: string;
  hosts: string[];
  mention: RegExp;
}[] = [
  { network: "xiaohongshu", label: "小红书", hosts: ["xiaohongshu.com", "xhslink.com"], mention: /小红书/ },
  { network: "douyin", label: "抖音", hosts: ["douyin.com", "iesdouyin.com"], mention: /抖音/ },
  { network: "linkedin", label: "LinkedIn", hosts: ["linkedin.com"], mention: /linkedin/i },
  { network: "instagram", label: "Instagram", hosts: ["instagram.com", "instagr.am"], mention: /instagram/i },
  { network: "weibo", label: "微博", hosts: ["weibo.com", "weibo.cn"], mention: /微博/ },
  { network: "tiktok", label: "TikTok", hosts: ["tiktok.com"], mention: /tiktok/i },
  { network: "facebook", label: "Facebook", hosts: ["facebook.com", "fb.com"], mention: /facebook/i },
  { network: "youtube", label: "YouTube", hosts: ["youtube.com", "youtu.be"], mention: /youtube/i },
  { network: "x", label: "X", hosts: ["twitter.com", "x.com"], mention: /twitter|推特/i },
];

const SHARE_RE =
  /(?:intent\/tweet|share\?|sharer\.php|\/share\/|\/dialog\/|\/intent\/|\/home\?|\/search\?)/i;

function hostMatches(host: string, domain: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  return h === domain || h.endsWith("." + domain);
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

function visibleText(html: string): string {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
  ).replace(/\s+/g, " ");
}

function absUrl(raw: string, baseUrl: string): string | null {
  try {
    const u = new URL(decodeEntities(raw).trim(), baseUrl);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.hash = "";
    return u.toString();
  } catch {
    return null;
  }
}

function classifySocialUrl(raw: string): { network: SocialNetwork; label: string; url: string } | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (SHARE_RE.test(u.toString())) return null;
  const host = u.hostname.toLowerCase();
  const path = u.pathname.replace(/\/+$/, "") || "/";
  if (path === "/" || path === "") return null;
  for (const n of NETWORKS) {
    if (!n.hosts.some((d) => hostMatches(host, d))) continue;
    if (n.network === "linkedin" && !/\/(company|in|school)\//i.test(path)) continue;
    if (n.network === "youtube" && !/\/(channel|c|user|@)/i.test(path) && path.split("/").length < 2) continue;
    if (n.network === "x" && /^\/(intent|share|home|i|search)/i.test(path)) continue;
    return { network: n.network, label: n.label, url: `${u.protocol}//${u.host}${u.pathname}`.replace(/\/$/, "") };
  }
  return null;
}

function collectHrefs(html: string, baseUrl: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/\b(?:href|content)\s*=\s*["']([^"']+)["']/gi)) {
    const abs = absUrl(m[1], baseUrl);
    if (abs && !out.includes(abs)) out.push(abs);
  }
  for (const m of html.matchAll(/"sameAs"\s*:\s*(\[[^\]]+\]|"[^"]+")/gi)) {
    const chunk = m[1];
    for (const u of chunk.matchAll(/https?:\/\/[^"'\s]+/gi)) {
      const abs = absUrl(u[0], baseUrl);
      if (abs && !out.includes(abs)) out.push(abs);
    }
  }
  return out;
}

function extractWechatId(text: string): string | null {
  const labeled =
    text.match(/(?:微信号|微信账号|微信帐号|微信\s*ID|WeChat\s*ID|wechat)\s*[:：]\s*([A-Za-z][-_A-Za-z0-9]{5,19})/i) ||
    text.match(/微信\s*[:：]\s*([A-Za-z][-_A-Za-z0-9]{5,19})/);
  if (!labeled) return null;
  const id = labeled[1];
  if (/^(wechat|weixin|official)$/i.test(id)) return null;
  return id;
}

function extractWhatsAppUrl(hrefs: string[]): string | null {
  for (const href of hrefs) {
    try {
      const u = new URL(href);
      const host = u.hostname.toLowerCase();
      if (host === "wa.me" || host === "api.whatsapp.com" || host === "whatsapp.com" || host.endsWith(".whatsapp.com")) {
        return href;
      }
    } catch {
      /* skip */
    }
  }
  return null;
}

export function emptyPresence(): SitePresence {
  return {
    wechatId: null,
    wechatNote: "",
    whatsappStatus: "unknown",
    whatsappUrl: null,
    whatsappNote: "",
    socials: [],
  };
}

/** 从一页 HTML 读取品牌自己写出的社媒与即时通讯入口。 */
export function extractPresenceFromHtml(html: string, pageUrl: string): SitePresence {
  const hrefs = collectHrefs(html, pageUrl);
  const text = visibleText(html);
  const socials: SocialLink[] = [];
  const seen = new Set<string>();

  for (const href of hrefs) {
    const hit = classifySocialUrl(href);
    if (!hit || seen.has(hit.network)) continue;
    seen.add(hit.network);
    socials.push({
      network: hit.network,
      label: hit.label,
      url: hit.url,
      note: "官网写出的主页",
      source: pageUrl,
    });
  }

  for (const n of NETWORKS) {
    if (seen.has(n.network)) continue;
    if (!n.mention.test(text)) continue;
    seen.add(n.network);
    socials.push({
      network: n.network,
      label: n.label,
      url: null,
      note: "官网提到了，但没有写出可打开的主页",
      source: pageUrl,
    });
  }

  const wechatId = extractWechatId(text);
  let wechatNote = "";
  if (wechatId) wechatNote = "官网写出的微信号";
  else if (/微信公众号|官方微信|微信二维码|企业微信/.test(text) || /alt=["'][^"']*微信/.test(html)) {
    wechatNote = "官网写了微信入口，但没有写出微信号";
  }

  const whatsappUrl = extractWhatsAppUrl(hrefs);
  let whatsappStatus: "unknown" | "confirmed" = "unknown";
  let whatsappNote = "";
  if (whatsappUrl) {
    whatsappStatus = "confirmed";
    whatsappNote = "官网写出了 WhatsApp 入口";
  } else if (/whats\s*app/i.test(text)) {
    whatsappNote = "官网提到了 WhatsApp，但没有写出可打开的入口";
  }

  return { wechatId, wechatNote, whatsappStatus, whatsappUrl, whatsappNote, socials };
}

export function mergePresence(base: SitePresence, extra: SitePresence): SitePresence {
  const socials = [...base.socials];
  for (const s of extra.socials) {
    const i = socials.findIndex((x) => x.network === s.network);
    if (i < 0) socials.push(s);
    else if (!socials[i].url && s.url) socials[i] = s;
  }
  return {
    wechatId: base.wechatId || extra.wechatId,
    wechatNote: base.wechatId ? base.wechatNote : extra.wechatId ? extra.wechatNote : base.wechatNote || extra.wechatNote,
    whatsappStatus: base.whatsappStatus === "confirmed" || extra.whatsappStatus === "confirmed" ? "confirmed" : "unknown",
    whatsappUrl: base.whatsappUrl || extra.whatsappUrl,
    whatsappNote: base.whatsappUrl ? base.whatsappNote : extra.whatsappUrl ? extra.whatsappNote : base.whatsappNote || extra.whatsappNote,
    socials,
  };
}

export function parseSocials(raw: unknown): SocialLink[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((row): row is SocialLink => {
    if (!row || typeof row !== "object") return false;
    const r = row as SocialLink;
    return typeof r.network === "string" && typeof r.label === "string";
  });
}
