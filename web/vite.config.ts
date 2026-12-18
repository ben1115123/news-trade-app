import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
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
        // Only the web font is cached, so the app keeps its look offline.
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
            urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
            handler: 'CacheFirst',
            options: { cacheName: 'fonts', expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 } },
          },
        ],
        globPatterns: ['**/*.{js,css,html,png,svg,ico}'],
      },
    }),
  ],
})
