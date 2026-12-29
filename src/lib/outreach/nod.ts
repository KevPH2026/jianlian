import { createHash } from "crypto";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/mailer";
import { recordOutbound } from "@/lib/inbox";
import { getOrCreateSetting } from "@/lib/whatsapp";
import {
  buildWhatsAppLaunchUrls,
  describeSmtpBinding,
  whatsappLaunchGate,
  type WhatsAppStatus,
} from "@/lib/outreach/channels";

export function bodyFingerprint(body: string): string {
  const norm = body.replace(/\r\n/g, "\n").trim();
  return createHash("sha256").update(norm).digest("hex");
}

export type SendChannel = "email" | "whatsapp";

export type NodResult =
  | {
      ok: true;
      dryRun: boolean;
      message: string;
      brandId: string;
      sendStatus: string;
      channel: SendChannel;
      fromReply?: boolean;
      clearingFollowup?: boolean;
      /** WhatsApp：拉起本机，不等于系统已发出 */
      whatsappLaunch?: {
        appUrl: string;
        webUrl: string;
        warnUnknown: boolean;
        status: WhatsAppStatus;
      };
    }
  | { ok: false; error: string; status: number };

/**
 * 点头才发：必须已点头意图，且点头时正文 == 当前要发的正文。
 * 邮件：用管理员绑定的企业邮箱；未绑定则演练并说明。
 * WhatsApp：只返回本机拉起链接，不代发；拉起 ≠ 已发出。
 */
export async function nodAndSend(opts: {
  userId: string;
  brandId: string;
  body: string;
  subject?: string;
  channel?: SendChannel;
}): Promise<NodResult> {
  const channel: SendChannel = opts.channel === "whatsapp" ? "whatsapp" : "email";
  const brand = await prisma.outreachBrand.findFirst({
    where: { id: opts.brandId, run: { userId: opts.userId } },
    include: { run: true },
  });
  if (!brand) return { ok: false, error: "不存在", status: 404 };

  if (brand.decision !== "keep") {
    if (brand.needContact && channel === "email") {
      return { ok: false, error: "还没有可靠联系方式，补全前不发", status: 400 };
    }
    await prisma.outreachBrand.update({
      where: { id: brand.id },
      data: { decision: "keep" },
    });
  }

  if (brand.sendStatus === "sent" ||
    brand.sendStatus === "waiting" ||
    brand.sendStatus === "wa_ready" ||
    brand.sendStatus === "booked" ||
    brand.sendStatus === "handed_off"
  ) {
    return { ok: false, error: "已经点头过了", status: 400 };
  }

  const clearingFollowup = brand.sendStatus === "followup";
  const fromReply = brand.sendStatus === "replied";

  const body = opts.body.replace(/\r\n/g, "\n").trim();
  const subject = (opts.subject ?? brand.draftSubject).trim();
  if (!body) return { ok: false, error: "缺少正文", status: 400 };
  if (channel === "email" && !subject) {
    return { ok: false, error: "缺少主题", status: 400 };
  }

  const noddedBody = body;

  if (channel === "whatsapp") {
    return nodWhatsApp({
      userId: opts.userId,
      brand,
      body,
      subject,
      noddedBody,
      fromReply,
      clearingFollowup,
    });
  }

  return nodEmail({
    userId: opts.userId,
    brand,
    body,
    subject,
    noddedBody,
    fromReply,
    clearingFollowup,
  });
}

