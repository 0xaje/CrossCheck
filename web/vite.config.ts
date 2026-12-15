import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./" so the built site works from any static host path.
// The main chunk is mostly the Stellar JS SDK (about 200 KB gzipped), which the home page needs for its live reads;
// every other page, and the wallet kit, load on demand.
export default defineConfig({ plugins: [react()], base: "./", build: { chunkSizeWarningLimit: 900 } });
