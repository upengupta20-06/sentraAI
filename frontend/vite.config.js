import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const api = process.env.API_URL || "http://localhost:5000";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    // The browser only ever talks to one address, as it does in production.
    proxy: {
      "/api": { target: api },
      "/socket.io": { target: api, ws: true },
    },
  },
  build: { outDir: "dist" },
  test: { environment: "jsdom", include: ["src/tests/**/*.test.{js,jsx}"] },
});
