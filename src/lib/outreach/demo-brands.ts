/** 演示品牌与示范稿。全部标明演示，不含编造的可发送邮箱地址。 */

export type DemoBrand = {
  name: string;
  meta: string;
  suggest: "keep" | "drop" | "todo";
  who: string;
  why: string;
  sources: string[];
  /** 联系方式来源说明；空表示待补全。不写具体邮箱地址。 */
  contactHint: string;
  email: string | null;
};

export type DemoLetter = {
  to: string;
  subject: string;
  body: string;
  evidence: string[];
};

export const DEMO_BRANDS: DemoBrand[] = [
  {
    name: "青石宠物",
    meta: "宠物零食 · 独立站 · 北美",
    suggest: "keep",
    who: "自有品牌，在自己的独立站卖宠物零食。本月上了新的冻干系列，招聘页在招独立站增长运营。",
    why: "有新品，也在为独立站招人。新品刚上的时候，转化和复购正是容易卡住的地方。",
    sources: ["官网 · 新品页", "官网 · 招聘页"],
    contactHint: "官网合作页公开的合作邮箱",
    email: null, // 演示：不提供可发送地址，点头走 dry-run 提示缺邮箱或仅演示
  },
  {
    name: "山尾犬舍用品",
    meta: "犬舍用品 · 独立站 · 北美",
    suggest: "keep",
    who: "自有品牌，独立站刚改过版，首页加了订阅购买，博客里写在找新的获客方式。",
    why: "刚改完独立站，并主动在找获客。改版之后往往接着要解决第一次下单和再回来。",
    sources: ["官网 · 首页", "官网 · 博客"],
    contactHint: "官网联系页公开的品牌邮箱",
    email: null,
  },
  {
    name: "林间猫舍",
    meta: "猫爬架 · 独立站 · 欧洲",
    suggest: "drop",
    who: "自有品牌，独立站卖猫爬架，产品线稳定，近期没有明显上新或招人。",
    why: "是 DTC，但最近没有明显由头。可以以后再说，这次先把有动静的放前面。",
    sources: ["官网 · 关于我们"],
    contactHint: "官网合作页公开的合作邮箱",
    email: null,
  },
  {
    name: "南枝宠物香氛",
    meta: "宠物香氛 · 独立站 · 北美",
    suggest: "drop",
    who: "库里已有。上个月发过第一封，没有回复。",
    why: "以前联系过，还在跟进节奏里。这次找新品牌时先跳过，避免重复打扰。",
    sources: ["库 · 上次往来"],
    contactHint: "上次用过的邮箱",
    email: null,
  },
  {
    name: "白沙宠物碗",
    meta: "宠物餐具 · 独立站 · 北美",
    suggest: "todo",
    who: "自有品牌，独立站卖宠物碗，博客里在讲复购。",
    why: "方向对，但打开官网和公开页面后，没有找到写明的合作或品牌邮箱。",
    sources: ["官网 · 博客", "官网 · 关于我们"],
    contactHint: "",
    email: null,
  },
  {
    name: "河口宠物代工",
    meta: "代工 · 批发 · 亚洲",
    suggest: "drop",
    who: "公开名录里归在宠物用品，但官网是批发和代工，没有自有品牌。",
    why: "不是 DTC 品牌，和我们能帮的独立站增长对不上。",
    sources: ["官网 · 首页", "公开名录"],
    contactHint: "",
    email: null,
  },
];

