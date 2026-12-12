import { fileURLToPath } from 'node:url'
import { build, normalizePath, type Plugin } from 'vite'

// The raw HTML import depends on the generated file; keep it current during Vite/Vitest watch sessions.
export function shareViewerWatch(): Plugin {
  const sourceDirectory = normalizePath(fileURLToPath(new URL('.', import.meta.url)))
  const configFile = fileURLToPath(new URL('./vite.config.ts', import.meta.url))
  return {
    name: 'guiyuan:share-viewer-watch',
    apply: 'serve',
    configureServer(server) {
      let pending = Promise.resolve()
      let closed = false
      const rebuild = (file: string): void => {
        if (!normalizePath(file).startsWith(sourceDirectory)) return
        // Serialize builds so successive edits cannot race while replacing the generated HTML.
        pending = pending
          .then(async () => {
            if (!closed) await build({ configFile, logLevel: 'warn' })
          })
          .catch((error: unknown) => {
            server.config.logger.error(`Share viewer rebuild failed: ${String(error)}`)
          })
      }
      server.watcher.add(sourceDirectory)
      server.watcher.on('change', rebuild)
      server.watcher.on('add', rebuild)
      server.watcher.on('unlink', rebuild)
      server.httpServer?.once('close', () => {
        closed = true
        server.watcher.off('change', rebuild)
        server.watcher.off('add', rebuild)
        server.watcher.off('unlink', rebuild)
      })
    },
  }
}
