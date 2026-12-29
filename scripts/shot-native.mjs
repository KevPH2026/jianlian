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
await login();
await page.goto(`${base}/home`, { waitUntil: "networkidle" });
await page.waitForSelector("text=这次想找什么样的品牌", { timeout: 15000 });
await shot("01-start");

await page.locator(".ask input").fill("找做独立站的宠物用品品牌，最近在上新品");
await page.waitForTimeout(300);
await page.click(".ask button.primary");
await page.waitForSelector("text=正在找合适的品牌", { timeout: 10000 });
await shot("02-searching");
await page.waitForSelector("text=找回来", { timeout: 25000 });
await page.waitForTimeout(600);
await shot("03-result");

await page.click("text=想自己决定留谁");
await page.waitForSelector(".bcard.front", { timeout: 10000 });
await page.waitForTimeout(500);
await shot("04-swipe");
console.log("stack_cards", await page.locator(".bcard.b1").count());

const box = await page.locator(".bcard.front").boundingBox();
if (box) {
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 180, box.y + box.height / 2, { steps: 18 });
  await page.waitForTimeout(250);
  await shot("05-swipe-dragging-right");
  await page.mouse.up();
  await page.waitForTimeout(600);
}

if (await page.locator("text=回到那句判断").count()) {
  await page.click("text=回到那句判断");
  await page.waitForTimeout(400);
}
if ((await page.locator("text=点头，发出这封").count()) === 0) {
  await page.goto(`${base}/home`);
  await page.waitForSelector("text=这次想找什么样的品牌");
  await page.locator(".ask input").fill("找独立站宠物用品品牌");
  await page.click(".ask button.primary");
  await page.waitForSelector("text=找回来", { timeout: 25000 });
}
await page.locator("text=点头，发出这封").first().click();
await page.waitForSelector("text=已发出，在等", { timeout: 10000 });
await shot("08-waiting");

await page.locator("text=演示：一直没回").click();
await page.waitForSelector("text=跟进稿等你点头", { timeout: 10000 });
await shot("09-followup");

await page.goto(`${base}/home`);
await page.waitForSelector("text=这次想找什么样的品牌");
await page.locator(".ask input").fill("找独立站宠物用品品牌再来一次");
await page.click(".ask button.primary");
await page.waitForSelector("text=找回来", { timeout: 25000 });
await page.locator("text=点头，发出这封").first().click();
await page.waitForSelector("text=已发出，在等", { timeout: 10000 });
await page.locator("text=演示：对方回复了").click();
await page.waitForSelector("text=下一句已经起草好", { timeout: 10000 });
await shot("10-reply");

await page.locator("text=点头，发出这句").first().click();
await page.waitForSelector("text=确认约上", { timeout: 10000 });
await shot("11-book");
await page.locator("text=确认约上").click();
await page.waitForSelector("text=确认，交给后续提案", { timeout: 10000 });
await shot("12-handoff");

console.log("done");
await browser.close();
