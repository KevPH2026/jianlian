import { describe, expect, it } from "vitest";
import { assertNoddedBeforeSend, bodyFingerprint } from "@/lib/outreach/nod";
import {
  buildWhatsAppLaunchUrls,
  extractPhoneFromLine,
  whatsappLaunchGate,
} from "@/lib/outreach/channels";
import { parseOutreachInput } from "@/lib/outreach/parse-input";
import { DEMO_BRANDS } from "@/lib/outreach/demo-brands";

describe("点头守卫", () => {
  it("未点头不能发", () => {
    const r = assertNoddedBeforeSend({
      noddedAt: null,
      noddedBody: null,
      bodyToSend: "你好",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("未点头");
  });

  it("点头正文必须一致", () => {
    const body = "你好，约 20 分钟。";
    expect(
      assertNoddedBeforeSend({
        noddedAt: new Date(),
        noddedBody: body,
        bodyToSend: body,
      }).ok
    ).toBe(true);
    expect(
      assertNoddedBeforeSend({
        noddedAt: new Date(),
        noddedBody: body,
        bodyToSend: body + "改了",
      }).ok
    ).toBe(false);
  });

  it("指纹忽略首尾空白", () => {
    expect(bodyFingerprint("  a  ")).toBe(bodyFingerprint("a"));
  });
});

describe("WhatsApp 拉起门槛", () => {
  it("没有手机号不能拉起", () => {
    const r = whatsappLaunchGate({ phone: null, whatsappStatus: "unknown" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain("手机号");
  });

  it("有手机号但未确认开通：可以拉起，并标明未知", () => {
    const r = whatsappLaunchGate({ phone: "13800138000", whatsappStatus: "unknown" });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.warnUnknown).toBe(true);
      expect(r.status).toBe("unknown");
    }
  });

  it("已确认开通且有手机号才无警告拉起", () => {
    const r = whatsappLaunchGate({ phone: "+86 138-0013-8000", whatsappStatus: "confirmed" });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.warnUnknown).toBe(false);
      expect(r.phoneDigits).toContain("138");
    }
  });

  it("已确认未开通不能拉起", () => {
    const r = whatsappLaunchGate({ phone: "13800138000", whatsappStatus: "not_on_whatsapp" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain("未开通");
  });

  it("拉起链接带上已点头正文", () => {
    const text = "你好，想约 20 分钟。";
    const urls = buildWhatsAppLaunchUrls({ phoneDigits: "8613800138000", text });
    expect(urls.appUrl.startsWith("whatsapp://send?")).toBe(true);
    expect(urls.appUrl).toContain("phone=8613800138000");
    expect(urls.appUrl).toContain(encodeURIComponent(text));
    expect(urls.webUrl.startsWith("https://wa.me/8613800138000")).toBe(true);
    expect(urls.webUrl).toContain(encodeURIComponent(text));
  });
});

describe("名单手机号解析", () => {
  it("单行带手机和邮箱也是名单", () => {
    const parsed = parseOutreachInput("青石宠物, 13800138000, pets@example.com");
    expect(parsed.kind).toBe("list");
    if (parsed.kind === "list") {
      expect(parsed.rows[0].phone).toBe("13800138000");
      expect(parsed.rows[0].email).toContain("@");
    }
  });

  it("行里有手机号就保存，没有就空", () => {
    const text = ["青石宠物, 13800138000, pets@example.com", "山尾犬舍, dogs@example.com"].join("\n");
    const parsed = parseOutreachInput(text);
    expect(parsed.kind).toBe("list");
    if (parsed.kind === "list") {
      expect(parsed.rows[0].phone).toBe("13800138000");
      expect(parsed.rows[0].email).toContain("@");
      expect(parsed.rows[1].phone).toBeUndefined();
      expect(parsed.rows[1].email).toContain("@");
    }
  });

  it("extractPhoneFromLine 不从邮箱抠号", () => {
    expect(extractPhoneFromLine("a@b.com")).toBeUndefined();
    expect(extractPhoneFromLine("张三 13912345678")).toBe("13912345678");
  });
});

describe("演示品牌", () => {
  it("不编造邮箱", () => {
    for (const b of DEMO_BRANDS) {
      expect(b.email).toBeNull();
    }
  });
});
