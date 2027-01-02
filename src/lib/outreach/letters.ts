/** 建联稿：只用已经核对过的品牌事实，不编造联系方式或未出现的由头。 */

export type LetterFacts = {
  name: string;
  who?: string;
  why?: string;
  host?: string;
  email?: string | null;
  phone?: string | null;
  wechatId?: string | null;
  wechatNote?: string;
  emailSource?: string | null;
  phoneSource?: string | null;
};

function cleanWho(who?: string): string {
  const t = (who || "").replace(/（打开了 \d+ 个页面）/g, "").trim();
  if (!t) return "";
  if (/^打开了 .+ 的公开页面。?$/.test(t)) return "";
  return t.length > 80 ? t.slice(0, 78) + "…" : t;
}

export function isGenericDraft(body: string): boolean {
  return /想简单聊聊是否合适继续/.test(body || "");
}

export function writeFirstLetter(facts: LetterFacts): {
  subject: string;
  body: string;
  evidence: string[];
} {
  const name = facts.name.trim() || "你们";
  const who = cleanWho(facts.who);
  const host = (facts.host || "").replace(/^www\./, "");
  const opener = who
    ? `看到${name}。${who}`
    : host
      ? `看到${name}的官网 ${host}。`
      : `看到${name}。`;
  const ask = "想问问你们现在独立站获客、转化和复购上，哪一块最想先解决。";
  const offer = "我们在 dtc.lab 帮 DTC 品牌做增长，主要是独立站的转化和复购。";
  const close = "如果方便，约 20 分钟聊一下就好。不方便也没关系。";
  const body = ["你好，", opener, `${offer}${ask}`, close, "Kevin · dtc.lab"].join("\n\n");
  const evidence = [
    who ? `这封从官网公开介绍说起：${who}` : `这封只根据已打开的官网来写，没有补未出现的由头。`,
    facts.email ? `收件邮箱 ${facts.email} 来自官网页面${facts.emailSource ? `：${facts.emailSource}` : ""}` : "",
    facts.phone ? `手机号 ${facts.phone} 来自官网页面${facts.phoneSource ? `：${facts.phoneSource}` : ""}` : "",
    facts.wechatId ? `官网写出的微信号：${facts.wechatId}` : facts.wechatNote || "",
  ].filter(Boolean);
  return {
    subject: who ? `看到${name}` : `关于${name}的独立站`,
    body,
    evidence,
  };
}

export function writeFollowupLetter(facts: { name: string; firstSubject?: string }): {
  subject: string;
  body: string;
} {
  const name = facts.name.trim() || "你们";
  return {
    subject: facts.firstSubject ? `再问一句：${facts.firstSubject}` : `再问一句：${name}`,
    body: [
      "你好，",
      `上周给${name}写过一封，关于独立站增长。不知道是否方便，想再问一句：现在获客、转化和复购上，有没有一块想先看看。`,
      "如果这周不方便，直接说一声就好，我不再跟。",
      "Kevin · dtc.lab",
    ].join("\n\n"),
  };
}

export function readReply(snippet: string): { read: string; bookingNote: string } {
  const text = snippet.replace(/\s+/g, " ").trim();
  const time = text.match(
    /(下周[一二三四五六日天]|周[一二三四五六日天]|明天|后天|\d{1,2}\s*月\s*\d{1,2}\s*[日号]?)\s*(上午|下午|晚上)?(?:\s*(\d{1,2}\s*[:：点]\s*\d{0,2}))?/
  );
  if (time) {
    const note = [time[1], time[2], time[3]].filter(Boolean).join("").replace(/\s+/g, "");
    return {
      read: `对方愿意谈，并给了时间：${note}。`,
      bookingNote: note,
    };
  }
  if (/不方便|没兴趣|不用了|先不|暂时不|别再/.test(text)) {
    return { read: "对方这轮不想继续。先记下，不要再追。", bookingNote: "" };
  }
  if (/可以|方便|聊聊|有空|感兴趣|怎么做|哪一块/.test(text)) {
    return { read: "对方愿意继续谈，但还没有给出具体时间。", bookingNote: "" };
  }
  return { read: "对方回了。先按原文理解，不要补对方没说的意思。", bookingNote: "" };
}

export function writeReplyLetter(facts: { name: string; snippet: string }): {
  draft: string;
  read: string;
  bookingNote: string;
} {
  const { read, bookingNote } = readReply(facts.snippet);
  if (/不想继续/.test(read)) {
    return {
      read,
      bookingNote,
      draft: ["收到，谢谢告知。", "这轮先不打扰。之后如果想看独立站转化或复购，再找我就好。", "Kevin · dtc.lab"].join(
        "\n\n"
      ),
    };
  }
  if (bookingNote) {
    return {
      read,
      bookingNote,
      draft: [
        `好的，那就按你说的时间：${bookingNote}，大约 20 分钟。`,
        "我们主要帮独立站做转化和复购：第一次来的人怎么愿意下单，买过的人怎么再回来。",
        "到时把会议方式发给你。若要改时间，直接回这封就行。",
        "Kevin · dtc.lab",
      ].join("\n\n"),
    };
  }
  return {
    read,
    bookingNote,
    draft: [
      "收到。",
      "我们主要帮独立站做转化和复购。你看这周哪天方便，约 20 分钟就好。",
      "Kevin · dtc.lab",
    ].join("\n\n"),
  };
}
