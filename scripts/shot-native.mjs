import { chromium } from "playwright";
import { mkdirSync } from "fs";

const out = "/workspace/jianlian-redesign/build-shots";
mkdirSync(out, { recursive: true });
const base = "http://localhost:3000";

const browser = await chromium.launch({
  headless: true,
  executablePath: "/usr/bin/google-chrome-stable",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
page.on("pageerror", (e) => console.log("PAGEERROR", e.message));

async function shot(name) {
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
  console.log("shot", name);
}

async function login() {
  const csrf = await (await context.request.get(`${base}/api/auth/csrf`)).json();
  await context.request.post(`${base}/api/auth/callback/credentials`, {
    form: {
      csrfToken: csrf.csrfToken,
      email: "admin@jianlian.local",
      password: "admin12345",
      callbackUrl: `${base}/home`,
      json: true,
    },
  });
}

await page.goto(`${base}/login`, { waitUntil: "networkidle" });
await shot("00-login");
await login();
await page.goto(`${base}/home`, { waitUntil: "networkidle" });
await page.waitForSelector("text=这次想找什么样的品牌", { timeout: 15000 });
await shot("01-start");

await page.locator(".ask input").fill("找做独立站的宠物用品品牌，最近在上新品");
await page.waitForTimeout(400);
await shot("01b-start-typed");
await page.click(".ask button.primary");
await page.waitForSelector("text=正在找合适的品牌", { timeout: 10000 });
await shot("02-searching");
await page.waitForSelector("text=找回来", { timeout: 25000 });
await page.waitForTimeout(700);
await shot("03-result");

await page.click("text=想自己决定留谁");
await page.waitForSelector(".bcard.front", { timeout: 10000 });
await page.waitForTimeout(500);
await shot("04-swipe");

const box = await page.locator(".bcard.front").boundingBox();
if (box) {
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 160, box.y + box.height / 2, { steps: 16 });
  await page.waitForTimeout(250);
  await shot("05-swipe-dragging-right");
  await page.mouse.up();
  await page.waitForTimeout(700);
}
await shot("06-after-keep");

// back to judgment / result for nod
if (await page.locator("text=回到那句判断").count()) {
  await page.click("text=回到那句判断");
  await page.waitForTimeout(500);
}
if ((await page.locator("text=点头，发出这封").count()) === 0) {
  await page.goto(`${base}/home`);
  await page.waitForSelector("text=这次想找什么样的品牌");
  await page.locator(".ask input").fill("找独立站宠物用品品牌");
  await page.click(".ask button.primary");
  await page.waitForSelector("text=找回来", { timeout: 25000 });
}
await shot("07-ready-to-nod");
await page.locator("text=点头，发出这封").first().click();
await page.waitForTimeout(1200);
await shot("08-waiting");

// verify toast / waiting copy
const t = await page.locator("body").innerText();
console.log("has_waiting", t.includes("在等回复") || t.includes("没有真的发出"));
console.log("has_nod_guard", t.includes("点头之前") || t.includes("演练") || t.includes("演示"));

await browser.close();
console.log("done");
