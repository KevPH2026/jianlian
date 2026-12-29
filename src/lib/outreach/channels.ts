import { digitsPhone } from "@/lib/utils";

/** WhatsApp 开通状态：未知 / 已确认开通 / 已确认未开通 */
export type WhatsAppStatus = "unknown" | "confirmed" | "not_on_whatsapp";

export function normalizeWhatsAppStatus(raw?: string | null): WhatsAppStatus {
  if (raw === "confirmed") return "confirmed";
  if (raw === "not_on_whatsapp") return "not_on_whatsapp";
  return "unknown";
}

/**
 * 拉起本机 WhatsApp 的门槛。
 * - 没有手机号：不能拉起
 * - 已确认未开通：不能拉起
 * - 未知：可以拉起，但必须标明还不知道是否开通
 * - 已确认开通：可以拉起
 */
export function whatsappLaunchGate(input: {
  phone?: string | null;
  whatsappStatus?: string | null;
}): { ok: true; status: WhatsAppStatus; phoneDigits: string; warnUnknown: boolean } | { ok: false; reason: string; status: WhatsAppStatus } {
  const status = normalizeWhatsAppStatus(input.whatsappStatus);
  const phoneDigits = digitsPhone(input.phone);
  if (!phoneDigits) {
    return { ok: false, reason: "还不知道手机号", status };
  }
  if (status === "not_on_whatsapp") {
    return { ok: false, reason: "已确认这个号未开通 WhatsApp，不能拉起", status };
  }
  return {
    ok: true,
    status,
    phoneDigits,
    warnUnknown: status === "unknown",
  };
}

/** 生成本机 WhatsApp 与网页备用链接。text 必须是已点头的正文。 */
export function buildWhatsAppLaunchUrls(input: {
  phoneDigits: string;
  text: string;
}): { appUrl: string; webUrl: string } {
  const phone = input.phoneDigits.replace(/^\+/, "");
  const encoded = encodeURIComponent(input.text);
  return {
    appUrl: `whatsapp://send?phone=${phone}&text=${encoded}`,
    webUrl: `https://wa.me/${phone}?text=${encoded}`,
  };
}

export type SmtpBinding = {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
  secure: boolean;
};

export function smtpBindingFromSetting(row: {
  smtpHost?: string | null;
  smtpPort?: string | null;
  smtpUser?: string | null;
  smtpPass?: string | null;
  smtpFrom?: string | null;
  smtpSecure?: boolean | null;
} | null | undefined): SmtpBinding | null {
  const host = (row?.smtpHost || "").trim();
  if (!host) return null;
  const port = Number(row?.smtpPort || 587);
  return {
    host,
    port: Number.isFinite(port) && port > 0 ? port : 587,
    user: (row?.smtpUser || "").trim(),
    pass: row?.smtpPass || "",
    from: (row?.smtpFrom || "").trim(),
    secure: Boolean(row?.smtpSecure) || port === 465,
  };
}

export function describeSmtpBinding(row: {
  smtpHost?: string | null;
  smtpFrom?: string | null;
  smtpUser?: string | null;
  smtpPass?: string | null;
} | null | undefined): {
  bound: boolean;
  host: string;
  from: string;
  user: string;
  hasPass: boolean;
} {
  const host = (row?.smtpHost || "").trim();
  return {
    bound: Boolean(host),
    host,
    from: (row?.smtpFrom || "").trim(),
    user: (row?.smtpUser || "").trim(),
    hasPass: Boolean(row?.smtpPass),
  };
}

/** 从名单行里抠手机号（不编造）。 */
const PHONE_RE =
  /(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{2,4}\)?[\s-]?)?\d{7,11}|\b1[3-9]\d{9}\b/g;

export function extractPhoneFromLine(line: string): string | undefined {
  const withoutEmail = line.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, " ");
  const matches = withoutEmail.match(PHONE_RE) || [];
  for (const m of matches) {
    const d = digitsPhone(m);
    if (d.length === 11 && d.startsWith("1")) return d;
    if (d.length >= 8 && d.length <= 15) return d;
  }
  return undefined;
}

export function whatsappStatusLabel(status: WhatsAppStatus): string {
  if (status === "confirmed") return "已确认开通 WhatsApp";
  if (status === "not_on_whatsapp") return "已确认未开通 WhatsApp";
  return "还不知道是否开通了 WhatsApp";
}
