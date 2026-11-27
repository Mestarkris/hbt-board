import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.svg", "logo-mark.svg", "icons/*.png"],
      manifest: {
        name: "HBT Board — Hospital Bedside Talk Board",
        short_name: "HBT Board",
        description:
          "Helps patients who can't speak tell nurses and family what they need, in any language, with private on-device AI.",
        theme_color: "#16233F",
        background_color: "#F4F7F6",
        display: "standalone",
        orientation: "any",
        start_url: "/",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: { globPatterns: ["**/*.{js,css,html,svg,png,woff2}"], globIgnores: ["mediapipe/**"] },
    }),
  ],
});
