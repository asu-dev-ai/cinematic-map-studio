import { createStudioViewer, getAttributionText, getConfig, enableGooglePhotorealistic } from "./engine/viewer.js";
import { applySceneCameraAt, flyToPose } from "./engine/camera.js";
import { applySceneOverlays, showTitleCard, showLowerThird, setSceneBadge, setAttribution } from "./engine/overlays.js";
import { normalizeProject, validateProject } from "./story/schema.js";
import { generateProject, parseLocations } from "./story/templates.js";
import { buildTimeline, sceneAtTime, formatTime } from "./render/timeline.js";
import { runPreflight, formatQcReport } from "./render/qc.js";

const state = {
  ctx: null,
  project: null,
  timeline: null,
  playing: false,
  currentTime: 0,
  lastTick: null,
  activeSceneId: null,
  rafId: null,
  recorder: null,
  recordedChunks: [],
};

const els = {};

function $(id) { return document.getElementById(id); }

function log(msg, cls = "") {
  const line = `[${new Date().toLocaleTimeString()}] ${msg}`;
  const el = els.statusLog;
  const div = document.createElement("div");
  if (cls) div.className = cls;
  div.textContent = line;
  el.appendChild(div);
  el.scrollTop = el.scrollHeight;
  console.log(line);
}

function setStatus(msg, cls = "") { log(msg, cls); }

async function init() {
  bindEls();
  bindEvents();
  resizeViewportForAspect("9:16");

  setStatus("Initializing Cesium viewer...");
  state.ctx = await createStudioViewer("cesiumContainer");
  setAttribution(getAttributionText(state.ctx));
  setStatus(`Viewer ready. Imagery: ${state.ctx.imageryName}. Terrain: ${state.ctx.terrainName}.`, "log-ok");

  // Load example project by default.
  await loadExampleProject();

  // Render mode API for Playwright capture.
  exposeRenderApi();
  handleQueryParams();

  // Start render loop.
  requestAnimationFrame(tick);
}

function bindEls() {
  els.topicInput = $("topicInput");
  els.modeSelect = $("modeSelect");
  els.aspectSelect = $("aspectSelect");
  els.durationInput = $("durationInput");
  els.fpsSelect = $("fpsSelect");
  els.locationsInput = $("locationsInput");
  els.loadExampleBtn = $("loadExampleBtn");
  els.generateBtn = $("generateBtn");
  els.sceneList = $("sceneList");
  els.sceneEditor = $("sceneEditor");
  els.previewBtn = $("previewBtn");
  els.stopBtn = $("stopBtn");
  els.recordBtn = $("recordBtn");
  els.qcBtn = $("qcBtn");
  els.statusLog = $("statusLog");
  els.playPauseBtn = $("playPauseBtn");
  els.scrub = $("scrub");
  els.timeLabel = $("timeLabel");
  els.resolutionLabel = $("resolutionLabel");
  els.viewportFrame = $("viewportFrame");
}

function bindEvents() {
  els.loadExampleBtn.addEventListener("click", loadExampleProject);
  els.generateBtn.addEventListener("click", generateFromForm);
  els.previewBtn.addEventListener("click", () => playFrom(0));
  els.stopBtn.addEventListener("click", stopPlayback);
  els.recordBtn.addEventListener("click", toggleRecording);
  els.qcBtn.addEventListener("click", runQc);
  els.playPauseBtn.addEventListener("click", togglePlayPause);
  els.scrub.addEventListener("input", onScrub);
  els.aspectSelect.addEventListener("change", () => {
    resizeViewportForAspect(els.aspectSelect.value);
    syncResolutionLabel();
  });
  window.addEventListener("resize", () => resizeViewportForAspect(state.project?.aspect || els.aspectSelect.value));
}

async function loadExampleProject() {
  try {
    const res = await fetch("/projects/example-saudi.json");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const raw = await res.json();
    applyProject(normalizeProject(raw));
    setStatus(`Loaded example project: ${state.project.title}`, "log-ok");
  } catch (e) {
    console.warn(e);
    setStatus("Could not load example JSON; generating from form instead.", "log-warn");
    generateFromForm();
  }
}

function generateFromForm() {
  const topic = els.topicInput.value.trim() || "Untitled Documentary";
  const mode = els.modeSelect.value;
  const aspect = els.aspectSelect.value;
  const durationSec = Number(els.durationInput.value) || 36;
  const fps = Number(els.fpsSelect.value) || 30;
  const locations = parseLocations(els.locationsInput.value);
  const project = generateProject({ topic, mode, aspect, durationSec, fps, locations });
  applyProject(project);
  setStatus(`Generated storyboard: ${project.scenes.length} scenes, ${project.durationSec}s (${mode}).`, "log-ok");
}

