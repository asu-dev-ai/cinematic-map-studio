import {
  Cartesian3,
  Color,
  LabelStyle,
  VerticalOrigin,
  HorizontalOrigin,
  Cartesian2,
  HeightReference,
  NearFarScalar,
  PolylineGlowMaterialProperty,
  GeoJsonDataSource,
} from "./cesium.js";

export function clearOverlays(viewer) {
  viewer.entities.removeAll();
}

export function addMarker(viewer, marker) {
  const color = Color.fromCssColorString(marker.color || "#E8C27A");
  return viewer.entities.add({
    name: marker.name || "Marker",
    position: Cartesian3.fromDegrees(marker.lon, marker.lat),
    point: {
      pixelSize: marker.style === "dot" ? 8 : 12,
      color,
      outlineColor: Color.BLACK.withAlpha(0.7),
      outlineWidth: 2,
      heightReference: HeightReference.CLAMP_TO_GROUND,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    },
    label: {
      text: marker.name || "",
      font: "600 14px 'Space Grotesk', sans-serif",
      fillColor: Color.WHITE,
      outlineColor: Color.BLACK.withAlpha(0.85),
      outlineWidth: 3,
      style: LabelStyle.FILL_AND_OUTLINE,
      pixelOffset: new Cartesian2(0, -18),
      verticalOrigin: VerticalOrigin.BOTTOM,
      horizontalOrigin: HorizontalOrigin.CENTER,
      showBackground: false,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
      scaleByDistance: new NearFarScalar(1.5e2, 1.2, 8.0e6, 0.6),
    },
  });
}

export function addLabel(viewer, label) {
  const scale = label.scale || 1;
  const fontSize = Math.round(20 * scale);
  return viewer.entities.add({
    position: Cartesian3.fromDegrees(label.lon, label.lat),
    label: {
      text: label.text,
      font: `700 ${fontSize}px "Space Grotesk", sans-serif`,
      fillColor: Color.fromCssColorString(label.color || "#F5F1EA"),
      outlineColor: Color.BLACK.withAlpha(0.9),
      outlineWidth: 3,
      style: LabelStyle.FILL_AND_OUTLINE,
      pixelOffset: new Cartesian2(0, 0),
      verticalOrigin: VerticalOrigin.CENTER,
      horizontalOrigin: HorizontalOrigin.CENTER,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
      scaleByDistance: new NearFarScalar(1.5e2, 1.1, 1.5e7, 0.4),
      letterSpacing: 1.5,
    },
  });
}

export function addRoute(viewer, route) {
  if (!route || !route.points || route.points.length < 2) return null;
  const positions = route.points.map((p) => Cartesian3.fromDegrees(p.lon, p.lat));
  const color = Color.fromCssColorString(route.color || "#E8C27A");
  return viewer.entities.add({
    name: route.type || "Route",
    polyline: {
      positions,
      width: route.width || 3,
      material: new PolylineGlowMaterialProperty({ glowPower: 0.15, color }),
      clampToGround: true,
    },
  });
}

export function addHighlightCircle(viewer, highlight) {
  if (!highlight) return null;
  const color = Color.fromCssColorString(highlight.color || "#D4A574");
  return viewer.entities.add({
    position: Cartesian3.fromDegrees(highlight.lon, highlight.lat),
    ellipse: {
      semiMajorAxis: highlight.radiusM || 100000,
      semiMinorAxis: highlight.radiusM || 100000,
      material: color.withAlpha(0.08),
      outline: true,
      outlineColor: color.withAlpha(0.9),
      outlineWidth: 2,
      height: 0,
    },
  });
}

export function addCountryLabel(viewer, { text, lon, lat }) {
  return addLabel(viewer, { text, lon, lat, scale: 1.1, color: "#F3EBDD" });
}

let _bordersDs = null;
let _bordersLoading = null;
export async function ensureCountryBorders(viewer, { show = true } = {}) {
  if (!_bordersLoading) {
    _bordersLoading = GeoJsonDataSource.load("/assets/countries-110m.geojson", {
      stroke: Color.fromCssColorString("#D8C7A0").withAlpha(0.65),
      fill: Color.TRANSPARENT,
      strokeWidth: 1.2,
      clampToGround: true,
    }).then((ds) => {
      _bordersDs = ds;
      viewer.dataSources.add(ds);
      // Style entities for subtle documentary look
      const entities = ds.entities.values;
      for (const e of entities) {
        if (e.polyline) {
          e.polyline.material = Color.fromCssColorString("#D8C7A0").withAlpha(0.55);
          e.polyline.width = 1.2;
          e.polyline.clampToGround = true;
        }
        if (e.polygon) {
          e.polygon.fill = false;
          e.polygon.outline = true;
          e.polygon.outlineColor = Color.fromCssColorString("#D8C7A0").withAlpha(0.55);
          e.polygon.outlineWidth = 1.2;
        }
      }
      return ds;
    }).catch((e) => {
      console.warn("Country borders failed to load:", e);
      return null;
    });
  }
  const ds = await _bordersLoading;
  if (ds) ds.show = !!show;
  return ds;
}

export function applySceneOverlays(viewer, scene) {
  clearOverlays(viewer);
  const ov = scene.overlays || {};
  (ov.markers || []).forEach((m) => addMarker(viewer, m));
  (ov.labels || []).forEach((l) => addLabel(viewer, l));
  if (ov.route) addRoute(viewer, ov.route);
  if (ov.highlight) addHighlightCircle(viewer, ov.highlight);
  return ov;
}

// DOM overlay helpers (titles/lower thirds)
export function showTitleCard({ kicker, title, subtitle, centered = true }) {
  const card = document.getElementById("titleCard");
  const k = document.getElementById("titleKicker");
  const m = document.getElementById("titleMain");
  const s = document.getElementById("titleSub");
  k.textContent = kicker || "";
  m.textContent = title || "";
  s.textContent = subtitle || "";
  card.classList.toggle("hidden", !(title || subtitle || kicker));
  card.classList.toggle("centered", centered);
}

export function showLowerThird(text) {
  const el = document.getElementById("lowerThird");
  const t = document.getElementById("lowerThirdText");
  t.textContent = text || "";
  el.classList.toggle("hidden", !text);
}

export function setSceneBadge(text) {
  document.getElementById("sceneBadge").textContent = text || "";
}

export function setAttribution(text) {
  document.getElementById("attributionBadge").textContent = text || "";
}
