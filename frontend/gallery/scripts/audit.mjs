#!/usr/bin/env node
/**
 * 画廊验收 / 审计脚本（唯一入口，四个子命令）
 *
 *   node gallery/scripts/audit.mjs render   # 单文件产物能不能开、谁挂不上
 *   node gallery/scripts/audit.mjs drift    # 运行时令牌漂移（路径 B）
 *   node gallery/scripts/audit.mjs states   # 真实 hover / focus-visible 取证截图
 *
 * 之所以必须跑浏览器：静态扫描只能看源码里写了什么，
 * 而「实际渲染出来用了哪些颜色/圆角/时长」只有 computed style 知道。
 * 两条路径的结果会写进同一份 audit/report.json，差异本身就是要报告的东西。
 */
import { chromium } from '@playwright/test'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const GALLERY_ROOT = resolve(HERE, '..')
const AUDIT_DIR = join(GALLERY_ROOT, 'audit')
const DIST_HTML = join(GALLERY_ROOT, 'dist', 'index.html')
const TOKENS = JSON.parse(readFileSyncSafe(join(GALLERY_ROOT, 'data', 'tokens.json')))

function readFileSyncSafe(path) {
  if (!existsSync(path)) {
    console.error(`缺少 ${path}，先运行 node scripts/extract-components.mjs`)
    process.exit(1)
  }
  return readFileSync(path, 'utf8')
}

async function launch() {
  const attempts = [{ name: 'chromium' }, { name: 'chrome', channel: 'chrome' }, { name: 'msedge', channel: 'msedge' }]
  for (const attempt of attempts) {
    try {
      const browser = await chromium.launch({ channel: attempt.channel })
      console.log(`[audit] 使用浏览器：${attempt.name}`)
      return browser
    } catch (error) {
      console.log(`[audit] ${attempt.name} 不可用：${String(error).split('\n')[0].slice(0, 120)}`)
    }
  }
  throw new Error('没有可用的浏览器（chromium / chrome / msedge 都启动失败）')
}

async function openGallery(options = {}) {
  const url = pathToFileURL(DIST_HTML).href
  const browser = await launch()
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, ...options })
  const consoleErrors = []
  const pageErrors = []
  page.on('console', msg => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })
  page.on('pageerror', error => pageErrors.push(String(error)))
  await page.goto(url, { waitUntil: 'load' })
  return { browser, page, consoleErrors, pageErrors }
}

/* ═══════════════════ 子命令：render ═══════════════════ */
async function runRender() {
  const { browser, page, consoleErrors, pageErrors } = await openGallery()
  // light 模式：只挂载每张卡的默认态，不铺轴/状态矩阵。
  // 对于「72 个组件是否都能真实挂载」这个判断，默认态就够了；
  // 矩阵是给人看的，不该拖慢一次验收。
  await page.goto(`${pathToFileURL(DIST_HTML).href}?light=1&all=1`, { waitUntil: 'load' })
  await page.waitForTimeout(4000)
  const report = await page.evaluate(() => window.__GALLERY_REPORT__ ?? null)
  const title = await page.title()
  const cards = await page.locator('[data-card]').count()
  const probes = await page.locator('[data-probe]').count()
  const failed = await page.locator('[data-probe-state="error"]').count()
  const out = {
    generatedAt: new Date().toISOString(),
    title,
    cards,
    probes,
    failedProbes: failed,
    report,
    consoleErrors: [...new Set(consoleErrors)],
    pageErrors: [...new Set(pageErrors)],
  }
  mkdirSync(AUDIT_DIR, { recursive: true })
  writeFileSync(join(AUDIT_DIR, 'render-report.json'), `${JSON.stringify(out, null, 2)}\n`, 'utf8')
  await browser.close()

  console.log(`标题：${title}`)
  console.log(`卡片 ${cards} / 探针 ${probes} / 失败 ${failed}`)
  console.log(`台账：${report ? `成功 ${report.ok} · 失败 ${report.error}` : '未写入'}`)
  console.log(`页面错误 ${out.pageErrors.length} 条 / 控制台错误 ${out.consoleErrors.length} 条`)
  for (const err of out.pageErrors.slice(0, 5)) console.log(`  ✗ ${err.slice(0, 160)}`)
}

