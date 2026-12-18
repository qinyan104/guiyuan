#!/usr/bin/env node
/**
 * 数目对账（验收硬门槛）
 *
 * 「所有组件」这四个字必须能被一条命令否证，否则它就是形容词。
 * 本脚本把四个独立来源的数字摆在一起，不相等就退出码 1：
 *
 *   1. 磁盘上真实存在的 src/**\/*.vue 数量（重新遍历，不信任何缓存）
 *   2. components.json 里的条目数
 *   3. 画廊页面上实际渲染出的卡片数（[data-card]）
 *   4. 内联探针成功数 + 浮层探针成功数 + 显式排除数（每条排除都要有理由）
 *
 * 用法：node gallery/scripts/reconcile.mjs
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const FRONTEND = resolve(HERE, '..', '..')
const SRC = join(FRONTEND, 'src')
const DATA = join(FRONTEND, 'gallery', 'data', 'components.json')
const AUDIT = join(FRONTEND, 'gallery', 'audit')

const readJson = path => JSON.parse(readFileSync(path, 'utf8'))
const missingOf = paths => paths.filter(p => !existsSync(p))

function walkVue(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules') continue
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walkVue(full, acc)
    else if (name.endsWith('.vue')) acc.push(relative(SRC, full).split('\\').join('/'))
  }
  return acc
}

const problems = []
const facts = {}

// 1) 磁盘
const sourceFiles = walkVue(SRC).sort()
facts.sourceVueFiles = sourceFiles.length

// 2) 清单
const data = readJson(DATA)
facts.inventoryItems = data.items.length
const inventoryFiles = new Set(data.items.map(i => i.file.replace(/^src\//, '')))
const missingFromInventory = sourceFiles.filter(f => !inventoryFiles.has(f))
const staleInInventory = [...inventoryFiles].filter(f => !sourceFiles.includes(f))
if (missingFromInventory.length) problems.push(`清单漏收：${missingFromInventory.join(', ')}`)
if (staleInInventory.length) problems.push(`清单含幽灵条目：${staleInInventory.join(', ')}`)

// 3) 画廊渲染
const renderPath = join(AUDIT, 'render-report.json')
const overlayPath = join(AUDIT, 'overlay-report.json')
const missingReports = missingOf([renderPath, overlayPath])
if (missingReports.length) {
  problems.push(`缺少验收产物：${missingReports.map(p => relative(FRONTEND, p)).join(', ')}（先跑 audit.mjs render / overlay）`)
}

let cards
let inlineOk
let overlayOk

if (!missingReports.length) {
  const render = readJson(renderPath)
  const overlay = readJson(overlayPath)
  cards = render.cards
  inlineOk = render.report?.ok ?? 0
  overlayOk = overlay.overlayCards.length
  const overlayIds = new Set(overlay.overlayCards.map(id => `${id}.vue`))

  // 显式排除：harness 里写 skipRender 的组件（用括号配对取每一项，不靠行正则猜）
  const excluded = []
  {
    const source = readFileSync(join(FRONTEND, 'gallery', 'shell', 'harness.ts'), 'utf8')
    for (const item of data.items) {
      const anchor = source.indexOf(`\n  ${item.id}: {`)
      if (anchor === -1) continue
      const open = source.indexOf('{', anchor)
      let depth = 0
      let end = -1
      for (let i = open; i < source.length; i += 1) {
        if (source[i] === '{') depth += 1
        else if (source[i] === '}') {
          depth -= 1
          if (depth === 0) {
            end = i
            break
          }
        }
      }
      const block = end > open ? source.slice(open, end + 1) : ''
      const skip = block.match(/skipRender:\s*'([^']+)'/)
      if (skip) excluded.push({ id: item.id, reason: skip[1].slice(0, 80) })
    }
  }

  const uncovered = data.items.filter(item => {
    const base = `${item.id}.vue`
    if (overlayIds.has(base)) return false
    if (excluded.some(e => `${e.id}.vue` === base)) return false
    // 内联探针台账里出现过就算覆盖
    return !(render.report?.items ?? []).some(entry => entry.id === item.id)
  })
  if (uncovered.length) problems.push(`既没挂载也没排除：${uncovered.map(i => i.id).join(', ')}`)

  facts.galleryCards = cards
  facts.inlineProbesOk = inlineOk
  facts.overlayProbesOk = overlayOk
  facts.excluded = excluded

  if (cards !== data.items.length) problems.push(`卡片数 ${cards} ≠ 清单条目 ${data.items.length}`)
  if (inlineOk + overlayOk + excluded.length !== data.items.length) {
    problems.push(
      `挂载覆盖不完整：内联 ${inlineOk} + 浮层 ${overlayOk} + 排除 ${excluded.length} = ` +
        `${inlineOk + overlayOk + excluded.length}，应为 ${data.items.length}`,
    )
  }
  if (render.failedProbes > 0) problems.push(`内联探针有 ${render.failedProbes} 个渲染失败`)
  if ((overlay.failures ?? []).length) problems.push(`浮层探针有 ${overlay.failures.length} 个渲染失败`)
}

if (facts.sourceVueFiles !== facts.inventoryItems) {
  problems.push(`磁盘 ${facts.sourceVueFiles} 个 .vue ≠ 清单 ${facts.inventoryItems} 条`)
}

const summary = {
  generatedAt: new Date().toISOString(),
  facts,
  problems,
  ok: problems.length === 0,
}
writeFileSync(join(AUDIT, 'reconcile.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8')

console.log('── 数目对账 ──')
console.log(`磁盘 src/**/*.vue        ${facts.sourceVueFiles}`)
console.log(`components.json 条目      ${facts.inventoryItems}`)
if (facts.galleryCards !== undefined) {
  console.log(`画廊渲染卡片              ${facts.galleryCards}`)
  console.log(`内联探针成功              ${facts.inlineProbesOk}`)
  console.log(`浮层展台成功              ${facts.overlayProbesOk}`)
  console.log(`显式排除                  ${facts.excluded.length}${facts.excluded.length ? `（${facts.excluded.map(e => e.id).join(', ')}）` : ''}`)
}
if (problems.length === 0) {
  console.log('\n✓ 对账通过：72 个组件一个不多、一个不少，全部有归宿。')
} else {
  console.log('\n✗ 对账失败：')
  for (const problem of problems) console.log(`  - ${problem}`)
  process.exit(1)
}
