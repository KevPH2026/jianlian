import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, unauthorized, notFound } from "@/lib/tenant";
import { DEMO_LETTERS } from "@/lib/outreach/demo-brands";

export async function POST(req: NextRequest) {
  const user = await requireUser();
  if (!user) return unauthorized();
  const body = await req.json().catch(() => ({}));
  const brandId = String(body.brandId || "");
  const decision = String(body.decision || "");
  const priority = Boolean(body.priority);
  if (!brandId || (decision !== "keep" && decision !== "drop" && decision !== "undo")) {
    return NextResponse.json({ error: "参数不对" }, { status: 400 });
  }
  const brand = await prisma.outreachBrand.findFirst({
    where: { id: brandId, run: { userId: user.id } },
  });
  if (!brand) return notFound();

  if (decision === "undo") {
    const updated = await prisma.outreachBrand.update({
      where: { id: brand.id },
      data: {
        decision: null,
        sendStatus: brand.sendStatus === "draft" ? "draft" : brand.sendStatus,
      },
    });
    return NextResponse.json({
      id: updated.id,
      decision: updated.decision,
      needContact: updated.needContact,
      draftSubject: updated.draftSubject,
      draftBody: updated.draftBody,
      sendStatus: updated.sendStatus,
      sortOrder: updated.sortOrder,
      label: "已撤回",
    });
  }

  let draftSubject = brand.draftSubject;
  let draftBody = brand.draftBody;
  let draftEvidence = brand.draftEvidence;
  let sendStatus = brand.sendStatus;
  let contactHint = brand.contactHint;
  let sortOrder = brand.sortOrder;

  if (decision === "keep") {
    if (priority) {
      const minRow = await prisma.outreachBrand.findFirst({
        where: { runId: brand.runId },
        orderBy: { sortOrder: "asc" },
        select: { sortOrder: true },
      });
      sortOrder = Math.min(brand.sortOrder, (minRow?.sortOrder ?? 0) - 1);
    }
    if (brand.needContact || (!brand.contactHint && !brand.email && !brand.phone)) {
      draftSubject = "";
      draftBody = "";
      draftEvidence = [];
      sendStatus = "none";
    } else if (!draftBody) {
      const L = DEMO_LETTERS[brand.name];
      if (L) {
        draftSubject = L.subject;
        draftBody = L.body;
        draftEvidence = L.evidence;
        contactHint = L.to || contactHint;
        sendStatus = "draft";
      }
    }
  }

  const updated = await prisma.outreachBrand.update({
    where: { id: brand.id },
    data: {
      decision,
      draftSubject,
      draftBody,
      draftEvidence,
      sendStatus: decision === "drop" ? "none" : sendStatus,
      contactHint,
      sortOrder,
    },
  });

  return NextResponse.json({
    id: updated.id,
    decision: updated.decision,
    needContact: updated.needContact,
    draftSubject: updated.draftSubject,
    draftBody: updated.draftBody,
    sendStatus: updated.sendStatus,
    sortOrder: updated.sortOrder,
    label:
      decision === "keep" && priority
        ? "优先谈"
        : decision === "keep" && updated.needContact
          ? "留下等补全"
          : decision === "keep"
            ? "留下"
            : "不留",
  });
}
