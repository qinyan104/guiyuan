#!/usr/bin/env node
/**
 * 归源 · README 校验
 *
 * README 也是产品的一部分：图片会丢、锚点会断、命令会过期、用例数字会漂。
 * 这里用零依赖的方式把 README 钉在仓库现状上，随 `npm run lint` 一起跑。
 *
 * 用法：
 *   node scripts/check-readme.mjs            # 完整校验（含端到端用例数字）
 *   node scripts/check-readme.mjs --fast     # 跳过 Playwright 统计
 *   node scripts/check-readme.mjs --warn     # 只提示，不退出非零
 *
 * 规则：
 *   readme-image-missing      图片路径不存在或为空文件
 *   readme-image-heavy        单张图片超过 600KB（移动端首屏负担）
 *   readme-link-missing       相对链接目标不存在
 *   readme-anchor-missing     锚点在目标文档中找不到（GitHub 标题 slug 规则）
 *   readme-command-stale      示例命令引用的脚本 / Compose / 环境文件不存在
 *   readme-count-drift        README 声明的端到端用例数与仓库不一致
 *   readme-star-repo-mismatch Star History 图的 repos 参数不是当前仓库
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = fileURLToPath(new URL('.', import.meta.url))
const FRONTEND = resolve(SCRIPT_DIR, '..')
const ROOT = resolve(FRONTEND, '..')
const README = join(ROOT, 'README.md')
const WARN_ONLY = process.argv.includes('--warn')
const FAST = process.argv.includes('--fast')
const MAX_IMAGE_BYTES = 600 * 1024

const violations = []
const stats = { images: 0, links: 0, commands: 0 }

function report(rule, where, detail) {
  violations.push({ rule, where, detail })
}

/** GitHub 标题 slug：去格式符号、保留中英文与数字、空格转连字符。 */
function slugify(text) {
  return text
    .trim()
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/[^\p{L}\p{N}\- _]/gu, '')
    .trim()
    .replace(/ /g, '-')
    .toLowerCase()
}

function headings(file) {
  const out = new Set()
  let fence = false
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) {
      fence = !fence
      continue
    }
    if (fence) continue
    const match = line.match(/^#{1,6}\s+(.*)$/)
    if (match) out.add(slugify(match[1]))
  }
  return out
}

const readme = readFileSync(README, 'utf8')
const headingCache = new Map([[README, headings(README)]])

function anchorsOf(file) {
  if (!headingCache.has(file)) headingCache.set(file, headings(file))
  return headingCache.get(file)
}

function checkTarget(target, where) {
  if (!target || /^(https?:|mailto:|data:)/.test(target)) return
  const [rawPath, rawAnchor] = target.split('#')
  const anchor = rawAnchor ?? ''
  const file = rawPath ? resolve(ROOT, decodeURIComponent(rawPath)) : README
  if (rawPath && !existsSync(file)) {
    report('readme-link-missing', where, target)
    return
  }
  stats.links += 1
  if (anchor && file.endsWith('.md') && !anchorsOf(file).has(slugify(decodeURIComponent(anchor)))) {
    report('readme-anchor-missing', where, target)
  }
}

function checkImage(src, where) {
  if (!src || /^(https?:|data:)/.test(src)) return
  const file = resolve(ROOT, decodeURIComponent(src))
  if (!existsSync(file) || statSync(file).size === 0) {
    report('readme-image-missing', where, src)
    return
  }
  stats.images += 1
  const bytes = statSync(file).size
  if (bytes > MAX_IMAGE_BYTES) {
    report('readme-image-heavy', where, `${src} · ${Math.round(bytes / 1024)}KB`)
  }
}

// 1. Markdown 图片与链接
for (const match of readme.matchAll(/!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
  checkImage(match[1], 'markdown 图片')
}
for (const match of readme.matchAll(/(?<!!)\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
  checkTarget(match[1], 'markdown 链接')
}

// 2. HTML 片段（<picture> / 表格里的 <img> / <a>）
for (const match of readme.matchAll(/<img[^>]+src="([^"]+)"/g)) checkImage(match[1], '<img>')
for (const match of readme.matchAll(/<source[^>]+srcset="([^"]+)"/g)) checkImage(match[1], '<source>')
for (const match of readme.matchAll(/<a[^>]+href="([^"]+)"/g)) checkTarget(match[1], '<a>')

// 3. 代码块里的命令
const packageJson = JSON.parse(readFileSync(join(FRONTEND, 'package.json'), 'utf8'))
const deps = new Set([
  ...Object.keys(packageJson.dependencies ?? {}),
  ...Object.keys(packageJson.devDependencies ?? {}),
])

function requirePath(base, target, where) {
  stats.commands += 1
  const file = resolve(base, target)
  if (!existsSync(file) && !createdByEarlierCommand.has(file)) report('readme-command-stale', where, target)
}

/** README 里先用 `cp` 生成、后续命令再使用的文件（如 release/.env.dev）。 */
const createdByEarlierCommand = new Set()

let cwd
let fenceLang = null
const fenceLines = []
const fences = []
for (const line of readme.split('\n')) {
  if (/^\s*```/.test(line)) {
    if (fenceLang === null) {
      fenceLang = line.replace(/^\s*```/, '').trim()
      fenceLines.length = 0
    } else {
      fences.push({ lang: fenceLang, lines: [...fenceLines] })
      fenceLang = null
    }
    continue
  }
  if (fenceLang !== null) fenceLines.push(line)
}

