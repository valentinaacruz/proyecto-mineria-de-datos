import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base relativa: el sitio funciona igual en GitHub Pages (/<repo>/) que en cualquier hosting estático.
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: {
    target: "es2020",
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes("node_modules/three")) return "three";
          if (id.includes("node_modules/d3") || id.includes("node_modules/topojson")) return "d3";
          if (id.includes("node_modules/gsap")) return "gsap";
        },
      },
    },
  },
  server: { host: true },
});
