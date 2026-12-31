import { prisma } from "@/lib/prisma";
import { shortBrandName } from "@/lib/outreach/brand-name";
import { writeReplyLetter } from "@/lib/outreach/letters";

const OPEN_STATUSES = ["waiting", "sent", "followup", "wa_ready"];

/** 对方回信进了联系人往来时，把还在等的建联品牌挪到「该回」。只根据原文起草，不自动发出。 */
export async function syncOutreachReply(opts: {
  userId: string;
  email?: string | null;
  snippet: string;
}): Promise<number> {
  const email = (opts.email || "").trim();
  const snippet = opts.snippet.replace(/\s+/g, " ").trim();
  if (!email || snippet.length < 2) return 0;
  const brands = await prisma.outreachBrand.findMany({
    where: {
      run: { userId: opts.userId },
      email: { equals: email, mode: "insensitive" },
      sendStatus: { in: OPEN_STATUSES },
    },
  });
  for (const brand of brands) {
    const name = shortBrandName(brand.name, brand.meta);
    const drafted = writeReplyLetter({ name, snippet });
    await prisma.outreachBrand.update({
      where: { id: brand.id },
      data: {
        name,
        sendStatus: "replied",
        replyFrom: email,
        replySnippet: snippet,
        replyRead: drafted.read,
        replyDraft: drafted.draft,
        bookingNote: drafted.bookingNote,
        followupBody: "",
        draftSubject: `回复：${name}`,
      },
    });
  }
  return brands.length;
}
