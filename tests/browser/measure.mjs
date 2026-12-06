// Measure the real cost of running Asli Link on-device: bytes loaded, time until the checker is ready, and time
// per check. Prints JSON. Numbers depend on the machine; docs/ON_DEVICE.md records where they were taken.
//   python scripts/build_site.py && node tests/browser/measure.mjs

import { createServer } from "node:http";
import { gzipSync } from "node:zlib";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const site = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "site");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".dat": "text/plain" };

const server = createServer(async (req, res) => {
  try {
    let p = new URL(req.url, "http://x").pathname;
    if (p.endsWith("/")) p += "index.html";
    const body = await readFile(join(site, p));
    res.writeHead(200, { "content-type": TYPES[extname(p)] ?? "application/octet-stream" }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--no-sandbox"] });

const files = [];
const ready = [];
for (let run = 0; run < 7; run++) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const seen = [];
  page.on("response", async (r) => {
    try {
      const body = await r.body();
      seen.push({ url: r.url().replace(base, ""), bytes: body.length, gzip: gzipSync(body).length });
    } catch {}
  });
  const t0 = Date.now();
  await page.goto(base);
  await page.waitForSelector("html[data-engine=ready]");
  ready.push(Date.now() - t0);
  if (run === 0) files.push(...seen);
  await context.close();
}

const context = await browser.newContext();
const page = await context.newPage();
await page.goto(base);
await page.waitForSelector("html[data-engine=ready]");
const perCheck = await page.evaluate(async () => {
  const { createChecker } = await import("./static/asli.js");
  const get = async (u) => (await fetch(u)).text();
  const c = createChecker({
    registryJson: JSON.parse(await get("static/data/registry/entities.json")),
    observedJson: JSON.parse(await get("static/data/registry/observed_bank_in.json")),
    pslText: await get("static/data/psl/public_suffix_list.dat"),
    wordingJson: JSON.parse(await get("static/data/wording/signals.json")),
  });
  const msg = "Dear SBI customer, update KYC: https://sbi-yono-kyc.top/login and https://hdfcbnak.com/verify";
  for (let i = 0; i < 20; i++) c.checkMessage(msg);
  const t = performance.now();
  for (let i = 0; i < 200; i++) c.checkMessage(msg);
  return (performance.now() - t) / 200;
});
await browser.close();
server.close();

ready.sort((a, b) => a - b);
console.log(
  JSON.stringify(
    {
      files: files.sort((a, b) => b.bytes - a.bytes),
      total_bytes: files.reduce((s, f) => s + f.bytes, 0),
      total_gzip_bytes: files.reduce((s, f) => s + f.gzip, 0),
      ready_ms_median_of_7: ready[3],
      ready_ms_min_max: [ready[0], ready[6]],
      ms_per_check_two_links: Number(perCheck.toFixed(3)),
      browser: browser.version?.() ?? "chromium",
    },
    null,
    1,
  ),
);
