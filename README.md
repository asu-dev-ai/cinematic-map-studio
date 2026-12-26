# Cinematic Map Studio

A working prototype for a cinematic 3D map documentary / YouTube Shorts production pipeline built on **CesiumJS**.

It is designed around the master spec in this workspace: story-driven scenes, deterministic camera moves, geographic overlays, QC checks, and a real MP4 render path (Playwright frame capture + FFmpeg).

> **Important honesty note**
> - This is a **real, runnable prototype**, not a mockup.
> - It does **not** magically guarantee "photorealistic 4K" output. Actual visual quality depends on the active data source (ESRI imagery, Cesium terrain, or Google Photorealistic 3D Tiles).
> - **Google Photorealistic 3D Tiles** require a Google Maps Platform API key with **Map Tiles API** enabled and billing configured. Without a key, the system falls back to ESRI World Imagery + ellipsoid terrain.
> - **Cesium World Terrain** requires a Cesium ion token. Without a token, the system falls back to ellipsoid terrain (still geographically correct coordinates/camera, but no 3D terrain elevation).
> - No fake geographic coordinates are used in the bundled example.

## What this build includes

- CesiumJS 3D globe viewer (Vite app)
- Production modes (story templates): cinematic satellite journey, geopolitical documentary, flight/shipping routes, terrain documentary, historical geography, city reveal
- Story-driven scene model (duration, location, camera start/end, overlays, transition, voiceover/sfx/music cues)
- Scene-by-scene storyboard UI + scene editor
- Preview playback with scrubber
- DOM overlay titles/lower-thirds (export-safe in headless renders)
- Automated QC checks (coordinates, camera, aspect/resolution, missing token/key warnings, runtime readiness)
- WebM recorder (canvas capture, quick draft)
- **MP4 master render script**: Playwright screenshots the viewport frame deterministically and FFmpeg encodes H.264 MP4
- Bundled example project: `projects/example-saudi.json` (AlUla / Hegra, Saudi Arabia)

## Repositories inspected (Stage 1)

| Repo | What was used |
|---|---|
| https://github.com/CesiumGS/cesium | Core engine. CesiumJS Viewer, terrain/imagery providers, camera flights, entities, 3D Tiles support. Apache-2.0. |
| https://github.com/CesiumGS/cesiumjs-skills | Reviewed skill catalog/structure (camera, entities, 3D-tiles, imagery, terrain-environment, time-properties, spatial-math). Used as guidance for module boundaries and API choices. |
| https://github.com/googlemaps-samples/js-3d-storytelling | Reference for story/camera config shape and Google Photorealistic 3D Tiles integration pattern (tileset URL + `GOOGLE_MAPS_API_KEY`, camera pose, attribution). Apache-2.0. |
| https://github.com/bouclem/OpenAnimateMyMaps | Referenced as map-animation inspiration (route/marker storytelling). Repo exists but README was not available at the raw path inspected; no code copied. |

## Architecture

```
index.html                 UI shell (project form, storyboard, transport, viewport)
src/
  main.js                  App controller (state, playback, export, render API)
  styles.css               Studio UI + overlay styling
  engine/
    viewer.js              Cesium viewer creation, imagery/terrain selection, Google 3D Tiles toggle
    camera.js              Deterministic camera pose interpolation + fly preview
    overlays.js            Markers/labels/routes/highlights + DOM title/lower-third
  story/
    schema.js              Project normalization + validation
    templates.js           Mode templates / storyboard generator from topic + locations
  render/
    timeline.js            Scene timing / seek
    qc.js                  Preflight & runtime quality checks
scripts/
  render-video.mjs         Playwright + FFmpeg deterministic MP4 renderer
  preflight.mjs            CLI preflight validation
projects/
  example-saudi.json       Example real-coordinates project
public/projects/           Same example served by Vite for the web UI
```

## Data sources & licensing

