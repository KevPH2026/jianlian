import { prisma } from "@/lib/prisma";
import {
  DEMO_BRANDS,
  DEMO_LETTERS,
  publicSearchConfigured,
  type DemoBrand,
} from "./demo-brands";
import { parseOutreachInput } from "./parse-input";

export type StartResult = {
  runId: string;
  query: string;
  sourceMode: "demo" | "paste" | "library" | "none";
  notice: string;
  judgment: string;
  whyNote: string;
  brands: Awaited<ReturnType<typeof serializeBrand>>[];
  focusBrandId: string | null;
};

async function serializeBrand(id: string) {
  const b = await prisma.outreachBrand.findUniqueOrThrow({ where: { id } });
  return {
    id: b.id,
    name: b.name,
    meta: b.meta,
    who: b.who,
    why: b.why,
    sources: b.sources,
    contactHint: b.contactHint,
    email: b.email,
    phone: b.phone ?? null,
    whatsappStatus: b.whatsappStatus || "unknown",
    sendChannel: b.sendChannel || "",
    needContact: b.needContact,
    suggestKeep: b.suggestKeep,
    decision: b.decision,
    isDemo: b.isDemo,
    draftSubject: b.draftSubject,
    draftBody: b.draftBody,
    draftEvidence: b.draftEvidence,
    sendStatus: b.sendStatus,
    dryRun: b.dryRun,
    replyFrom: b.replyFrom,
    replySnippet: b.replySnippet,
    replyRead: b.replyRead,
    replyDraft: b.replyDraft,
    followupBody: b.followupBody,
    bookingNote: b.bookingNote,
    handoffBrief: b.handoffBrief,
    sortOrder: b.sortOrder,
  };
}

function letterFor(name: string, brand: DemoBrand) {
  const L = DEMO_LETTERS[name];
  if (!L || brand.suggest === "todo" || !brand.contactHint) {
    return { subject: "", body: "", evidence: [] as string[], to: "" };
  }
  return {
    subject: L.subject,
    body: L.body,
    evidence: L.evidence,
    to: L.to,
  };
}

/** 从库里已有联系人里，按关键词捞一批（非演示编造）。 */
async function fromLibrary(userId: string, query: string) {
  const q = query.trim();
  const contacts = await prisma.contact.findMany({
    where: {
      userId,
      doNotContact: false,
      OR: [
        { company: { contains: q, mode: "insensitive" } },
        { name: { contains: q, mode: "insensitive" } },
        { productInterest: { contains: q, mode: "insensitive" } },
        { tags: { hasSome: q.split(/\s+/).filter(Boolean).slice(0, 5) } },
      ],
    },
    take: 12,
    orderBy: { updatedAt: "desc" },
  });
  return contacts;
}