/* ═══════════════════ 子命令：drift ═══════════════════ */
const TOKEN_VALUE_SETS = (() => {
  const sets = { color: new Set(), radius: new Set(), duration: new Set(), shadow: new Set(), z: new Set() }

  /** 颜色归一化：hex(3/4/6/8) / rgb() / rgba() / color(srgb …) → "r,g,b,a" */
  const canonColor = value => {
    if (!value) return null
    let v = String(value).trim().toLowerCase()
    if (v === 'transparent') return '0,0,0,0'
    const hex = v.match(/^#([0-9a-f]{3,8})$/)
    if (hex) {
      let h = hex[1]
      if (h.length === 3 || h.length === 4) h = h.split('').map(c => c + c).join('')
      if (h.length === 6) h += 'ff'
      if (h.length !== 8) return null
      const bytes = [0, 2, 4, 6].map(i => parseInt(h.slice(i, i + 2), 16))
      // alpha 统一到 0..1，否则 #rrggbb(=255) 与 rgb()(=1) 永远对不上
      const alpha = Math.round((bytes[3] / 255) * 1000) / 1000
      return `${bytes[0]},${bytes[1]},${bytes[2]},${alpha}`
    }
    const rgb = v.match(/^rgba?\(([^)]+)\)$/)
    if (rgb) {
      const parts = rgb[1].split(/[,\s/]+/).filter(Boolean).map(Number)
      const [r, g, b] = parts
      const a = parts.length > 3 ? parts[3] : 1
      return `${r},${g},${b},${Math.round(a * 1000) / 1000}`
    }
    const srgb = v.match(/^color\(srgb ([^)]+)\)$/)
    if (srgb) {
      const parts = srgb[1].split(/[\s/]+/).filter(Boolean).map(Number)
      return [0, 1, 2]
        .map(i => Math.round(parts[i] * 255))
        .concat([Math.round((parts.length > 3 ? parts[3] : 1) * 1000) / 1000])
        .join(',')
    }
    return null
  }

  for (const item of TOKENS.items) {
    if (item.group === 'color') {
      const canon = canonColor(item.value)
      if (canon) sets.color.add(canon)
    } else if (item.group === 'radius') sets.radius.add(item.value)
    else if (item.group === 'duration') sets.duration.add(item.value)
    else if (item.group === 'shadow') sets.shadow.add(item.value)
    else if (item.group === 'z') sets.z.add(item.value)
  }
  return { ...sets, canonColor }
})()

