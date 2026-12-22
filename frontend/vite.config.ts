import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
export default defineConfig({
  server: { proxy: { "/api": "http://127.0.0.1:8000" } },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          motion: ["framer-motion"],
          forms: ["zod", "react-hook-form", "@hookform/resolvers/zod"],
        },
      },
    },
  },
  plugins: [react(), tailwind()],
});
