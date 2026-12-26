#!/usr/bin/env node
/**
 * Generate narration from project voiceover cues using Fish Audio TTS (key read from local file)
 * and mux into the rendered MP4 with ffmpeg.
 *
 * Usage:
 *   node scripts/narrate-and-mux.mjs --project projects/example-saudi.json --video output/example-saudi.mp4 --out output/example-saudi-narrated.mp4
 *
 * Key source (never hardcoded): FISH_API_KEY env var, or ./fish api.txt
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return def;
  const v = process.argv[i + 1];
  if (v === undefined || v.startsWith("--")) return "true";
  return v;
}

const projectPath = path.resolve(ROOT, arg("project", "projects/example-saudi.json"));
const videoPath = path.resolve(ROOT, arg("video", "output/example-saudi-short.mp4"));
const outPath = path.resolve(ROOT, arg("out", "output/example-saudi-narrated.mp4"));
const model = arg("model", "s3-pro");
const format = arg("format", "mp3");

async function getApiKey() {
  if (process.env.FISH_API_KEY) return process.env.FISH_API_KEY.trim();
  const keyPath = path.resolve(ROOT, "fish api.txt");
  const raw = await readFile(keyPath, "utf8");
  return raw.trim();
}

async function tts(text, apiKey, outFile) {
  const res = await fetch("https://api.fish.audio/v1/tts", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "model": model,
    },
    body: JSON.stringify({
      text,
      format,
      normalize: true,
      latency: "balanced",
      mp3_bitrate: 128,
    }),
  });
  if (!res.ok) {
    const err = await res.text().catch(() => "");
    throw new Error(`TTS failed ${res.status}: ${err.slice(0, 300)}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  await writeFile(outFile, buf);
  return outFile;
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: "inherit", shell: false });
    p.on("error", reject);
    p.on("close", (code) => code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`)));
  });
}

async function getDuration(file) {
  return new Promise((resolve) => {
    const p = spawn("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", file], { shell: false });
    let out = "";
    p.stdout.on("data", (d) => out += d);
    p.on("close", () => resolve(parseFloat(out.trim()) || 0));
  });
}

async function main() {
  const apiKey = await getApiKey();
  const project = JSON.parse(await readFile(projectPath, "utf8"));
  const audioDir = path.resolve(ROOT, "output/audio");
  await mkdir(audioDir, { recursive: true });
  await mkdir(path.dirname(outPath), { recursive: true });

  const scenes = project.scenes || [];
  const clips = [];
  let cursor = 0;
  for (let i = 0; i < scenes.length; i++) {
    const s = scenes[i];
    const text = (s.voiceoverCue || s.name || "").trim();
    const clipPath = path.join(audioDir, `scene-${String(i + 1).padStart(2, "0")}.mp3`);
    console.log(`[tts] Scene ${i + 1}/${scenes.length}: ${text.slice(0, 60)}...`);
    await tts(text, apiKey, clipPath);
    const dur = await getDuration(clipPath);
    clips.push({ index: i, path: clipPath, start: cursor, sceneDur: Number(s.durationSec) || 0, ttsDur: dur });
    cursor += Number(s.durationSec) || 0;
  }

  // Build ffmpeg filter to place each clip at scene start time.
  // Inputs: 0 = video, 1..N = audio clips
  const inputs = ["-i", videoPath];
  clips.forEach((c) => { inputs.push("-i", c.path); });

  const filterParts = [];
  const mixInputs = [];
  clips.forEach((c, idx) => {
    const inIdx = idx + 1;
    const delayMs = Math.round(c.start * 1000);
    filterParts.push(`[${inIdx}:a]adelay=${delayMs}|${delayMs},apad[a${idx}]`);
    mixInputs.push(`[a${idx}]`);
  });
  filterParts.push(`${mixInputs.join("")}amix=inputs=${clips.length}:normalize=0:duration=first[aout]`);

  const args = [
    "-y",
    ...inputs,
    "-filter_complex", filterParts.join(";"),
    "-map", "0:v:0",
    "-map", "[aout]",
    "-c:v", "copy",
    "-c:a", "aac",
    "-b:a", "160k",
    "-shortest",
    outPath,
  ];

  console.log("[mux] Muxing narration with video...");
  await run("ffmpeg", args);
  console.log(`[done] ${outPath}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
