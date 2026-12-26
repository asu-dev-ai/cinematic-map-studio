import {
  Ion,
  Viewer,
  createWorldTerrainAsync,
  EllipsoidTerrainProvider,
  ArcGisMapServerImageryProvider,
  UrlTemplateImageryProvider,
  Cesium3DTileset,
  Color,
  Cartesian3,
  Math as CesiumMath,
} from "./cesium.js";
import { createKeylessTerrainProvider } from "./terrain.js";

export function getConfig() {
  return {
    ionToken: import.meta.env.VITE_CESIUM_ION_TOKEN || "",
    googleApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "",
  };
}

export async function createStudioViewer(containerId, options = {}) {
  const cfg = getConfig();
  const useIon = Boolean(cfg.ionToken);
  if (useIon) Ion.defaultAccessToken = cfg.ionToken;
  else Ion.defaultAccessToken = undefined;

  // Terrain: Ion world terrain when token exists, else FREE no-key Terrarium terrain.
  let terrainProvider;
  let terrainName = "AWS Terrarium Terrain (free, no key)";
  if (useIon) {
    try {
      terrainProvider = await createWorldTerrainAsync();
      terrainName = "Cesium World Terrain (Ion)";
    } catch (e) {
      console.warn("World Terrain unavailable, falling back to Terrarium:", e);
      terrainProvider = createKeylessTerrainProvider();
    }
  } else {
    try {
      terrainProvider = createKeylessTerrainProvider();
    } catch (e) {
      console.warn("Terrarium terrain unavailable, falling back to ellipsoid:", e);
      terrainProvider = new EllipsoidTerrainProvider();
      terrainName = "Ellipsoid (fallback)";
    }
  }

  const viewer = new Viewer(containerId, {
    terrainProvider,
    animation: false,
    timeline: false,
    baseLayerPicker: false,
    geocoder: false,
    homeButton: false,
    sceneModePicker: false,
    navigationHelpButton: false,
    fullscreenButton: false,
    infoBox: false,
    selectionIndicator: false,
    shouldAnimate: false,
    shadows: false,
    requestRenderMode: false, // we render continuously during playback/capture
    maximumRenderTimeChange: Infinity,
    targetFrameRate: undefined,
    useBrowserRecommendedResolution: false,
    creditContainer: document.createElement("div"), // hide default; we show our own badge
  });

  const scene = viewer.scene;
  const globe = scene.globe;
  scene.backgroundColor = Color.BLACK;
  globe.enableLighting = true;
  globe.showGroundAtmosphere = true;
  globe.depthTestAgainstTerrain = true;
  scene.fog.enabled = true;
  scene.fog.density = 0.0002;
  scene.fog.minimumBrightness = 0.03;
  scene.skyAtmosphere.show = true;
  scene.skyAtmosphere.brightnessShift = -0.02;
  scene.highDynamicRange = false; // keep consistent across machines
  scene.postProcessStages.fxaa.enabled = true;

  // Imagery: default to ESRI World Imagery (no key) for real satellite look.
  viewer.imageryLayers.removeAll();
  let imageryName = "ESRI World Imagery";
  try {
    const esri = await ArcGisMapServerImageryProvider.fromUrl(
      "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer"
    );
    viewer.imageryLayers.addImageryProvider(esri);
  } catch (e) {
    console.warn("ESRI imagery failed, falling back to OSM:", e);
    const osm = new UrlTemplateImageryProvider({
      url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      credit: "© OpenStreetMap contributors",
    });
    viewer.imageryLayers.addImageryProvider(osm);
    imageryName = "OpenStreetMap (fallback)";
  }

  // Optional label overlay (light, non-intrusive) - only when Ion is available.
  let labelsLayer = null;
  if (useIon) {
    try {
      // Ion "Bing Maps Labels Only" asset is not guaranteed; skip silently.
    } catch (_) {}
  }

  // Camera controls: keep available for preview but not chaotic.
  const ssc = scene.screenSpaceCameraController;
  ssc.enableLook = true;
  ssc.enableRotate = true;
  ssc.enableTilt = true;
  ssc.enableZoom = true;
  ssc.minimumZoomDistance = 10;
  ssc.maximumZoomDistance = 30000000;

  // Set a nice initial globe view.
  viewer.camera.setView({
    destination: Cartesian3.fromDegrees(20, 20, 22000000),
    orientation: { heading: 0, pitch: CesiumMath.toRadians(-90), roll: 0 },
  });

  // Resolution scale for sharper output (capped for perf).
  viewer.resolutionScale = Math.min(window.devicePixelRatio || 1, 2);

  return {
    viewer,
    scene,
    globe,
    terrainName,
    imageryName,
    google3dTileset: null,
    config: cfg,
  };
}

export async function enableGooglePhotorealistic(ctx) {
  const { viewer, config } = ctx;
  if (!config.googleApiKey) {
    throw new Error("Google Photorealistic 3D Tiles requires VITE_GOOGLE_MAPS_API_KEY.");
  }
  // Hide base globe imagery/terrain conflict: keep globe but add 3D tiles on top.
  const url = "https://tile.googleapis.com/v1/3dtiles/root.json?key=" + config.googleApiKey;
  const tileset = await Cesium3DTileset.fromUrl(url, {
    showCreditsOnScreen: true,
  });
  viewer.scene.primitives.add(tileset);
  ctx.google3dTileset = tileset;
  // Google 3D Tiles includes its own terrain/buildings; hide base globe to avoid double-vision.
  viewer.scene.globe.show = false;
  viewer.imageryLayers.removeAll();
  ctx.imageryName = "Google Photorealistic 3D Tiles";
  ctx.terrainName = "Google Photorealistic 3D Tiles";
  return tileset;
}

export function disableGooglePhotorealistic(ctx) {
  if (ctx.google3dTileset) {
    ctx.viewer.scene.primitives.remove(ctx.google3dTileset);
    ctx.google3dTileset = null;
  }
  ctx.viewer.scene.globe.show = true;
}

export function getAttributionText(ctx) {
  const parts = [];
  if (ctx.imageryName) parts.push(`Imagery: ${ctx.imageryName}`);
  if (ctx.terrainName) parts.push(`Terrain: ${ctx.terrainName}`);
  parts.push("Rendering: CesiumJS");
  if (ctx.google3dTileset) parts.push("Google Photorealistic 3D Tiles (API key required; see Google terms)");
  return parts.join(" · ");
}

export function setResolutionScale(viewer, scale) {
  viewer.resolutionScale = scale;
}

export function getResolution(viewer) {
  const canvas = viewer.scene.canvas;
  return { width: canvas.width, height: canvas.height, cssWidth: canvas.clientWidth, cssHeight: canvas.clientHeight };
}
