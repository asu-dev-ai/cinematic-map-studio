import { EllipsoidTerrainProvider, TerrainProvider, HeightmapTerrainData, GeographicTilingScheme, Credit, Resource, Event } from "./cesium.js";

/**
 * No-key terrain using AWS Terrarium elevation tiles (open data).
 * This is a lightweight heightmap provider; it's not as detailed as Cesium World Terrain,
 * but it works without any API token.
 *
 * Terrarium encoding: height = (R * 256 + G + B / 256) - 32768
 * Tiles: https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png
 */
export class TerrariumTerrainProvider {
  constructor() {
    this._tilingScheme = new GeographicTilingScheme();
    this._heightmapWidth = 256;
    this._heightmapHeight = 256;
    this._levelZeroMaximumGeometricError = TerrainProvider.getEstimatedLevelZeroGeometricErrorForAHeightmap(
      this._tilingScheme.ellipsoid,
      this._heightmapWidth,
      this._tilingScheme.getNumberOfXTilesAtLevel(0)
    );
    this._errorEvent = new Event();
    this._readyPromise = Promise.resolve(true);
    this._credit = new Credit("Terrain: AWS Terrain Tiles (Mapzen/Tilezen terrarium, open data)");
    this._availability = undefined;
  }

  get ready() { return true; }
  get readyPromise() { return this._readyPromise; }
  get tilingScheme() { return this._tilingScheme; }
  get errorEvent() { return this._errorEvent; }
  get credit() { return this._credit; }
  get availability() { return this._availability; }
  get hasWaterMask() { return false; }
  get hasVertexNormals() { return false; }

  getLevelMaximumGeometricError(level) {
    return this._levelZeroMaximumGeometricError / (1 << level);
  }

  getTileDataAvailable(x, y, level) {
    return level <= 15; // public tiles usually up to 15
  }

  loadTileDataAvailability(x, y, level) {
    return undefined;
  }

  requestTileGeometry(x, y, level) {
    const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${level}/${x}/${y}.png`;
    return Resource.fetchImage({ url }).then((image) => {
      const canvas = document.createElement("canvas");
      canvas.width = this._heightmapWidth;
      canvas.height = this._heightmapHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const heights = new Float32Array(this._heightmapWidth * this._heightmapHeight);

      for (let yy = 0; yy < this._heightmapHeight; yy++) {
        for (let xx = 0; xx < this._heightmapWidth; xx++) {
          const i = (yy * this._heightmapWidth + xx) * 4;
          const r = rgba[i];
          const g = rgba[i + 1];
          const b = rgba[i + 2];
          const h = (r * 256 + g + b / 256) - 32768;
          // HeightmapTerrainData expects row order from south->north; terrarium is north->south.
          const outRow = this._heightmapHeight - 1 - yy;
          heights[outRow * this._heightmapWidth + xx] = isFinite(h) ? h : 0;
        }
      }

      return new HeightmapTerrainData({
        buffer: heights,
        width: this._heightmapWidth,
        height: this._heightmapHeight,
        structure: {
          heightScale: 1.0,
          heightOffset: 0.0,
          elementsPerHeight: 1,
          stride: 1,
          elementMultiplier: 256,
          isBigEndian: false,
        },
      });
    }).catch(() => {
      // return flat tile on failure
      const heights = new Float32Array(this._heightmapWidth * this._heightmapHeight);
      return new HeightmapTerrainData({
        buffer: heights,
        width: this._heightmapWidth,
        height: this._heightmapHeight,
      });
    });
  }
}

export function createKeylessTerrainProvider() {
  try {
    return new TerrariumTerrainProvider();
  } catch (e) {
    console.warn("Terrarium terrain unavailable, using ellipsoid:", e);
    return new EllipsoidTerrainProvider();
  }
}
