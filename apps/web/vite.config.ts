import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { embeddedApiPlugin } from "./vite-plugin-embedded-api";

export default defineConfig({
  plugins: [react(), tailwindcss(), embeddedApiPlugin()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      // apps/web → packages/formatter (alias must be ../../ not ../)
      "@linggo/formatter": path.resolve(
        __dirname,
        "../../packages/formatter/src/index.ts",
      ),
      "@linggo/core": path.resolve(__dirname, "../../packages/core/src/index.ts"),
      "@linggo/domain": path.resolve(__dirname, "../../packages/domain/src/index.ts"),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    host: "127.0.0.1",
    proxy: process.env.VITE_PROXY_API
      ? {
          "/api": {
            target: process.env.VITE_PROXY_API,
            changeOrigin: true,
          },
        }
      : undefined,
  },
  optimizeDeps: {
    exclude: [
      "@linggo/db",
      "@linggo/application",
      "puppeteer-core",
      "jsdom",
      "node:child_process",
      "node:fs/promises",
    ],
    include: ["mermaid"],
  },
  build: {
    rollupOptions: {
      external: ["puppeteer-core", "node:child_process", "node:fs/promises"],
    },
  },
  ssr: {
    noExternal: [],
    external: ["@linggo/db", "@linggo/application"],
  },
});
