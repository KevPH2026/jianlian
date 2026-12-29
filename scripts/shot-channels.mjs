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
await shot("20-login");

await login();
await page.goto(`${base}/users`, { waitUntil: "networkidle" });
await page.waitForSelector("text=新建销售账号", { timeout: 15000 });
await shot("21-admin-users");

await page.getByRole("button", { name: "绑定企业邮箱" }).first().click();
await page.waitForSelector("text=SMTP 主机", { timeout: 10000 });
await page.locator('input[placeholder="smtp.exmail.qq.com"]').fill("smtp.example.com");
await page.locator('input[placeholder="张三 <zhangsan@company.com>"]').fill("销售 <sales@example.com>");
const bindCard = page.locator("text=绑定企业邮箱 ·").locator("..").locator("..");
const inputs = page.locator("form").filter({ hasText: "SMTP 主机" }).locator("input");
await inputs.nth(2).fill("sales@example.com");
await inputs.nth(3).fill("demo-pass-not-real");
await shot("22-admin-bind-smtp");
await page.getByRole("button", { name: "保存绑定" }).click();
await page.waitForTimeout(1000);
await shot("23-admin-smtp-saved");

await page.goto(`${base}/home`, { waitUntil: "networkidle" });
await page.waitForSelector("text=这次想找什么样的品牌", { timeout: 15000 });
await shot("24-home-email-pill");

await page.locator(".ask textarea, .ask input").fill("找独立站宠物用品品牌");
await page.click(".ask button.primary");
await page.waitForSelector("text=找回来", { timeout: 25000 });
await page.waitForTimeout(600);
await shot("25-result-channel-picker");
await shot("26-whatsapp-blocked-no-phone");

await page.goto(`${base}/home`, { waitUntil: "networkidle" });
await page.waitForSelector("text=这次想找什么样的品牌");
await page.locator(".ask textarea, .ask input").fill("青石宠物, 13800138000, pets@example.com");
await page.click(".ask button.primary");
await page.waitForTimeout(2500);
await shot("27-paste-with-phone");

if (await page.locator(".channel-pick").count()) {
  await shot("28-channel-pick-with-phone");
  const wa = page.locator(".channel-opt").filter({ hasText: "WhatsApp" });
  const disabled = await wa.first().isDisabled();
  console.log("wa disabled", disabled);
  if (!disabled) {
    await wa.first().click();
    await page.waitForTimeout(300);
    await shot("29-whatsapp-selected-unknown");
    await page.locator("button.btn.primary").filter({ hasText: "点头" }).first().click();
    await page.waitForTimeout(1500);
    await shot("30-whatsapp-launched");
  } else {
    await shot("29-whatsapp-still-blocked");
  }
} else {
  console.log("body", (await page.locator("body").innerText()).slice(0, 500));
  // maybe need to open letter for the brand
  const keepBtn = page.getByRole("button", { name: /留下|回到那句判断|点头/ });
  if (await keepBtn.count()) {
    await keepBtn.first().click();
    await page.waitForTimeout(800);
  }
  await shot("28-after-paste-flow");
  if (await page.locator(".channel-pick").count()) {
    const wa = page.locator(".channel-opt").filter({ hasText: "WhatsApp" });
    if (!(await wa.first().isDisabled())) {
      await wa.first().click();
      await shot("29-whatsapp-selected-unknown");
      await page.locator("button.btn.primary").filter({ hasText: "点头" }).first().click();
      await page.waitForTimeout(1500);
      await shot("30-whatsapp-launched");
    }
  }
}

console.log("done");
await browser.close();
