import { describe, expect, it } from "vitest";
import { extractPresenceFromHtml, mergePresence } from "@/lib/outreach/social-presence";

describe("官网写出的微信、WhatsApp 和社媒", () => {
  it("读 wa.me、微信号和社媒主页，丢掉分享按钮", () => {
    const html = `
      <a href="https://wa.me/8613800138000">WhatsApp</a>
      <p>微信号：NoursePet</p>
      <a href="https://weibo.com/nourse">微博</a>
      <a href="https://www.linkedin.com/company/nourse">LinkedIn</a>
      <a href="https://twitter.com/intent/tweet?text=hi">分享</a>
      <a href="https://www.xiaohongshu.com/user/profile/abc">小红书</a>
    `;
    const p = extractPresenceFromHtml(html, "https://brand.example/contact");
    expect(p.whatsappStatus).toBe("confirmed");
    expect(p.whatsappUrl).toContain("wa.me");
    expect(p.wechatId).toBe("NoursePet");
    expect(p.socials.map((s) => s.network)).toEqual(["weibo", "linkedin", "xiaohongshu"]);
    expect(p.socials.every((s) => s.url)).toBe(true);
  });

  it("读官网写出的微信账号，不把没写的号补上", () => {
    const p = extractPresenceFromHtml("<p>微信账号：navarch88886</p>", "https://brand.example/weixin.html");
    expect(p.wechatId).toBe("navarch88886");
  });

  it("只提到渠道、没有可打开主页时标明，不编造链接", () => {
    const html = "<p>关注微信公众号，也在抖音直播。联系电话 4008210648</p>";
    const p = extractPresenceFromHtml(html, "https://brand.example/");
    expect(p.wechatId).toBeNull();
    expect(p.wechatNote).toContain("微信");
    expect(p.whatsappStatus).toBe("unknown");
    const douyin = p.socials.find((s) => s.network === "douyin");
    expect(douyin?.url).toBeNull();
    expect(douyin?.note).toContain("没有写出");
  });

  it("后一页补上主页时覆盖只有提及的结果", () => {
    const first = extractPresenceFromHtml("<p>官方微博</p>", "https://brand.example/");
    const second = extractPresenceFromHtml(
      '<a href="https://weibo.com/brand">微博</a>',
      "https://brand.example/contact"
    );
    const merged = mergePresence(first, second);
    expect(merged.socials).toHaveLength(1);
    expect(merged.socials[0].url).toBe("https://weibo.com/brand");
  });
});
