import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { cloudflare } from '@cloudflare/vite-plugin'

export default defineConfig({
  base: './',
  // the Wi-Fi server runs next to the normal one; sharing a cache makes one of them serve a blank page
  cacheDir: process.argv.includes('--host') ? 'node_modules/.vite-wifi' : 'node_modules/.vite',
  plugins: [react(), tailwindcss(), cloudflare({ inspectorPort: false })],
  // the dev server is sometimes opened to the Wi-Fi: never hand out raw photos or the admin key as files
  server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.wrangler/**', '.dev.vars', '.dev.vars.*'] } },
  environments: {
    client: { build: { rollupOptions: { input: { main: 'index.html', admin: 'admin.html' } } } },
  },
})
