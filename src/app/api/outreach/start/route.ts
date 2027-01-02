import { NextRequest, NextResponse } from "next/server";
import { requireUser, unauthorized } from "@/lib/tenant";
import { startOutreach } from "@/lib/outreach/start";

export async function POST(req: NextRequest) {
  const user = await requireUser();
  if (!user) return unauthorized();
  const body = await req.json().catch(() => ({}));
  const input = String(body.input || body.query || "").trim();
  if (!input) {
    return NextResponse.json({ error: "先说这次想找什么样的品牌，或把名单贴进同一个输入框" }, { status: 400 });
  }
  const result = await startOutreach(user.id, input);
  return NextResponse.json(result);
}
