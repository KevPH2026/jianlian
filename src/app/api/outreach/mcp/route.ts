import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, unauthorized } from "@/lib/tenant";

/** 只存 MCP 地址，不存、不回显密钥。不真正连接。 */
export async function GET() {
  const user = await requireUser();
  if (!user) return unauthorized();
  const setting = await prisma.setting.findUnique({ where: { userId: user.id } });
  const url = (setting?.mcpEndpointUrl || "").trim();
  return NextResponse.json({
    connected: Boolean(url),
    endpointUrl: url ? maskUrl(url) : "",
    live: false,
    notice: url
      ? "已记下地址，但还没有真正连上任何工具。"
      : "现在还没有接上任何工具。",
  });
}

export async function POST(req: NextRequest) {
  const user = await requireUser();
  if (!user) return unauthorized();
  const body = await req.json().catch(() => ({}));
  const endpointUrl = String(body.endpointUrl || body.url || "").trim();
  if (body.token || body.secret || body.apiKey || body.authorization) {
    return NextResponse.json({ error: "不要在这里提交密钥" }, { status: 400 });
  }
  if (endpointUrl && !/^https?:\/\//i.test(endpointUrl) && !/^mcp:/i.test(endpointUrl)) {
    return NextResponse.json({ error: "请粘贴 MCP 地址（http/https 或 mcp:）" }, { status: 400 });
  }
  await prisma.setting.upsert({
    where: { userId: user.id },
    update: { mcpEndpointUrl: endpointUrl },
    create: {
      userId: user.id,
      mcpEndpointUrl: endpointUrl,
      brandName: "建联",
    },
  });
  return NextResponse.json({
    connected: Boolean(endpointUrl),
    endpointUrl: endpointUrl ? maskUrl(endpointUrl) : "",
    live: false,
    notice: endpointUrl
      ? "地址已记下。还没有真正连接，也不能绕过点头去发信。"
      : "已清空。",
  });
}

function maskUrl(url: string): string {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}/…`;
  } catch {
    return url.slice(0, 24) + (url.length > 24 ? "…" : "");
  }
}