export async function startOutreach(userId: string, rawInput: string): Promise<StartResult> {
  const parsed = parseOutreachInput(rawInput);
  const query =
    parsed.kind === "query" ? parsed.query : `名单 ${parsed.rows.length} 条`;

  // 1) 贴名单
  if (parsed.kind === "list") {
    const run = await prisma.outreachRun.create({
      data: {
        userId,
        query,
        status: "ready",
        sourceMode: "paste",
        notice: "这些品牌来自你贴进的名单。没有可靠邮箱的已标成待补全，没有编造邮箱。",
        judgment: `名单里有 ${parsed.rows.length} 个。`,
        whyNote: "先核对有没有邮箱，再决定留谁、写稿。",
      },
    });

    const brands = [];
    for (let i = 0; i < parsed.rows.length; i++) {
      const row = parsed.rows[i];
      const needContact = !row.email && !row.phone;
      const hintParts = [
        row.email ? "名单里的邮箱" : "",
        row.phone ? "名单里的手机号" : "",
      ].filter(Boolean);
      const b = await prisma.outreachBrand.create({
        data: {
          runId: run.id,
          name: row.name,
          meta: row.company || "来自名单",
          who: row.note || "你贴进的名单里的品牌或联系人。",
          why: needContact
            ? "名单里没有可靠邮箱或手机号，留下后先补全，补全前不写稿。"
            : row.email
              ? "来自你的名单，有邮箱，可以留下后写稿。"
              : "来自你的名单，有手机号，可用 WhatsApp 拉起（需你自己点发送）。",
          sources: ["你贴进的名单"],
          contactHint: hintParts.join(" · "),
          email: row.email || null,
          phone: row.phone || null,
          whatsappStatus: "unknown",
          needContact,
          suggestKeep: !needContact,
          isDemo: false,
          draftSubject: row.email ? `关于 ${row.name}` : "",
          draftBody: "",
          draftEvidence: [],
          sortOrder: i,
          sendStatus: "none",
        },
      });
      if (!needContact) {
        const draftBody = [
          `你好，`,
          "",
          `看到 ${row.name}，想简单聊聊是否合适继续。大约 20 分钟即可。`,
          "",
          "方便的话回我一个合适的时间。",
        ].join("\n");
        await prisma.outreachBrand.update({
          where: { id: b.id },
          data: {
            draftSubject: row.email ? `关于 ${row.name}` : "WhatsApp 建联",
            draftBody,
            draftEvidence: ["来自你贴进的名单"],
            sendStatus: "draft",
            suggestKeep: true,
          },
        });
      }
      brands.push(await serializeBrand(b.id));
    }

    const keepable = brands.filter((b) => !b.needContact);
    const judgment =
      keepable.length > 0
        ? `名单里有 ${brands.length} 个。其中 ${keepable.length} 个有邮箱，可以先谈。`
        : `名单里有 ${brands.length} 个，都还没有可靠邮箱，需要先补全。`;

    await prisma.outreachRun.update({
      where: { id: run.id },
      data: { judgment },
    });

    return {
      runId: run.id,
      query,
      sourceMode: "paste",
      notice: run.notice,
      judgment,
      whyNote: run.whyNote,
      brands,
      focusBrandId: keepable[0]?.id ?? brands[0]?.id ?? null,
    };
  }

  // 2) 库里已有
  const library = await fromLibrary(userId, parsed.query);
  if (library.length > 0) {
    const run = await prisma.outreachRun.create({
      data: {
        userId,
        query: parsed.query,
        status: "ready",
        sourceMode: "library",
        notice: "这些来自你库里已有的联系人。没有配置公开搜索，所以没有从网上新找品牌。",
        judgment: `库里找到 ${library.length} 个相关的。`,
        whyNote: "按你的话在库里匹配。勿联系的已经排除。",
      },
    });
    const brands = [];
    for (let i = 0; i < library.length; i++) {
      const c = library[i];
      const needContact = !c.email && !c.phone;
      const hintParts = [
        c.email ? "库里的邮箱" : "",
        c.phone ? "库里的手机号" : "",
      ].filter(Boolean);
      const b = await prisma.outreachBrand.create({
        data: {
          runId: run.id,
          contactId: c.id,
          name: c.company || c.name,
          meta: [c.title, c.country].filter(Boolean).join(" · ") || "库里已有",
          who: `${c.name}${c.company ? ` · ${c.company}` : ""}${c.productInterest ? `。关注：${c.productInterest}` : ""}`,
          why: needContact ? "库里没有邮箱和手机号，待补全。" : "库里已有，可以继续联系。",
          sources: ["库"],
          contactHint: hintParts.join(" · "),
          email: c.email,
          phone: c.phone,
          whatsappStatus: "unknown",
          needContact,
          suggestKeep: !needContact,
          isDemo: false,
          sortOrder: i,
        },
      });
      brands.push(await serializeBrand(b.id));
    }
    return {
      runId: run.id,
      query: parsed.query,
      sourceMode: "library",
      notice: run.notice,
      judgment: run.judgment,
      whyNote: run.whyNote,
      brands,
      focusBrandId: brands.find((b) => !b.needContact)?.id ?? brands[0]?.id ?? null,
    };
  }

  // 3) 公开搜索未配置：诚实说明，可选演示品牌（标明演示）
  if (!publicSearchConfigured()) {
    const useDemo =
      /宠物|独立站|护肤|美妆|DTC|品牌/i.test(parsed.query) || parsed.query.length > 0;

    if (!useDemo) {
      const run = await prisma.outreachRun.create({
        data: {
          userId,
          query: parsed.query,
          status: "ready",
          sourceMode: "none",
          notice:
            "这次没有可核对的公开来源：公开网页搜索还没接通。可以把名单直接贴进同一个输入框，或点名一个库里的品牌。",
          judgment: "这次没有找回来品牌。",
          whyNote: "",
        },
      });
      return {
        runId: run.id,
        query: parsed.query,
        sourceMode: "none",
        notice: run.notice,
        judgment: run.judgment,
        whyNote: "",
        brands: [],
        focusBrandId: null,
      };
    }

    const run = await prisma.outreachRun.create({
      data: {
        userId,
        query: parsed.query,
        status: "ready",
        sourceMode: "demo",
        notice:
          "公开网页搜索还没接通。下面是标明「演示品牌」的示例，用来走完留下、写稿、点头的流程。不会编造可发送邮箱。",
        judgment: "找回来 6 个品牌。\n先谈青石宠物和山尾犬舍用品。",
        whyNote:
          "两个都是自有品牌、有独立站，最近都有动静：一个刚上新品，一个刚改了独立站。其余 4 个，有的由头不强，有的以前联系过，有的还没有可靠的联系方式。",
      },
    });

    const brands = [];
    for (let i = 0; i < DEMO_BRANDS.length; i++) {
      const d = DEMO_BRANDS[i];
      const letter = letterFor(d.name, d);
      const needContact = d.suggest === "todo" || !d.contactHint;
      const b = await prisma.outreachBrand.create({
        data: {
          runId: run.id,
          name: d.name,
          meta: d.meta,
          who: d.who,
          why: d.why,
          sources: d.sources,
          contactHint: d.contactHint,
          email: d.email,
          needContact,
          suggestKeep: d.suggest === "keep",
          isDemo: true,
          draftSubject: letter.subject,
          draftBody: letter.body,
          draftEvidence: letter.evidence,
          sortOrder: i,
          sendStatus: letter.body ? "draft" : "none",
        },
      });
      brands.push(await serializeBrand(b.id));
    }

    const focus =
      brands.find((b) => b.name === "青石宠物")?.id ??
      brands.find((b) => b.suggestKeep && !b.needContact)?.id ??
      null;

    return {
      runId: run.id,
      query: parsed.query,
      sourceMode: "demo",
      notice: run.notice,
      judgment: run.judgment,
      whyNote: run.whyNote,
      brands,
      focusBrandId: focus,
    };
  }

  // 4) 公开搜索已配置：此处留接口，当前环境不会走进来除非设了 key
  const run = await prisma.outreachRun.create({
    data: {
      userId,
      query: parsed.query,
      status: "ready",
      sourceMode: "none",
      notice: "公开搜索已配置，但本版本尚未接入具体搜索服务。请贴名单或用演示流程。",
      judgment: "这次没有找回来品牌。",
      whyNote: "",
    },
  });
  return {
    runId: run.id,
    query: parsed.query,
    sourceMode: "none",
    notice: run.notice,
    judgment: run.judgment,
    whyNote: "",
    brands: [],
    focusBrandId: null,
  };
}

export async function getPendingForUser(userId: string) {
  const waitingReply = await prisma.outreachBrand.findMany({
    where: {
      run: { userId },
      sendStatus: "replied",
      replySnippet: { not: "" },
      replyDraft: { not: "" },
    },
    orderBy: { updatedAt: "desc" },
    take: 5,
  });
  const needNod = await prisma.outreachBrand.findMany({
    where: {
      run: { userId },
      decision: "keep",
      sendStatus: { in: ["draft", "none"] },
      draftBody: { not: "" },
      needContact: false,
    },
    orderBy: { updatedAt: "desc" },
    take: 5,
  });
  const followup = await prisma.outreachBrand.findMany({
    where: {
      run: { userId },
      sendStatus: "followup",
      followupBody: { not: "" },
    },
    orderBy: { updatedAt: "desc" },
    take: 5,
  });
  return { waitingReply, needNod, followup };
}