- **ESRI World Imagery** (default): real satellite imagery, no key in this prototype. Subject to Esri terms/attribution.
- **OpenStreetMap fallback**: only if ESRI fails.
- **Cesium World Terrain** (optional): requires Cesium ion token (`VITE_CESIUM_ION_TOKEN`). Ion terms apply.
- **Google Photorealistic 3D Tiles** (optional): requires Google Maps API key (`VITE_GOOGLE_MAPS_API_KEY`) with Map Tiles API enabled; billing/quotas apply; Google attribution required. Do not use without complying with Google terms.
- The app shows an attribution badge in the viewport. Keep attribution visible for exported videos when required by the provider.

## Setup

```powershell
npm install
npx playwright install chromium
Copy-Item .env.example .env
# edit .env to add keys (optional but recommended for terrain / Google tiles)
```

## Run the studio

```powershell
npm run dev
```

Open the printed local URL (default `http://localhost:5173`).

## Workflow (matches spec)

1. Enter topic/script, select mode/aspect/duration/fps, enter locations (`name, lat, lon` per line).
2. Click **Generate storyboard** (or **Load example**).
3. Select scenes in the storyboard, edit name/duration/title/voiceover cue, preview camera.
4. Click **Run QC** to see blocking errors/warnings.
5. Click **Preview** to play.
6. Click **Record WebM** for a quick draft (canvas capture).
7. Render a final MP4 master with FFmpeg (below).

## Render a real MP4 (recommended)

The deterministic renderer opens the app in Playwright, steps the timeline frame-by-frame, screenshots the full viewport (map + overlays), and encodes with FFmpeg.

```powershell
# example project (9:16, 1080x1920, 30fps)
npm run render:example

# custom
node scripts/render-video.mjs --project projects/example-saudi.json --out output/example-saudi.mp4
```

Output: `output/example-saidi.mp4` (or the path you pass).

Notes:
- The script starts a Vite dev server automatically (port 4173 by default).
- First render may be slow while Cesium tiles load.
- For true 4K, set project resolution to 3840x2160 (16:9) or 2160x3840 (9:16) **only when your data source and machine can support it**; then run with `--width/--height` or project resolution.
- Audio: attach narration/music in post (FFmpeg mix step) or extend the project audio pipeline. The project schema includes `audio` and per-scene cue fields.

## QC checks

The QC panel / CLI checks:
- coordinate validity (lat/lon ranges)
- camera pose presence and height sanity
- scene durations and total
- aspect/resolution consistency
- mobile text-length heuristics
- missing Cesium Ion token / Google key warnings
- runtime viewer readiness (canvas, scene, tileset)

CLI:
```powershell
npm run check
```

## Limitations (current prototype)

- Google Photorealistic 3D Tiles are supported in code but require a valid Google Maps API key; not enabled by default.
- Cesium World Terrain requires a Cesium ion token; default fallback is ellipsoid terrain.
- WebM recording captures the Cesium canvas stream; DOM title overlays may not appear in that mode. Use the Playwright+FFmpeg MP4 path for full-frame masters.
- Historical borders/routes are not bundled as verified datasets; the "historical geography" mode provides a story template and expects verified GeoJSON/boundary data to be supplied.
- Audio mixing is represented as cues/metadata; final narration/music mixing can be done via FFmpeg (a follow-up script can be added).
- This prototype renders deterministic camera paths by interpolation; for production you can extend with bezier/spline paths and per-frame terrain clamping.

## Next production steps

1. Add Cesium Ion token + (optionally) Google 3D Tiles key.
2. Add verified GeoJSON boundary datasets for geopolitical/historical modes.
3. Add terrain-aware camera clamping and collision checks.
4. Add bezier camera paths and easing presets per shot type.
5. Add audio track loading + FFmpeg muxing (`-i narration.wav -c:a aac`).
6. Add tiled/offscreen rendering for true 4K masters.
7. Add automated screenshot-based text-safe-area validation.
