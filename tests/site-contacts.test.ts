import { describe, expect, it } from "vitest";
import {
  extractWebsiteUrls,
  extractEmailsFromHtml,
  extractPhonesFromHtml,
  extractProductImageFromHtml,
  extractProductKeywordsFromHtml,
  extractProductInfoFromHtml,
  isBlockedSocialHost,
  isPublicHttpUrl,
  candidateSiteUrls,
  isUnusablePage,
} from "@/lib/outreach/site-contacts";
import { parseOutreachInput } from "@/lib/outreach/parse-input";

describe("官网网址识别", () => {
  it("一个或多个网址都识别为官网输入", () => {
    expect(extractWebsiteUrls("https://example.org")).toEqual(["https://example.org/"]);
    expect(extractWebsiteUrls("www.example.org\nexample.net/contact")).toEqual([
      "https://www.example.org/",
      "https://example.net/contact",
    ]);
    expect(extractWebsiteUrls("https://a-brand.com, https://b-brand.com")).toHaveLength(2);
  });

  it("一句话描述不是官网输入", () => {
    expect(extractWebsiteUrls("找独立站宠物用品品牌")).toBeNull();
    expect(extractWebsiteUrls("看看 example.org 这类品牌")).toBeNull();
  });

  it("带邮箱的名单不当成官网输入", () => {
    expect(extractWebsiteUrls("青石宠物, pets@example.com")).toBeNull();
    expect(parseOutreachInput("青石宠物, 13800138000, pets@example.com").kind).toBe("list");
  });
});

describe("只读页面上真实写出的联系方式", () => {
  it("读 mailto 和正文里的邮箱，不把图片文件名当邮箱", () => {
    const html = '<a href="mailto:hello@brand-site.com?subject=hi">Email</a><p>批发合作：wholesale&#64;brand-site.com</p><img src="logo@2x.png">';
    const emails = extractEmailsFromHtml(html);
    expect(emails).toContain("hello@brand-site.com");
    expect(emails).toContain("wholesale@brand-site.com");
    expect(emails.some((e) => e.endsWith(".png"))).toBe(false);
  });

  it("页面没写邮箱就不返回邮箱", () => {
    const html = "<html><head><title>Brand</title></head><body><p>欢迎来到我们的独立站</p><img src='a@2x.jpg'></body></html>";
    expect(extractEmailsFromHtml(html)).toEqual([]);
    expect(extractPhonesFromHtml(html)).toEqual([]);
  });

  it("占位邮箱不算", () => {
    expect(extractEmailsFromHtml("<p>email@example.com</p>")).toEqual([]);
  });

  it("读 tel 链接和带标签的电话，不把日期订单号当电话", () => {
    const html = '<a href="tel:+1 415-555-0134">call</a><p>订单号 202612290001 日期 2026-12-29</p>';
    expect(extractPhonesFromHtml(html)).toEqual(["+14155550134"]);
    expect(extractPhonesFromHtml("<p>电话：13800138000</p>")).toEqual(["13800138000"]);
    expect(extractPhonesFromHtml("<p>更新于 2026-12-29，编号 123456789012</p>")).toEqual([]);
  });
});

describe("官网打不开时换入口再读", () => {
  it("https 首页失败后还会试 http、裸域和移动站", () => {
    expect(candidateSiteUrls("https://www.navarch.com.cn/")).toEqual([
      "https://www.navarch.com.cn/",
      "http://www.navarch.com.cn/",
      "https://navarch.com.cn/",
      "http://navarch.com.cn/",
      "https://m.navarch.com.cn/",
      "http://m.navarch.com.cn/",
    ]);
  });

  it("丢掉 404 页和域名出售页", () => {
    expect(isUnusablePage("<html><title>404 Not Found</title></html>")).toBe(true);
    expect(isUnusablePage("<p>navarch.cn 正在出售或转让</p>")).toBe(true);
    expect(isUnusablePage("<p>微信账号：navarch88886</p>")).toBe(false);
  });
});

