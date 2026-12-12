#!/usr/bin/env node
/**
 * 归源 · 仓库源码卫生校验（UTF-8 无 BOM + LF 换行）
 *
 * 历史提交（a52d32f）曾因 Windows / PowerShell 写入混入 CRLF 或 UTF-8 BOM。
 * 零依赖，随 `npm run lint` 在本地与 CI 同步执行。
 */

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { extname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = fileURLToPath(new URL('.', import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '..', '..')

const SCAN_ROOTS = [
  'frontend/src',
  'frontend/share-viewer',
  'frontend/scripts',
  'backend/src',
  '.github',
  'AGENTS.md',
  'README.md',
  '.gitattributes',
]

const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.vue',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.css',
  '.html',
  '.md',
  '.yml',
  '.yaml',
  '.java',
  '.sql',
  '.xml',
  '.properties',
  '.svg',
])

const SKIP_DIRS = new Set(['node_modules', 'dist', 'target', 'coverage', 'generated'])

function shouldCheckFile(filePath) {
  const base = filePath.split(/[/\\]/).pop() ?? ''
  if (base === '.gitattributes') return true
  return TEXT_EXTENSIONS.has(extname(filePath).toLowerCase())
}

function collectFiles(targetPath, acc) {
  const st = statSync(targetPath)
  if (st.isFile()) {
    if (shouldCheckFile(targetPath)) {
      acc.push(targetPath)
    }
    return
  }
  if (!st.isDirectory()) return
  for (const entry of readdirSync(targetPath)) {
    if (SKIP_DIRS.has(entry)) continue
    collectFiles(join(targetPath, entry), acc)
  }
}

export function checkBuffer(relPath, buf) {
  const issues = []
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    issues.push(`${relPath}: contains UTF-8 BOM (EF BB BF). Re-save as UTF-8 without BOM.`)
  }
  for (let i = 0; i < buf.length - 1; i++) {
    if (buf[i] === 0x0d && buf[i + 1] === 0x0a) {
      issues.push(`${relPath}: contains CRLF line endings. Convert line endings to LF (see .gitattributes).`)
      break
    }
  }
  return issues
}

function main() {
  const args = process.argv.slice(2)
  const roots = args.length > 0 ? args.map(arg => resolve(process.cwd(), arg)) : SCAN_ROOTS.map(p => join(REPO_ROOT, p))
  const files = []
  for (const root of roots) {
    try {
      collectFiles(root, files)
    } catch {
      // Optional root may not exist in sparse checkouts
    }
  }

  const violations = []
  for (const file of files) {
    const relPath = relative(REPO_ROOT, file).replace(/\\/g, '/')
    violations.push(...checkBuffer(relPath, readFileSync(file)))
  }

  if (violations.length > 0) {
    console.error(`✗ 仓库编码/换行校验失败（共 ${violations.length} 处）：`)
    for (const v of violations) {
      console.error(`  - ${v}`)
    }
    process.exit(1)
  }

  console.log(`✓ 仓库编码/换行校验通过（已检查 ${files.length} 个源码文件，全部为无 BOM + LF）。`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}
