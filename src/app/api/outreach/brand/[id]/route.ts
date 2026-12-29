import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, unauthorized, notFound } from "@/lib/tenant";
import { buildHandoffBrief, extractBookingNote } from "@/lib/outreach/demo-brands";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) return unauthorized();
  const { id } = await ctx.params;
  const b = await prisma.outreachBrand.findFirst({
    where: { id, run: { userId: user.id } },
  });
  if (!b) return notFound();
  return NextResponse.json(b);
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) return unauthorized();
  const { id } = await ctx.params;
  const brand = await prisma.outreachBrand.findFirst({
    where: { id, run: { userId: user.id } },
  });
  if (!brand) return notFound();
  const body = await req.json().catch(() => ({}));
  const action = typeof body.action === "string" ? body.action : "";

  if (action === "confirmBooking") {
    const note =
      (typeof body.bookingNote === "string" && body.bookingNote.trim()) ||
      brand.bookingNote ||
      extractBookingNote(brand.replyRead, brand.replyDraft);
    const brief = buildHandoffBrief({
      name: brand.name,
      meta: brand.meta,
      isDemo: brand.isDemo,
      contactHint: brand.contactHint,
      who: brand.who,
      why: brand.why,
      replySnippet: brand.replySnippet,
      replyRead: brand.replyRead,
      bookingNote: note,
    });
    const updated = await prisma.outreachBrand.update({
      where: { id },
      data: {
        sendStatus: "booked",
        bookingNote: note,
        handoffBrief: brief,
      },
    });
    return NextResponse.json({
      id: updated.id,
      sendStatus: updated.sendStatus,
      bookingNote: updated.bookingNote,
      handoffBrief: updated.handoffBrief,
    });
  }

  if (action === "confirmHandoff") {
    const brief =
      (typeof body.handoffBrief === "string" && body.handoffBrief.trim()) ||
      brand.handoffBrief ||
      buildHandoffBrief({
        name: brand.name,
        meta: brand.meta,
        isDemo: brand.isDemo,
        contactHint: brand.contactHint,
        who: brand.who,
        why: brand.why,
        replySnippet: brand.replySnippet,
        replyRead: brand.replyRead,
        bookingNote: brand.bookingNote,
      });
    const updated = await prisma.outreachBrand.update({
      where: { id },
      data: {
        sendStatus: "handed_off",
        handoffBrief: brief,
      },
    });
    return NextResponse.json({
      id: updated.id,
      sendStatus: updated.sendStatus,
      handoffBrief: updated.handoffBrief,
    });
  }

  if (action === "stopFollowup") {
    const updated = await prisma.outreachBrand.update({
      where: { id },
      data: {
        sendStatus: "waiting",
        followupBody: "",
      },
    });
    return NextResponse.json({
      id: updated.id,
      sendStatus: updated.sendStatus,
      followupBody: "",
    });
  }

  const data: {
    draftBody?: string;
    draftSubject?: string;
    sendStatus?: string;
    noddedAt?: null;
    noddedBody?: null;
    followupBody?: string;
  } = {};
  if (typeof body.draftBody === "string") {
    data.draftBody = body.draftBody;
    data.noddedAt = null;
    data.noddedBody = null;
    if (brand.sendStatus === "none") data.sendStatus = "draft";
  }
  if (typeof body.draftSubject === "string") {
    data.draftSubject = body.draftSubject;
    data.noddedAt = null;
    data.noddedBody = null;
  }
  if (typeof body.followupBody === "string") {
    data.followupBody = body.followupBody;
    data.noddedAt = null;
    data.noddedBody = null;
  }
  const updated = await prisma.outreachBrand.update({ where: { id }, data });
  return NextResponse.json({
    id: updated.id,
    draftBody: updated.draftBody,
    draftSubject: updated.draftSubject,
    sendStatus: updated.sendStatus,
    followupBody: updated.followupBody,
  });
}
