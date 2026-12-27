import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// electron/dev.js expects this port.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
  },
  build: {
    target: "es2021",
  },
});
