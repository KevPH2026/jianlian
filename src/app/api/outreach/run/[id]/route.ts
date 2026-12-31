import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, unauthorized, notFound } from "@/lib/tenant";
import { serializeBrandRecord } from "@/lib/outreach/desk";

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
    brands: run.brands.map((b) => serializeBrandRecord(b)),
  });
}
