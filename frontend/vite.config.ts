import { realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Resolve the real directory so Windows junction paths use the same drive as emitted HTML.
const root = realpathSync(fileURLToPath(new URL('.', import.meta.url)))

export default defineConfig({
  root,
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [react()],
  build: {
    rollupOptions: {
      input: { app: resolve(root, 'index.html'), iconPreview: resolve(root, 'icon-preview.html') },
    },
  },
  server: {
    proxy: {
      '/api': {
        // Defaults to a local backend; set VITE_PROXY_TARGET to point at a remote
        // (e.g. staging/prod) when running the frontend without a local backend.
        target: process.env.VITE_PROXY_TARGET || 'http://localhost:8000',
        changeOrigin: true,
        secure: false,
      },
    },
  },
})