export const DEMO_LETTERS: Record<string, DemoLetter> = {
  青石宠物: {
    to: "官网合作页公开的合作邮箱",
    subject: "看到青石宠物上了冻干新品",
    body: [
      "你好，",
      "看到青石宠物这个月上了新的冻干系列，也在招独立站增长运营。新品刚上的时候，怎么让对的人第一次买、之后愿意回购，通常是最费心思的一段。",
      "我们在 dtc.lab 帮 DTC 品牌做增长，主要是独立站的转化和复购。想问问你们现在新品推广上，哪一块最想先解决。",
      "如果方便，约 20 分钟聊一下就好。不方便也没关系。",
      "Kevin · dtc.lab",
    ].join("\n\n"),
    evidence: [
      "为什么先谈它：自有品牌、有独立站，本月上了冻干新品，招聘页在招独立站增长运营。",
      "这封为什么这样写：从它刚上的新品说起，再问新品推广上哪一块最想先解决。",
      "来源：官网 · 新品页，官网 · 招聘页，官网 · 合作页（演示）",
    ],
  },
  山尾犬舍用品: {
    to: "官网联系页公开的品牌邮箱",
    subject: "看到山尾犬舍用品改了独立站",
    body: [
      "你好，",
      "看到山尾犬舍用品最近改了独立站，首页加了订阅购买，博客里也提到在找新的获客方式。改版之后，怎么让第一次来的人愿意下单、之后再回来，往往是接着要做的事。",
      "我们在 dtc.lab 帮 DTC 品牌做增长，主要是独立站的转化和复购。想问问你们现在哪一块最想先解决。",
      "如果方便，约 20 分钟聊一下就好。不方便也没关系。",
      "Kevin · dtc.lab",
    ].join("\n\n"),
    evidence: [
      "这封为什么这样写：从它刚改版、加了订阅购买说起，再问现在哪一块最想先解决。",
      "来源：官网 · 首页，官网 · 博客，官网 · 联系页（演示）",
    ],
  },
  林间猫舍: {
    to: "官网合作页公开的合作邮箱",
    subject: "关于林间猫舍的独立站",
    body: [
      "你好，",
      "看到林间猫舍在自己的独立站卖猫爬架，产品线一直很稳定。想问问你们现在独立站上，新客人第一次下单和老客人再来买，哪一块更想先看看。",
      "我们在 dtc.lab 帮 DTC 品牌做增长，主要是独立站的转化和复购。",
      "如果方便，约 20 分钟聊一下就好。不方便也没关系。",
      "Kevin · dtc.lab",
    ].join("\n\n"),
    evidence: [
      "这封为什么这样写：它近期没有明显变化，所以不提上新或招人，直接问独立站上更想先看哪一块。",
      "来源：官网 · 关于我们，官网 · 合作页（演示）",
    ],
  },
  南枝宠物香氛: {
    to: "上次用过的邮箱",
    subject: "接着上次说的宠物香氛独立站",
    body: [
      "你好，",
      "上个月给你写过一封，关于南枝宠物香氛的独立站。这次换个角度：香氛这类产品，客人闻不到，第一次买往往更犹豫，买过的人反而容易再来。",
      "如果现在方便，约 20 分钟聊一下就好。不方便也没关系。",
      "Kevin · dtc.lab",
    ].join("\n\n"),
    evidence: [
      "这封为什么这样写：库里已有，上个月发过第一封没有回复，所以写成接着上次，并换一个角度。",
      "来源：库 · 上次往来，官网 · 首页（演示）",
    ],
  },
};

export const DEMO_REPLY = {
  brand: "北窗护肤",
  from: "北窗护肤 · 增长负责人",
  snippet: "可以啊，下周一下午有空。你们主要帮独立站做哪一块？",
  read: "对方愿意谈，并给了时间：下周一下午。",
  draft: [
    "好的，那就约下周一 15:00（北京时间）20 分钟。",
    "我们主要帮独立站做转化和复购：第一次来的人怎么愿意下单，买过的人怎么再回来。",
    "到时发会议室链接给你。若时间要改，直接回这封就行。",
    "Kevin · dtc.lab",
  ].join("\n\n"),
  bookingNote: "下周一 15:00（北京时间）· 线上 20 分钟",
};

/** 到点跟进稿（演示）。到点只准备稿，点头才发。 */
export const DEMO_FOLLOWUP = {
  subject: "接着上次：改版后第一次下单的人有没有再回来",
  body: [
    "你好，",
    "上次写到独立站刚改版、首页加了订阅购买。补一句：改版之后，第一次下单的人如果没有再回来，往往可以先看他们买完之后有没有被接着照顾到。",
    "如果方便，约 20 分钟聊一下。不方便也没关系。",
    "Kevin · dtc.lab",
  ].join("\n\n"),
  evidence: [
    "跟进稿补了一个新角度：改版后第一次下单的人有没有再回来。不是把第一封换个说法再发一遍。",
    "来源：官网 · 首页（演示）",
  ],
};

export function hasTimeSignal(text: string | undefined | null): boolean {
  if (!text) return false;
  return /下周|周[一二三四五六日天]|\d{1,2}\s*[:：]\s*\d{2}|有空|约.*时间|定在/.test(text);
}

export function extractBookingNote(replyRead: string, replyDraft: string): string {
  const fromRead = replyRead.match(/给了时间[：:]\s*([^。]+)/);
  if (fromRead) return fromRead[1].trim();
  const fromDraft = replyDraft.match(/约\s*([^。\n]+)/);
  if (fromDraft) return fromDraft[1].trim();
  return "对方给了时间，待你确认";
}

export function buildHandoffBrief(input: {
  name: string;
  meta: string;
  isDemo: boolean;
  contactHint: string;
  who: string;
  why: string;
  replySnippet?: string;
  replyRead?: string;
  bookingNote?: string;
}): string {
  const lines = [
    `品牌：${input.name}${input.isDemo ? "（演示品牌）" : ""} · ${input.meta}`,
    `对方是谁：通过${input.contactHint || "待确认的联系方式"}联系。姓名和角色待确认。`,
    `为什么找它：${input.why || input.who}`,
    `往来：${input.replySnippet ? `对方回复：「${input.replySnippet}」` : "已有往来。"}${input.replyRead ? ` 读出的意思：${input.replyRead}` : ""}`,
    `对方关心的事：${input.replyRead || "待进一步确认。"}`,
    `约定时间：${input.bookingNote || "还没约时间。"}`,
    "还没弄清的：对方的姓名和角色；具体卡在哪一步。",
  ];
  return lines.join("\n\n");
}

export function publicSearchConfigured(): boolean {
  return Boolean(process.env.PUBLIC_SEARCH_API_KEY && process.env.PUBLIC_SEARCH_API_KEY.trim());
}
