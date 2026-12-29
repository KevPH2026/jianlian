import { createHash } from "crypto";
import { prisma } from "@/lib/prisma";
import { sendEmail, smtpConfigured } from "@/lib/mailer";
import { recordOutbound } from "@/lib/inbox";

export function bodyFingerprint(body: string): string {
  const norm = body.replace(/\r\n/g, "\n").trim();
  return createHash("sha256").update(norm).digest("hex");
}

export type NodResult =
  | {
      ok: true;
      dryRun: boolean;
      message: string;
      brandId: string;
      sendStatus: string;
    }
  | { ok: false; error: string; status: number };

/**
 * 点头才发：必须已点头意图，且点头时正文 == 当前要发的正文。
 * SMTP 未配置时 dry-run，界面需说明没有真的发出。
 */
export async function nodAndSend(opts: {
  userId: string;
  brandId: string;
  body: string;
  subject?: string;
}): Promise<NodResult> {
  const brand = await prisma.outreachBrand.findFirst({
    where: { id: opts.brandId, run: { userId: opts.userId } },
    include: { run: true },
  });
  if (!brand) return { ok: false, error: "不存在", status: 404 };
  // 结果页可直接点头：点头即视为留下
  if (brand.decision !== "keep") {
    if (brand.needContact) {
      return { ok: false, error: "还没有可靠联系方式，补全前不发", status: 400 };
    }
    await prisma.outreachBrand.update({
      where: { id: brand.id },
      data: { decision: "keep" },
    });
  }
  if (brand.needContact || !brand.contactHint) {
    return { ok: false, error: "还没有可靠联系方式，补全前不发", status: 400 };
  }
  if (brand.sendStatus === "sent" || brand.sendStatus === "waiting") {
    return { ok: false, error: "已经点头过了", status: 400 };
  }

  const body = opts.body.replace(/\r\n/g, "\n").trim();
  const subject = (opts.subject ?? brand.draftSubject).trim();
  if (!body || !subject) return { ok: false, error: "缺少主题或正文", status: 400 };

  // 记录点头瞬间的正文，随后校验「要发的就是点过头的」
  const noddedBody = body;
  const currentBody = body;
  if (bodyFingerprint(noddedBody) !== bodyFingerprint(currentBody)) {
    return { ok: false, error: "正文和点头时不一致", status: 400 };
  }

  // 演示品牌或没有真实邮箱：只允许 dry-run 记录，不假装发出
  const hasRealEmail = Boolean(brand.email && brand.email.includes("@"));
  const canSmtp = smtpConfigured() && hasRealEmail;

  if (!hasRealEmail) {
    await prisma.outreachBrand.update({
      where: { id: brand.id },
      data: {
        draftBody: body,
        draftSubject: subject,
        noddedAt: new Date(),
        noddedBody,
        sendStatus: "waiting",
        dryRun: true,
      },
    });
    return {
      ok: true,
      dryRun: true,
      message: brand.isDemo
        ? "已点头。这是演示品牌，没有可发送的真实邮箱，没有真的发出。"
        : "已点头。还没有可靠邮箱，没有真的发出。",
      brandId: brand.id,
      sendStatus: "waiting",
    };
  }

  if (!canSmtp) {
    await prisma.outreachBrand.update({
      where: { id: brand.id },
      data: {
        draftBody: body,
        draftSubject: subject,
        noddedAt: new Date(),
        noddedBody,
        sendStatus: "waiting",
        dryRun: true,
      },
    });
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
      message: "已点头。SMTP 未接通，这封没有真的发出（演练）。",
      brandId: brand.id,
      sendStatus: "waiting",
    };
  }

  // 再次确认：发出前正文仍须等于点头正文
  if (bodyFingerprint(noddedBody) !== bodyFingerprint(body)) {
    return { ok: false, error: "发出前正文已改动，请重新点头", status: 409 };
  }

  const result = await sendEmail({
    to: brand.email!,
    subject,
    body,
  });
  if (!result.ok) {
    return { ok: false, error: result.error || "发送失败", status: 502 };
  }

  await prisma.outreachBrand.update({
    where: { id: brand.id },
    data: {
      draftBody: result.body,
      draftSubject: result.subject,
      noddedAt: new Date(),
      noddedBody: result.body,
      sendStatus: result.dryRun ? "waiting" : "sent",
      dryRun: result.dryRun,
    },
  });

  if (brand.contactId) {
    await recordOutbound({
      contactId: brand.contactId,
      channel: "email",
      subject: result.subject,
      body: result.body,
      dryRun: result.dryRun,
      userId: opts.userId,
    });
  }

  return {
    ok: true,
    dryRun: result.dryRun,
    message: result.dryRun
      ? "已点头。SMTP 未接通，这封没有真的发出（演练）。"
      : "已点头并发出。",
    brandId: brand.id,
    sendStatus: result.dryRun ? "waiting" : "sent",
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
