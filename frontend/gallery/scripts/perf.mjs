import { chromium } from '@playwright/test'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
const target = process.argv[2] ?? join(ROOT, 'dist', 'index.html')
const file = existsSync(target) ? target : join(ROOT, target)

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
await page.addInitScript(() => {
  window.__LONG__ = []
  new PerformanceObserver(list => {
    for (const e of list.getEntries()) window.__LONG__.push(Math.round(e.duration))
  }).observe({ entryTypes: ['longtask'] })
})

const t0 = Date.now()
await page.goto(pathToFileURL(file).href, { waitUntil: 'load', timeout: 120000 })
const loadMs = Date.now() - t0
await page.waitForTimeout(600)

const snap = () =>
  page.evaluate(() => ({
    elements: document.getElementsByTagName('*').length,
    probes: document.querySelectorAll('[data-probe]').length,
    longTasks: window.__LONG__.length,
    worst: Math.max(0, ...window.__LONG__),
    totalLong: window.__LONG__.reduce((s, v) => s + v, 0),
    height: document.body.scrollHeight,
  }))

const atLoad = await snap()

// 只滚前 6 屏（人打开页面最先做的事），带时间预算，避免无限等
const scrollStart = Date.now()
const steps = 6
let peak = { elements: 0, probes: 0 }
for (let i = 1; i <= steps; i += 1) {
  await page.evaluate(y => window.scrollTo(0, y), i * 900)
  await page.waitForTimeout(400)
  const s = await snap()
  peak = { elements: Math.max(peak.elements, s.elements), probes: Math.max(peak.probes, s.probes) }
}
const scrollMs = Date.now() - scrollStart
const afterScroll = await snap()

console.log(`file      ${file.replace(ROOT, '.')}`)
console.log(`load      ${loadMs} ms`)
console.log(`at load   ${JSON.stringify(atLoad)}`)
console.log(`6 screens ${scrollMs} ms`)
console.log(`after     ${JSON.stringify(afterScroll)}`)
console.log(`峰值 DOM  ${peak.elements} 节点 / ${peak.probes} 探针（滚动过程中）`)
await browser.close()
