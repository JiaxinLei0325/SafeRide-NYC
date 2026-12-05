import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { viteSingleFile } from "vite-plugin-singlefile";
export default defineConfig(({ mode }) => ({
  base: "./",
  server: {
    proxy: {
      "/api/chat": { target: "http://127.0.0.1:8787", changeOrigin: true },
    },
  },
  optimizeDeps: { entries: ["index.html"] },
  plugins: [
    react(),
    tailwindcss(),
    ...(mode === "single" ? [viteSingleFile()] : []),
  ],
  build: {
    outDir: mode === "single" ? "dist-single" : "dist",
    chunkSizeWarningLimit: 1100,
  },
}));
