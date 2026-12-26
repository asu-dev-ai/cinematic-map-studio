#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? def : (process.argv[i + 1] ?? def);
};

const projectPath = path.resolve(ROOT, arg("project", "projects/example-saudi.json"));
const raw = JSON.parse(await readFile(projectPath, "utf8"));

const errors = [];
const warnings = [];
const scenes = raw.scenes || [];
if (!scenes.length) errors.push("No scenes.");
let total = 0;
for (const [i, s] of scenes.entries()) {
  total += Number(s.durationSec) || 0;
  for (const k of ["start", "end"]) {
    const p = s.camera?.[k];
    if (!p) { errors.push(`Scene ${i + 1} missing camera.${k}`); continue; }
    if (p.lat < -90 || p.lat > 90) errors.push(`Scene ${i + 1} ${k} lat out of range`);
    if (p.lon < -180 || p.lon > 180) errors.push(`Scene ${i + 1} ${k} lon out of range`);
    if (!(p.height > 0)) errors.push(`Scene ${i + 1} ${k} height invalid`);
  }
}
if (raw.aspect === "9:16" && (raw.resolution?.width !== 1080 || raw.resolution?.height !== 1920)) {
  warnings.push("9:16 project should be 1080x1920.");
}
if (!process.env.VITE_CESIUM_ION_TOKEN) warnings.push("VITE_CESIUM_ION_TOKEN not set (ellipsoid terrain fallback).");
if (!process.env.VITE_GOOGLE_MAPS_API_KEY) warnings.push("VITE_GOOGLE_MAPS_API_KEY not set (Google Photorealistic 3D Tiles unavailable).");

console.log(`Project: ${raw.title || raw.id}`);
console.log(`Mode: ${raw.mode}  Aspect: ${raw.aspect}  Scenes: ${scenes.length}  Duration: ${total}s`);
console.log(`Errors: ${errors.length}`);
errors.forEach((e) => console.log(`  ERROR: ${e}`));
console.log(`Warnings: ${warnings.length}`);
warnings.forEach((w) => console.log(`  WARN: ${w}`));
if (errors.length) process.exit(1);
