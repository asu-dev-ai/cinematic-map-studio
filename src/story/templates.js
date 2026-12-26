import { normalizeProject } from "./schema.js";

const MODE_DEFAULTS = {
  "cinematic-satellite-journey": { kicker: "CINEMATIC JOURNEY", color: "#D4A574" },
  "geopolitical-documentary": { kicker: "GEOPOLITICAL BRIEF", color: "#8FB7D9" },
  "flight-shipping-routes": { kicker: "GLOBAL ROUTES", color: "#7FC7C0" },
  "terrain-documentary": { kicker: "TERRAIN STUDY", color: "#B7C98A" },
  "historical-geography": { kicker: "HISTORICAL GEOGRAPHY", color: "#D8B48C" },
  "city-reveal": { kicker: "CITY REVEAL", color: "#C9B2E8" },
};

export function parseLocations(text) {
  return String(text || "")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      // name, lat, lon  OR  lat, lon
      const parts = line.split(",").map((p) => p.trim());
      if (parts.length >= 3) {
        const lat = Number(parts[1]); const lon = Number(parts[2]);
        if (Number.isFinite(lat) && Number.isFinite(lon)) return { name: parts[0], lat, lon };
      }
      if (parts.length === 2) {
        const lat = Number(parts[0]); const lon = Number(parts[1]);
        if (Number.isFinite(lat) && Number.isFinite(lon)) return { name: `Location ${lat.toFixed(2)}, ${lon.toFixed(2)}`, lat, lon };
      }
      return null;
    })
    .filter(Boolean);
}