function applyProject(project) {
  state.project = normalizeProject(project);
  state.timeline = buildTimeline(state.project);
  state.currentTime = 0;
  state.activeSceneId = null;

  // Sync form
  els.topicInput.value = state.project.topic || state.project.title;
  els.modeSelect.value = state.project.mode;
  els.aspectSelect.value = state.project.aspect;
  els.durationInput.value = state.project.durationSec;
  els.fpsSelect.value = String(state.project.fps);
  resizeViewportForAspect(state.project.aspect);
  syncResolutionLabel();
  renderSceneList();
  renderSceneEditor(null);
  seekTo(0);
  updateTransport();
}

function resizeViewportForAspect(aspect) {
  const frame = els.viewportFrame;
  if (aspect === "16:9") {
    frame.classList.remove("aspect-9-16");
    frame.classList.add("aspect-16-9");
  } else {
    frame.classList.remove("aspect-16-9");
    frame.classList.add("aspect-9-16");
  }
}

function syncResolutionLabel() {
  const p = state.project;
  if (!p) return;
  els.resolutionLabel.textContent = `${p.resolution.width}×${p.resolution.height} · ${p.fps}fps`;
}

function renderSceneList() {
  const list = els.sceneList;
  list.innerHTML = "";
  state.project.scenes.forEach((scene, idx) => {
    const item = document.createElement("div");
    item.className = "scene-item" + (scene.id === state.activeSceneId ? " active" : "");
    item.innerHTML = `<div><div>${idx + 1}. ${escapeHtml(scene.name)}</div><div class="meta">${escapeHtml(scene.camera?.type || "fly")}</div></div><div class="meta">${scene.durationSec}s</div>`;
    item.addEventListener("click", () => selectScene(scene.id));
    list.appendChild(item);
  });
}

function selectScene(sceneId) {
  state.activeSceneId = sceneId;
  renderSceneList();
  const scene = state.project.scenes.find((s) => s.id === sceneId);
  renderSceneEditor(scene);
  if (scene) {
    // Jump playhead to scene start
    const tl = state.timeline.entries.find((e) => e.scene.id === sceneId);
    if (tl) seekTo(tl.start);
  }
}

function renderSceneEditor(scene) {
  const ed = els.sceneEditor;
  if (!scene) {
    ed.innerHTML = '<div class="muted">Select a scene to edit its name, duration, and voiceover cue.</div>';
    return;
  }
  ed.innerHTML = `
    <label>Scene name<input id="edName" type="text" value="${escapeAttr(scene.name)}" /></label>
    <div class="row">
      <label>Duration (s)<input id="edDur" type="number" min="1" max="120" value="${scene.durationSec}" /></label>
      <label>Camera type
        <select id="edCamType">
          <option value="fly" ${scene.camera.type === "fly" ? "selected" : ""}>fly</option>
          <option value="orbit" ${scene.camera.type === "orbit" ? "selected" : ""}>orbit</option>
        </select>
      </label>
    </div>
    <label>Title overlay<input id="edTitle" type="text" value="${escapeAttr(scene.overlays?.title || "")}" /></label>
    <label>Subtitle / lower third<input id="edSub" type="text" value="${escapeAttr(scene.overlays?.subtitle || "")}" /></label>
    <label>Voiceover cue<textarea id="edVo" rows="2">${escapeHtml(scene.voiceoverCue || "")}</textarea></label>
    <div class="row">
      <button id="edApply" class="btn primary">Apply</button>
      <button id="edFly" class="btn secondary">Preview camera</button>
    </div>
  `;
  ed.querySelector("#edApply").addEventListener("click", () => applySceneEdits(scene.id));
  ed.querySelector("#edFly").addEventListener("click", () => previewSceneCamera(scene.id));
}

function applySceneEdits(sceneId) {
  const scene = state.project.scenes.find((s) => s.id === sceneId);
  if (!scene) return;
  scene.name = $("edName").value.trim() || scene.name;
  scene.durationSec = Math.max(1, Number($("edDur").value) || scene.durationSec);
  scene.camera.type = $("edCamType").value;
  scene.overlays = scene.overlays || {};
  scene.overlays.title = $("edTitle").value;
  scene.overlays.subtitle = $("edSub").value;
  scene.voiceoverCue = $("edVo").value;
  state.project = normalizeProject(state.project); // renormalize durations
  state.timeline = buildTimeline(state.project);
  renderSceneList();
  syncResolutionLabel();
  setStatus(`Updated scene: ${scene.name}`, "log-ok");
  seekTo(state.currentTime);
}

