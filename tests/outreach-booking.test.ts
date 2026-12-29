
import { describe, expect, it } from "vitest";
import { hasTimeSignal, extractBookingNote, buildHandoffBrief } from "@/lib/outreach/demo-brands";

describe("约上与交接辅助", () => {
  it("识别时间信号", () => {
    expect(hasTimeSignal("对方愿意谈，并给了时间：下周一下午。")).toBe(true);
    expect(hasTimeSignal("先了解一下再说")).toBe(false);
  });

  it("抽出约定说明", () => {
    expect(extractBookingNote("对方愿意谈，并给了时间：下周一下午。", "")).toBe("下周一下午");
  });

  it("生成交接说明含品牌与约定", () => {
    const brief = buildHandoffBrief({
      name: "青石宠物",
      meta: "宠物零食 · 独立站",
      isDemo: true,
      contactHint: "官网合作页",
      who: "自有品牌",
      why: "有新品",
      replySnippet: "下周一下午有空",
      replyRead: "给了时间",
      bookingNote: "下周一 15:00",
    });
    expect(brief).toContain("青石宠物");
    expect(brief).toContain("下周一 15:00");
  });
});