export function generateProject({ topic, mode, aspect, durationSec, fps, locations }) {
  const locs = locations && locations.length ? locations : defaultLocationsForMode(mode);
  const primary = locs[0];
  const secondary = locs[1] || offsetLocation(primary, 0.18, 0.03, "Nearby");
  const meta = MODE_DEFAULTS[mode] || MODE_DEFAULTS["cinematic-satellite-journey"];
  const total = clamp(durationSec || 36, 15, 120);
  // Allocate durations
  const d = splitDurations(total, 5);

  const scenes = [];

  // 1. Opening globe
  scenes.push({
    id: "opening",
    name: "Opening - Globe",
    durationSec: d[0],
    location: { name: "Earth", lon: primary.lon, lat: primary.lat, height: 20000000 },
    camera: {
      type: "orbit",
      start: { lon: primary.lon - 40, lat: Math.max(-60, primary.lat - 10), height: 22000000, heading: 0, pitch: -90, roll: 0 },
      end:   { lon: primary.lon - 10, lat: Math.min(70, primary.lat + 5), height: 16000000, heading: 15, pitch: -90, roll: 0 },
    },
    overlays: {
      title: topicToTitle(topic),
      subtitle: meta.kicker,
      labels: [],
      markers: [],
      route: null,
    },
    transition: "cut",
    voiceoverCue: `Opening view. Establish the global context for ${primary.name}.`,
    sfxCue: "low_whoosh",
    musicCue: "intro",
  });

  // 2. Approach
  scenes.push({
    id: "approach",
    name: `Approach - ${primary.name}`,
    durationSec: d[1],
    location: { name: primary.name, lon: primary.lon, lat: primary.lat, height: 2500000 },
    camera: {
      type: "fly",
      start: { lon: primary.lon - 10, lat: Math.min(70, primary.lat + 5), height: 16000000, heading: 15, pitch: -90, roll: 0 },
      end:   { lon: primary.lon + 1.2, lat: primary.lat + 1.0, height: 2500000, heading: 35, pitch: -60, roll: 0 },
    },
    overlays: {
      title: null,
      subtitle: primary.name,
      labels: [{ text: primary.name, lon: primary.lon, lat: primary.lat, scale: 1.0 }],
      markers: [{ name: primary.name, lon: primary.lon, lat: primary.lat, style: "pin", color: meta.color }],
      route: null,
    },
    transition: "dissolve",
    voiceoverCue: `Descend toward ${primary.name}.`,
    sfxCue: "air_move",
    musicCue: "build",
  });

  // 3. Mode-specific middle
  scenes.push(modeScene(mode, primary, secondary, d[2], meta));

  // 4. Detail / reveal
  scenes.push({
    id: "reveal",
    name: `Reveal - ${secondary.name}`,
    durationSec: d[3],
    location: { name: secondary.name, lon: secondary.lon, lat: secondary.lat, height: 80000 },
    camera: {
      type: "fly",
      start: { lon: primary.lon + 0.3, lat: primary.lat + 0.25, height: 500000, heading: 40, pitch: -45, roll: 0 },
      end:   { lon: secondary.lon + 0.03, lat: secondary.lat - 0.02, height: 80000, heading: 150, pitch: -30, roll: 0 },
    },
    overlays: {
      title: null,
      subtitle: null,
      labels: [{ text: secondary.name, lon: secondary.lon, lat: secondary.lat, scale: 1.0 }],
      markers: [{ name: secondary.name, lon: secondary.lon, lat: secondary.lat, style: "diamond", color: meta.color }],
      route: mode === "flight-shipping-routes" ? {
        type: "route",
        color: meta.color,
        width: 3,
        points: [
          { lon: primary.lon, lat: primary.lat },
          { lon: (primary.lon + secondary.lon) / 2, lat: (primary.lat + secondary.lat) / 2 + 0.2 },
          { lon: secondary.lon, lat: secondary.lat },
        ],
      } : null,
    },
    transition: "dissolve",
    voiceoverCue: `Focus on ${secondary.name} and its geographic context.`,
    sfxCue: "soft_pulse",
    musicCue: "main",
  });

  // 5. Closing
  scenes.push({
    id: "closing",
    name: "Closing",
    durationSec: d[4],
    location: { name: primary.name, lon: primary.lon, lat: primary.lat, height: 120000 },
    camera: {
      type: "orbit",
      start: { lon: secondary.lon + 0.03, lat: secondary.lat - 0.02, height: 80000, heading: 150, pitch: -30, roll: 0 },
      end:   { lon: primary.lon - 0.05, lat: primary.lat - 0.05, height: 120000, heading: 260, pitch: -40, roll: 0 },
    },
    overlays: {
      title: topicToTitle(topic),
      subtitle: "Geography in motion",
      labels: [],
      markers: [],
      route: null,
    },
    transition: "fade",
    voiceoverCue: "Closing statement and visual hold.",
    sfxCue: "outro",
    musicCue: "outro",
  });

  return normalizeProject({
    title: topic || `${primary.name} Documentary`,
    topic,
    mode,
    aspect: aspect || "9:16",
    durationSec: total,
    fps: fps || 30,
    resolution: (aspect === "16:9") ? { width: 1920, height: 1080 } : { width: 1080, height: 1920 },
    scenes,
  });
}

