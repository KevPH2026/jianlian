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
  if (!brandId || (decision !== "keep" && decision !== "drop")) {
    return NextResponse.json({ error: "参数不对" }, { status: 400 });
  }
  const brand = await prisma.outreachBrand.findFirst({
    where: { id: brandId, run: { userId: user.id } },
  });
  if (!brand) return notFound();

  let draftSubject = brand.draftSubject;
  let draftBody = brand.draftBody;
  let draftEvidence = brand.draftEvidence;
  let sendStatus = brand.sendStatus;
  let contactHint = brand.contactHint;

  if (decision === "keep") {
    if (brand.needContact || !brand.contactHint) {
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
    },
  });

  return NextResponse.json({
    id: updated.id,
    decision: updated.decision,
    needContact: updated.needContact,
    draftSubject: updated.draftSubject,
    draftBody: updated.draftBody,
    sendStatus: updated.sendStatus,
    label: decision === "keep" && updated.needContact ? "留下等补全" : decision === "keep" ? "留下" : "不留",
  });
}
