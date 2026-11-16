import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import { VitePWA } from 'vite-plugin-pwa'

// `vite build --mode native`: the build for the iOS app (Capacitor, see SPEC "App vera"). The pages load
// from the phone, so no service worker; the server address comes from .env.native (VITE_API_URL).
export default defineConfig(({ mode }) => ({
  // Shown in Impostazioni: when this build was made.
  define: { __BUILD_TIME__: JSON.stringify(new Date().toISOString()) },
  plugins: [
    tanstackRouter({
      target: 'react',
      autoCodeSplitting: true,
      routesDirectory: './src/web/routes',
      generatedRouteTree: './src/web/routeTree.gen.ts',
    }),
    react(),
    tailwindcss(),
    VitePWA({
      disable: mode === 'native',
      registerType: 'autoUpdate',
      // Registered in main.tsx, so a new version activates and reloads the page by itself.
      injectRegister: false,
      // A manifest has one language: it carries only the app's name, the same in Italian and English
      // (no description or shortcuts, which would show up in one language only).
      manifest: {
        name: 'NunMollapp',
        short_name: 'NunMollapp',
        theme_color: '#000000',
        background_color: '#000000',
        display: 'standalone',
        // Sources in public/*.svg, PNGs from scripts/icons.sh.
        icons: [
          { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The whole app is kept by the service worker: it opens with no connection, and the workout runs
        // offline (lib/offline.ts). Fonts: only the Latin subsets (Italian and English).
        globPatterns: ['**/*.{js,css,html}', '**/*-latin-*.woff2'],
        navigateFallbackDenylist: [/^\/api/],
        // Web Push for the rest timer (public/push-sw.js).
        importScripts: ['/push-sw.js'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        // Exercise photos: fetched when first shown, then kept (they never change).
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/exercises/'),
            handler: 'CacheFirst',
            options: { cacheName: 'exercise-photos', expiration: { maxEntries: 400 } },
          },
        ],
      },
    }),
  ],
  resolve: { alias: { '@': new URL('./src', import.meta.url).pathname } },
  build: { outDir: mode === 'native' ? 'dist-native' : 'dist' },
  server: {
    host: true,
    // The iOS app in development (bun run app:dev) loads from this exact port: never move to another one.
    port: 5173,
    strictPort: true,
    // cap sync copies the build into ios/: watching it would reload the page under the app as it starts.
    watch: { ignored: ['**/ios/**', '**/dist-native/**'] },
    allowedHosts: ['.ts.net'],
    proxy: { '/api': 'http://localhost:3000' },
  },
}))
