/** 同一个输入框：一句话、贴名单、点名品牌。 */

export type ParsedInput =
  | { kind: "list"; rows: { name: string; company?: string; email?: string; note?: string }[] }
  | { kind: "query"; query: string };

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

/** 粗判是否像名单（多行、含邮箱、或 CSV 表头）。 */
export function looksLikeList(text: string): boolean {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length >= 2) {
    const withEmail = lines.filter((l) => EMAIL_RE.test(l)).length;
    if (withEmail >= 1) return true;
    if (/^(name|姓名|品牌|公司|company|email|邮箱)/i.test(lines[0])) return true;
    if (lines.length >= 3 && lines.every((l) => l.length < 80)) return true;
  }
  // 单行多个邮箱
  const emails = text.match(new RegExp(EMAIL_RE.source, "gi"));
  if (emails && emails.length >= 2) return true;
  return false;
}

export function parseOutreachInput(raw: string): ParsedInput {
  const text = raw.trim();
  if (!text) return { kind: "query", query: "" };
  if (!looksLikeList(text)) return { kind: "query", query: text };

  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows: { name: string; company?: string; email?: string; note?: string }[] = [];

  for (const line of lines) {
    if (/^(name|姓名|品牌|公司|company|email|邮箱)/i.test(line) && rows.length === 0) continue;
    const emailMatch = line.match(EMAIL_RE);
    const email = emailMatch ? emailMatch[0] : undefined;
    let rest = email ? line.replace(email, " ").replace(/[,<\t]+/g, " ").trim() : line;
    // CSV-ish: name, company, email
    const parts = line.includes(",")
      ? line.split(",").map((p) => p.trim()).filter(Boolean)
      : rest.split(/\s{2,}|\t/).map((p) => p.trim()).filter(Boolean);
    let name = "";
    let company = "";
    if (parts.length >= 2 && email && parts[parts.length - 1] === email) {
      name = parts[0];
      company = parts[1] !== email ? parts[1] : "";
    } else if (parts.length >= 1) {
      name = parts[0].replace(EMAIL_RE, "").trim() || parts[0];
      company = parts[1] && parts[1] !== email ? parts[1] : "";
    }
    name = (name || company || email || "").trim();
    if (!name) continue;
    rows.push({
      name,
      company: company || undefined,
      email: email || undefined,
      note: "来自你贴进的名单",
    });
  }

  if (!rows.length) return { kind: "query", query: text };
  return { kind: "list", rows };
}
