import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';

export default defineConfig(({ mode }) => {
  const release = mode === 'release';
  const assets: Record<string, string> = release
    ? JSON.parse(readFileSync('.tmp/portable-build/asset-urls.json', 'utf8'))
    : {};
  return {
    base: './',
    publicDir: release ? '.tmp/portable-build/public' : 'public',
    define: {
      __WORKSHOP_RELEASE__: JSON.stringify(release),
      __WORKSHOP_ASSETS__: JSON.stringify(assets)
    },
    plugins: release ? [{
      name: 'workshop-release-html',
      transformIndexHtml: {
        order: 'pre',
        handler(html) {
          return html
            .replace(/<button id="btn-debug"[^>]*>[\s\S]*?<\/button>/, '')
            .replace(/(["'])(\.\/assets\/[^"']+)\1/g, (tag, quote, url) => {
              if (!assets[url]) throw new Error(`Unlisted HTML asset: ${url}`);
              return `${quote}${assets[url]}${quote}`;
            });
        }
      }
    }] : [],
    server: {
      port: 5173,
      open: false
    },
    build: {
      outDir: release ? '.tmp/portable-build/site' : 'dist',
      target: 'es2022',
      sourcemap: false,
      assetsInlineLimit: 4096,
      chunkSizeWarningLimit: 1200,
      rollupOptions: {
        input: release ? { factory: 'index.html' } : { factory: 'index.html', laboratory: 'vfx-lab.html' },
        output: {
          manualChunks: {
            three: ['three'],
            vfx: ['three.quarks', 'gsap']
          }
        }
      }
    }
  };
});
