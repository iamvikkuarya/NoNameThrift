import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { cloudflare } from '@cloudflare/vite-plugin'

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), cloudflare({ inspectorPort: false })],
  // the dev server is sometimes opened to the Wi-Fi: never hand out raw photos or the admin key as files
  server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.wrangler/**', '.dev.vars', '.dev.vars.*'] } },
  environments: {
    client: { build: { rollupOptions: { input: { main: 'index.html', admin: 'admin.html' } } } },
  },
})
