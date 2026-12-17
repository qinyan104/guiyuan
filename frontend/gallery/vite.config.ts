import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { inlineGalleryAssets } from './inlinePublicAssets'

/**
 * 组件画廊构建配置。
 *
 * 目标产物是「双击就能打开的单文件 HTML」，但它**不是**静态抄出来的 markup：
 * 它直接 import src/** 下的真实 SFC，由 Vue 编译器产出同样的 scope id，
 * 因此 scoped 样式与真实 app 完全同源。单文件只是打包形态，不是渲染方式的妥协。
 */
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  publicDir: fileURLToPath(new URL('../public', import.meta.url)),
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('../src', import.meta.url)),
    },
  },
  plugins: [
    vue(),
    tailwindcss(),
    viteSingleFile(),
    inlineGalleryAssets({
      publicDir: fileURLToPath(new URL('../public', import.meta.url)),
      outDir: fileURLToPath(new URL('./dist', import.meta.url)),
    }),
  ],
  build: {
    target: 'es2022',
    cssCodeSplit: false,
    assetsInlineLimit: 100_000_000,
    chunkSizeWarningLimit: 20_000,
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      output: { inlineDynamicImports: true },
    },
  },
})