async function nodEmail(opts: {
  userId: string;
  brand: {
    id: string;
    email: string | null;
    contactId: string | null;
    isDemo: boolean;
    needContact: boolean;
    contactHint: string;
  };
  body: string;
  subject: string;
  noddedBody: string;
  fromReply: boolean;
  clearingFollowup: boolean;
}): Promise<NodResult> {
  const { brand, body, subject, noddedBody, fromReply, clearingFollowup } = opts;

  if (brand.needContact || (!brand.email && !brand.contactHint)) {
    return { ok: false, error: "还没有可靠联系方式，补全前不发", status: 400 };
  }

  const hasRealEmail = Boolean(brand.email && brand.email.includes("@"));
  const setting = await getOrCreateSetting(opts.userId);
  const smtp = describeSmtpBinding(setting);

  const baseData = {
    draftBody: body,
    draftSubject: subject,
    noddedAt: new Date(),
    noddedBody,
    sendStatus: "waiting" as string,
    dryRun: true,
    sendChannel: "email",
    ...(clearingFollowup ? { followupBody: "" } : {}),
  };

  if (!hasRealEmail) {
    await prisma.outreachBrand.update({ where: { id: brand.id }, data: baseData });
    return {
      ok: true,
      dryRun: true,
      channel: "email",
      message: brand.isDemo
        ? "已点头。这是演示品牌，没有可发送的真实邮箱，没有真的发出。"
        : "已点头。还没有可靠邮箱，没有真的发出。",
      brandId: brand.id,
      sendStatus: "waiting",
      fromReply,
      clearingFollowup,
    };
  }

  if (!smtp.bound) {
    await prisma.outreachBrand.update({ where: { id: brand.id }, data: baseData });
    if (brand.contactId) {
      await recordOutbound({
        contactId: brand.contactId,
        channel: "email",
        subject,
        body,
        dryRun: true,
        userId: opts.userId,
      });
    }
    return {
      ok: true,
      dryRun: true,
      channel: "email",
      message: "已点头。还没有绑定企业邮箱，这封没有真的发出。请管理员在账号里绑好企业邮箱后再发。",
      brandId: brand.id,
      sendStatus: "waiting",
      fromReply,
      clearingFollowup,
    };
  }

  const result = await sendEmail({
    to: brand.email!,
    subject,
    body,
    userId: opts.userId,
  });

  if (!result.ok) {
    return { ok: false, error: result.error || "发送失败", status: 502 };
  }

  if (result.dryRun || result.unbound) {
    await prisma.outreachBrand.update({ where: { id: brand.id }, data: baseData });
    return {
      ok: true,
      dryRun: true,
      channel: "email",
      message: "已点头。企业邮箱未就绪，这封没有真的发出。",
      brandId: brand.id,
      sendStatus: "waiting",
      fromReply,
      clearingFollowup,
    };
  }

  await prisma.outreachBrand.update({
    where: { id: brand.id },
    data: {
      draftBody: result.body,
      draftSubject: result.subject,
      noddedAt: new Date(),
      noddedBody: result.body,
      sendStatus: "sent",
      dryRun: false,
      sendChannel: "email",
      ...(clearingFollowup ? { followupBody: "" } : {}),
    },
  });

  if (brand.contactId) {
    await recordOutbound({
      contactId: brand.contactId,
      channel: "email",
      subject: result.subject,
      body: result.body,
      dryRun: false,
      userId: opts.userId,
    });
  }

  return {
    ok: true,
    dryRun: false,
    channel: "email",
    message: "已点头，已用绑定的企业邮箱发出。",
    brandId: brand.id,
    sendStatus: "sent",
    fromReply,
    clearingFollowup,
  };
}

async function nodWhatsApp(opts: {
  userId: string;
  brand: {
    id: string;
    phone: string | null;
    whatsappStatus: string;
    isDemo: boolean;
    contactId: string | null;
  };
  body: string;
  subject: string;
  noddedBody: string;
  fromReply: boolean;
  clearingFollowup: boolean;
}): Promise<NodResult> {
  const { brand, body, subject, noddedBody, fromReply, clearingFollowup } = opts;
  const gate = whatsappLaunchGate({ phone: brand.phone, whatsappStatus: brand.whatsappStatus });
  if (!gate.ok) {
    return { ok: false, error: gate.reason, status: 400 };
  }

  const urls = buildWhatsAppLaunchUrls({ phoneDigits: gate.phoneDigits, text: noddedBody });

  await prisma.outreachBrand.update({
    where: { id: brand.id },
    data: {
      draftBody: body,
      draftSubject: subject || brand.phone || "",
      noddedAt: new Date(),
      noddedBody,
      sendStatus: "wa_ready",
      dryRun: true,
      sendChannel: "whatsapp",
      ...(clearingFollowup ? { followupBody: "" } : {}),
    },
  });

  if (brand.contactId) {
    await recordOutbound({
      contactId: brand.contactId,
      channel: "whatsapp",
      body: noddedBody,
      dryRun: true,
      userId: opts.userId,
    });
  }

  const warn = gate.warnUnknown
    ? "还不知道这个号是否开通了 WhatsApp。"
    : "";
  return {
    ok: true,
    dryRun: true,
    channel: "whatsapp",
    message: `已点头。消息已带到 WhatsApp，需要你自己点发送。${warn}拉起不等于系统已经发出。`,
    brandId: brand.id,
    sendStatus: "wa_ready",
    fromReply,
    clearingFollowup,
    whatsappLaunch: {
      appUrl: urls.appUrl,
      webUrl: urls.webUrl,
      warnUnknown: gate.warnUnknown,
      status: gate.status,
    },
  };
}

/** 未点头不得发出：供测试与守卫。 */
export function assertNoddedBeforeSend(input: {
  noddedAt: Date | null;
  noddedBody: string | null;
  bodyToSend: string;
}): { ok: true } | { ok: false; reason: string } {
  if (!input.noddedAt || !input.noddedBody) {
    return { ok: false, reason: "未点头" };
  }
  if (bodyFingerprint(input.noddedBody) !== bodyFingerprint(input.bodyToSend)) {
    return { ok: false, reason: "正文与点头时不一致" };
  }
  return { ok: true };
}
