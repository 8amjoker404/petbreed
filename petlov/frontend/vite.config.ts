import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      minify: false,
      workbox: {
        // development mode avoids workbox terser early-exit failures in this toolchain
        mode: 'development',
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/assets\//, /^\/media\//],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,ico,svg,woff2}'],
        globIgnores: ['**/pdf.worker*', '**/media/**'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
            handler: 'NetworkOnly',
          },
        ],
      },
      manifest: {
        name: 'Loving Hearts Pet',
        short_name: 'Loving Hearts Pet',
        description: 'A better life for every companion.',
        theme_color: '#1E4634',
        background_color: '#F7F6F3',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/brand/favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
    }),
  ],
  build: {
    chunkSizeWarningLimit: 1200,
  },
  server: {
    port: Number(process.env.PETLOV_WEB_PORT || 5177),
    strictPort: true,
    proxy: {
      '/api': process.env.PETLOV_API_ORIGIN || 'http://127.0.0.1:8077',
    },
  },
});
