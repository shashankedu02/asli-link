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
const { chromium } = createRequire(import.meta.url)("playwright");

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
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--no-sandbox"] });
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
