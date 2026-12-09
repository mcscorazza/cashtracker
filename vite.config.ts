import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { resolve } from "node:path";

export default defineConfig({
  base: "/cashtracker/",
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        dash: resolve(__dirname, "dash/index.html"),
        weeks: resolve(__dirname, "weeks/index.html"),
        cards: resolve(__dirname, "cards/index.html"),
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.ico", "apple-touch-icon.png"],
      manifest: {
        name: "Controle de Gastos",
        short_name: "Gastos",
        description: "Meu app pessoal de controle financeiro",
        lang: "pt-BR",
        theme_color: "#282a36",
        background_color: "#282a36",
        display: "standalone",
        icons: [
          {
            src: "pwa-192x192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
        ],
      },
      workbox: {
        // os dashboards (/dash/, /weeks/ e /cards/) são páginas separadas; não podem cair no fallback do app
        navigateFallbackDenylist: [/\/dash\//, /\/weeks\//, /\/cards\//],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/.*\.supabase\.co\/rest\/v1\/.*/i,
            handler: "NetworkFirst",
            options: {
              cacheName: "supabase-api-cache",
              // com sinal fraco, usa a última resposta salva depois de 5 s em vez de esperar indefinidamente
              networkTimeoutSeconds: 5,
              expiration: {
                maxEntries: 50,
                maxAgeSeconds: 60 * 60 * 24 * 7,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
});
