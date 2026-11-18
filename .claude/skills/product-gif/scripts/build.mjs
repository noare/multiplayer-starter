#!/usr/bin/env node
// Capture every frame of <workdir>/stage.html in headless Chrome, then stitch a GIF (and optionally an MP4) with ffmpeg.
// Usage: node build.mjs <workdir> [--mp4] [--video] [--width 1040]
// Needs Node 22+, Google Chrome (or CHROME_PATH) and ffmpeg. No npm install.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2);
const wi = args.indexOf("--width");
const width = wi >= 0 ? Number(args[wi + 1]) : 1040;
const workdir = path.resolve(args.find((a, i) => !a.startsWith("--") && !(wi >= 0 && i === wi + 1)) || ".");
const wantMp4 = args.includes("--mp4");
const wantVideo = args.includes("--video"); // 1920x1080, 30 fps, padded: for a product video
const STAGE = { w: wantVideo ? 1636 : 1280, h: 920 }; // video mode captures a 16:9 stage

function fail(msg) { console.error("product-gif: " + msg); process.exit(1); }

const chrome = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
].find((p) => p && existsSync(p));
if (!chrome) fail("Chrome not found. Install Google Chrome or set CHROME_PATH.");
if (spawnSync("ffmpeg", ["-version"]).status !== 0) fail("ffmpeg not found. Install it (macOS: brew install ffmpeg).");
if (!existsSync(path.join(workdir, "stage.html"))) fail(`no stage.html in ${workdir}. Copy template/* there first.`);
if (!existsSync(path.join(workdir, "scenes.js"))) fail(`no scenes.js in ${workdir}.`);

const framesDir = path.join(workdir, "frames");
rmSync(framesDir, { recursive: true, force: true });
mkdirSync(framesDir);

const port = 9300 + Math.floor(Math.random() * 500);
const profile = mkdtempSync(path.join(tmpdir(), "product-gif-"));
const proc = spawn(chrome, [
  "--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  "--hide-scrollbars", "--no-first-run", "--disable-gpu", "--allow-file-access-from-files", "about:blank",
], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function pageSocket() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((t) => t.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(150);
  }
  throw new Error("Chrome did not start");
}

async function main() {
  const ws = new WebSocket(await pageSocket());
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const n = ++id;
    pending.set(n, (msg) => (msg.error ? rej(new Error(method + ": " + msg.error.message)) : res(msg.result)));
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };

  await send("Emulation.setDeviceMetricsOverride", { width: STAGE.w, height: STAGE.h, deviceScaleFactor: 2, mobile: false });
  await send("Page.enable");
  await send("Page.navigate", { url: pathToFileURL(path.join(workdir, "stage.html")).href });

  let durations = null;
  for (let i = 0; i < 50 && !durations; i++) {
    await sleep(200);
    const state = await evaluate("document.readyState === 'complete' ? JSON.stringify(window.FRAMES || null) : null");
    if (state && state !== "null") durations = JSON.parse(state);
    else if (state === "null" && i > 5) break;
  }
  if (!durations || !durations.length) fail("the page loaded but produced no frames. Open stage.html in a browser and check the console; a selector is probably missing.");

  const list = [];
  for (let i = 0; i < durations.length; i++) {
    await evaluate(`window.renderFrame(${i})`);
    const shot = await send("Page.captureScreenshot", { format: "png" });
    const name = `f${String(i).padStart(4, "0")}.png`;
    writeFileSync(path.join(framesDir, name), Buffer.from(shot.data, "base64"));
    list.push(`file '${name}'\nduration ${(durations[i] / 1000).toFixed(3)}`);
    if (i % 25 === 0) process.stdout.write(`\rcaptured ${i + 1}/${durations.length}`);
  }
  list.push(`file 'f${String(durations.length - 1).padStart(4, "0")}.png'`);
  writeFileSync(path.join(framesDir, "frames.txt"), list.join("\n") + "\n");
  console.log(`\rcaptured ${durations.length} frames, ${(durations.reduce((a, b) => a + b, 0) / 1000).toFixed(1)}s`);
  ws.close();
}

function ffmpeg(extra, out) {
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", path.join(framesDir, "frames.txt"), ...extra, out], { stdio: "inherit" });
  if (r.status !== 0) fail("ffmpeg failed writing " + out);
  console.log("wrote " + out);
}

try {
  await main();
} catch (e) {
  proc.kill();
  fail(e.message);
}
proc.kill();
await sleep(300);
try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} // temp profile; the OS clears it if Chrome is still letting go

if (wantVideo) {
  ffmpeg(["-vf", "fps=30,scale=1920:1080:flags=lanczos,format=yuv420p", "-movflags", "+faststart"], path.join(workdir, "out-video.mp4"));
} else {
  ffmpeg(["-vf", `scale=${width}:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`, "-fps_mode", "vfr", "-loop", "0"], path.join(workdir, "out.gif"));
  if (wantMp4) ffmpeg(["-vf", `fps=30,scale=${width}:-2:flags=lanczos,format=yuv420p`, "-movflags", "+faststart"], path.join(workdir, "out.mp4"));
}
