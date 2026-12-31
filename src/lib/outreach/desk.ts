import { prisma } from "@/lib/prisma";
import { isNonDtcTitle, shortBrandName } from "@/lib/outreach/brand-name";
import { parseSocials } from "@/lib/outreach/social-presence";

export type DeskKind = "reply" | "followup" | "nod" | "waiting" | "needContact" | "booked" | "handedOff";

export type DeskItem = {
  kind: DeskKind;
  brandId: string;
  name: string;
  meta: string;
  title: string;
  subtitle: string;
  email: string | null;
  phone: string | null;
  wechatId: string | null;
  isDemo: boolean;
  sendStatus: string;
};

function serializeDeskBrand(b: {
  id: string;
  name: string;
  meta: string;
  email: string | null;
  phone: string | null;
  wechatId: string | null;
  isDemo: boolean;
  sendStatus: string;
}) {
  return {
    brandId: b.id,
    name: b.name,
    meta: b.meta,
    email: b.email,
    phone: b.phone,
    wechatId: b.wechatId,
    isDemo: b.isDemo,
    sendStatus: b.sendStatus,
  };
}

const KIND_RANK: Record<DeskKind, number> = {
  reply: 0,
  followup: 1,
  booked: 2,
  nod: 3,
  waiting: 4,
  needContact: 5,
  handedOff: 6,
};

function classifyDeskBrand(b: {
  id: string;
  name: string;
  meta: string;
  email: string | null;
  phone: string | null;
  wechatId: string | null;
  isDemo: boolean;
  sendStatus: string;
  replyDraft: string;
  followupBody: string;
  draftBody: string;
  needContact: boolean;
  decision: string | null;
  suggestKeep: boolean;
  dryRun: boolean;
  bookingNote: string;
  who: string;
}): DeskItem | null {
  if (
    (isNonDtcTitle(b.name) || isNonDtcTitle(b.who)) &&
    b.decision !== "keep" &&
    !["waiting", "sent", "replied", "followup", "booked", "handed_off", "wa_ready"].includes(b.sendStatus)
  ) {
    return null;
  }
  const named = { ...b, name: shortBrandName(b.name, b.meta) };
  const base = serializeDeskBrand(named);
  b = named;
  if (b.sendStatus === "handed_off") {
    return {
      ...base,
      kind: "handedOff",
      title: `${b.name} 已交接`,
      subtitle: b.bookingNote ? `约在${b.bookingNote}。交接说明已确认。` : "交接说明已确认。",
    };
  }
  if (b.sendStatus === "booked") {
    return {
      ...base,
      kind: "booked",
      title: `${b.name} 已约上，待交接`,
      subtitle: b.bookingNote ? `约在${b.bookingNote}。确认后交给后续提案。` : "已约上，交接说明等你确认。",
    };
  }
  if (b.sendStatus === "replied" && b.replyDraft) {
    return {
      ...base,
      kind: "reply",
      title: `${b.name} 回复了`,
      subtitle: "下一句已经起草好，等你点头。没点头不会发出。",
    };
  }
  if (b.sendStatus === "followup" && b.followupBody) {
    return {
      ...base,
      kind: "followup",
      title: `${b.name} 一直没回，跟进稿等你点头`,
      subtitle: "到点不等于发出。点头之前这封不会发出。",
    };
  }
  if (
    (b.sendStatus === "draft" || b.sendStatus === "none") &&
    b.draftBody &&
    !b.needContact &&
    (b.decision === "keep" || b.suggestKeep)
  ) {
    return {
      ...base,
      kind: "nod",
      title: `${b.name} 的第一封等你点头`,
      subtitle: "你点头之前，一封都不会发出。",
    };
  }
  if (b.sendStatus === "waiting" || b.sendStatus === "sent" || b.sendStatus === "wa_ready") {
    return {
      ...base,
      kind: "waiting",
      title: `${b.name} 已建联，在等回复`,
      subtitle: b.dryRun ? "这封没有真的发出。可以登记对方回复，或准备跟进稿。" : "对方回了就登记；一直没回就准备跟进稿。",
    };
  }
  if (b.needContact) {
    return {
      ...base,
      kind: "needContact",
      title: `${b.name} 还缺联系方式`,
      subtitle: /没能打开/.test(b.who)
        ? "官网这次没打开。没有编造，补全前不发。"
        : b.wechatId
          ? "官网写出了微信，但没写邮箱或手机。补全前不发邮件。"
          : "官网没写出邮箱或手机。没有编造，补全前不发。",
    };
  }
  return null;
}

export async function getDeskForUser(userId: string) {
  const brands = await prisma.outreachBrand.findMany({
    where: {
      run: { userId },
      OR: [{ decision: null }, { decision: { not: "drop" } }],
    },
    orderBy: { updatedAt: "desc" },
    take: 120,
  });

  const reply: DeskItem[] = [];
  const followup: DeskItem[] = [];
  const nod: DeskItem[] = [];
  const waiting: DeskItem[] = [];
  const needContact: DeskItem[] = [];
  const booked: DeskItem[] = [];
  const handedOff: DeskItem[] = [];
  const best = new Map<string, DeskItem>();

  for (const b of brands) {
    const item = classifyDeskBrand(b);
    if (!item) continue;
    const key = `${shortBrandName(b.name, b.meta).trim().toLowerCase()}|${(b.meta || "").trim().toLowerCase()}`;
    const prev = best.get(key);
    if (!prev || KIND_RANK[item.kind] < KIND_RANK[prev.kind]) {
      best.set(key, item);
    }
  }

  for (const item of best.values()) {
    if (item.kind === "reply") reply.push(item);
    else if (item.kind === "followup") followup.push(item);
    else if (item.kind === "nod") nod.push(item);
    else if (item.kind === "waiting") waiting.push(item);
    else if (item.kind === "needContact") needContact.push(item);
    else if (item.kind === "booked") booked.push(item);
    else if (item.kind === "handedOff") handedOff.push(item);
  }

  return {
    reply: reply.slice(0, 8),
    followup: followup.slice(0, 8),
    nod: nod.slice(0, 8),
    waiting: waiting.slice(0, 8),
    needContact: needContact.slice(0, 8),
    booked: booked.slice(0, 8),
    handedOff: handedOff.slice(0, 8),
    counts: {
      reply: reply.length,
      followup: followup.length,
      nod: nod.length,
      waiting: waiting.length,
      needContact: needContact.length,
      booked: booked.length,
      handedOff: handedOff.length,
    },
  };
}

export function serializeBrandRecord(b: {
  id: string;
  name: string;
  meta: string;
  who: string;
  why: string;
  sources: string[];
  contactHint: string;
  email: string | null;
  phone: string | null;
  whatsappStatus: string;
  wechatId: string | null;
  wechatNote: string;
  whatsappNote: string;
  socials: unknown;
  sendChannel: string;
  needContact: boolean;
  suggestKeep: boolean;
  decision: string | null;
  isDemo: boolean;
  draftSubject: string;
  draftBody: string;
  draftEvidence: string[];
  sendStatus: string;
  dryRun: boolean;
  replyFrom: string;
  replySnippet: string;
  replyRead: string;
  replyDraft: string;
  followupBody: string;
  bookingNote: string;
  handoffBrief: string;
  sortOrder: number;
}) {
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
