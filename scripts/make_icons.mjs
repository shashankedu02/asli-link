// Rasterise web/icons/icon.svg into the PNG sizes an installable web app needs.
//   NODE_PATH=<dir with sharp> node scripts/make_icons.mjs
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const sharp = createRequire(import.meta.url)("sharp");
const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "web", "icons");
const svg = readFileSync(join(dir, "icon.svg"));
for (const size of [192, 512]) {
  await sharp(svg, { density: 384 }).resize(size, size).png().toFile(join(dir, `icon-${size}.png`));
  console.log(`icon-${size}.png`);
}
// Maskable icon: the artwork sits inside the central 80% so launchers can crop it to any shape.
const inner = await sharp(svg, { density: 384 }).resize(410, 410).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: "#1f3a5f" } })
  .composite([{ input: inner, gravity: "center" }])
  .png()
  .toFile(join(dir, "icon-maskable-512.png"));
console.log("icon-maskable-512.png");
