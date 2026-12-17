import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import type { Plugin } from 'vite'

/**
 * 让产物真正只留一个 index.html。
 *
 * 构建里有两类东西会跑出「单文件」边界，这里在写盘后统一收口：
 *   1. module worker —— PublicationLayout 用 `new Worker(new URL('...worker.ts'))`，
 *      Vite 会为它单独起一次构建，产物是 dist 里的另一个 js。这里把 worker 源码
 *      编成 base64，替换成一个 blob: URL，并删掉那个文件（module worker 语义保留）。
 *   2. public 资源 —— 例如 LandingView 的 `<img src="/workbench-preview.png">`。
 *      这里按引用重写成 data URI。字体 ttf 有 14MB，无法内联，直接丢掉：
 *      它只服务于 jsPDF 导出，与画廊的渲染保真无关 —— 这件事写进 AUDIT.md 而不是藏着。
 */
const MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}

const WORKER_RE = /new URL\("([\w.-]*worker[\w.-]*\.js)",\s*import\.meta\.url\)\.href/g
const PUBLIC_REF_RE = /(["'])\/([\w./@-]+\.(?:png|jpe?g|webp|gif|svg|woff2?))\1/g
/** base: './' 时 Vite 会把 public 资源写成 `""+new URL("a.png", import.meta.url).href` */
const PUBLIC_REF_URL_RE = /new URL\("([\w./@-]+\.(?:png|jpe?g|webp|gif|svg|woff2?))",\s*import\.meta\.url\)\.href/g

function blobExprFor(base64: string): string {
  return (
    '(()=>{const b=atob("' +
    base64 +
    '");const u=new Uint8Array(b.length);' +
    'for(let i=0;i<b.length;i+=1)u[i]=b.charCodeAt(i);' +
    'return URL.createObjectURL(new Blob([new TextDecoder().decode(u)],{type:"text/javascript"}))})()'
  )
}

function walk(dir: string, acc: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, acc)
    else acc.push(full)
  }
  return acc
}

export function inlineGalleryAssets(options: { publicDir: string; outDir: string }): Plugin {
  const { publicDir, outDir } = options
  return {
    name: 'gallery-inline-assets',
    apply: 'build',
    closeBundle() {
      const htmlPath = join(outDir, 'index.html')
      if (!existsSync(htmlPath)) return

      let html = readFileSync(htmlPath, 'utf8')
      const report = { workersInlined: 0, assetsInlined: 0, dropped: [] as string[] }

      // 1) module worker → blob
      html = html.replace(WORKER_RE, (match, name: string) => {
        const abs = join(outDir, name)
        if (!existsSync(abs)) return match
        report.workersInlined += 1
        return blobExprFor(readFileSync(abs).toString('base64'))
      })

      // 2) public 资源 → data URI（两种写法都收：绝对路径与 import.meta.url 拼出）
      const toDataUri = (rel: string): string | null => {
        const abs = join(publicDir, rel)
        if (!existsSync(abs)) return null
        const mime = MIME[extname(abs).toLowerCase()]
        if (!mime) return null
        report.assetsInlined += 1
        return `data:${mime};base64,${readFileSync(abs).toString('base64')}`
      }

      html = html.replace(PUBLIC_REF_RE, (match, quote: string, rel: string) => {
        const uri = toDataUri(rel)
        return uri ? `${quote}${uri}${quote}` : match
      })

      html = html.replace(PUBLIC_REF_URL_RE, (match, rel: string) => {
        const uri = toDataUri(rel)
        return uri ? `"${uri}"` : match
      })

      writeFileSync(htmlPath, html, 'utf8')

      // 3) 清掉所有非 index.html 的产物；被清掉的记进日志，不静默
      for (const file of walk(outDir)) {
        if (file === htmlPath) continue
        report.dropped.push(file.slice(outDir.length + 1))
        rmSync(file, { force: true })
      }
      // 4) 目录也要清：留着空文件夹等于宣称「还有外链」
      for (const name of readdirSync(outDir)) {
        const full = join(outDir, name)
        if (statSync(full).isDirectory()) rmSync(full, { recursive: true, force: true })
      }

      const remaining = walk(outDir).map(f => f.slice(outDir.length + 1))
      console.log(
        `[gallery] 单文件收口：内联 worker ${report.workersInlined} 个 / 资源 ${report.assetsInlined} 处；` +
          `丢弃 ${report.dropped.length} 个外链文件；dist 现存 ${remaining.join(', ') || '(空)'}`,
      )
    },
  }
}
