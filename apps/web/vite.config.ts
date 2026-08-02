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
    exclude: ["@linggo/db", "@linggo/application"],
  },
  ssr: {
    noExternal: [],
    external: ["@linggo/db", "@linggo/application"],
  },
});
