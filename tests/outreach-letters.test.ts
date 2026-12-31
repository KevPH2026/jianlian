import { describe, expect, it } from "vitest";
import { readReply, writeFirstLetter, writeFollowupLetter, writeReplyLetter } from "@/lib/outreach/letters";

describe("建联稿", () => {
  it("第一封使用官网介绍，不用空套话", () => {
    const letter = writeFirstLetter({
      name: "波奇宠物官网",
      who: "从 2008 年的波奇社区到宠物食品和用品，了解波奇宠物的发展历程、合作品牌和团队。（打开了 3 个页面）",
      host: "boqii.com",
      email: "bd@boqii.com",
      phone: "02168826799",
      emailSource: "https://www.boqii.com/",
    });
    expect(letter.body).toContain("波奇宠物官网");
    expect(letter.body).toContain("波奇社区");
    expect(letter.body).not.toContain("想简单聊聊是否合适继续");
    expect(letter.evidence.join(" ")).toContain("bd@boqii.com");
  });

  it("跟进稿说明可以停", () => {
    const letter = writeFollowupLetter({ name: "波奇宠物官网", firstSubject: "看到波奇宠物官网" });
    expect(letter.body).toContain("不再跟");
    expect(letter.subject).toContain("再问一句");
  });

  it("回复里有时间就读出时间，不另编钟点", () => {
    const r = readReply("可以啊，下周一下午有空。");
    expect(r.bookingNote).toBe("下周一下午");
    expect(r.bookingNote).not.toContain("15:00");
    expect(readReply("可以，下周一下午方便聊 20 分钟。").bookingNote).toBe("下周一下午");
    const letter = writeReplyLetter({ name: "波奇宠物官网", snippet: "可以啊，下周一下午有空。" });
    expect(letter.draft).toContain("下周一");
  });

  it("对方拒绝时不继续追问时间", () => {
    const letter = writeReplyLetter({ name: "波奇宠物官网", snippet: "暂时不需要，谢谢。" });
    expect(letter.read).toContain("不想继续");
    expect(letter.draft).not.toContain("哪天方便");
  });
});
