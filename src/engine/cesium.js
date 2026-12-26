// Shim: use global Cesium loaded via CDN script tag in index.html.
// This avoids bundling issues with Cesium's large static assets in this prototype.
const C = /** @type {any} */ (window.Cesium);
if (!C) {
  throw new Error("CesiumJS not loaded. Ensure the Cesium CDN script is included in index.html.");
}
export default C;

export const Ion = C.Ion;
export const Viewer = C.Viewer;
export const Terrain = C.Terrain;
export const createWorldTerrainAsync = C.createWorldTerrainAsync;
export const EllipsoidTerrainProvider = C.EllipsoidTerrainProvider;
export const ArcGisMapServerImageryProvider = C.ArcGisMapServerImageryProvider;
export const IonImageryProvider = C.IonImageryProvider;
export const UrlTemplateImageryProvider = C.UrlTemplateImageryProvider;
export const Cesium3DTileset = C.Cesium3DTileset;
export const Credit = C.Credit;
export const Color = C.Color;
export const Cartesian3 = C.Cartesian3;
export const Cartesian2 = C.Cartesian2;
export const Math = C.Math;
export const JulianDate = C.JulianDate;
export const ShadowMode = C.ShadowMode;
export const ScreenSpaceCameraController = C.ScreenSpaceCameraController;
export const EasingFunction = C.EasingFunction;
export const LabelStyle = C.LabelStyle;
export const VerticalOrigin = C.VerticalOrigin;
export const HorizontalOrigin = C.HorizontalOrigin;
export const HeightReference = C.HeightReference;
export const NearFarScalar = C.NearFarScalar;
export const PolylineGlowMaterialProperty = C.PolylineGlowMaterialProperty;
export const GeoJsonDataSource = C.GeoJsonDataSource;
export const TerrainProvider = C.TerrainProvider;
export const HeightmapTerrainData = C.HeightmapTerrainData;
export const GeographicTilingScheme = C.GeographicTilingScheme;
export const Resource = C.Resource;
export const Event = C.Event;
export const RequestScheduler = C.RequestScheduler;