async function runDrift() {
  const { browser, page } = await openGallery()
  // light=1 关掉轴/状态矩阵（同一组件同一套样式，重复采样不增加信息量），
  // all=1 保证组件真的都挂上了。
  await page.goto(`${pathToFileURL(DIST_HTML).href}?light=1&all=1`, { waitUntil: 'load' })
  await page.waitForTimeout(3000)

  const findings = await page.evaluate(() => {
    const probes = [...document.querySelectorAll('[data-probe]')]
    const buckets = { color: new Map(), radius: new Map(), duration: new Map(), shadow: new Map(), zIndex: new Map() }
    const push = (kind, value, owner) => {
      if (!value) return
      const map = buckets[kind]
      if (!map.has(value)) map.set(value, new Set())
      map.get(value).add(owner)
    }
    const norm = v => v.trim().toLowerCase()
    const TRANSPARENT = new Set(['rgba(0, 0, 0, 0)', 'transparent', ''])
    const ZERO_TIME = new Set(['0s', ''])

    for (const probe of probes) {
      const owner = probe.getAttribute('data-probe') ?? '?'
      // SVG 内部节点样式由属性控制，读 computed style 信息量低且极慢；只取 HTML 节点，
      // 每个探针最多 160 个（超出部分属重复组件实例）。
      const nodes = [probe, ...[...probe.querySelectorAll('*')].filter(el => el.namespaceURI === 'http://www.w3.org/1999/xhtml').slice(0, 160)]
      for (const el of nodes) {
        const style = getComputedStyle(el)
        if (el.children.length === 0 || el === probe) {
          if (!TRANSPARENT.has(norm(style.backgroundColor))) push('color', norm(style.backgroundColor), owner)
          if (!TRANSPARENT.has(norm(style.color))) push('color', norm(style.color), owner)
          if (!TRANSPARENT.has(norm(style.borderTopColor))) push('color', norm(style.borderTopColor), owner)
        }
        if (style.borderTopLeftRadius && style.borderTopLeftRadius !== '0px') push('radius', style.borderTopLeftRadius, owner)
        if (style.boxShadow && style.boxShadow !== 'none') push('shadow', style.boxShadow, owner)
        for (const prop of ['transitionDuration', 'animationDuration']) {
          for (const part of String(style[prop] ?? '').split(',')) {
            const v = part.trim()
            if (!ZERO_TIME.has(v)) push('duration', v, owner)
          }
        }
        if (style.zIndex && style.zIndex !== 'auto') push('zIndex', style.zIndex, owner)
      }
    }
    const out = {}
    for (const [kind, map] of Object.entries(buckets)) {
      out[kind] = [...map.entries()]
        .map(([value, owners]) => ({ value, count: owners.size, owners: [...owners].slice(0, 6) }))
        .sort((a, b) => b.count - a.count)
    }
    return out
  })

  // 与静态白名单交叉比对：命中不了令牌的即为漂移
  const classify = (kind, value) => {
    if (kind === 'color') {
      const canon = TOKEN_VALUE_SETS.canonColor(value)
      return { known: canon ? TOKEN_VALUE_SETS.color.has(canon) : false, reason: canon ?? '无法归一化' }
    }
    if (kind === 'radius') return { known: TOKEN_VALUE_SETS.radius.has(value), reason: '圆角令牌' }
    if (kind === 'duration') return { known: TOKEN_VALUE_SETS.duration.has(value), reason: '时长令牌' }
    if (kind === 'zIndex') return { known: TOKEN_VALUE_SETS.z.has(value), reason: '层级令牌' }
    // 阴影令牌的值里含 var() 展开，字符串无法直接比对 —— 不冒充结论，只列原始取值
    if (kind === 'shadow') return { known: true, reason: '阴影未参与判定（令牌值含 var 展开，仅供人工比对）' }
    return { known: false, reason: '' }
  }

  const summary = {}
  for (const [kind, list] of Object.entries(findings)) {
    const unknown = list.map(entry => ({ ...entry, ...classify(kind, entry.value) })).filter(e => !e.known)
    summary[kind] = { distinct: list.length, unknown: unknown.length, unknownValues: unknown.slice(0, 40) }
  }

  const out = {
    generatedAt: new Date().toISOString(),
    probesScanned: await page.locator('[data-probe]').count(),
    summary,
    raw: findings,
  }
  mkdirSync(AUDIT_DIR, { recursive: true })
  writeFileSync(join(AUDIT_DIR, 'drift-runtime.json'), `${JSON.stringify(out, null, 2)}\n`, 'utf8')
  await browser.close()

  console.log(`扫描探针 ${out.probesScanned} 个`)
  for (const [kind, s] of Object.entries(summary)) {
    console.log(`  ${kind}: 不同取值 ${s.distinct} 种，其中不在令牌里的 ${s.unknown} 种`)
  }
}

/* ═══════════════════ 子命令：states ═══════════════════ */
const STATE_TARGETS = [
  { card: 'BaseButton', selector: '.probe__stage button, .probe__stage a', name: 'BaseButton' },
  { card: 'BaseTag', selector: '.probe__stage span', name: 'BaseTag' },
  { card: 'AppSelect', selector: '.probe__stage [role="combobox"], .probe__stage select, .probe__stage button', name: 'AppSelect' },
  { card: 'UserAvatar', selector: '.probe__stage > *', name: 'UserAvatar' },
]

