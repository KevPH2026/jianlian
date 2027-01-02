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
  productImageUrl: string | null;
  productKeywords: string[];
  decision: string | null;
  sortOrder: number;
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
  productImageUrl?: string | null;
  productKeywords?: string[];
  decision?: string | null;
  sortOrder?: number;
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
    productImageUrl: b.productImageUrl ?? null,
    productKeywords: b.productKeywords ?? [],
    decision: b.decision ?? null,
    sortOrder: b.sortOrder ?? 0,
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
  productImageUrl?: string | null;
  productKeywords?: string[];
  sortOrder?: number;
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
      subtitle: "对方回复了，下一句等你点头",
    };
  }
  if (b.sendStatus === "followup" && b.followupBody) {
    return {
      ...base,
      kind: "followup",
      title: `${b.name} 跟进稿等你点头`,
      subtitle: "跟进稿等你点头",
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
      subtitle: "第一封等你点头",
    };
  }
  if (b.sendStatus === "waiting" || b.sendStatus === "sent" || b.sendStatus === "wa_ready") {
    return {
      ...base,
      kind: "waiting",
      title: `${b.name} 已建联，在等回复`,
      subtitle: b.sendStatus === "wa_ready" ? "已带到 WhatsApp，在等回复" : "已建联，在等回复",
    };
  }
  if (b.needContact) {
    return {
      ...base,
      kind: "needContact",
      title: `${b.name} 待补全`,
      subtitle: "待补全，补全前不发",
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
    orderBy: [{ sortOrder: "asc" }, { updatedAt: "desc" }],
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
    reply: reply.slice(0, 20),
    followup: followup.slice(0, 20),
    nod: nod.slice(0, 20),
    waiting: waiting.slice(0, 20),
    needContact: needContact.slice(0, 20),
    booked: booked.slice(0, 20),
    handedOff: handedOff.slice(0, 20),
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
  productImageUrl?: string | null;
  productImageSource?: string | null;
  productKeywords?: string[];
  productNote?: string;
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