async function previewSceneCamera(sceneId) {
  const scene = state.project.scenes.find((s) => s.id === sceneId);
  if (!scene) return;
  setStatus(`Previewing camera: ${scene.name}`);
  await flyToPose(state.ctx.viewer, scene.camera.start, 1.2);
  await flyToPose(state.ctx.viewer, scene.camera.end, Math.max(1.5, scene.durationSec * 0.6));
  setStatus(`Camera preview complete: ${scene.name}`, "log-ok");
}

function playFrom(timeSec) {
  state.currentTime = Math.max(0, Math.min(timeSec, state.timeline.total));
  state.playing = true;
  state.lastTick = null;
  els.playPauseBtn.textContent = "⏸";
  setStatus(`Playback started at ${formatTime(state.currentTime)}.`);
}

function stopPlayback() {
  state.playing = false;
  state.lastTick = null;
  els.playPauseBtn.textContent = "▶";
  setStatus("Playback stopped.");
}

function togglePlayPause() {
  if (state.playing) stopPlayback();
  else playFrom(state.currentTime >= state.timeline.total - 0.05 ? 0 : state.currentTime);
}

function onScrub() {
  const t = (Number(els.scrub.value) / 1000) * (state.timeline?.total || 0);
  seekTo(t);
}

function seekTo(timeSec) {
  state.currentTime = Math.max(0, Math.min(timeSec, state.timeline?.total || 0));
  applyFrameAt(state.currentTime);
  updateTransport();
}

function updateTransport() {
  const total = state.timeline?.total || 0;
  els.scrub.value = String(total > 0 ? (state.currentTime / total) * 1000 : 0);
  els.timeLabel.textContent = `${formatTime(state.currentTime)} / ${formatTime(total)}`;
}

function applyFrameAt(timeSec) {
  if (!state.project || !state.timeline) return;
  const entry = sceneAtTime(state.timeline, timeSec);
  if (!entry) return;

  // Only rebuild overlays when scene changes (perf).
  if (state.activeSceneId !== entry.scene.id) {
    state.activeSceneId = entry.scene.id;
    renderSceneList();
    applySceneOverlays(state.ctx.viewer, entry.scene);
    setSceneBadge(entry.scene.name || "");
  }

  applySceneCameraAt(state.ctx.viewer, entry.scene, entry.local);

  // Titles: show at start of scene, fade logic approximated by time window.
  const ov = entry.scene.overlays || {};
  const showTitle = (ov.title || ov.subtitle) && entry.local < 0.85;
  showTitleCard({
    kicker: entry.index === 0 || entry.index === state.project.scenes.length - 1 ? (state.project.modeLabel || modeKicker(state.project.mode)) : "",
    title: showTitle ? (ov.title || "") : "",
    subtitle: showTitle ? (ov.subtitle || "") : "",
    centered: Boolean(ov.title && !ov.labels?.length) || entry.index === 0 || entry.index === state.project.scenes.length - 1,
  });
  showLowerThird((!ov.title && ov.subtitle && entry.local < 0.9) ? ov.subtitle : "");
}

function modeKicker(mode) {
  const map = {
    "cinematic-satellite-journey": "CINEMATIC JOURNEY",
    "geopolitical-documentary": "GEOPOLITICAL BRIEF",
    "flight-shipping-routes": "GLOBAL ROUTES",
    "terrain-documentary": "TERRAIN STUDY",
    "historical-geography": "HISTORICAL GEOGRAPHY",
    "city-reveal": "CITY REVEAL",
  };
  return map[mode] || "DOCUMENTARY";
}

function tick(ts) {
  if (state.playing && state.timeline) {
    if (state.lastTick == null) state.lastTick = ts;
    const dt = Math.min(0.1, (ts - state.lastTick) / 1000);
    state.lastTick = ts;
    state.currentTime += dt;
    if (state.currentTime >= state.timeline.total) {
      state.currentTime = state.timeline.total;
      state.playing = false;
      els.playPauseBtn.textContent = "▶";
      setStatus("Playback finished.", "log-ok");
      if (state._resolvePlay) { state._resolvePlay(); state._resolvePlay = null; }
    }
    applyFrameAt(state.currentTime);
    updateTransport();
  }
  requestAnimationFrame(tick);
}

