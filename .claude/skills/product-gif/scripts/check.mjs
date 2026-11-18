#!/usr/bin/env node
// Preflight for product-gif: says what is installed and exactly what to do about anything missing.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const rows = [];
const major = Number(process.versions.node.split(".")[0]);
rows.push(["Node 22+", major >= 22, `found ${process.versions.node}. Install the current LTS from nodejs.org (macOS: brew install node)`]);

const chrome = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
].find((p) => p && existsSync(p));
rows.push(["Google Chrome", !!chrome, "install Chrome, or set CHROME_PATH to a Chromium-based browser"]);

const ff = spawnSync("ffmpeg", ["-version"]).status === 0;
rows.push(["ffmpeg", ff, "macOS: brew install ffmpeg   Windows: winget install ffmpeg   Linux: apt install ffmpeg"]);

let ok = true;
for (const [name, good, fix] of rows) {
  console.log(`${good ? "ok     " : "MISSING"}  ${name}${good ? "" : "  ->  " + fix}`);
  if (!good) ok = false;
}
console.log(ok ? "\nReady to build GIFs." : "\nFix the missing items, then run this again.");
process.exit(ok ? 0 : 1);
