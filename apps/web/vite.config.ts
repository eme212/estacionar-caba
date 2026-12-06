import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  define: {
    __BUILD_ID__: JSON.stringify(new Date().toISOString().slice(0, 16)),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // 'prompt' permite mostrar UpdateToast 2s en onNeedRefresh antes de llamar updateSW(true)
      registerType: 'prompt',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'EstacionarCABA — ¿Puedo estacionar acá?',
        short_name: 'EstacionarCABA',
        description:
          'Consultá en tiempo real si podés estacionar en tu ubicación actual dentro de CABA (autos, utilitarios hasta Trafic y motos).',
        theme_color: '#09090b',
        background_color: '#09090b',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        icons: [
          {
            src: '/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: false,
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
  server: {
    port: 5173,
    host: true,
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
});
