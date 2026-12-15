import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// In development, /api and /admin calls go to the Django server on port 8000.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:8000', changeOrigin: true },
      '/admin': { target: 'http://localhost:8000', changeOrigin: true },
      '/static/admin': { target: 'http://localhost:8000', changeOrigin: true },
      '/media': { target: 'http://localhost:8000', changeOrigin: true },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test-setup.js',
    // UI tests run against the in-browser demo API, so no Django server is needed.
    env: { VITE_DEMO: '1' },
  },
})
