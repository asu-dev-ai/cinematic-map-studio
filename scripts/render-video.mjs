#!/usr/bin/env node
/**
 * Headless deterministic render: Playwright screenshots + FFmpeg encode.
 *
 * Usage:
 *   node scripts/render-video.mjs --project projects/example-saudi.json --out output/example-saudi.mp4
 *
 * Requirements:
 * - ffmpeg on PATH
 * - Playwright chromium installed: npx playwright install chromium
 * - Dev server running OR this script will start one automatically
 */
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdir, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function arg(name, def = undefined) {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return def;
  const v = process.argv[i + 1];
  if (v === undefined || v.startsWith("--")) return "true"; // boolean flag
  return v;
}

const projectPath = path.resolve(ROOT, arg("project", "projects/example-saudi.json"));
const outPath = path.resolve(ROOT, arg("out", "output/render.mp4"));
const port = Number(arg("port", "4173"));
const fps = Number(arg("fps", "30")); // can override
const widthArg = arg("width");
const heightArg = arg("height");
const headless = arg("headed", "false") !== "true"; // default headless
const skipServer = arg("skip-server", "false") === "true";

async function main() {
  await ensureFfmpeg();
  const project = JSON.parse(await readFile(projectPath, "utf8"));
  const W = Number(widthArg || project?.resolution?.width || 1080);
  const H = Number(heightArg || project?.resolution?.height || 1920);
  const FPS = Number(project?.fps || fps || 30);
  const duration = Number(project?.durationSec || (project.scenes || []).reduce((a, s) => a + (s.durationSec || 0), 0));
  if (!duration || duration <= 0) throw new Error("Project has no duration/scenes.");

  const framesDir = path.resolve(ROOT, "output/frames");
  await rm(framesDir, { recursive: true, force: true });
  await mkdir(framesDir, { recursive: true });
  await mkdir(path.dirname(outPath), { recursive: true });

  let serverProc = null;
  const baseUrl = `http://localhost:${port}`;
  if (!skipServer) {
    serverProc = await startViteServer(port);
  }

  console.log(`[render] Project: ${project.title || projectPath}`);
  console.log(`[render] Output: ${outPath}`);
  console.log(`[render] ${W}x${H} @ ${FPS}fps, duration ${duration}s (${Math.ceil(duration * FPS)} frames)`);

    const executablePath = arg("chrome") || process.env.CHROME_PATH ||
    (process.platform === "win32" ? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" : undefined);
  const launchOpts = { headless };
  // Prefer system Chrome if Playwright browser not installed.
  if (executablePath) {
    try { await stat(executablePath); launchOpts.executablePath = executablePath; } catch {}
  }
  const browser = await chromium.launch(launchOpts);
  const context = await browser.newContext({
    viewport: { width: W, height: H },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();

  // Log browser console for debugging
  page.on("console", (msg) => console.log(`[browser:${msg.type()}] ${msg.text()}`));
  page.on("pageerror", (err) => console.log(`[browser:error] ${err.message}`));

  const url = `${baseUrl}/?render=1&safe=1`;
  console.log(`[render] Opening ${url}`);
  await page.goto(url, { waitUntil: "networkidle", timeout: 120000 });

  // Wait for CMS API
  await page.waitForFunction(() => !!window.__CMS__, null, { timeout: 120000 });
  // Inject project (ensures we render the exact file)
  await page.evaluate((p) => window.__CMS__.loadProject(p), project);

  // Force viewport size (CSS frame) and make it fill the page for stable viewport screenshots.
  await page.evaluate(({ w, h }) => {
    document.body.style.margin = "0";
    document.body.style.overflow = "hidden";
    const app = document.getElementById("app");
    if (app) { app.style.display = "block"; app.style.height = "100vh"; app.style.width = "100vw"; }
    const panel = document.getElementById("panel");
    if (panel) panel.style.display = "none";
    const stage = document.getElementById("stage");
    if (stage) { stage.style.padding = "0"; stage.style.margin = "0"; stage.style.width = w + "px"; stage.style.height = h + "px"; stage.style.alignItems = "flex-start"; stage.style.justifyContent = "flex-start"; }
    const transport = document.getElementById("transport");
    if (transport) transport.style.display = "none";
    const frame = document.getElementById("viewportFrame");
    frame.style.width = w + "px";
    frame.style.height = h + "px";
    frame.style.aspectRatio = "auto";
    frame.style.maxHeight = "none";
    frame.style.position = "fixed";
    frame.style.left = "0";
    frame.style.top = "0";
  }, { w: W, h: H });

  // Give Cesium a moment to settle initial tiles
  await page.evaluate(() => window.__CMS__.waitForIdle());
  await sleep(1500);

  const totalFrames = Math.ceil(duration * FPS);
  const frameDigits = String(totalFrames).length;

  for (let i = 0; i < totalFrames; i++) {
    const t = Math.min(duration, i / FPS);
    await page.evaluate((time) => window.__CMS__.applyFrameAt(time), t);
    // Allow render to complete. Cesium renders on RAF; give it time.
    await page.waitForTimeout(60);
    // For key frames, wait for tiles.
    if (i % FPS === 0) {
      await page.evaluate(() => window.__CMS__.waitForIdle());
    }
    const name = `frame_${String(i).padStart(frameDigits, "0")}.png`;
    const framePath = path.join(framesDir, name);
    // Screenshot the full viewport (includes DOM overlays). Avoid elementHandle.screenshot()
    // because Cesium's continuous rendering can prevent Playwright from considering the element "stable".
    await page.screenshot({ path: framePath, type: "png", fullPage: false });
    if (i % 30 === 0 || i === totalFrames - 1) {
      console.log(`[render] frame ${i + 1}/${totalFrames}  t=${t.toFixed(2)}s`);
    }
  }

  console.log("[render] Encoding MP4 with ffmpeg...");
  await encodeMp4(framesDir, frameDigits, FPS, outPath);

  await browser.close();
  if (serverProc) serverProc.kill();

  const st = await stat(outPath);
  console.log(`[render] Done: ${outPath} (${(st.size / 1024 / 1024).toFixed(2)} MB)`);
}

async function startViteServer(port) {
  console.log(`[render] Starting Vite server on port ${port}...`);
  const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
  const proc = spawn(npmCmd, ["run", "dev", "--", "--port", String(port), "--strictPort"], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
    shell: process.platform === "win32", // needed on Windows for .cmd
  });
  proc.stdout.on("data", (d) => process.stdout.write(`[vite] ${d}`));
  proc.stderr.on("data", (d) => process.stderr.write(`[vite] ${d}`));

  // wait for ready
  const start = Date.now();
  while (Date.now() - start < 60000) {
    try {
      const res = await fetch(`http://localhost:${port}/`);
      if (res.ok) { console.log("[render] Vite server ready."); return proc; }
    } catch (_) {}
    await sleep(500);
  }
  proc.kill();
  throw new Error("Vite server did not start in time.");
}

async function encodeMp4(framesDir, frameDigits, fps, outPath) {
  const pattern = path.join(framesDir, `frame_%0${frameDigits}d.png`);
  const args = [
    "-y",
    "-framerate", String(fps),
    "-i", pattern,
    "-c:v", "libx264",
    "-preset", "medium",
    "-crf", "18",
    "-pix_fmt", "yuv420p",
    "-movflags", "+faststart",
    outPath,
  ];
  await run("ffmpeg", args);
}

async function ensureFfmpeg() {
  try { await run("ffmpeg", ["-version"], { quiet: true }); }
  catch (e) { throw new Error("ffmpeg not found on PATH. Install ffmpeg and retry."); }
}

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    // On Windows, ffmpeg is usually an .exe on PATH; avoid shell to prevent deprecation/security warnings.
    const p = spawn(cmd, args, { stdio: opts.quiet ? "ignore" : "inherit", shell: false });
    p.on("error", reject);
    p.on("close", (code) => code === 0 ? resolve() : reject(new Error(`${cmd} exited with code ${code}`)));
  });
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

main().catch((err) => {
  console.error("[render] FAILED:", err);
  process.exit(1);
});
