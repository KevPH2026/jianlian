import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, unauthorized, notFound } from "@/lib/tenant";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) return unauthorized();
  const { id } = await ctx.params;
  const run = await prisma.outreachRun.findFirst({
    where: { id, userId: user.id },
    include: { brands: { orderBy: { sortOrder: "asc" } } },
  });
  if (!run) return notFound();
  return NextResponse.json({
    runId: run.id,
    query: run.query,
    sourceMode: run.sourceMode,
    notice: run.notice,
    judgment: run.judgment,
    whyNote: run.whyNote,
    brands: run.brands.map((b) => ({
      id: b.id,
      name: b.name,
      meta: b.meta,
      who: b.who,
      why: b.why,
      sources: b.sources,
      contactHint: b.contactHint,
      email: b.email,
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
    })),
  });
}
