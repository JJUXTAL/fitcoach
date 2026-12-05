import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  // Entwicklung: Schnittstelle vom lokal laufenden Server (cd server && npm start)
  server: { proxy: { '/api': 'http://localhost:3000' } },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      // /api (Strava-Rückleitung, Kalender-Abo) muss immer zum Server – nicht durch den Service Worker ersetzen
      workbox: { clientsClaim: true, skipWaiting: true, navigateFallbackDenylist: [/\/api\//] },
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'FitCoach',
        short_name: 'FitCoach',
        description: 'Trainingsdaten, Trainingspläne und Checklisten',
        lang: 'de',
        display: 'standalone',
        start_url: './',
        scope: './',
        background_color: '#0b0d12',
        theme_color: '#0b0d12',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
