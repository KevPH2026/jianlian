import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin, requireUser, unauthorized } from "@/lib/tenant";
import { getOrCreateSetting } from "@/lib/whatsapp";
import { describeSmtpBinding } from "@/lib/outreach/channels";

export async function GET() {
  const user = await requireUser();
  if (!user) return unauthorized();
  const setting = await getOrCreateSetting(user.id);
  const smtp = describeSmtpBinding(setting);
  return NextResponse.json({
    canBind: user.role === "ADMIN",
    bound: smtp.bound,
    host: smtp.host,
    port: setting.smtpPort || "587",
    user: smtp.user,
    from: smtp.from,
    secure: setting.smtpSecure,
    hasPass: smtp.hasPass,
  });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireAdmin();
  if (error) return error;
  if (!user) return unauthorized();
  const body = await req.json().catch(() => ({}));
  const setting = await getOrCreateSetting(user.id);
  const host = body.host != null ? String(body.host).trim() : setting.smtpHost;
  const port = body.port != null ? String(body.port).trim() : setting.smtpPort;
  const smtpUser = body.user != null ? String(body.user).trim() : setting.smtpUser;
  const from = body.from != null ? String(body.from).trim() : setting.smtpFrom;
  const secure = body.secure != null ? Boolean(body.secure) : setting.smtpSecure;
  let smtpPass = setting.smtpPass;
  if (body.clearPass) smtpPass = "";
  else if (typeof body.pass === "string" && body.pass.length > 0) smtpPass = body.pass;

  const updated = await prisma.setting.update({
    where: { id: setting.id },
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
    canBind: true,
    bound: smtp.bound,
    host: smtp.host,
    port: updated.smtpPort,
    user: smtp.user,
    from: smtp.from,
    secure: updated.smtpSecure,
    hasPass: smtp.hasPass,
  });
}
