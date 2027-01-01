import { chromium } from "playwright";
import { mkdirSync } from "fs";

const out = "/workspace/jianlian-redesign/build-shots";
mkdirSync(out, { recursive: true });
const base = "http://127.0.0.1:3000";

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
await shot("40-login-dark");
await login();
await page.goto(`${base}/home`, { waitUntil: "networkidle" });
await page.waitForTimeout(1200);
await shot("41-start-dark");

// Prefer website paste for product image
const input = page.locator("textarea, input[type='text'], .ask input, .ask textarea").first();
await input.fill("https://www.allbirds.com");
const startBtn = page.getByRole("button", { name: /开始|找|建联|继续/ }).first();
await startBtn.click();
await page.waitForSelector("text=做什么产品", { timeout: 90000 });
const img = page.locator(".product-photo img");
if (await img.count()) {
  await img.first().evaluate((el) => {
    if (el.complete && el.naturalWidth > 0) return true;
    return new Promise((resolve) => {
      el.onload = () => resolve(true);
      el.onerror = () => resolve(false);
      setTimeout(() => resolve(false), 8000);
    });
  }).catch(() => false);
}
await page.waitForTimeout(800);
await shot("44-result-allbirds-product");

const swipeLink = page.getByText(/一个一个看|划一划|自己决定/);
if (await swipeLink.count()) {
  await swipeLink.first().click();
  await page.waitForSelector(".product-facts, text=做什么产品", { timeout: 15000 });
  await page.waitForTimeout(800);
  await shot("45-swipe-allbirds-product");
}

await page.goto(`${base}/home`, { waitUntil: "networkidle" });
await page.waitForTimeout(800);
await page.locator("textarea, input[type='text'], .ask input, .ask textarea").first().fill("https://example.com");
await page.getByRole("button", { name: /开始|找|建联|继续/ }).first().click();
await page.waitForSelector("text=还不知道做什么产品", { timeout: 40000 });
await page.waitForTimeout(600);
await shot("46-result-example-unknown-product");

console.log("done");
await browser.close();
