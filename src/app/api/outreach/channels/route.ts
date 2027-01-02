import { NextResponse } from "next/server";
import { requireUser, unauthorized } from "@/lib/tenant";
import { getOrCreateSetting } from "@/lib/whatsapp";
import { describeSmtpBinding } from "@/lib/outreach/channels";

/** 销售只读：自己的企业邮箱是否已由管理员绑定。WhatsApp 走本机拉起，不代发。 */
export async function GET() {
  const user = await requireUser();
  if (!user) return unauthorized();
  const setting = await getOrCreateSetting(user.id);
  const smtp = describeSmtpBinding(setting);
  return NextResponse.json({
    email: {
      bound: smtp.bound,
      host: smtp.host,
      from: smtp.from,
      user: smtp.user,
      hasPass: smtp.hasPass,
    },
    whatsapp: {
      mode: "local_launch",
      note: "点头后拉起本机 WhatsApp，把已点头的稿带过去，需要你自己点发送。不代发。",
    },
  });
}
