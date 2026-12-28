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

// Ratchet caps for always-loaded agent context (can shrink over time, never silently grow back)
const MAX_ALWAYS_LOADED_RULE_BYTES = 1800
const MAX_SKILL_DESC_BYTES = 400

function readIfExists(absPath) {
  try {
    return readFileSync(absPath, 'utf8')
  } catch {
    return null
  }
}

function listFilesIfDir(absDir, ext) {
  try {
    return readdirSync(absDir)
      .filter(name => !ext || extname(name).toLowerCase() === ext)
      .map(name => join(absDir, name))
  } catch {
    return []
  }
}

function extractFrontmatter(txt) {
  const m = txt.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  return m ? m[1] : null
}

function checkAgentContextBudget() {
  const issues = []
  let alwaysLoadedBytes = 0
  const breakdown = []

  for (const rel of ['AGENTS.md', 'CLAUDE.md']) {
    const txt = readIfExists(join(REPO_ROOT, rel))
    if (txt !== null) {
      const b = Buffer.byteLength(txt, 'utf8')
      alwaysLoadedBytes += b
      breakdown.push(`${rel}=${b}B`)
    }
  }

  for (const file of listFilesIfDir(join(REPO_ROOT, '.agents', 'rules'), '.md')) {
    const txt = readIfExists(file)
    if (txt === null) continue
    const fm = extractFrontmatter(txt)
    if (!fm || (!/^trigger:\s*glob\b/m.test(fm) && !/^paths:/m.test(fm))) {
      const b = Buffer.byteLength(txt, 'utf8')
      alwaysLoadedBytes += b
      breakdown.push(`${relative(REPO_ROOT, file).replace(/\\/g, '/')}=${b}B (unscoped)`)
    }
  }

  for (const file of listFilesIfDir(join(REPO_ROOT, '.claude', 'rules'), '.md')) {
    const txt = readIfExists(file)
    if (txt === null) continue
    const fm = extractFrontmatter(txt)
    if (!fm || !/^paths:/m.test(fm)) {
      const b = Buffer.byteLength(txt, 'utf8')
      alwaysLoadedBytes += b
      breakdown.push(`${relative(REPO_ROOT, file).replace(/\\/g, '/')}=${b}B (unscoped)`)
    }
  }

  for (const file of listFilesIfDir(join(REPO_ROOT, '.cursor', 'rules'), '.mdc')) {
    const txt = readIfExists(file)
    if (txt === null) continue
    const fm = extractFrontmatter(txt)
    if (fm && /^alwaysApply:\s*true\b/m.test(fm)) {
      const b = Buffer.byteLength(txt, 'utf8')
      alwaysLoadedBytes += b
      breakdown.push(`${relative(REPO_ROOT, file).replace(/\\/g, '/')}=${b}B (alwaysApply)`)
    }
  }

  for (const file of listFilesIfDir(join(REPO_ROOT, '.windsurf', 'rules'), '.md')) {
    const txt = readIfExists(file)
    if (txt === null) continue
    const fm = extractFrontmatter(txt)
    if (!fm || !/^trigger:\s*glob\b/m.test(fm)) {
      const b = Buffer.byteLength(txt, 'utf8')
      alwaysLoadedBytes += b
      breakdown.push(`${relative(REPO_ROOT, file).replace(/\\/g, '/')}=${b}B (unscoped)`)
    }
  }

  if (alwaysLoadedBytes > MAX_ALWAYS_LOADED_RULE_BYTES) {
    issues.push(
      `Always-loaded agent rules exceed cap: ${alwaysLoadedBytes}B > ${MAX_ALWAYS_LOADED_RULE_BYTES}B (${breakdown.join(', ')}). Move details to backend/AGENTS.md, frontend/AGENTS.md, or path-scoped rules.`
    )
  }

  let skillDescBytes = 0
  const skillsDir = join(REPO_ROOT, '.agents', 'skills')
  try {
    for (const entry of readdirSync(skillsDir)) {
      const txt = readIfExists(join(skillsDir, entry, 'SKILL.md'))
      if (txt === null) continue
      const fm = extractFrontmatter(txt)
      if (!fm || /disable-model-invocation:\s*true/.test(fm)) continue
      const dm = fm.match(/^description:\s*(?:>-\s*\r?\n((?:[ \t]+.+\r?\n?)+)|(.+))$/m)
      const desc = dm ? ((dm[1] || dm[2]) || '').replace(/\s+/g, ' ').trim().replace(/^["']|["']$/g, '') : ''
      skillDescBytes += Buffer.byteLength(desc, 'utf8')
    }
  } catch {
    // Optional .agents/skills directory
  }

  if (skillDescBytes > MAX_SKILL_DESC_BYTES) {
    issues.push(
      `Repo skill descriptions exceed cap: ${skillDescBytes}B > ${MAX_SKILL_DESC_BYTES}B. Trim frontmatter descriptions or remove unused skills.`
    )
  }

  return { issues, alwaysLoadedBytes, skillDescBytes }
}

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

  const budget = checkAgentContextBudget()
  violations.push(...budget.issues)

  if (violations.length > 0) {
    console.error(`✗ 仓库编码/换行或上下文上限校验失败（共 ${violations.length} 处）：`)
    for (const v of violations) {
      console.error(`  - ${v}`)
    }
    process.exit(1)
  }

  console.log(
    `✓ 仓库编码/换行校验通过（已检查 ${files.length} 个源码文件，全部为无 BOM + LF；常驻上下文 ${budget.alwaysLoadedBytes}/${MAX_ALWAYS_LOADED_RULE_BYTES}B，技能描述 ${budget.skillDescBytes}/${MAX_SKILL_DESC_BYTES}B）。`
  )
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}
