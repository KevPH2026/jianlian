/**
 * 登录本地建联，走真实接口和页面，再按 5 个销售角色打分。
 */
import { chromium } from "playwright";
import { scoreSalesAgents, type ProductEvidence } from "../src/lib/eval/sales-agents";

const BASE = process.env.JIANLIAN_BASE || "http://localhost:3000";
const EMAIL = process.env.JIANLIAN_EMAIL || "admin@jianlian.local";
const PASS = process.env.JIANLIAN_PASS || "admin12345";

function cookieHeader(jar: Map<string, string>) {
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

function absorb(jar: Map<string, string>, res: Response) {
  const raw = res.headers.getSetCookie?.() || [];
  for (const line of raw) {
    const part = line.split(";")[0];
    const i = part.indexOf("=");
    if (i > 0) jar.set(part.slice(0, i), part.slice(i + 1));
  }
}

async function login() {
  const jar = new Map<string, string>();
  const csrfRes = await fetch(`${BASE}/api/auth/csrf`);
  absorb(jar, csrfRes);
  const csrf = (await csrfRes.json()) as { csrfToken: string };
  const body = new URLSearchParams({
    csrfToken: csrf.csrfToken,
    email: EMAIL,
    password: PASS,
    callbackUrl: `${BASE}/home`,
    json: "true",
  });
  const res = await fetch(`${BASE}/api/auth/callback/credentials`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Cookie: cookieHeader(jar),
    },
    body,
    redirect: "manual",
  });
  absorb(jar, res);
  return jar;
}

