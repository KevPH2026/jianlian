/** 同一个输入框：一句话、贴名单、点名品牌。 */

import { extractPhoneFromLine } from "./channels";

export type ParsedRow = {
  name: string;
  company?: string;
  email?: string;
  phone?: string;
  note?: string;
};

export type ParsedInput =
  | { kind: "list"; rows: ParsedRow[] }
  | { kind: "query"; query: string };

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

/** 粗判是否像名单（多行、含邮箱/手机、或 CSV 表头）。 */
export function looksLikeList(text: string): boolean {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length >= 2) {
    const withEmail = lines.filter((l) => EMAIL_RE.test(l)).length;
    const withPhone = lines.filter((l) => Boolean(extractPhoneFromLine(l))).length;
    if (withEmail >= 1 || withPhone >= 1) return true;
    if (/^(name|姓名|品牌|公司|company|email|邮箱|手机|电话|phone)/i.test(lines[0])) return true;
    if (lines.length >= 3 && lines.every((l) => l.length < 80)) return true;
  }
  const emails = text.match(new RegExp(EMAIL_RE.source, "gi"));
  if (emails && emails.length >= 2) return true;
  // 单行含邮箱或手机也当名单（方便贴一条）
  if (lines.length === 1 && (EMAIL_RE.test(lines[0]) || extractPhoneFromLine(lines[0]))) {
    return true;
  }
  return false;
}

export function parseOutreachInput(raw: string): ParsedInput {
  const text = raw.trim();
  if (!text) return { kind: "query", query: "" };
  if (!looksLikeList(text)) return { kind: "query", query: text };

  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows: ParsedRow[] = [];

  for (const line of lines) {
    if (/^(name|姓名|品牌|公司|company|email|邮箱|手机|电话|phone)/i.test(line) && rows.length === 0) {
      continue;
    }
    const emailMatch = line.match(EMAIL_RE);
    const email = emailMatch ? emailMatch[0] : undefined;
    const phone = extractPhoneFromLine(line);

    const parts = line.includes(",")
      ? line.split(",").map((p) => p.trim()).filter(Boolean)
      : line.split(/\s{2,}|\t/).map((p) => p.trim()).filter(Boolean);

    const isContactPart = (p: string) => {
      if (email && (p === email || p.includes(email))) return true;
      if (phone && p.replace(/\D/g, "") === phone) return true;
      return false;
    };

    let name = "";
    let company = "";
    for (const p of parts) {
      if (isContactPart(p)) continue;
      if (!name) {
        name = p;
        continue;
      }
      if (!company) company = p;
    }
    name = (name || company || email || phone || "").trim();
    if (!name) continue;
    rows.push({
      name,
      company: company || undefined,
      email: email || undefined,
      phone: phone || undefined,
      note: "来自你贴进的名单",
    });
  }

  if (!rows.length) return { kind: "query", query: text };
  return { kind: "list", rows };
}