describe("安全边界", () => {
  it("LinkedIn 和 Instagram 标记为不打开", () => {
    expect(isBlockedSocialHost("www.linkedin.com")).toBe(true);
    expect(isBlockedSocialHost("instagram.com")).toBe(true);
    expect(isBlockedSocialHost("notlinkedin.com")).toBe(false);
  });

  it("不访问本机和内网地址", async () => {
    expect(await isPublicHttpUrl("http://127.0.0.1:3000/")).toBe(false);
    expect(await isPublicHttpUrl("http://localhost/")).toBe(false);
    expect(await isPublicHttpUrl("http://169.254.169.254/latest")).toBe(false);
    expect(await isPublicHttpUrl("http://10.0.0.1/")).toBe(false);
    expect(await isPublicHttpUrl("file:///etc/passwd")).toBe(false);
  });
});


describe("产品图与关键词", () => {
  it("优先取 og:image，并留下页面来源", () => {
    const html = `
      <html><head>
        <meta property="og:image" content="/cdn/products/wool-runner.jpg" />
        <meta property="og:title" content="Wool Runner shoes" />
        <meta name="description" content="Comfortable shoes made with merino wool and eucalyptus." />
        <title>Allbirds | Wool Runner</title>
      </head>
      <body>
        <img class="logo" src="/logo.png" alt="logo" />
        <h1>Wool Runner</h1>
      </body></html>
    `;
    const img = extractProductImageFromHtml(html, "https://www.allbirds.com/");
    expect(img?.url).toBe("https://www.allbirds.com/cdn/products/wool-runner.jpg");
    expect(img?.source).toBe("https://www.allbirds.com/");
    const kws = extractProductKeywordsFromHtml(html, "Allbirds");
    expect(kws.some((k) => /wool|runner|shoes|merino|eucalyptus/i.test(k))).toBe(true);
    const info = extractProductInfoFromHtml(html, "https://www.allbirds.com/", "Allbirds");
    expect(info.productImageUrl).toContain("wool-runner.jpg");
    expect(info.productNote).toBe("");
  });

  it("优先抽出页面上的具体产品名和产品短语", () => {
    const html = `
      <html><head>
        <title>Allbirds: Comfortable, Sustainable Shoes &amp; Apparel</title>
        <meta name="description" content="Allbirds: The world&#8217;s most comfortable shoes, flats, and clothing made with natural materials like merino wool and eucalyptus. FREE shipping &amp; returns." />
        <meta property="og:title" content="The World&#8217;s Most Comfortable Shoes" />
      </head><body>
        <h2>Men&#39;s Shoes</h2>
        <div data-product-name="Women&#39;s Tree Runner NZ"></div>
        <div data-product-name="Men&#39;s Cruiser"></div>
      </body></html>
    `;
    const kws = extractProductKeywordsFromHtml(html, "Allbirds");
    expect(kws.some((k) => /tree runner|cruiser/i.test(k))).toBe(true);
    expect(kws.map((k) => k.toLowerCase())).not.toContain("world");
    expect(kws.map((k) => k.toLowerCase())).not.toContain("made");
    expect(kws.join(" ").toLowerCase()).not.toMatch(/\bworld\b/);
  });

  it("没有产品信息时诚实说明，不编造", () => {
    const html = "<html><head><title>Brand</title></head><body><p>欢迎</p></body></html>";
    const info = extractProductInfoFromHtml(html, "https://example.com/", "Brand");
    expect(info.productImageUrl).toBeNull();
    expect(info.productKeywords.length).toBe(0);
    expect(info.productNote).toContain("还不知道做什么产品");
  });

  it("logo 图不当成产品图", () => {
    const html = '<html><body><img class="site-logo" src="/assets/logo.png" alt="brand logo" /></body></html>';
    expect(extractProductImageFromHtml(html, "https://example.com/")).toBeNull();
  });
});
