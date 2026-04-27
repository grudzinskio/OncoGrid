import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    globals: true,
  },
  server: {
    port: 5176,
    proxy: {
      '/api': 'http://localhost:8003',
      '/forecasting': 'http://localhost:8003',
      '/simulations': 'http://localhost:8003',
    },
  },
})
