import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  build: {
    rolldownOptions: {
      output: {
        // Libraries change rarely: in their own files, an app update doesn't make the phone fetch them again.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: 'motion', test: /node_modules[\\/](motion|motion-dom|motion-utils|framer-motion)[\\/]/ },
            { name: 'supabase', test: /node_modules[\\/](@supabase|iceberg-js)[\\/]/ },
          ],
        },
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeManifestIcons: false, // the phone reads these from the manifest when installing
      includeAssets: ['favicon.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'Pulse — bot, cyber, NBA',
        short_name: 'Pulse',
        description: 'Trading-bot status, cybersecurity news and NBA news',
        theme_color: '#0B111D',
        background_color: '#0B111D',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        // Phone notifications (bot-push function): push + notificationclick handlers.
        importScripts: ['push-sw.js'],
        // Never cache API calls: bot status must always be live or clearly stale.
        runtimeCaching: [
          {
            // Brand and team logos, player headshots: ESPN's logo CDN and the favicon service. Cache for a month.
            urlPattern: /^https:\/\/(a\.espncdn\.com\/(i\/teamlogos|i\/headshots|combiner)|www\.google\.com\/s2\/favicons|pusrdsluaexhodkziwie\.supabase\.co\/(storage\/v1\/object\/public\/logos|functions\/v1\/logo))/i,
            handler: 'CacheFirst',
            options: { cacheName: 'logos', expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 30 }, cacheableResponse: { statuses: [0, 200] } },
          },
          {
            // Game, team and past-day data: always try the network (live scores), fall back to the last copy offline.
            urlPattern: /^https:\/\/pusrdsluaexhodkziwie\.supabase\.co\/functions\/v1\/nba-data/i,
            handler: 'NetworkFirst',
            options: { cacheName: 'nba-data', networkTimeoutSeconds: 6, expiration: { maxEntries: 80, maxAgeSeconds: 60 * 60 * 24 * 7 }, cacheableResponse: { statuses: [200] } },
          },
          {
            // Bundled company logos: kept as they are first shown, instead of all 78 at install.
            urlPattern: /\/brand\/.*\.(svg|png)$/i,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'brand', expiration: { maxEntries: 120 }, cacheableResponse: { statuses: [200] } },
          },
        ],
        // The app itself plus its fonts (latin), so it opens with the right look offline.
        globPatterns: ['*.{html,js}', 'assets/*.{js,css}', 'assets/*-latin-*.woff2', 'icon-192.png'],
        globIgnores: ['**/*-latin-ext-*'],
      },
    }),
  ],
})
