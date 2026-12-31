import { NextRequest, NextResponse } from "next/server";
import { requireUser, unauthorized } from "@/lib/tenant";
import { getPendingForUser } from "@/lib/outreach/start";
import { prisma } from "@/lib/prisma";
import { DEMO_FOLLOWUP, DEMO_REPLY } from "@/lib/outreach/demo-brands";

export async function GET() {
  const user = await requireUser();
  if (!user) return unauthorized();
  const pending = await getPendingForUser(user.id);
  const items: {
    kind: string;
    brandId: string;
    title: string;
    subtitle: string;
    isDemo: boolean;
  }[] = [];

  for (const b of pending.waitingReply) {
    items.push({
      kind: "reply",
      brandId: b.id,
      title: `${b.name} 回复了`,
      subtitle: "下一句已经起草好，等你点头。没点头不会发出。",
      isDemo: b.isDemo,
    });
  }
  for (const b of pending.followup) {
    items.push({
      kind: "followup",
      brandId: b.id,
      title: `${b.name} 一直没回，跟进稿等你点头`,
      subtitle: "到点不等于发出。点头之前这封不会发出。",
      isDemo: b.isDemo,
    });
  }
  for (const b of pending.needNod) {
    items.push({
      kind: "nod",
      brandId: b.id,
      title: `${b.name} 的稿等你点头`,
      subtitle: "你点头之前，一封都不会发出。",
      isDemo: b.isDemo,
    });
  }

  return NextResponse.json({ items: items.slice(0, 12) });
}

/**
 * 演示：模拟对方回复，或模拟到点跟进。
 * body.action = "reply" | "followup"（默认 reply）
 * 对方回复后，已准备的跟进稿作废。
 */
export async function POST(req: NextRequest) {
  const user = await requireUser();
  if (!user) return unauthorized();
  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "reply");

  if (action === "followup") {
    const brand = await prisma.outreachBrand.findFirst({
      where: {
        run: { userId: user.id },
        sendStatus: { in: ["waiting", "sent"] },
        isDemo: true,
        replySnippet: "",
      },
      orderBy: { updatedAt: "desc" },
    });
    if (!brand) {
      return NextResponse.json({ error: "没有可演示跟进的品牌（需要已点头、还在等回复的演示品牌）" }, { status: 404 });
    }
    const updated = await prisma.outreachBrand.update({
      where: { id: brand.id },
      data: {
        sendStatus: "followup",
        followupBody: DEMO_FOLLOWUP.body,
        draftSubject: DEMO_FOLLOWUP.subject,
        // 跟进不算回复；清空回复字段以免串屏
        replyFrom: "",
        replySnippet: "",
        replyRead: "",
        replyDraft: "",
      },
    });
    return NextResponse.json({
      action: "followup",
      brandId: updated.id,
      name: updated.name,
      followupBody: updated.followupBody,
      draftSubject: updated.draftSubject,
      isDemo: true,
    });
  }

  const brand = await prisma.outreachBrand.findFirst({
    where: {
      run: { userId: user.id },
      sendStatus: { in: ["waiting", "sent", "followup"] },
      isDemo: true,
    },
    orderBy: { updatedAt: "desc" },
  });
  if (!brand) {
    return NextResponse.json({ error: "没有可演示回复的品牌" }, { status: 404 });
  }
  // 对方回复后，已准备的跟进稿作废
  const updated = await prisma.outreachBrand.update({
    where: { id: brand.id },
    data: {
      sendStatus: "replied",
      replyFrom: DEMO_REPLY.from,
      replySnippet: DEMO_REPLY.snippet,
      replyRead: DEMO_REPLY.read,
      replyDraft: DEMO_REPLY.draft,
      followupBody: "",
      bookingNote: DEMO_REPLY.bookingNote || "",
    },
  });
  return NextResponse.json({
    action: "reply",
    brandId: updated.id,
    name: updated.name,
    replyFrom: updated.replyFrom,
    replySnippet: updated.replySnippet,
    replyRead: updated.replyRead,
    replyDraft: updated.replyDraft,
    bookingNote: updated.bookingNote,
    isDemo: true,
  });
}
