import { validateProject } from "../story/schema.js";
import { getResolution } from "../engine/viewer.js";

export function runPreflight(project, ctx) {
  const { errors, warnings, totalDuration } = validateProject(project);
  const checks = [];

  // Resolution / aspect
  const aspect = project.aspect;
  const expected = aspect === "16:9" ? { w: 1920, h: 1080 } : { w: 1080, h: 1920 };
  if (project.resolution.width !== expected.w || project.resolution.height !== expected.h) {
    warnings.push(`Export resolution ${project.resolution.width}x${project.resolution.height} differs from recommended ${expected.w}x${expected.h}.`);
  }

  // Runtime viewer checks
  if (ctx?.viewer) {
    const res = getResolution(ctx.viewer);
    checks.push({ name: "Canvas attached", ok: res.cssWidth > 0 && res.cssHeight > 0, detail: `${res.cssWidth}x${res.cssHeight} css, ${res.width}x${res.height} px` });
    checks.push({ name: "Globe/scene ready", ok: !!ctx.viewer.scene && !!ctx.viewer.scene.globe, detail: ctx.viewer.scene ? "scene ok" : "missing scene" });
    const tiles = ctx.google3dTileset;
    if (tiles) {
      const ready = tiles.ready || tiles.tilesLoaded;
      checks.push({ name: "Google 3D tiles", ok: !!ready, detail: ready ? "tileset ready" : "tileset not fully loaded (wait before render)" });
    } else {
      checks.push({ name: "Imagery source", ok: true, detail: ctx.imageryName || "unknown" });
    }
    checks.push({ name: "Terrain source", ok: true, detail: ctx.terrainName || "unknown" });
  }

  // Data source honesty
  if (!ctx?.config?.googleApiKey && project.dataSources?.google3dTiles) {
    errors.push("Google Photorealistic 3D Tiles selected but VITE_GOOGLE_MAPS_API_KEY is not set.");
  }
  if (!ctx?.config?.ionToken) {
    warnings.push("No Cesium Ion token set. Using ellipsoid terrain (no real 3D terrain). Set VITE_CESIUM_ION_TOKEN for Cesium World Terrain.");
  }

  // Scene sanity
  project.scenes.forEach((s, i) => {
    if (!s.camera?.start || !s.camera?.end) errors.push(`Scene ${i + 1} missing camera start/end.`);
    if ((s.overlays?.labels || []).length > 4) warnings.push(`Scene ${i + 1} has many labels (${s.overlays.labels.length}); may clutter on mobile.`);
  });

  // Audio
  if (!project.audio?.voiceover && !project.audio?.music) {
    warnings.push("No voiceover/music attached. Export will be silent unless you add audio in post or attach tracks.");
  }

  checks.push({ name: "Scene count", ok: project.scenes.length > 0, detail: `${project.scenes.length} scenes` });
  checks.push({ name: "Total duration", ok: totalDuration > 0, detail: `${totalDuration}s` });
  checks.push({ name: "Validation errors", ok: errors.length === 0, detail: errors.length ? `${errors.length} error(s)` : "none" });
  checks.push({ name: "Warnings", ok: warnings.length === 0, detail: warnings.length ? `${warnings.length} warning(s)` : "none" });

  return { ok: errors.length === 0, errors, warnings, checks };
}

export function formatQcReport(report) {
  const lines = [];
  lines.push(report.ok ? "[QC] PASS (no blocking errors)" : "[QC] FAIL (blocking errors)");
  for (const c of report.checks) {
    lines.push(` ${c.ok ? "✓" : "✗"} ${c.name}: ${c.detail}`);
  }
  if (report.warnings.length) {
    lines.push("Warnings:");
    report.warnings.forEach((w) => lines.push(` - ${w}`));
  }
  if (report.errors.length) {
    lines.push("Errors:");
    report.errors.forEach((e) => lines.push(` - ${e}`));
  }
  return lines.join("\n");
}
