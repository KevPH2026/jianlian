import { NextRequest, NextResponse } from "next/server";
import { requireUser, unauthorized } from "@/lib/tenant";
import { nodAndSend, type SendChannel } from "@/lib/outreach/nod";

export async function POST(req: NextRequest) {
  const user = await requireUser();
  if (!user) return unauthorized();
  const body = await req.json().catch(() => ({}));
  const brandId = String(body.brandId || "");
  const text = String(body.body || "");
  const subject = body.subject != null ? String(body.subject) : undefined;
  const channel: SendChannel = body.channel === "whatsapp" ? "whatsapp" : "email";
  if (!brandId || !text) {
    return NextResponse.json({ error: "缺少稿或品牌" }, { status: 400 });
  }
  const result = await nodAndSend({
    userId: user.id,
    brandId,
    body: text,
    subject,
    channel,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result);
}
