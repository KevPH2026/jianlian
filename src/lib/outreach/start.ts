import { prisma } from "@/lib/prisma";
import {
  DEMO_BRANDS,
  DEMO_LETTERS,
  type DemoBrand,
} from "./demo-brands";
import { parseOutreachInput } from "./parse-input";
import { searchPublicWeb } from "./public-search";
import { extractWebsiteUrls, lookupBrandSites, type SiteLookup } from "./site-contacts";
import { parseSocials } from "./social-presence";
import { isNonDtcTitle, shortBrandName } from "./brand-name";
import { writeFirstLetter } from "./letters";

export type StartResult = {
  runId: string;
  query: string;
  sourceMode: "demo" | "paste" | "library" | "website" | "search" | "none";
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
    wechatId: b.wechatId ?? null,
    wechatNote: b.wechatNote || "",
    whatsappNote: b.whatsappNote || "",
    socials: parseSocials(b.socials),
    sendChannel: b.sendChannel || "",
    needContact: b.needContact,
    suggestKeep: b.suggestKeep,
    decision: b.decision,
    isDemo: b.isDemo,
    productImageUrl: b.productImageUrl ?? null,
    productImageSource: b.productImageSource ?? null,
    productKeywords: b.productKeywords ?? [],
    productNote: b.productNote ?? "",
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

async function fromWebsites(userId: string, urls: string[]): Promise<StartResult> {
  const results = await lookupBrandSites(urls);
  const query = urls.length === 1 ? urls[0] : `官网 ${urls.length} 个`;
  const run = await prisma.outreachRun.create({
    data: {
      userId,
      query,
      status: "ready",
      sourceMode: "website",
      notice: "",
      judgment: "",
      whyNote: "",
    },
  });

  const brands = [];
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    const needContact = !r.email && !r.phone;
    const hints = presenceHints(r);
    const opened = r.openedPages.length;
    const who =
      r.status === "ok"
        ? `${r.description || `打开了 ${r.host} 的公开页面。`}（打开了 ${opened} 个页面）`
        : r.note;
    let why: string;
    if (r.status !== "ok") {
      why = r.note;
    } else if (needContact) {
      why = `打开了 ${opened} 个公开页面，没有找到页面上写出的邮箱或手机号。标为待补全，没有编造。`;
    } else {
      const parts = [
        r.email ? `邮箱写在 ${r.emailSource}` : "",
        r.phone ? `手机号写在 ${r.phoneSource}` : "",
      ].filter(Boolean);
      why = `联系方式来自官网页面上真实写出的内容：${parts.join("；")}。`;
    }
    // 打开过的页面作为来源；没打开的保留用户贴的网址，方便自己点开核对
    const sources = r.openedPages.length ? r.openedPages : [r.inputUrl];
    const name = shortBrandName(r.name, r.host);
    const b = await prisma.outreachBrand.create({
      data: {
        runId: run.id,
        name,
        meta: r.host.replace(/^www\./, ""),
        who,
        why,
        sources,
        contactHint: hints.join(" · "),
        email: r.email,
        phone: r.phone,
        ...presenceData(r),
        needContact,
        suggestKeep: !needContact,
        isDemo: false,
        productImageUrl: r.productImageUrl,
        productImageSource: r.productImageSource,
        productKeywords: r.productKeywords,
        productNote: r.productNote,
        draftSubject: "",
        draftBody: "",
        draftEvidence: [],
        sortOrder: i,
        sendStatus: "none",
      },
    });
    if (!needContact) {
      const letter = writeFirstLetter({
        name,
        who,
        host: r.host,
        email: r.email,
        phone: r.phone,
        wechatId: r.wechatId,
        wechatNote: r.wechatNote,
        emailSource: r.emailSource,
        phoneSource: r.phoneSource,
      });
      await prisma.outreachBrand.update({
        where: { id: b.id },
        data: {
          draftSubject: r.email ? letter.subject : "WhatsApp 建联",
          draftBody: letter.body,
          draftEvidence: letter.evidence,
          sendStatus: "draft",
        },
      });
    }
    brands.push(await serializeBrand(b.id));
  }

  const openedSites = results.filter((r) => r.status === "ok").length;
  const withContact = brands.filter((b) => !b.needContact).length;
  const skipped = results.filter((r) => r.status === "skipped").length;
  const failed = results.filter((r) => r.status === "failed").length;
  const noticeParts = [
    `你贴了 ${urls.length} 个官网网址，打开了其中 ${openedSites} 个的公开页面。`,
    "邮箱和手机号只取页面上真实写出的，没找到的标成待补全，没有编造。",
  ];
  if (failed) noticeParts.push(`${failed} 个没能打开。`);
  if (skipped) noticeParts.push(`${skipped} 个是 LinkedIn 或 Instagram 链接，没有打开。`);
  const notice = noticeParts.join("");
  const judgment = `看了 ${urls.length} 个官网。其中 ${withContact} 个在页面上找到了联系方式。`;
  const whyNote = "来源链接是这次实际打开的页面，点开可以核对。";
  await prisma.outreachRun.update({
    where: { id: run.id },
    data: { notice, judgment, whyNote },
  });
  return {
    runId: run.id,
    query,
    sourceMode: "website",
    notice,
    judgment,
    whyNote,
    brands,
    focusBrandId: brands.find((b) => !b.needContact)?.id ?? brands[0]?.id ?? null,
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

  // 0) 贴的是品牌官网网址：打开公开页面，只读页面上真实写出的邮箱和手机号
  const siteUrls = extractWebsiteUrls(rawInput);
  if (siteUrls) {
    return fromWebsites(userId, siteUrls);
  }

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
        await writeSimpleDraft(b.id, row.name, Boolean(row.email), ["来自你贴进的名单"]);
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
        notice: "这些来自你库里已有的联系人。这次先用库里的记录，没有另外从网上新找。",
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
      if (!needContact) {
        await writeSimpleDraft(b.id, c.company || c.name, Boolean(c.email), ["来自库里已有的联系人"]);
      }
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

  // 演示问法直接走标明的演示品牌，避免和真实建联混在一起
  if (/演示/.test(parsed.query)) {
    return fromDemo(userId, parsed.query);
  }

  // 3) 一句话：去公开网页找品牌官网，打开后只读页面上写出的联系方式
  const searched = await fromPublicSearch(userId, parsed.query);
  if (searched) return searched;

  // 4) 公开搜索没有带回可核对的品牌：诚实说明。演示品牌只在明确的演示问法下出现。
  const useDemo = /宠物|独立站|护肤|美妆|DTC|品牌/i.test(parsed.query);

  if (!useDemo) {
    const run = await prisma.outreachRun.create({
      data: {
        userId,
        query: parsed.query,
        status: "ready",
        sourceMode: "none",
        notice:
          "这次没有从公开网页找回来可以核对的品牌。可以把名单或官网网址直接贴进同一个输入框，或点名一个库里的品牌。",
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

  return fromDemo(userId, parsed.query);
}

async function fromDemo(userId: string, query: string): Promise<StartResult> {
  const run = await prisma.outreachRun.create({
    data: {
      userId,
      query,
      status: "ready",
      sourceMode: "demo",
      notice:
        "下面是标明「演示品牌」的示例，用来走完建联流程。不会编造可发送邮箱，也不会当成真实品牌。",
      judgment: "找回来 6 个演示品牌。\n先谈青石宠物和山尾犬舍用品。",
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
        productImageUrl: null,
        productImageSource: null,
        productKeywords: d.meta
          .split(/[·•|\s]+/)
          .map((x) => x.trim())
          .filter((x) => x && x !== "独立站"),
        productNote: "演示品牌，没有真实官网产品图。",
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
    query,
    sourceMode: "demo",
    notice: run.notice,
    judgment: run.judgment,
    whyNote: run.whyNote,
    brands,
    focusBrandId: focus,
  };
}

function presenceHints(r: SiteLookup): string[] {
  return [
    r.email ? `官网写出的邮箱 ${r.email}` : "",
    r.phone ? `官网写出的手机号 ${r.phone}` : "",
    r.whatsappNote,
    r.wechatId ? `微信号 ${r.wechatId}` : r.wechatNote,
    r.socials.length ? `社媒：${r.socials.map((s) => s.label).join("、")}` : "",
  ].filter(Boolean);
}

function presenceData(r: SiteLookup) {
  return {
    whatsappStatus: r.whatsappStatus || "unknown",
    wechatId: r.wechatId,
    wechatNote: r.wechatNote || "",
    whatsappNote: r.whatsappNote || "",
    socials: r.socials || [],
  };
}

async function writeSimpleDraft(
  brandId: string,
  name: string,
  hasEmail: boolean,
  evidence: string[],
  facts?: { who?: string; host?: string; email?: string | null; phone?: string | null; wechatId?: string | null; wechatNote?: string }
) {
  const letter = writeFirstLetter({
    name,
    who: facts?.who,
    host: facts?.host,
    email: facts?.email,
    phone: facts?.phone,
    wechatId: facts?.wechatId,
    wechatNote: facts?.wechatNote,
  });
  await prisma.outreachBrand.update({
    where: { id: brandId },
    data: {
      draftSubject: hasEmail ? letter.subject : "WhatsApp 建联",
      draftBody: letter.body,
      draftEvidence: [...letter.evidence, ...evidence].filter(Boolean),
      sendStatus: "draft",
      suggestKeep: true,
    },
  });
}

async function libraryConflict(
  userId: string,
  name: string,
  email: string | null
): Promise<{ doNotContact: boolean; label: string } | null> {
  const or: Array<
    | { email: { equals: string; mode: "insensitive" } }
    | { company: { equals: string; mode: "insensitive" } }
    | { name: { equals: string; mode: "insensitive" } }
  > = [
    { company: { equals: name, mode: "insensitive" } },
    { name: { equals: name, mode: "insensitive" } },
  ];
  if (email) or.unshift({ email: { equals: email, mode: "insensitive" } });
  const contact = await prisma.contact.findFirst({
    where: { userId, OR: or },
  });
  if (!contact) return null;
  if (contact.doNotContact) return { doNotContact: true, label: contact.company || contact.name };
  return { doNotContact: false, label: contact.company || contact.name };
}

async function fromPublicSearch(userId: string, query: string): Promise<StartResult | null> {
  const outcome = await searchPublicWeb(query);
  if (!outcome.ok || !outcome.hits.length) return null;

  const lookups = await lookupBrandSites(outcome.hits.map((h) => h.url));
  const opened = lookups.filter((r) => r.status === "ok");
  if (!opened.length) return null;

  const run = await prisma.outreachRun.create({
    data: {
      userId,
      query,
      status: "ready",
      sourceMode: "search",
      notice: "",
      judgment: "",
      whyNote: "",
    },
  });

  const brands = [];
  let skippedKnown = 0;
  let skippedBlocked = 0;
  for (let i = 0; i < lookups.length; i++) {
    const r = lookups[i];
    const hit = outcome.hits[i];
    if (
      r.status === "skipped" ||
      isNonDtcTitle(r.name) ||
      isNonDtcTitle(r.description) ||
      isNonDtcTitle(hit?.title || "") ||
      isNonDtcTitle(hit?.snippet || "")
    ) {
      skippedBlocked += 1;
      continue;
    }
    const conflict = await libraryConflict(userId, r.name, r.email);
    if (conflict?.doNotContact) {
      skippedBlocked += 1;
      continue;
    }
    if (conflict) skippedKnown += 1;

    const created = await createBrandFromLookup(
      run.id,
      r,
      hit?.snippet || "",
      brands.length,
      conflict?.label,
      hit?.title || ""
    );
    brands.push(created);
  }

  if (!brands.length) {
    await prisma.outreachRun.delete({ where: { id: run.id } });
    return null;
  }

  const withContact = brands.filter((b) => !b.needContact);
  const first = withContact[0]?.name;
  const second = withContact[1]?.name;
  const judgment =
    withContact.length >= 2
      ? `找回来 ${brands.length} 个品牌。\n先谈${first}和${second}。`
      : withContact.length === 1
        ? `找回来 ${brands.length} 个品牌。\n先谈${first}。`
        : `找回来 ${brands.length} 个品牌，都还没有页面上写出的联系方式。`;
  const noticeParts = [
    `按你的话在公开网页里找，打开了 ${opened.length} 个品牌官网。`,
    "邮箱和手机号只取页面上真实写出的，没找到的标成待补全，没有编造。",
  ];
  if (skippedKnown) noticeParts.push(`${skippedKnown} 个库里已经有，已标明。`);
  if (skippedBlocked) noticeParts.push(`${skippedBlocked} 个按规则没有继续。`);
  const notice = noticeParts.join("");
  const whyNote = "来源链接是这次实际打开的页面，点开可以核对。";
  await prisma.outreachRun.update({
    where: { id: run.id },
    data: { notice, judgment, whyNote },
  });
  return {
    runId: run.id,
    query,
    sourceMode: "search",
    notice,
    judgment,
    whyNote,
    brands,
    focusBrandId: withContact[0]?.id ?? brands[0]?.id ?? null,
  };
}

async function createBrandFromLookup(
  runId: string,
  r: SiteLookup,
  snippet: string,
  sortOrder: number,
  knownLabel?: string,
  hitTitle = ""
) {
  const needContact = r.status !== "ok" || (!r.email && !r.phone);
  const hints = presenceHints(r);
  const opened = r.openedPages.length;
  const who =
    r.status === "ok"
      ? `${r.description || snippet || `打开了 ${r.host} 的公开页面。`}（打开了 ${opened} 个页面）`
      : r.note;
  let why: string;
  if (knownLabel) {
    why = `库里已有「${knownLabel}」。这次先标明，由你决定是否再联系。`;
  } else if (r.status !== "ok") {
    why = r.note;
  } else if (needContact) {
    why = `打开了 ${opened} 个公开页面，没有找到页面上写出的邮箱或手机号。标为待补全，没有编造。`;
  } else {
    const parts = [
      r.email ? `邮箱写在 ${r.emailSource}` : "",
      r.phone ? `手机号写在 ${r.phoneSource}` : "",
    ].filter(Boolean);
    why = `联系方式来自官网页面上真实写出的内容：${parts.join("；")}。`;
  }
  const sources = r.openedPages.length ? r.openedPages : [r.inputUrl];
  const pageName = r.status === "ok" ? shortBrandName(r.name, r.host) : "";
  const searchName = hitTitle ? shortBrandName(hitTitle, r.host) : "";
  const name =
    pageName && searchName
      ? pageName.length <= searchName.length
        ? pageName
        : searchName
      : pageName || searchName || shortBrandName(r.name, r.host);
  const b = await prisma.outreachBrand.create({
    data: {
      runId,
      name,
      meta: r.host.replace(/^www\./, ""),
      who,
      why,
      sources,
      contactHint: hints.join(" · "),
      email: r.email,
      phone: r.phone,
      ...presenceData(r),
      needContact,
      suggestKeep: !needContact && !knownLabel,
      isDemo: false,
      draftSubject: "",
      draftBody: "",
      draftEvidence: [],
      sortOrder,
      sendStatus: "none",
    },
  });
  if (!needContact) {
    await writeSimpleDraft(
      b.id,
      name,
      Boolean(r.email),
      [
        r.email ? `邮箱来自官网页面：${r.emailSource}` : "",
        r.phone ? `手机号来自官网页面：${r.phoneSource}` : "",
      ].filter(Boolean),
      {
        who,
        host: r.host,
        email: r.email,
        phone: r.phone,
        wechatId: r.wechatId,
        wechatNote: r.wechatNote,
      }
    );
  }
  return serializeBrand(b.id);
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