function runQc() {
  const report = runPreflight(state.project, state.ctx);
  const text = formatQcReport(report);
  text.split("\n").forEach((line) => {
    const cls = line.startsWith(" ✗") || line.startsWith("Errors") ? "log-err"
      : line.startsWith(" -") && !report.ok ? "log-warn"
      : line.startsWith("Warnings") ? "log-warn"
      : line.includes("PASS") ? "log-ok" : "";
    log(line, cls);
  });
  return report;
}

// --- Recording (WebM via canvas capture) ---
async function toggleRecording() {
  if (state.recorder) {
    state.recorder.stop();
    return;
  }
  await recordWebm();
}

async function recordWebm() {
  const report = runQc();
  if (!report.ok) {
    setStatus("Fix QC errors before recording.", "log-err");
    return;
  }

  const canvas = state.ctx.viewer.scene.canvas;
  const fps = state.project.fps || 30;
  const stream = canvas.captureStream(fps);

  // Try to include audio if a media element exists (future extension).
  const audioEl = document.querySelector("audio");
  if (audioEl && audioEl.captureStream) {
    try {
      const a = audioEl.captureStream();
      a.getAudioTracks().forEach((t) => stream.addTrack(t));
    } catch (_) {}
  }

  const mimeCandidates = [
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
  ];
  const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || "video/webm";
  state.recordedChunks = [];
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 8_000_000 });
  state.recorder = recorder;

  recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) state.recordedChunks.push(e.data); };
  recorder.onstop = () => {
    const blob = new Blob(state.recordedChunks, { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(state.project.id || "export")}.webm`;
    a.click();
    URL.revokeObjectURL(url);
    state.recorder = null;
    els.recordBtn.textContent = "Record WebM";
    setStatus(`WebM exported (${(blob.size / 1024 / 1024).toFixed(1)} MB). Note: DOM title overlays may not be included in canvas-only capture; use Playwright+FFmpeg render for full-frame master MP4.`, "log-warn");
  };

  els.recordBtn.textContent = "Stop recording";
  setStatus(`Recording WebM (${mimeType})...`, "log-ok");
  recorder.start(250);
  playFrom(0);

  // Auto-stop at end
  await waitForPlaybackEnd();
  if (state.recorder && state.recorder.state === "recording") {
    state.recorder.stop();
  }
}

function waitForPlaybackEnd() {
  return new Promise((resolve) => { state._resolvePlay = resolve; });
}

// --- Query params / render mode ---
function handleQueryParams() {
  const params = new URLSearchParams(window.location.search);
  if (params.get("safe") === "1") document.body.classList.add("show-safe");
  if (params.get("render") === "1") {
    document.body.classList.add("render-mode");
    setStatus("Render mode enabled (deterministic frame API exposed as window.__CMS__).", "log-ok");
  }
}

function exposeRenderApi() {
  window.__CMS__ = {
    getProject: () => state.project,
    getTimeline: () => state.timeline,
    getState: () => ({ time: state.currentTime, playing: state.playing, scene: state.activeSceneId }),
    seekTo: (t) => { state.playing = false; seekTo(Number(t) || 0); },
    applyFrameAt: (t) => { state.playing = false; state.currentTime = Number(t) || 0; applyFrameAt(state.currentTime); updateTransport(); },
    play: () => playFrom(state.currentTime),
    stop: () => stopPlayback(),
    waitForIdle: async () => { await waitForViewerIdle(); },
    runQc: () => runQc(),
    loadProject: (p) => applyProject(normalizeProject(p)),
    setSize: (w, h) => {
      const frame = $("viewportFrame");
      frame.style.width = w + "px";
      frame.style.height = h + "px";
      frame.style.aspectRatio = "auto";
    },
    getCanvasDataUrl: () => state.ctx.viewer.scene.canvas.toDataURL("image/png"),
  };
}

async function waitForViewerIdle() {
  const viewer = state.ctx.viewer;
  // Wait a couple of renders and for tile loading to settle.
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const start = Date.now();
  while (Date.now() - start < 4000) {
    const globeTilesLoaded = viewer.scene.globe.tilesLoaded;
    const dsLoading = viewer.dataSourceDisplay?.ready !== false;
    if (globeTilesLoaded && dsLoading) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  // one more frame
  await new Promise((r) => requestAnimationFrame(r));
}

// --- Utils ---
function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function escapeAttr(s) { return escapeHtml(s).replace(/"/g, "&quot;"); }

// Boot
init().catch((err) => {
  console.error(err);
  const el = document.getElementById("statusLog");
  if (el) el.textContent = `Init error: ${err.message}\n${err.stack || ""}`;
});
