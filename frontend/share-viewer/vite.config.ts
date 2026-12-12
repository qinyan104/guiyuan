import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  publicDir: false,
  plugins: [viteSingleFile({ outputFileName: 'shareViewerTemplate.html' })],
  build: {
    outDir: '../src/features/export/generated',
    emptyOutDir: true,
    target: 'es2020',
    minify: false,
    cssMinify: false,
    modulePreload: false,
    rollupOptions: { output: { format: 'iife' } },
  },
})
