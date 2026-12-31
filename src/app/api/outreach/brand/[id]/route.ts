import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, unauthorized, notFound } from "@/lib/tenant";
import { buildHandoffBrief, extractBookingNote } from "@/lib/outreach/demo-brands";
import { shortBrandName } from "@/lib/outreach/brand-name";
import { serializeBrandRecord } from "@/lib/outreach/desk";
import { isGenericDraft, readReply, writeFirstLetter, writeFollowupLetter, writeReplyLetter } from "@/lib/outreach/letters";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) return unauthorized();
  const { id } = await ctx.params;
  const b = await prisma.outreachBrand.findFirst({
    where: { id, run: { userId: user.id } },
  });
  if (!b) return notFound();
  const shortName = shortBrandName(b.name, b.meta);
  if (!b.isDemo && shortName !== b.name) {
    const renamed = await prisma.outreachBrand.update({
      where: { id: b.id },
      data: {
        name: shortName,
        draftSubject: b.draftSubject.includes(b.name) ? b.draftSubject.split(b.name).join(shortName) : b.draftSubject,
        draftBody: b.draftBody.includes(b.name) ? b.draftBody.split(b.name).join(shortName) : b.draftBody,
        replyDraft: b.replyDraft.includes(b.name) ? b.replyDraft.split(b.name).join(shortName) : b.replyDraft,
        replyFrom: b.replyFrom.includes(b.name) ? b.replyFrom.split(b.name).join(shortName) : b.replyFrom,
      },
    });
    Object.assign(b, renamed);
  }
  if (b.replyFrom && b.name && b.replyFrom !== b.name && b.replyFrom.startsWith(b.name)) {
    const fixedFrom = await prisma.outreachBrand.update({
      where: { id: b.id },
      data: { replyFrom: b.name },
    });
    Object.assign(b, fixedFrom);
  }
  if (b.replySnippet && ["replied", "booked", "handed_off"].includes(b.sendStatus)) {
    const parsed = readReply(b.replySnippet);
    const nextSubject = b.sendStatus === "replied" && !/^回复：/.test(b.draftSubject) ? `回复：${b.name}` : b.draftSubject;
    const nextNote = parsed.bookingNote || b.bookingNote;
    const nextRead = parsed.read || b.replyRead;
    const noteChanged = Boolean(parsed.bookingNote && parsed.bookingNote !== b.bookingNote);
    const readChanged = Boolean(parsed.read && parsed.read !== b.replyRead);
    const subjectChanged = nextSubject !== b.draftSubject;
    if (noteChanged || readChanged || subjectChanged) {
      const nextBrief =
        (b.sendStatus === "booked" || b.sendStatus === "handed_off") && (noteChanged || readChanged)
          ? buildHandoffBrief({
              name: b.name,
              meta: b.meta,
              isDemo: b.isDemo,
              contactHint: b.contactHint,
              who: b.who,
              why: b.why,
              replySnippet: b.replySnippet,
              replyRead: nextRead,
              bookingNote: nextNote,
            })
          : b.handoffBrief;
      const updated = await prisma.outreachBrand.update({
        where: { id: b.id },
        data: {
          draftSubject: nextSubject,
          bookingNote: nextNote,
          replyRead: nextRead,
          handoffBrief: nextBrief,
        },
      });
      return NextResponse.json(serializeBrandRecord(updated));
    }
  }
  if (!b.isDemo && b.sendStatus === "draft" && isGenericDraft(b.draftBody) && !b.needContact) {
    const letter = writeFirstLetter({
      name: b.name,
      who: b.who,
      host: b.meta,
      email: b.email,
      phone: b.phone,
      wechatId: b.wechatId,
      wechatNote: b.wechatNote,
    });
    const updated = await prisma.outreachBrand.update({
      where: { id: b.id },
      data: {
        draftSubject: b.email ? letter.subject : b.draftSubject || "WhatsApp 建联",
        draftBody: letter.body,
        draftEvidence: letter.evidence,
      },
    });
    return NextResponse.json(serializeBrandRecord(updated));
  }
  return NextResponse.json(serializeBrandRecord(b));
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

  if (action === "fillContact") {
    const email = typeof body.email === "string" ? body.email.trim() : "";
    const phone = typeof body.phone === "string" ? body.phone.trim() : "";
    const wechatId = typeof body.wechatId === "string" ? body.wechatId.trim() : "";
    if (!email && !phone && !wechatId) {
      return NextResponse.json({ error: "先填你在官网或对方回复里核对到的联系方式，不要编造" }, { status: 400 });
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "邮箱格式不对" }, { status: 400 });
    }
    const nextEmail = email || brand.email;
    const nextPhone = phone || brand.phone;
    const nextWechat = wechatId || brand.wechatId;
    const filled = [
      email ? `你补上的邮箱 ${email}` : "",
      phone ? `你补上的手机号 ${phone}` : "",
      wechatId ? `你补上的微信号 ${wechatId}` : "",
    ].filter(Boolean);
    const hints = [brand.contactHint, ...filled].filter(Boolean);
    let draftSubject = brand.draftSubject;
    let draftBody = brand.draftBody;
    let draftEvidence = brand.draftEvidence;
    let sendStatus = brand.sendStatus;
    if (!draftBody && (nextEmail || nextPhone || nextWechat)) {
      const letter = writeFirstLetter({
        name: brand.name,
        who: brand.who,
        host: brand.meta,
        wechatNote: brand.wechatNote,
      });
      draftSubject = nextEmail ? letter.subject : nextPhone ? "WhatsApp 建联" : "微信建联";
      draftBody = letter.body;
      draftEvidence = [...letter.evidence, ...filled];
      sendStatus = "draft";
    }
    const updated = await prisma.outreachBrand.update({
      where: { id },
      data: {
        email: nextEmail,
        phone: nextPhone,
        wechatId: nextWechat,
        contactHint: hints.join(" · "),
        needContact: !(nextEmail || nextPhone),
        suggestKeep: true,
        decision: brand.decision || "keep",
        draftSubject,
        draftBody,
        draftEvidence,
        sendStatus,
        why: brand.why
          ? `${brand.why} 联系方式由你补上，系统没有编造：${filled.join("；")}。`
          : `联系方式由你补上，系统没有编造：${filled.join("；")}。`,
      },
    });
    return NextResponse.json(serializeBrandRecord(updated));
  }

  if (action === "logReply") {
    const snippet = typeof body.snippet === "string" ? body.snippet.trim() : "";
    if (!snippet) {
      return NextResponse.json({ error: "先贴上对方回复的原文" }, { status: 400 });
    }
    if (!["waiting", "sent", "followup", "wa_ready"].includes(brand.sendStatus)) {
      return NextResponse.json({ error: "这封还没点头发出，不能登记回复" }, { status: 400 });
    }
    const drafted = writeReplyLetter({ name: brand.name, snippet });
    const updated = await prisma.outreachBrand.update({
      where: { id },
      data: {
        sendStatus: "replied",
        replyFrom: typeof body.from === "string" && body.from.trim() ? body.from.trim() : brand.name,
        replySnippet: snippet,
        replyRead: drafted.read,
        replyDraft: drafted.draft,
        bookingNote: drafted.bookingNote,
        followupBody: "",
        draftSubject: `回复：${brand.name}`,
      },
    });
    return NextResponse.json(serializeBrandRecord(updated));
  }

  if (action === "prepareFollowup") {
    if (!["waiting", "sent", "wa_ready"].includes(brand.sendStatus)) {
      return NextResponse.json({ error: "只有已经点头、还在等回复的品牌才能准备跟进稿" }, { status: 400 });
    }
    const letter = writeFollowupLetter({ name: brand.name, firstSubject: brand.draftSubject });
    const updated = await prisma.outreachBrand.update({
      where: { id },
      data: {
        sendStatus: "followup",
        followupBody: letter.body,
        draftSubject: letter.subject,
        replyFrom: "",
        replySnippet: "",
        replyRead: "",
        replyDraft: "",
      },
    });
    return NextResponse.json(serializeBrandRecord(updated));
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