for (const fence of fences) {
  if (!['bash', 'sh', 'shell', 'powershell', 'sql', 'text'].includes(fence.lang)) continue
  for (const rawLine of fence.lines) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#') || line.startsWith('CREATE ')) continue
    // 每一行都是可独立粘贴的命令，cwd 从仓库根重新起算
    cwd = ROOT
    for (const command of line.split('&&').map(part => part.trim())) {
      if (!command) continue
      const parts = command.split(/\s+/)
      const binary = parts[0]

      if (binary === 'cd') {
        const next = resolve(cwd, parts[1].split('#')[0])
        if (!existsSync(next)) report('readme-command-stale', 'cd', parts[1])
        else cwd = next
        continue
      }

      if (binary === 'npm') {
        stats.commands += 1
        if (parts[1] === 'run' && parts[2]) {
          const pkgFile = join(cwd, 'package.json')
          if (!existsSync(pkgFile)) {
            report('readme-command-stale', 'npm run', `${parts[2]}（${cwd} 无 package.json）`)
          } else {
            const local = new Set(Object.keys(JSON.parse(readFileSync(pkgFile, 'utf8')).scripts ?? {}))
            if (!local.has(parts[2])) report('readme-command-stale', 'npm run', parts[2])
          }
        }
        continue
      }

      if (binary === 'npx') {
        stats.commands += 1
        const tool = parts[1]
        const provided = [...deps].some(dep => dep === tool || dep.endsWith(`/${tool}`) || dep.startsWith(`${tool}-`))
        if (tool && !provided && !existsSync(join(cwd, 'node_modules', '.bin', tool))) {
          report('readme-command-stale', 'npx', `${tool} 未在依赖中声明`)
        }
        continue
      }

      if (binary === 'node') {
        const target = parts[1]
        if (target?.startsWith('scripts/')) requirePath(cwd, target, 'node scripts/…')
        continue
      }

      if (binary === 'cp' || binary === 'Copy-Item') {
        if (parts[1]) {
          requirePath(cwd, parts[1], 'cp')
          if (parts[2]) createdByEarlierCommand.add(resolve(cwd, parts[2]))
        }
        continue
      }

      if (binary.startsWith('./mvnw')) {
        stats.commands += 1
        if (!existsSync(join(cwd, 'mvnw')) && !existsSync(join(cwd, 'mvnw.cmd'))) {
          report('readme-command-stale', 'mvnw', cwd)
        }
        continue
      }

      if (binary === 'docker' && parts[1] === 'compose') {
        stats.commands += 1
        for (let i = 2; i < parts.length; i += 1) {
          if (parts[i] === '--env-file' && parts[i + 1]) requirePath(cwd, parts[i + 1], 'docker compose --env-file')
          if (parts[i] === '-f' && parts[i + 1]) requirePath(cwd, parts[i + 1], 'docker compose -f')
        }
      }
    }
  }
}

// 4. 端到端用例数字
if (!FAST) {
  const claimed = readme.match(/Playwright 端到端\s*(\d+)\s*个用例/)
  if (claimed) {
    try {
      const output = execFileSync(
        'npx playwright test --config=e2e/playwright.config.ts --list',
        { cwd: FRONTEND, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], shell: true },
      )
      const actual = Number(output.match(/Total:\s*(\d+)\s*tests/)?.[1] ?? NaN)
      if (Number.isFinite(actual) && actual !== Number(claimed[1])) {
        report('readme-count-drift', '端到端用例', `README 写 ${claimed[1]}，仓库实为 ${actual}`)
      }
    } catch (error) {
      report('readme-count-drift', '端到端用例', `无法统计：${error.message.split('\n')[0]}`)
    }
  }
}

// 5. CI 徽章指向的 workflow 必须存在
for (const match of readme.matchAll(/github\.com\/[^/]+\/[^/]+\/actions\/workflows\/([^/")]+)/g)) {
  stats.links += 1
  if (!existsSync(join(ROOT, '.github', 'workflows', match[1]))) {
    report('readme-link-missing', 'CI 徽章', match[1])
  }
}

/** 从 origin 远端推出 owner/repo，用于校验 Star History 图没抄错仓库。 */
function currentRepo() {
  try {
    const origin = execFileSync('git', ['remote', 'get-url', 'origin'], {
      cwd: ROOT,
      encoding: 'utf8',
      shell: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    const match = origin.match(/github\.com[/:]([^/]+)\/([^/.]+)/)
    return match ? `${match[1]}/${match[2]}`.toLowerCase() : null
  } catch {
    return null
  }
}

// 6. Star History 图的仓库参数
const starChart = readme.match(/api\.star-history\.com\/svg\?repos=([^&")\s]+)/)
if (starChart) {
  stats.links += 1
  const expected = currentRepo()
  if (expected && starChart[1].toLowerCase() !== expected) {
    report('readme-star-repo-mismatch', 'Star History', `${starChart[1]} ≠ ${expected}`)
  }
}

if (violations.length === 0) {
  console.log(
    `✓ README 校验通过（${stats.images} 张图片 · ${stats.links} 个链接 · ${stats.commands} 条命令）`,
  )
  process.exit(0)
}

const byRule = new Map()
for (const item of violations) {
  if (!byRule.has(item.rule)) byRule.set(item.rule, [])
  byRule.get(item.rule).push(item)
}

console.log(`README 校验发现 ${violations.length} 处问题：\n`)
for (const [rule, items] of byRule) {
  console.log(`── ${rule} (${items.length}) ──`)
  for (const item of items.slice(0, 20)) {
    console.log(`  ${item.where}: ${item.detail}`)
  }
  console.log('')
}

process.exit(WARN_ONLY ? 0 : 1)
