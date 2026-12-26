export const MODES = [
  "cinematic-satellite-journey",
  "geopolitical-documentary",
  "flight-shipping-routes",
  "terrain-documentary",
  "historical-geography",
  "city-reveal",
];

export function normalizeProject(raw) {
  const p = structuredClone(raw || {});
  p.id = p.id || slugify(p.title || p.topic || "untitled-project");
  p.title = p.title || p.topic || "Untitled Documentary";
  p.topic = p.topic || p.title;
  p.mode = MODES.includes(p.mode) ? p.mode : MODES[0];
  p.aspect = p.aspect === "16:9" ? "16:9" : "9:16";
  p.durationSec = clampNum(Number(p.durationSec) || 36, 10, 300);
  p.fps = [24, 30, 60].includes(Number(p.fps)) ? Number(p.fps) : 30;
  p.resolution = p.resolution || (p.aspect === "16:9"
    ? { width: 1920, height: 1080 }
    : { width: 1080, height: 1920 });
  p.dataSources = p.dataSources || {
    imagery: "esri-world-imagery",
    terrain: "ellipsoid",
    google3dTiles: false,
  };
  p.audio = p.audio || { music: null, voiceover: null, notes: "" };
  p.scenes = Array.isArray(p.scenes) ? p.scenes.map((s, i) => normalizeScene(s, i)) : [];
  // Ensure total duration matches sum if scenes exist.
  if (p.scenes.length > 0) {
    const sum = p.scenes.reduce((a, s) => a + s.durationSec, 0);
    p.durationSec = round1(sum);
  }
  return p;
}

function normalizeScene(s, i) {
  const scene = structuredClone(s || {});
  scene.id = scene.id || `scene-${i + 1}`;
  scene.name = scene.name || `Scene ${i + 1}`;
  scene.durationSec = clampNum(Number(scene.durationSec) || 5, 1, 120);
  scene.location = scene.location || { name: "", lon: 0, lat: 0, height: 100000 };
  scene.camera = scene.camera || {};
  scene.camera.type = scene.camera.type || "fly";
  scene.camera.start = scene.camera.start || defaultPose(scene.location, 2000000);
  scene.camera.end = scene.camera.end || defaultPose(scene.location, 500000);
  scene.overlays = scene.overlays || {};
  scene.overlays.labels = scene.overlays.labels || [];
  scene.overlays.markers = scene.overlays.markers || [];
  scene.transition = scene.transition || "dissolve";
  scene.voiceoverCue = scene.voiceoverCue || "";
  scene.sfxCue = scene.sfxCue || "";
  scene.musicCue = scene.musicCue || "";
  return scene;
}

function defaultPose(loc, height) {
  return {
    lon: Number(loc.lon) || 0,
    lat: Number(loc.lat) || 0,
    height: height || 1000000,
    heading: 0,
    pitch: -45,
    roll: 0,
  };
}

export function validateProject(project) {
  const errors = [];
  const warnings = [];
  if (!project.title) errors.push("Project title is missing.");
  if (!MODES.includes(project.mode)) errors.push(`Invalid mode: ${project.mode}`);
  if (!project.scenes || project.scenes.length === 0) errors.push("Project has no scenes.");
  if (project.aspect === "9:16") {
    if (project.resolution.width !== 1080 || project.resolution.height !== 1920) {
      warnings.push(`9:16 output should be 1080x1920 for Shorts (got ${project.resolution.width}x${project.resolution.height}).`);
    }
  }
  if (project.aspect === "16:9") {
    if (project.resolution.width / project.resolution.height !== 16 / 9) {
      warnings.push("16:9 resolution ratio is not 16:9.");
    }
  }
  let total = 0;
  for (const [i, s] of project.scenes.entries()) {
    const prefix = `Scene ${i + 1} (${s.name})`;
    total += s.durationSec;
    for (const key of ["start", "end"]) {
      const pose = s.camera?.[key];
      if (!pose) { errors.push(`${prefix}: missing camera.${key}`); continue; }
      if (pose.lat < -90 || pose.lat > 90) errors.push(`${prefix}: ${key} lat out of range (${pose.lat})`);
      if (pose.lon < -180 || pose.lon > 180) errors.push(`${prefix}: ${key} lon out of range (${pose.lon})`);
      if (!(pose.height > 0) || pose.height > 50000000) errors.push(`${prefix}: ${key} height suspicious (${pose.height})`);
      if (pose.pitch > 10 || pose.pitch < -179) warnings.push(`${prefix}: ${key} pitch unusual (${pose.pitch}°)`);
    }
    if (s.durationSec < 2) warnings.push(`${prefix}: very short duration (${s.durationSec}s).`);
    // mobile text readability heuristic
    for (const label of (s.overlays?.labels || [])) {
      if ((label.text || "").length > 42) warnings.push(`${prefix}: label "${label.text.slice(0, 24)}..." is long for mobile.`);
    }
    if ((s.overlays?.title || "").length > 28) warnings.push(`${prefix}: title may be too long for mobile.`);
  }
  if (Math.abs(total - project.durationSec) > 0.2) warnings.push(`Duration mismatch: scenes sum ${total}s vs project ${project.durationSec}s.`);
  if (project.dataSources?.google3dTiles && !project.dataSources?.googleApiKeyEnv) {
    warnings.push("Google 3D Tiles enabled but no googleApiKeyEnv configured.");
  }
  return { errors, warnings, totalDuration: round1(total) };
}

export function slugify(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "project";
}
function clampNum(n, a, b) { return Math.max(a, Math.min(b, n)); }
function round1(n) { return Math.round(n * 10) / 10; }
