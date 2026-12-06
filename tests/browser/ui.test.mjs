// End-to-end check in a real headless browser: the page works, shows the right verdicts, and makes NO network
// request when a message is checked. Run after `python scripts/build_site.py`:
//   node --test tests/browser/
// Needs the `playwright` package and a Chromium (CHROME_PATH, or the default Playwright browser).

import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, normalize } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

import { createRequire } from "node:module";

// require() honours NODE_PATH, so a globally installed Playwright works as well as a local one.
const playwright = createRequire(import.meta.url)("playwright");
// BROWSER=chromium (default) | firefox | webkit; CI runs all three against the same page tests.
const engine = playwright[process.env.BROWSER || "chromium"];

const site = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "site");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".dat": "text/plain", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml" };

let server;
let base;
let browser;

before(async () => {
  server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
    try {
      const file = path.endsWith("/") ? join(site, path, "index.html") : join(site, path);
      const body = await readFile(file);
      res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
      res.end(body);
    } catch {
      res.writeHead(404).end("not found");
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await engine.launch(
    (process.env.BROWSER || "chromium") === "chromium" ? { executablePath: process.env.CHROME_PATH || undefined, args: ["--no-sandbox"] } : {},
  );
});

after(async () => {
  await browser?.close();
  server?.close();
});

async function openPage(context) {
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(base);
  await page.waitForSelector("html[data-engine=ready]");
  return { page, errors };
}

test("verdicts for the four example messages", async () => {
  const context = await browser.newContext();
  const { page, errors } = await openPage(context);
  const cases = [
    ["Fake bank KYC SMS", "Impersonation signals"],
    ["A real .bank.in link", "Official domain"],
    ["Fake tax refund", "Impersonation signals"],
    ["Shortened link", "Cannot check"],
  ];
  for (const [chip, label] of cases) {
    await page.getByRole("button", { name: chip }).click();
    await page.waitForFunction((l) => document.querySelector("#result .summary-label")?.textContent === l, label);
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test("checking a message makes no network request", async () => {
  const context = await browser.newContext();
  const { page } = await openPage(context);
  const after = [];
  page.on("request", (r) => after.push(`${r.method()} ${r.url()}`));
  await page.fill("#text", "Dear SBI customer, update KYC: https://sbi-yono-kyc.top/login and https://sbi.bank.in");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await page.waitForSelector("#result .summary");
  await page.waitForTimeout(500);
  assert.deepEqual(after, [], "the page sent a request while checking");
  await context.close();
});

test("works with the network cut after load", async () => {
  const context = await browser.newContext();
  const { page } = await openPage(context);
  await context.setOffline(true);
  await page.fill("#text", "https://kotak.bank.in");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await page.waitForFunction(() => document.querySelector("#result .summary-label")?.textContent === "Official domain");
  await context.close();
});

test("the page loads only from its own origin", async () => {
  const context = await browser.newContext();
  const external = [];
  context.on("request", (r) => !r.url().startsWith(base) && !r.url().startsWith("data:") && external.push(r.url()));
  await openPage(context);
  assert.deepEqual(external, []);
  await context.close();
});

test("bad input is explained, not crashed", async () => {
  const context = await browser.newContext();
  const { page, errors } = await openPage(context);
  await page.fill("#text", "   ");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await page.waitForSelector("#result .notice");
  await page.fill("#text", "no link here");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await page.waitForFunction(() => document.querySelector("#result .notice-title")?.textContent === "No link found.");
  assert.deepEqual(errors, []);
  await context.close();
});

test("a message shared to the app is checked and removed from the address bar", async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${base}?title=Alert&text=${encodeURIComponent("SBI KYC update: https://sbi-yono-kyc.top/login")}`);
  await page.waitForFunction(() => document.querySelector("#result .summary-label")?.textContent === "Impersonation signals");
  assert.equal(page.url(), base, "shared text must not stay in the address bar");
  assert.match(await page.inputValue("#text"), /sbi-yono-kyc\.top/);
  await context.close();
});

test("manifest is installable and declares a share target", async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(base);
  const manifest = await (await page.request.get(`${base}manifest.webmanifest`)).json();
  assert.equal(manifest.display, "standalone");
  assert.deepEqual(manifest.share_target.params, { title: "title", text: "text", url: "url" });
  assert.equal(manifest.share_target.method, "GET");
  for (const icon of manifest.icons) assert.equal((await page.request.get(`${base}${icon.src}`)).status(), 200, icon.src);
  assert.ok(manifest.icons.some((i) => i.sizes === "192x192") && manifest.icons.some((i) => i.sizes === "512x512"));
  await context.close();
});

test("after one visit the app opens and checks with the network off", async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(base);
  await page.waitForSelector("html[data-engine=ready]");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector("html[data-engine=ready]");
  await page.fill("#text", "https://kotak.bank.in");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await page.waitForFunction(() => document.querySelector("#result .summary-label")?.textContent === "Official domain");
  await context.close();
});

test("a shared message is not kept in the offline cache", async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${base}?text=${encodeURIComponent("UNIQUE-MARKER-77 https://sbi.bank.in")}`);
  await page.waitForSelector("html[data-engine=ready]");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForTimeout(500);
  const keys = await page.evaluate(async () => {
    const out = [];
    for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) out.push(r.url);
    return out;
  });
  assert.ok(keys.length > 5);
  assert.ok(!keys.some((k) => k.includes("UNIQUE-MARKER")), "cache holds a shared message");
  await context.close();
});

test("wording box appears beside the verdict, says it is not a verdict, and sends no request", async () => {
  const context = await browser.newContext();
  const { page } = await openPage(context);
  const sent = [];
  page.on("request", (r) => sent.push(r.url()));
  await page.fill("#text", "Your KYC is pending, update immediately: https://sbi.bank.in/kyc");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await page.waitForSelector("#result .wording");
  assert.equal(await page.textContent("#result .summary-label"), "Official domain");
  const box = await page.textContent("#result .wording");
  assert.match(box, /did not change the result/);
  assert.match(box, /KYC/i);
  assert.deepEqual(sent, []);
  await page.fill("#text", "Never share your OTP with anyone. https://sbi.bank.in");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await page.waitForSelector("#result .summary");
  assert.equal(await page.locator("#result .wording").count(), 0);
  await context.close();
});

test("a flagged link offers a report that leaves out the message and the query, and makes no request", async () => {
  const context = await browser.newContext({ acceptDownloads: true });
  const { page, errors } = await openPage(context);
  const requests = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.fill("#text", "SBI KYC expiring, click http://sbi-kyc.example.com/login?token=SECRET123 now");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await page.waitForSelector("#result .report-actions");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download report (JSON)" }).click()]);
  const text = await readFile(await download.path(), "utf8");
  const report = JSON.parse(text);
  assert.equal(report.verdict, "impersonation_signals");
  assert.equal(report.address, "http://sbi-kyc.example.com");
  for (const leaked of ["SECRET123", "KYC expiring", "/login"]) assert.ok(!text.includes(leaked), leaked);
  assert.match(report.statement, /lead, not proof/);
  assert.deepEqual(requests.filter((u) => !u.startsWith("blob:")), []);
  assert.deepEqual(errors, []);

  // The printable page opens in a new tab from a blob URL.
  const [popup] = await Promise.all([context.waitForEvent("page"), page.getByRole("button", { name: "Open printable report" }).click()]);
  await popup.waitForLoadState();
  assert.match(await popup.locator("body").innerText(), /Lead, not proof/);
  await context.close();
});

test("clean and official links offer no report", async () => {
  const context = await browser.newContext();
  const { page } = await openPage(context);
  await page.getByRole("button", { name: "A real .bank.in link" }).click();
  await page.waitForSelector("#result .summary-label");
  assert.equal(await page.locator("#result .report-actions").count(), 0);
  await context.close();
});
