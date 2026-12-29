import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin, notFound } from "@/lib/tenant";
import { getOrCreateSetting } from "@/lib/whatsapp";
import { describeSmtpBinding } from "@/lib/outreach/channels";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  const { error } = await requireAdmin();
  if (error) return error;
  const { id } = await ctx.params;
  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, email: true, name: true },
  });
  if (!user) return notFound();
  const setting = await getOrCreateSetting(user.id);
  const smtp = describeSmtpBinding(setting);
  return NextResponse.json({
    user,
    smtp: {
      bound: smtp.bound,
      host: smtp.host,
      port: setting.smtpPort || "587",
      user: smtp.user,
      from: smtp.from,
      secure: setting.smtpSecure,
      hasPass: smtp.hasPass,
      // 密码不回显
    },
  });
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const { error } = await requireAdmin();
  if (error) return error;
  const { id } = await ctx.params;
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true } });
  if (!user) return notFound();

  const body = await req.json().catch(() => ({}));
  const setting = await getOrCreateSetting(user.id);

  const host = body.host != null ? String(body.host).trim() : setting.smtpHost;
  const port = body.port != null ? String(body.port).trim() : setting.smtpPort;
  const smtpUser = body.user != null ? String(body.user).trim() : setting.smtpUser;
  const from = body.from != null ? String(body.from).trim() : setting.smtpFrom;
  const secure =
    body.secure != null ? Boolean(body.secure) : setting.smtpSecure;
  // 空字符串表示不改密码；有值才更新；明确 clearPass 才清空
  let smtpPass = setting.smtpPass;
  if (body.clearPass) smtpPass = "";
  else if (typeof body.pass === "string" && body.pass.length > 0) smtpPass = body.pass;

  const updated = await prisma.setting.update({
    where: { userId: user.id },
    data: {
      smtpHost: host,
      smtpPort: port || "587",
      smtpUser,
      smtpPass,
      smtpFrom: from,
      smtpSecure: secure,
    },
  });

  const smtp = describeSmtpBinding(updated);
  return NextResponse.json({
    ok: true,
    smtp: {
      bound: smtp.bound,
      host: smtp.host,
      port: updated.smtpPort,
      user: smtp.user,
      from: smtp.from,
      secure: updated.smtpSecure,
      hasPass: smtp.hasPass,
    },
  });
}
