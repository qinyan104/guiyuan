#!/usr/bin/env node
/**
 * 同物同源校验：同一份组件，在画廊里和在真实应用页面里长得一样吗？
 *
 * 这里不比截图（字体、视口、页面留白都会造成伪差异），比的是
 * **计算样式**：同一个选择器在两边取同一批属性，逐项对账。
 *
 * 前提：真实应用 dev server 已在 http://localhost:5199 运行
 *   cd frontend && npx vite --port 5199
 *
 * 用法：node gallery/scripts/parity.mjs
 */
import { chromium } from '@playwright/test'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const GALLERY_ROOT = resolve(HERE, '..')
const AUDIT_DIR = join(GALLERY_ROOT, 'audit')
const DIST_HTML = join(GALLERY_ROOT, 'dist', 'index.html')
const APP_URL = process.env.PARITY_APP_URL ?? 'http://localhost:5199'

/**
 * 每个探针：组件 id、选择器、以及「在应用哪个路径能看到它」。
 *
 * 只能比对**公开路由**能看到的组件：/login 不需要后端就能渲染，
 * 而工作台/出版页要后端数据，拿不到真实页面 → 不做假比对，直接不列。
 * 页面级 h1 与组件自带标题容易撞车，所以选择器一律收紧到组件内部类名。
 */
const TARGETS = [
  { id: 'LoginForm', selector: '.submit-btn', appPath: '/login', appSelector: '.submit-btn', label: '登录表单 · 提交按钮' },
  { id: 'LoginForm', selector: '.input-group input', appPath: '/login', appSelector: '.input-group input', label: '登录表单 · 用户名输入框' },
  { id: 'LoginForm', selector: '.input-group', appPath: '/login', appSelector: '.input-group', label: '登录表单 · 输入框容器' },
  { id: 'LoginForm', selector: '.password-toggle', appPath: '/login', appSelector: '.password-toggle', label: '登录表单 · 密码显隐按钮' },
]

const PROPS = [
  'backgroundColor',
  'color',
  'borderTopColor',
  'borderTopWidth',
  'borderTopLeftRadius',
  'paddingTop',
  'paddingLeft',
  'fontSize',
  'fontWeight',
  'lineHeight',
  'height',
  'boxShadow',
  'transitionDuration',
  'letterSpacing',
]

async function launch() {
  for (const attempt of [{ channel: 'chrome' }, { channel: 'msedge' }, {}]) {
    try {
      return await chromium.launch(attempt)
    } catch {
      /* 试下一个 */
    }
  }
  throw new Error('没有可用浏览器')
}

const browser = await launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })

async function captureApp(target) {
  const url = `${APP_URL}${target.appPath}`
  const response = await page.goto(url, { waitUntil: 'networkidle' }).catch(() => null)
  if (!response) return { ok: false, reason: `${url} 打不开（dev server 未运行？）` }
  const el = page.locator(target.appSelector).first()
  if ((await el.count()) === 0) return { ok: false, reason: `应用页面里找不到 ${target.appSelector}` }
  return {
    ok: true,
    url,
    values: await el.evaluate((node, props) => {
      const style = getComputedStyle(node)
      return Object.fromEntries(props.map(p => [p, String(style[p])]))
    }, PROPS),
  }
}

async function captureGallery(target) {
  await page.goto(`${pathToFileURL(DIST_HTML).href}?only=${target.id}&all=1`, { waitUntil: 'load' })
  await page.waitForTimeout(1200)
  const el = page.locator(`[data-card="${target.id}"] ${target.selector}`).first()
  if ((await el.count()) === 0) return { ok: false, reason: `画廊里找不到 ${target.selector}` }
  return {
    ok: true,
    values: await el.evaluate((node, props) => {
      const style = getComputedStyle(node)
      return Object.fromEntries(props.map(p => [p, String(style[p])]))
    }, PROPS),
  }
}

const results = []
for (const target of TARGETS) {
  const app = await captureApp(target)
  const gallery = await captureGallery(target)
  const diffs = []
  if (app.ok && gallery.ok) {
    for (const prop of PROPS) {
      if (app.values[prop] !== gallery.values[prop]) {
        diffs.push({ prop, app: app.values[prop], gallery: gallery.values[prop] })
      }
    }
  }
  results.push({ ...target, app, gallery, diffs, parity: app.ok && gallery.ok && diffs.length === 0 })
  console.log(
    `${target.label}: ${app.ok && gallery.ok ? (diffs.length ? `✗ ${diffs.length} 项不同` : '✓ 完全一致') : `⚠ 无法比对（${app.reason ?? gallery.reason}）`}`,
  )
  for (const diff of diffs) console.log(`    ${diff.prop}: app=${diff.app} / gallery=${diff.gallery}`)
}

mkdirSync(AUDIT_DIR, { recursive: true })
writeFileSync(
  join(AUDIT_DIR, 'parity.json'),
  `${JSON.stringify({ generatedAt: new Date().toISOString(), appUrl: APP_URL, results }, null, 2)}\n`,
  'utf8',
)
await browser.close()

const comparable = results.filter(r => r.app.ok && r.gallery.ok)
const identical = comparable.filter(r => r.parity)
console.log(`\n可比对 ${comparable.length} 项，完全一致 ${identical.length} 项`)
if (existsSync(join(AUDIT_DIR, 'parity.json'))) console.log('结果：gallery/audit/parity.json')
