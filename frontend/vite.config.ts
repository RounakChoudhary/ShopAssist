import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const apiTarget = 'http://127.0.0.1:8000'

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    allowedHosts: true,
    proxy: {
      '/chat': { target: apiTarget, changeOrigin: true },
      '^/$': {
        target: apiTarget,
        changeOrigin: true,
        bypass: (request) => request.headers.accept?.includes('text/html') ? '/index.html' : undefined,
      },
    },
  },
})
