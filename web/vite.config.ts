import { defineConfig, type ProxyOptions } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

const api: ProxyOptions = {
  target: process.env.VITE_API_URL ?? 'http://localhost:8787',
  changeOrigin: true,
  configure: (proxy) => proxy.on('error', (_error, _req, res) => res.destroy()),
}

export default defineConfig({
  plugins: [react(), tailwindcss()],

  json: { stringify: true },

  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },

  build: {
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return 'react'
          if (id.includes('@tanstack/react-router')) return 'router'
          if (id.includes('@tanstack/react-query')) return 'query'
        },
      },
    },
  },
  server: {
    port: Number(process.env.PORT ?? 5173),
    proxy: { '/api': api },
  },

  preview: {
    proxy: { '/api': api },
  },
})
