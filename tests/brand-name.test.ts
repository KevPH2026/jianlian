import { describe, expect, it } from "vitest";
import { isNonDtcTitle, shortBrandName } from "@/lib/outreach/brand-name";

describe("品牌名", () => {
  it("把官网标题收成能认的短名", () => {
    expect(shortBrandName("波奇宠物官网｜健康宠物生活，从波奇开始", "boqii.com")).toBe("波奇宠物");
    expect(shortBrandName("波奇宠物官网", "boqii.com")).toBe("波奇宠物");
    expect(
      shortBrandName("猫粮狗粮|化毛膏|营养膏|益生菌维生素钙片|宠物食品推荐排行-卫仕NOURSE官网", "nourse.cn")
    ).toBe("卫仕");
    expect(shortBrandName("青石宠物")).toBe("青石宠物");
    expect(shortBrandName("爱丽思集团(官网)", "iris.net.cn")).toBe("爱丽思集团");
  });

  it("加盟和名录不当成可建联的 DTC 品牌", () => {
    expect(isNonDtcTitle("宠物店加盟_宠物连锁店_开宠物店-【派多格宠物】")).toBe(true);
    expect(isNonDtcTitle("中国宠物连锁品牌派多格，业务覆盖宠物店连锁加盟。")).toBe(true);
    expect(isNonDtcTitle("青石宠物")).toBe(false);
    expect(isNonDtcTitle("卫仕NOURSE官网")).toBe(false);
  });
});