async function api(jar: Map<string, string>, path: string, init?: RequestInit) {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      Cookie: cookieHeader(jar),
      ...(init?.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

async function readUi() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.locator('input[type="email"], input').first().fill(EMAIL);
  await page.locator('input[type="password"]').fill(PASS);
  await page.getByRole("button", { name: /登录|进入/ }).click();
  await page.waitForURL(/\/home/, { timeout: 15000 });
  await page.getByRole("heading", { name: "今天的建联" }).waitFor({ timeout: 15000 });
  await page.getByText("正在读取今天的建联。").waitFor({ state: "hidden", timeout: 15000 }).catch(() => undefined);
  await page.waitForTimeout(400);
  const homeText = await page.locator("body").innerText();
  const nod = page.getByRole("button", { name: /第一封等你点头|回复了|跟进稿等你点头/ }).first();
  let letterText = "";
  if (await nod.count()) {
    await nod.click();
    await page.getByText(/待你点头|下一句已起草|跟进/).first().waitFor({ timeout: 10000 }).catch(() => undefined);
    letterText = await page.locator("body").innerText();
    await page.getByRole("button", { name: /回建联台/ }).click();
    await page.getByRole("heading", { name: "今天的建联" }).waitFor({ timeout: 10000 });
    await page.getByText("正在读取今天的建联。").waitFor({ state: "hidden", timeout: 10000 }).catch(() => undefined);
  }
  const waiting = page.getByRole("button", { name: /在等回复|已建联/ }).first();
  let waitingText = "";
  if (await waiting.count()) {
    await waiting.click();
    await page.getByText("登记对方回复").waitFor({ timeout: 10000 }).catch(() => undefined);
    waitingText = await page.locator("body").innerText();
    await page.getByRole("button", { name: /回建联台/ }).click();
    await page.getByRole("heading", { name: "今天的建联" }).waitFor({ timeout: 10000 });
  } else {
    waitingText = letterText;
  }
  await page.getByPlaceholder(/开一轮新的建联/).fill("https://www.boqii.com/");
  await page.getByRole("button", { name: "开始建联" }).click();
  await page.getByRole("heading", { name: "这轮要建联的品牌" }).waitFor({ timeout: 30000 });
  const boardText = await page.locator("body").innerText();
  await page.getByRole("button", { name: "去写稿建联" }).click();
  await page.getByText("待你点头").waitFor({ timeout: 10000 }).catch(() => undefined);
  letterText = `${letterText}\n${boardText}\n${await page.locator("body").innerText()}`;
  await page.getByRole("button", { name: /回建联台/ }).click();
  await page.getByRole("heading", { name: "今天的建联" }).waitFor({ timeout: 10000 });
  await page.getByPlaceholder(/开一轮新的建联/).fill("演示流程 宠物用品品牌");
  await page.getByRole("button", { name: "开始建联" }).click();
  await page.getByText(/这轮要建联的品牌|这次没有找回来/).waitFor({ timeout: 45000 }).catch(() => undefined);
  const demoText = await page.locator("body").innerText();
  await browser.close();
  return { homeText: `${homeText}\n${demoText}`, letterText, waitingText };
}

async function main() {
  const jar = await login();
  const desk = await api(jar, "/api/outreach/desk");
  const smtp = await api(jar, "/api/outreach/smtp");
  const start = await api(jar, "/api/outreach/start", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ input: "https://www.boqii.com/" }),
  });
  const brand = start.data.brands?.[0];
  const opened = brand?.id ? await api(jar, `/api/outreach/brand/${brand.id}`) : { ok: false, status: 0, data: {} };

  let canLogRealReply = false;
  let canPrepareRealFollowup = false;
  let waitingStaysOnDesk = false;
  const targetId = opened.data?.id as string | undefined;
  if (targetId && opened.data.draftBody) {
    if (opened.data.sendStatus === "draft" || opened.data.sendStatus === "none") {
      await api(jar, "/api/outreach/nod", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brandId: targetId,
          body: opened.data.draftBody,
          subject: opened.data.draftSubject,
          channel: "email",
        }),
      });
    }
    const deskAfter = await api(jar, "/api/outreach/desk");
    waitingStaysOnDesk = Boolean(
      (deskAfter.data.waiting || []).some((x: { brandId: string }) => x.brandId === targetId) ||
        (deskAfter.data.reply || []).some((x: { brandId: string }) => x.brandId === targetId) ||
        (deskAfter.data.nod || []).some((x: { brandId: string }) => x.brandId === targetId)
    );
    const current = await api(jar, `/api/outreach/brand/${targetId}`);
    if (["waiting", "sent", "wa_ready"].includes(current.data.sendStatus)) {
      const follow = await api(jar, `/api/outreach/brand/${targetId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "prepareFollowup" }),
      });
      canPrepareRealFollowup = follow.ok && Boolean(follow.data.followupBody);
      if (canPrepareRealFollowup) {
        await api(jar, `/api/outreach/brand/${targetId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "stopFollowup" }),
        });
      }
      const reply = await api(jar, `/api/outreach/brand/${targetId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logReply", snippet: "可以，下周一下午方便聊 20 分钟。" }),
      });
      canLogRealReply = reply.ok && Boolean(reply.data.replyDraft);
    } else if (current.data.sendStatus === "replied") {
      canLogRealReply = Boolean(current.data.replyDraft);
      canPrepareRealFollowup = true;
    }
  }

  let ui = { homeText: "", letterText: "", waitingText: "" };
  try {
    ui = await readUi();
  } catch (err) {
    console.error("UI read failed", err);
  }

  const firstLetter = String(opened.data.draftBody || brand?.draftBody || "");
  const letterBlob = `${ui.letterText} ${ui.waitingText} ${firstLetter}`;
  const evidence: ProductEvidence = {
    homeText: ui.homeText,
    letterText: letterBlob,
    deskText: `${ui.homeText} ${JSON.stringify(desk.data.counts || {})}`,
    waitingText: ui.waitingText || ui.homeText,
    firstLetter,
    hasDeskQueues: Boolean(desk.ok && desk.data.counts && /该回/.test(ui.homeText) && /该发/.test(ui.homeText)),
    hasConversationBoard: Boolean(start.ok && start.data.brands?.length),
    hasStructuredFactsOnLetter: /邮箱/.test(letterBlob) && /手机/.test(letterBlob) && /微信/.test(letterBlob),
    canCopyContact: /复制/.test(letterBlob),
    canLogRealReply,
    canPrepareRealFollowup,
    smtpBindPath: Boolean(smtp.ok && smtp.data.canBind),
    nodRequired: /点头/.test(ui.homeText + letterBlob),
    noInventedEmail: !opened.data.email || String(opened.data.email).includes("@"),
    wechatVisible: /微信/.test(letterBlob),
    whatsappVisible: /WhatsApp/.test(letterBlob),
    socialVisible: /社媒/.test(letterBlob),
    waitingStaysOnDesk: waitingStaysOnDesk && /在等/.test(ui.homeText),
    genericLetter: /想简单聊聊是否合适继续/.test(firstLetter),
    labelsDemo: /演示品牌/.test(ui.homeText + letterBlob),
  };

  const scored = scoreSalesAgents(evidence);
  console.log(JSON.stringify({ evidence, ...scored }, null, 2));
  if (scored.average <= 90) process.exitCode = 2;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
