import { describe, expect, it } from "vitest";
import { assertNoddedBeforeSend, bodyFingerprint } from "@/lib/outreach/nod";
import { parseOutreachInput, looksLikeList } from "@/lib/outreach/parse-input";
import { DEMO_BRANDS, publicSearchConfigured } from "@/lib/outreach/demo-brands";

describe("点头才发", () => {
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
    const body = "你好，\n\n约 20 分钟。";
    const ok = assertNoddedBeforeSend({
      noddedAt: new Date(),
      noddedBody: body,
      bodyToSend: body,
    });
    expect(ok.ok).toBe(true);
    const bad = assertNoddedBeforeSend({
      noddedAt: new Date(),
      noddedBody: body,
      bodyToSend: body + "改了",
    });
    expect(bad.ok).toBe(false);
  });

  it("指纹忽略首尾空白", () => {
    expect(bodyFingerprint("  a  ")).toBe(bodyFingerprint("a"));
  });
});

describe("输入解析", () => {
  it("一句话不是名单", () => {
    expect(looksLikeList("找独立站宠物用品品牌")).toBe(false);
    expect(parseOutreachInput("找独立站宠物用品品牌").kind).toBe("query");
  });

  it("多行含邮箱是名单", () => {
    const text = "青石宠物, pets@example.com\n山尾犬舍, dogs@example.com";
    expect(looksLikeList(text)).toBe(true);
    const parsed = parseOutreachInput(text);
    expect(parsed.kind).toBe("list");
    if (parsed.kind === "list") {
      expect(parsed.rows.length).toBe(2);
      expect(parsed.rows[0].email).toContain("@");
    }
  });
});

describe("演示品牌", () => {
  it("演示品牌不带编造邮箱", () => {
    for (const b of DEMO_BRANDS) {
      expect(b.email).toBeNull();
    }
  });

  it("未配置搜索 key", () => {
    expect(publicSearchConfigured()).toBe(false);
  });
});
