import { Cartesian3, Math as CesiumMath, EasingFunction } from "./cesium.js";

function lerp(a, b, t) { return a + (b - a) * t; }
function clamp01(t) { return Math.max(0, Math.min(1, t)); }

// Smoothstep-ish ease in/out for cinematic feel.
export function easeInOut(t) {
  t = clamp01(t);
  return t * t * (3 - 2 * t);
}
export function easeOut(t) {
  t = clamp01(t);
  return 1 - Math.pow(1 - t, 3);
}
export function easeIn(t) {
  t = clamp01(t);
  return t * t * t;
}

function lerpAngleDeg(a, b, t) {
  // shortest path
  let d = ((b - a + 540) % 360) - 180;
  return a + d * t;
}

export function poseFromCamera(camera) {
  const carto = camera.positionCartographic;
  return {
    lon: CesiumMath.toDegrees(carto.longitude),
    lat: CesiumMath.toDegrees(carto.latitude),
    height: carto.height,
    heading: CesiumMath.toDegrees(camera.heading),
    pitch: CesiumMath.toDegrees(camera.pitch),
    roll: CesiumMath.toDegrees(camera.roll),
  };
}

export function setCameraPose(viewer, pose) {
  viewer.camera.setView({
    destination: Cartesian3.fromDegrees(pose.lon, pose.lat, pose.height),
    orientation: {
      heading: CesiumMath.toRadians(pose.heading),
      pitch: CesiumMath.toRadians(pose.pitch),
      roll: CesiumMath.toRadians(pose.roll ?? 0),
    },
  });
}

export function interpolatePose(start, end, t, mode = "fly") {
  const e = easeInOut(t);
  // Orbit: keep lon/lat moving but bias heading smoothly; treat as same interpolation for simplicity.
  return {
    lon: lerp(start.lon, end.lon, e),
    lat: lerp(start.lat, end.lat, e),
    height: lerp(start.height, end.height, e),
    heading: lerpAngleDeg(start.heading ?? 0, end.heading ?? 0, e),
    pitch: lerp(start.pitch ?? -45, end.pitch ?? -45, e),
    roll: lerp(start.roll ?? 0, end.roll ?? 0, e),
  };
}

export function applySceneCameraAt(viewer, scene, localT) {
  const cam = scene.camera || {};
  const start = cam.start || { lon: 0, lat: 0, height: 1000000, heading: 0, pitch: -90, roll: 0 };
  const end = cam.end || start;
  const pose = interpolatePose(start, end, localT, cam.type || "fly");
  setCameraPose(viewer, pose);
  return pose;
}

// Preview: smooth native fly for a nice feel.
export function flyToPose(viewer, pose, durationSec = 2.0) {
  return new Promise((resolve) => {
    viewer.camera.flyTo({
      destination: Cartesian3.fromDegrees(pose.lon, pose.lat, pose.height),
      orientation: {
        heading: CesiumMath.toRadians(pose.heading ?? 0),
        pitch: CesiumMath.toRadians(pose.pitch ?? -45),
        roll: CesiumMath.toRadians(pose.roll ?? 0),
      },
      duration: durationSec,
      easingFunction: EasingFunction.CUBIC_IN_OUT,
      complete: () => resolve(),
      cancel: () => resolve(),
    });
  });
}

export function validatePose(pose) {
  const issues = [];
  if (!pose) return ["Missing camera pose"];
  if (pose.lat < -90 || pose.lat > 90) issues.push(`Latitude out of range: ${pose.lat}`);
  if (pose.lon < -180 || pose.lon > 180) issues.push(`Longitude out of range: ${pose.lon}`);
  if (!(pose.height > 0)) issues.push(`Camera height must be > 0: ${pose.height}`);
  if (pose.pitch > 10 || pose.pitch < -179) issues.push(`Pitch unusual (deg): ${pose.pitch}`);
  return issues;
}
