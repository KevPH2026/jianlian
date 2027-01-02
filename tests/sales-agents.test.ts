import { describe, expect, it } from "vitest";
import { scoreSalesAgents, type ProductEvidence } from "@/lib/eval/sales-agents";

const weak: ProductEvidence = {
  homeText: "这次想找什么样的品牌？",
  letterText: "看到官网，想简单聊聊是否合适继续。点头，用企业邮箱发出",
  deskText: "",
  waitingText: "已发出，在等回复",
  firstLetter: "看到官网，想简单聊聊是否合适继续。",
  hasDeskQueues: false,
  hasConversationBoard: false,
  hasStructuredFactsOnLetter: false,
  canCopyContact: false,
  canLogRealReply: false,
  canPrepareRealFollowup: false,
  smtpBindPath: false,
  nodRequired: true,
  noInventedEmail: true,
  wechatVisible: false,
  whatsappVisible: true,
  socialVisible: false,
  waitingStaysOnDesk: false,
  genericLetter: true,
  labelsDemo: false,
};

const strong: ProductEvidence = {
  homeText: "今天的建联 该回 该跟 该发 在等 开一轮新的建联 官网 名单 点头之前不会发出 企业邮箱未绑",
  letterText: "改一改 让系统重写 点头 微信 WhatsApp 来源 官网 待补全 演示",
  deskText: "该回 回复了 等你点头 在等",
  waitingText: "登记对方回复 准备跟进稿 约时间 演示 没有真的发出",
  firstLetter: "看到波奇宠物官网。从 2008 年的波奇社区到宠物食品和用品。我们在 dtc.lab 帮 DTC 品牌做增长。",
  hasDeskQueues: true,
  hasConversationBoard: true,
  hasStructuredFactsOnLetter: true,
  canCopyContact: true,
  canLogRealReply: true,
  canPrepareRealFollowup: true,
  smtpBindPath: true,
  nodRequired: true,
  noInventedEmail: true,
  wechatVisible: true,
  whatsappVisible: true,
  socialVisible: true,
  waitingStaysOnDesk: true,
  genericLetter: false,
  labelsDemo: true,
};

describe("销售角色评分", () => {
  it("筛选工具形态平均分低于 90", () => {
    const r = scoreSalesAgents(weak);
    expect(r.agents).toHaveLength(5);
    expect(r.average).toBeLessThan(90);
    expect(r.agents.every((a) => a.reasons.length > 0)).toBe(true);
  });

  it("建联闭环齐了平均分到 90 以上", () => {
    const r = scoreSalesAgents(strong);
    expect(r.average).toBeGreaterThan(90);
  });
});
