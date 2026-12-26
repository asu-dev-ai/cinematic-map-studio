import { defineConfig } from "vite";
import cesium from "vite-plugin-cesium";

export default defineConfig({
  plugins: [cesium()],
  server: {
    port: 5173,
    host: true,
  },
  build: {
    target: "esnext",
  },
  // CesiumJS is large; silence the warning but keep chunking sane.
  chunkSizeWarningLimit: 6000,
});
