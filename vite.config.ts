import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {execFileSync, spawnSync} from 'node:child_process';
import {readdirSync} from 'node:fs';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(({command}) => {
  // The originals remain accessible for full-size views and existing database URLs.
  const generator = command === 'build' && ['magick', 'convert'].find(program =>
    spawnSync(program, ['-version'], {encoding:'utf8'}).stdout?.includes('ImageMagick'));
  const directory = 'public/assets/aistudio';
  const thumbnails: Record<string,string> = {};
  if (generator) for (const file of readdirSync(directory)) {
    if (/_[0-9a-f]{8}\.png$/i.test(file)) {
      thumbnails['/assets/aistudio/'+file] = '/assets/aistudio/thumb/'+file.replace(/\.png$/i,'.webp');
    }
  }
  return {
    define: {'import.meta.env.ITEM_THUMBNAILS':JSON.stringify(thumbnails)},
    plugins: [
      {
        name: 'pokelar-catalogue-thumbnails',
        apply: 'build',
        buildStart() {
          if (!generator) return;
          for (const [source, target] of Object.entries(thumbnails)) {
            const bytes = execFileSync(generator, ['public'+source, '-thumbnail', '288x288>', '-strip', '-quality', '84', 'webp:-']);
            this.emitFile({type:'asset',fileName:target.slice(1),source:bytes});
          }
        },
      },
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'Silph.PNG',
          'Silph.png',
          'Silph-Bianco.PNG',
          'Silph-Bianco.png',
          'apple-touch-icon.png',
          'screensaver.png',
        ],
        manifest: {
          id: '/',
          name: 'PokéLar Silph — Terminale Modulare',
          short_name: 'PokéLar',
          description:
            'Terminale operativo modulare Silph Corporation per allenatori: squadra Pokémon, moduli, dadi D6 e dati di campagna Silph.',
          theme_color: '#020617',
          background_color: '#020617',
          display: 'standalone',
          orientation: 'portrait',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: ['**/node_modules/**', '**/api/**', '**/uploads/**', 'assets/aistudio/**'],
          cleanupOutdatedCaches: true,
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          navigateFallbackDenylist: [/\/(?:api|uploads)(?:\/|$)/i],
          runtimeCaching: [
            {
              // Workbox RegExpRoute matches the full URL, not a relative path.
              urlPattern: /^https?:\/\/[^/]+\/(?:[^?#]*\/)?(?:api|uploads)(?:\/|[?#]|$)/i,
              handler: 'NetworkOnly',
              options: { fetchOptions: { cache: 'no-store' } },
            },
            {
              // Only public, fingerprinted catalogue art. Keep the offline shell small.
              urlPattern: ({sameOrigin, url}) => sameOrigin && /^\/assets\/aistudio\/(?:thumb\/)?[^/]+_[a-f0-9]{8}\.(?:png|webp)$/i.test(url.pathname),
              handler: 'CacheFirst',
              options: {
                cacheName: 'pokelar-item-art-v1',
                cacheableResponse: {statuses: [200]},
                expiration: {maxEntries: 24, maxAgeSeconds: 30 * 24 * 60 * 60},
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
