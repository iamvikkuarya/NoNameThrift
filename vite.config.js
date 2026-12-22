import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { cloudflare } from '@cloudflare/vite-plugin'

// Font files are otherwise only discovered once the CSS has loaded; fetch them alongside it.
const preloadFonts = {
  name: 'preload-fonts',
  transformIndexHtml: (html, { bundle }) =>
    Object.keys(bundle ?? {})
      .filter((f) => /(big-shoulders-latin-wght-normal|poppins-latin-400-normal|poppins-latin-600-normal)-.*\.woff2$/.test(f))
      .map((f) => ({ tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: `/${f}`, crossorigin: true }, injectTo: 'head' })),
}

export default defineConfig({
  base: '/',
  // the Wi-Fi server runs next to the normal one; sharing a cache makes one of them serve a blank page
  cacheDir: process.argv.includes('--host') ? 'node_modules/.vite-wifi' : 'node_modules/.vite',
  plugins: [react(), tailwindcss(), preloadFonts, cloudflare({ inspectorPort: false })],
  // the dev server is sometimes opened to the Wi-Fi: never hand out raw photos or the admin key as files
  server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.wrangler/**', '.dev.vars', '.dev.vars.*', '**/photos-original/**', '**/logo/**', '**/.playwright-mcp/**'] } },
  environments: {
    client: { build: { rollupOptions: { input: Object.fromEntries(['index', 'admin', 'terms', 'privacy', 'refunds', 'shipping', 'contact', 'order', 'cart', '404'].map((n) => [n, `${n}.html`])) } } },
  },
})
