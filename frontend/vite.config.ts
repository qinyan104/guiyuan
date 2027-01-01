import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { shareViewerWatch } from './share-viewer/watchPlugin'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [vue(), tailwindcss(), shareViewerWatch()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
        '@guiyuan/core': fileURLToPath(new URL('../packages/core/src/index.ts', import.meta.url)),
      },
    },
    base: env.VITE_BASE_URL || '/',
    build: {
      rollupOptions: {
        output: {
          // vite 8（rolldown）不再支持对象形式的 manualChunks，改用函数按模块路径分组
          manualChunks: (id) => {
            if (/[\\/]node_modules[\\/](vue|vue-router|pinia|@vue)[\\/]/.test(id)) return 'vendor-vue'
            if (/[\\/]node_modules[\\/](axios|html-to-image)[\\/]/.test(id)) return 'vendor-libs'
            return undefined
          },
        },
      },
    },
    server: {
      host: '0.0.0.0',
      port: 5173,
      proxy: {
        '/api': {
          target: process.env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:8080',
          changeOrigin: true,
          timeout: 30000,
          proxyTimeout: 30000,
          configure: (proxy) => {
            proxy.on('error', (err) => {
              console.error('[vite proxy] error:', err.message)
            })
          },
        }
      }
    },
  }
})
