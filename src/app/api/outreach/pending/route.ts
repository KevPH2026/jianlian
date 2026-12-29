import { NextResponse } from "next/server";
import { requireUser, unauthorized } from "@/lib/tenant";
import { getPendingForUser } from "@/lib/outreach/start";
import { prisma } from "@/lib/prisma";
import { DEMO_REPLY } from "@/lib/outreach/demo-brands";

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
      title: `${b.name} 到了跟进的时候`,
      subtitle: "跟进稿已起草，等你点头。到点不等于发出。",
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

  return NextResponse.json({ items: items.slice(0, 3) });
}

/** 给某个 waiting 的演示品牌塞一条回复（标明演示）。 */
export async function POST() {
  const user = await requireUser();
  if (!user) return unauthorized();
  const brand = await prisma.outreachBrand.findFirst({
    where: {
      run: { userId: user.id },
      sendStatus: { in: ["waiting", "sent"] },
      isDemo: true,
    },
    orderBy: { updatedAt: "desc" },
  });
  if (!brand) {
    return NextResponse.json({ error: "没有可演示回复的品牌" }, { status: 404 });
  }
  const updated = await prisma.outreachBrand.update({
    where: { id: brand.id },
    data: {
      sendStatus: "replied",
      replyFrom: DEMO_REPLY.from,
      replySnippet: DEMO_REPLY.snippet,
      replyRead: DEMO_REPLY.read,
      replyDraft: DEMO_REPLY.draft,
    },
  });
  return NextResponse.json({
    brandId: updated.id,
    name: updated.name,
    replyFrom: updated.replyFrom,
    replySnippet: updated.replySnippet,
    replyRead: updated.replyRead,
    replyDraft: updated.replyDraft,
    isDemo: true,
  });
}
