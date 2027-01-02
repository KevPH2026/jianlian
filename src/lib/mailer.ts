import nodemailer from "nodemailer";
import { prisma } from "./prisma";
import { interpolateTemplate } from "./template";
import { smtpBindingFromSetting, type SmtpBinding } from "./outreach/channels";

/** 环境级 SMTP（遗留兜底；销售发信优先用管理员绑定的企业邮箱）。 */
export function smtpConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_HOST.trim());
}

export function getFromAddress(): string {
  return process.env.SMTP_FROM || "建联 <noreply@jianlian.local>";
}

function envSmtpBinding(): SmtpBinding | null {
  if (!smtpConfigured()) return null;
  const port = Number(process.env.SMTP_PORT || 587);
  return {
    host: process.env.SMTP_HOST!.trim(),
    port: Number.isFinite(port) && port > 0 ? port : 587,
    user: (process.env.SMTP_USER || "").trim(),
    pass: process.env.SMTP_PASS || "",
    from: getFromAddress(),
    secure: String(process.env.SMTP_SECURE || "").toLowerCase() === "true" || port === 465,
  };
}

/** 优先取该销售被管理员绑定的企业邮箱；没有则不回落到环境 SMTP（避免串号）。 */
export async function getUserSmtpBinding(userId: string): Promise<SmtpBinding | null> {
  const row = await prisma.setting.findUnique({ where: { userId } });
  return smtpBindingFromSetting(row);
}

export function createTransportFromBinding(binding: SmtpBinding) {
  return nodemailer.createTransport({
    host: binding.host,
    port: binding.port,
    secure: binding.secure,
    auth: binding.user && binding.pass ? { user: binding.user, pass: binding.pass } : undefined,
  });
}

export function createTransport() {
  const binding = envSmtpBinding();
  if (!binding) return null;
  return createTransportFromBinding(binding);
}

export type SendEmailInput = {
  to: string;
  subject: string;
  body: string;
  vars?: { name?: string | null; company?: string | null; title?: string | null };
  /** 销售 userId：用其绑定的企业邮箱发。 */
  userId?: string;
};

export type SendEmailResult = {
  ok: boolean;
  dryRun: boolean;
  messageId?: string;
  error?: string;
  subject: string;
  body: string;
  from?: string;
  unbound?: boolean;
};

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const subject = interpolateTemplate(input.subject, input.vars || {});
  const body = interpolateTemplate(input.body, input.vars || {});

  let binding: SmtpBinding | null = null;
  if (input.userId) {
    binding = await getUserSmtpBinding(input.userId);
    if (!binding) {
      return {
        ok: true,
        dryRun: true,
        unbound: true,
        subject,
        body,
        error: "还没有绑定企业邮箱",
      };
    }
  } else {
    binding = envSmtpBinding();
    if (!binding) {
      return { ok: true, dryRun: true, unbound: true, subject, body };
    }
  }

  const transport = createTransportFromBinding(binding);
  const from = binding.from || getFromAddress();
  try {
    const info = await transport.sendMail({
      from,
      to: input.to,
      subject,
      text: body,
    });
    return { ok: true, dryRun: false, messageId: info.messageId, subject, body, from };
  } catch (err) {
    return {
      ok: false,
      dryRun: false,
      error: err instanceof Error ? err.message : String(err),
      subject,
      body,
      from,
    };
  }
}

export function hourlyLimit(): number {
  const n = Number(process.env.SEND_RATE_PER_HOUR || 20);
  return Number.isFinite(n) && n > 0 ? n : 20;
}