function modeScene(mode, primary, secondary, durationSec, meta) {
  const base = {
    id: "context",
    name: "Context",
    durationSec,
    location: { name: primary.name, lon: primary.lon, lat: primary.lat, height: 500000 },
    camera: {
      type: "fly",
      start: { lon: primary.lon + 1.2, lat: primary.lat + 1.0, height: 2500000, heading: 35, pitch: -60, roll: 0 },
      end:   { lon: primary.lon + 0.3, lat: primary.lat + 0.25, height: 500000, heading: 40, pitch: -45, roll: 0 },
    },
    overlays: {
      title: null,
      subtitle: null,
      labels: [{ text: primary.name, lon: primary.lon, lat: primary.lat, scale: 1.1 }],
      markers: [{ name: primary.name, lon: primary.lon, lat: primary.lat, style: "dot", color: meta.color }],
      route: null,
    },
    transition: "dissolve",
    voiceoverCue: `Context scene for ${primary.name}.`,
    sfxCue: "soft_pulse",
    musicCue: "main",
  };

  if (mode === "geopolitical-documentary") {
    base.name = "Geopolitical context";
    base.overlays.highlight = { type: "circle", lon: primary.lon, lat: primary.lat, radiusM: 180000, color: meta.color };
    base.overlays.labels.push({ text: "Area of focus", lon: primary.lon, lat: primary.lat - 0.6, scale: 0.7, color: "#D8E6F3" });
    base.voiceoverCue = `Highlight the geopolitical context around ${primary.name}.`;
  } else if (mode === "flight-shipping-routes") {
    base.name = "Route overview";
    base.overlays.route = {
      type: "route",
      color: meta.color,
      width: 4,
      points: [
        { lon: primary.lon, lat: primary.lat },
        { lon: (primary.lon + secondary.lon) / 2, lat: (primary.lat + secondary.lat) / 2 + 0.3 },
        { lon: secondary.lon, lat: secondary.lat },
      ],
    };
    base.voiceoverCue = `Trace the route connecting ${primary.name} and ${secondary.name}.`;
  } else if (mode === "terrain-documentary") {
    base.name = "Terrain context";
    base.camera.end.pitch = -35;
    base.camera.end.height = 220000;
    base.voiceoverCue = `Examine the terrain and natural formations around ${primary.name}.`;
  } else if (mode === "historical-geography") {
    base.name = "Historical geography context";
    base.overlays.highlight = { type: "circle", lon: primary.lon, lat: primary.lat, radiusM: 250000, color: meta.color };
    base.voiceoverCue = `Place ${primary.name} in its historical geographic setting. Use verified historical boundaries when available.`;
  } else if (mode === "city-reveal") {
    base.name = "Urban approach";
    base.camera.end.height = 120000;
    base.camera.end.pitch = -35;
    base.voiceoverCue = `Approach the urban landscape of ${primary.name}.`;
  } else {
    base.name = "Regional context";
  }
  return base;
}

function defaultLocationsForMode(mode) {
  const map = {
    "cinematic-satellite-journey": [
      { name: "AlUla", lat: 26.608, lon: 37.953 },
      { name: "Hegra", lat: 26.791, lon: 37.954 },
    ],
    "geopolitical-documentary": [
      { name: "Strait of Hormuz", lat: 26.5667, lon: 56.2500 },
      { name: "Musandam Peninsula", lat: 26.0469, lon: 56.2467 },
    ],
    "flight-shipping-routes": [
      { name: "Dubai", lat: 25.2048, lon: 55.2708 },
      { name: "Doha", lat: 25.2854, lon: 51.5310 },
    ],
    "terrain-documentary": [
      { name: "Grand Canyon", lat: 36.1069, lon: -112.1129 },
      { name: "Horseshoe Bend", lat: 36.8792, lon: -111.5105 },
    ],
    "historical-geography": [
      { name: "Rome", lat: 41.9028, lon: 12.4964 },
      { name: "Ostia Antica", lat: 41.7558, lon: 12.2916 },
    ],
    "city-reveal": [
      { name: "Dubai", lat: 25.1972, lon: 55.2744 },
      { name: "Burj Khalifa", lat: 25.1972, lon: 55.2744 },
    ],
  };
  return map[mode] || map["cinematic-satellite-journey"];
}

function offsetLocation(loc, dLat, dLon, name) {
  return { name, lat: loc.lat + dLat, lon: loc.lon + dLon };
}

function splitDurations(total, n) {
  // weighted: opening a bit longer, middle balanced
  const weights = [0.16, 0.2, 0.2, 0.24, 0.2];
  const raw = weights.map((w) => Math.round(total * w));
  let sum = raw.reduce((a, b) => a + b, 0);
  // fix rounding
  raw[raw.length - 1] += (total - sum);
  return raw;
}

function topicToTitle(topic) {
  const t = String(topic || "").trim();
  if (!t) return "UNTITLED";
  // keep it short
  const first = t.split(/[:\-–—]/)[0].trim();
  return first.toUpperCase().slice(0, 28);
}

function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