async function runStates() {
  const outDir = join(AUDIT_DIR, 'states')
  mkdirSync(outDir, { recursive: true })
  const { browser, page } = await openGallery()
  // 关键：一个组件一页（?only=）。全部同页时，浮层类组件（validation-dialog-overlay 等）
  // 会盖住其他卡片并拦截指针事件，hover/focus 根本落不到目标上。
  await page.waitForTimeout(300)
  const results = []
  for (const target of STATE_TARGETS) {
    try {
      await page.goto(`${pathToFileURL(DIST_HTML).href}?only=${target.card}&all=1`, {
        waitUntil: 'domcontentloaded',
        timeout: 15000,
      })
      await page.waitForTimeout(1200)
    const probe = page.locator(`[data-card="${target.card}"] [data-probe]`).first()
    const el = probe.locator(target.selector).first()
    if ((await el.count()) === 0) {
      results.push({ name: target.name, status: 'selector-miss', selector: target.selector })
      continue
    }
    const before = await el.boundingBox()
    if (!before) {
      results.push({ name: target.name, status: 'no-box' })
      continue
    }
    await el.hover()
    await page.waitForTimeout(260)
    await el.screenshot({ path: join(outDir, `${target.name}-hover.png`) })
    await el.evaluate(node => node.blur?.())
    await page.keyboard.press('Tab')
    await page.waitForTimeout(120)
    await el.screenshot({ path: join(outDir, `${target.name}-focus.png`) })
      results.push({ name: target.name, status: 'ok', box: before })
    } catch (error) {
      results.push({ name: target.name, status: 'error', error: String(error).split('\n')[0].slice(0, 160) })
    }
  }
  writeFileSync(join(AUDIT_DIR, 'states-report.json'), `${JSON.stringify(results, null, 2)}\n`, 'utf8')
  await browser.close()
  console.log(results.map(r => `${r.name}: ${r.status}`).join('\n'))
}

/* ═══════════════════ 子命令：overlay ═══════════════════ */
/** 浮层/Teleport 组件不在内联探针里挂载（会盖住全页），必须单独过一遍 */
async function runOverlay() {
  const { browser, page, pageErrors } = await openGallery()
  await page.goto(`${pathToFileURL(DIST_HTML).href}?light=1&all=1`, { waitUntil: 'load' })
  await page.waitForTimeout(2500)

  const cards = await page.locator('[data-card]').count()
  const opened = []
  const failures = []
  for (let i = 0; i < cards; i += 1) {
    const card = page.locator('[data-card]').nth(i)
    const id = await card.getAttribute('data-card')
    const opener = card.locator('.overlay-teaser .stage-btn')
    if ((await opener.count()) === 0) continue
    await opener.first().click({ force: true })
    await page.waitForTimeout(500)
    const stage = page.locator('[data-overlay-stage]')
    const errorProbe = stage.locator('[data-probe-state="error"], [data-probe-state="missing"]')
    if ((await errorProbe.count()) > 0) {
      failures.push({ id, error: (await errorProbe.first().innerText()).slice(0, 240) })
    }
    opened.push(id)
    const closeBtn = page.locator('.overlay-stage__close')
    if ((await closeBtn.count()) > 0) await closeBtn.first().click({ force: true })
    await page.waitForTimeout(200)
  }
  await browser.close()

  const out = { generatedAt: new Date().toISOString(), overlayCards: opened, failures, pageErrors: [...new Set(pageErrors)] }
  mkdirSync(AUDIT_DIR, { recursive: true })
  writeFileSync(join(AUDIT_DIR, 'overlay-report.json'), `${JSON.stringify(out, null, 2)}\n`, 'utf8')
  console.log(`浮层组件 ${opened.length} 个：${opened.join(', ')}`)
  console.log(`失败 ${failures.length} 个`)
  for (const f of failures) console.log(`  ✗ ${f.id}: ${f.error.split('\n')[1] ?? ''}`)
}

/* ═══════════════════ 子命令：shots ═══════════════════ */
/** 截图：给自己/评审一眼看画廊长什么样（不是像素回归基线，见 AUDIT.md §7） */
async function runShots() {
  const outDir = join(AUDIT_DIR, 'shots')
  mkdirSync(outDir, { recursive: true })
  const { browser, page } = await openGallery()
  await page.waitForTimeout(1500)
  await page.screenshot({ path: join(outDir, 'hero.png') })
  for (const id of ['BaseButton', 'BaseTag', 'AppIcon', 'PersonCardSvg']) {
    await page.goto(`${pathToFileURL(DIST_HTML).href}?only=${id}&all=1`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1200)
    const card = page.locator(`[data-card="${id}"]`).first()
    await card.screenshot({ path: join(outDir, `${id}.png`) })
  }
  await browser.close()
  console.log(`截图已写入 ${outDir}`)
}

/* ═══════════════════ 入口 ═══════════════════ */
const command = process.argv[2]
const commands = { render: runRender, drift: runDrift, states: runStates, overlay: runOverlay, shots: runShots }
if (!commands[command]) {
  console.error(`未知子命令 ${command ?? '(空)'}；可用：${Object.keys(commands).join(' / ')}`)
  process.exit(1)
}
await commands[command]()
