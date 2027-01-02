import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, unauthorized, notFound } from "@/lib/tenant";

export async function POST(req: NextRequest) {
  const user = await requireUser();
  if (!user) return unauthorized();
  const body = await req.json().catch(() => ({}));
  const brandId = String(body.brandId || "");
  const brand = await prisma.outreachBrand.findFirst({
    where: { id: brandId, run: { userId: user.id } },
  });
  if (!brand) return notFound();
  if (!brand.draftBody) {
    return NextResponse.json({ error: "还没有稿可重写" }, { status: 400 });
  }
  const who = (brand.who || "").replace(/（打开了 \d+ 个页面）/g, "").trim();
  const short = [
    "你好，",
    who ? `看到${brand.name}。${who.slice(0, 60)}` : `看到${brand.name}。`,
    "想问问你们现在独立站上，哪一块最想先解决。方便的话约 20 分钟。",
    "Kevin · dtc.lab",
  ].join("\n\n");
  const updated = await prisma.outreachBrand.update({
    where: { id: brand.id },
    data: { draftBody: short, sendStatus: "draft", noddedAt: null, noddedBody: null },
  });
  return NextResponse.json({
    id: updated.id,
    draftBody: updated.draftBody,
    draftSubject: updated.draftSubject,
  });
}
