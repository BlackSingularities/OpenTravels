import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [react()],
  resolve: {
    alias: {
      'lucide-react': fileURLToPath(new URL('./src/components/icons/fontAwesomeAdapter.tsx', import.meta.url)),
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
