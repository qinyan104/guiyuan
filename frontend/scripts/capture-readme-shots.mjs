#!/usr/bin/env node
/**
 * 归源 · README 主图生成器
 *
 * README 只保留一张主图：百人宗族的完整世系图。它由真实运行的应用 + 仓库自带示例数据生成，
 * 换 UI 后重跑即可，不靠手工截屏。
 *
 * 前置：前端与后端已在运行（默认 http://localhost:5173），且存在可登录账号。
 * 用法：
 *   npm run readme:shots
 *   node scripts/capture-readme-shots.mjs --channel=msedge --out=../screenshots
 *
 * 环境变量：
 *   README_BASE_URL   默认 http://localhost:5173
 *   README_USER       默认 root
 *   README_PASS       默认 123456
 *   README_CHANNEL    浏览器通道（chromium 未安装时可传 msedge）
 */
import { mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium, request } from '@playwright/test'

const args = new Map(
  process.argv.slice(2).map(arg => {
    const [key, value = 'true'] = arg.replace(/^--/, '').split('=')
    return [key, value]
  }),
)

const BASE = process.env.README_BASE_URL ?? args.get('base') ?? 'http://localhost:5173'
const USER = process.env.README_USER ?? args.get('user') ?? 'root'
const PASS = process.env.README_PASS ?? args.get('pass') ?? '123456'
const CHANNEL = process.env.README_CHANNEL ?? args.get('channel') ?? undefined
const OUT = resolve(process.cwd(), args.get('out') ?? '../screenshots')
const TITLE = '归源示例 · 百人宗族'
const SAMPLE = '../samples/performance-test-100-persons.json'
const VIEWPORT = { width: 1440, height: 900 }

function log(message) {
  console.log(`· ${message}`)
}

/** 样例文件是导出格式，导入前剔除只在本机有意义的库内标识。 */
function toImportable(publication) {
  const people = Object.fromEntries(
    Object.entries(publication.people ?? {}).map(([id, person]) => {
      const copy = { ...person }
      delete copy.dbId
      delete copy.rowVersion
      return [id, copy]
    }),
  )
  const copy = { ...publication, people }
  delete copy.revision
  return copy
}

async function apiLogin() {
  const api = await request.newContext({ baseURL: BASE })
  const response = await api.post('/api/auth/login', { data: { username: USER, password: PASS } })
  if (!response.ok()) throw new Error(`API login failed: ${response.status()}`)
  const token = (await response.json()).data.token
  return { api, headers: { Authorization: `Bearer ${token}` } }
}

async function dropDemoPublications({ api, headers }) {
  const listed = await api.get('/api/publications?size=100', { headers })
  if (!listed.ok()) return
  const payload = await listed.json()
  const items = Array.isArray(payload?.data) ? payload.data : (payload?.data?.items ?? [])
  for (const item of items) {
    if (item.title === TITLE) {
      await api.delete(`/api/publications/${item.id}`, { headers }).catch(() => undefined)
      log(`清理旧示例族谱 #${item.id}`)
    }
  }
}

async function login(page) {
  await page.goto(`${BASE}/login`)
  const form = page.locator('form.auth-form')
  await form.waitFor({ timeout: 30_000 })
  await form.locator('input[type="text"]').fill(USER)
  await form.locator('input[type="password"]').fill(PASS)
  await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/api/auth/login') && r.request().method() === 'POST'),
    form.locator('button[type="submit"]').click(),
  ])
  await page.waitForURL('**/dashboard', { timeout: 30_000 })
  await page.locator('.spatial-workspace').waitFor({ timeout: 30_000 })
}

async function main() {
  mkdirSync(OUT, { recursive: true })
  const { api, headers } = await apiLogin()
  await dropDemoPublications({ api, headers })

  const sample = JSON.parse(readFileSync(SAMPLE, 'utf8'))
  const created = await api.post('/api/publications', {
    headers,
    data: {
      title: TITLE,
      subtitle: '由仓库 samples/ 中的真实样例导入',
      publication: toImportable(sample.publication),
      settings: sample.settings,
    },
  })
  if (!created.ok()) throw new Error(`create publication failed: ${created.status()} ${await created.text()}`)
  const publicationId = (await created.json()).data.id
  log(`示例族谱 #${publicationId}`)

  const browser = await chromium.launch(CHANNEL ? { channel: CHANNEL } : {})
  try {
    const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 2, colorScheme: 'light' })
    const page = await context.newPage()
    await login(page)
    await page.goto(`${BASE}/publication/${publicationId}`)
    await page.locator('.person-card').first().waitFor({ timeout: 60_000 })

    // 「全览」让整棵树进入画面，否则只会拍到局部几代
    const fit = page.locator('button[aria-label="全览"]')
    if (await fit.count()) await fit.first().click()
    else log('未找到「全览」按钮，保留默认视图')
    await page.waitForTimeout(2500)

    const target = join(OUT, 'hero-100.png')
    const buffer = await page.screenshot({ path: target })
    const cards = await page.locator('.person-card').count()
    log(`已生成 hero-100.png（${cards} 张人物卡 · ${Math.round(buffer.length / 1024)}KB）`)
    await context.close()
  } finally {
    await browser.close()
  }

  await api.delete(`/api/publications/${publicationId}`, { headers }).catch(() => undefined)
  await api.dispose()
  console.log(`\n完成 → ${join(OUT, 'hero-100.png')}`)
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})
