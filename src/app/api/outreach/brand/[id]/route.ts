import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, unauthorized, notFound } from "@/lib/tenant";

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
  const data: { draftBody?: string; draftSubject?: string; sendStatus?: string; noddedAt?: null; noddedBody?: null } = {};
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
  const updated = await prisma.outreachBrand.update({ where: { id }, data });
  return NextResponse.json({
    id: updated.id,
    draftBody: updated.draftBody,
    draftSubject: updated.draftSubject,
    sendStatus: updated.sendStatus,
  });
}
