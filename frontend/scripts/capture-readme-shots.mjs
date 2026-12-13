#!/usr/bin/env node
/**
 * 归源 · README 截图生成器
 *
 * 用真实运行中的应用 + 真实示例数据生成 README 素材，避免手工截屏导致文档腐烂。
 *
 * 前置：前端与后端已在运行（默认 http://localhost:5173），且存在可登录账号。
 * 用法：
 *   node scripts/capture-readme-shots.mjs
 *   node scripts/capture-readme-shots.mjs --channel=msedge --out=../screenshots
 *
 * 环境变量：
 *   README_BASE_URL   默认 http://localhost:5173
 *   README_USER       默认 root
 *   README_PASS       默认 123456
 *   README_CHANNEL    浏览器通道（chromium 未安装时可传 msedge）
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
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
const DEMO_PREFIX = '归源示例'

const SETTINGS = {
  paper: 'A3',
  layoutMode: 'modern',
  cardWidth: 168,
  generationGap: 108,
  siblingGap: 44,
  partnerGap: 22,
  fontScale: 1,
  zoom: 1,
  showCard: true,
  showDeath: true,
  showAge: true,
  showNote: true,
  showPhoto: true,
  paddingX: 48,
  paddingY: 48,
}

/** 一份四世同堂的示例谱：族源、堂号、字辈与生卒都写全，截图才经得起看。 */
const DEMO_PUBLICATION = {
  focusFamilyId: 'f1',
  info: {
    description: '敦本堂周氏四世谱，示例数据用于展示工作台与出版排版。',
    ancestralOrigin: '浙江绍兴',
    hallName: '敦本堂',
    familyMotto: '读书明理，敦亲睦族。',
    revisionNotes: '示例数据，非真实族谱。',
  },
  people: {
    p1: { id: 'p1', name: '周廷瑞', gender: 'male', titleName: '字墨林', birth: '1902年03月18日', death: '1978年11月02日', deceased: true, age: '76', clan: '周' },
    p2: { id: 'p2', name: '沈淑贞', gender: 'female', birth: '1905年09月07日', death: '1987年04月21日', deceased: true, age: '82' },
    p3: { id: 'p3', name: '周启元', gender: 'male', titleName: '字承之', birth: '1928年06月12日', death: '2001年02月09日', deceased: true, age: '73', clan: '周' },
    p4: { id: 'p4', name: '陆文昭', gender: 'female', birth: '1931年02月03日' },
    p5: { id: 'p5', name: '周启明', gender: 'male', titleName: '字昭甫', birth: '1934年10月25日', clan: '周' },
    p6: { id: 'p6', name: '吴素秋', gender: 'female', birth: '1937年12月08日' },
    p7: { id: 'p7', name: '周振邦', gender: 'male', birth: '1955年04月16日', note: '迁居杭州', clan: '周' },
    p8: { id: 'p8', name: '何秀云', gender: 'female', birth: '1958年07月30日' },
    p9: { id: 'p9', name: '周振国', gender: 'male', birth: '1958年01月09日', clan: '周' },
    p17: { id: 'p17', name: '何丽娟', gender: 'female', birth: '1961年03月27日' },
    p12: { id: 'p12', name: '周振业', gender: 'male', birth: '1963年05月14日', clan: '周' },
    p18: { id: 'p18', name: '郑婉如', gender: 'female', birth: '1965年09月02日' },
    p13: { id: 'p13', name: '周允初', gender: 'male', birth: '1983年08月02日', note: '浙江大学', clan: '周' },
    p15: { id: 'p15', name: '周允安', gender: 'male', birth: '1987年03月11日', clan: '周' },
    p16: { id: 'p16', name: '周允宁', gender: 'female', birth: '1990年10月26日', clan: '周' },
    p19: { id: 'p19', name: '周允和', gender: 'male', birth: '1992年06月05日', clan: '周' },
  },
  families: {
    f1: { id: 'f1', adults: ['p1', 'p2'], children: ['p3', 'p5'] },
    f2: { id: 'f2', adults: ['p3', 'p4'], children: ['p7', 'p9'] },
    f3: { id: 'f3', adults: ['p5', 'p6'], children: ['p12'] },
    f4: { id: 'f4', adults: ['p7', 'p8'], children: ['p13', 'p15'] },
    f5: { id: 'f5', adults: ['p9', 'p17'], children: ['p16'] },
    f6: { id: 'f6', adults: ['p12', 'p18'], children: ['p19'] },
  },
}

const SAMPLE_SCALE = { file: '../samples/performance-test-100-persons.json', title: `${DEMO_PREFIX} · 百人宗族（性能样例）` }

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

const results = []

function log(message) {
  console.log(`· ${message}`)
}

async function login(context) {
  const page = await context.newPage()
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
  return page
}

async function apiLogin() {
  const api = await request.newContext({ baseURL: BASE })
  const response = await api.post('/api/auth/login', { data: { username: USER, password: PASS } })
  if (!response.ok()) throw new Error(`API login failed: ${response.status()}`)
  const token = (await response.json()).data.token
  return { api, token, headers: { Authorization: `Bearer ${token}` } }
}

async function dropDemoPublications({ api, headers }) {
  const listed = await api.get('/api/publications?size=100', { headers })
  if (!listed.ok()) return
  const payload = await listed.json()
  const items = Array.isArray(payload?.data) ? payload.data : (payload?.data?.items ?? [])
  for (const item of items) {
    if (typeof item.title === 'string' && item.title.startsWith(DEMO_PREFIX)) {
      await api.delete(`/api/publications/${item.id}`, { headers }).catch(() => undefined)
      log(`清理旧示例族谱 #${item.id}`)
    }
  }
}

async function createPublication({ api, headers }, title, subtitle, publication, settings) {
  const created = await api.post('/api/publications', {
    headers,
    data: { title, subtitle, publication, settings: settings ?? SETTINGS },
  })
  if (!created.ok()) throw new Error(`create publication failed: ${created.status()} ${await created.text()}`)
  const body = await created.json()
  return body.data.id
}

/** 工作台加载后先「全览」，让整棵树进入画面，否则截图只会拍到局部几代。 */
async function fitCanvas(page) {
  const fit = page.locator('button[aria-label="全览"]')
  if (await fit.count()) {
    await fit.first().click()
  } else {
    log('未找到「全览」按钮，保留默认视图')
  }
  await page.waitForTimeout(1800)
}

async function shoot(contextOptions, name, run) {
  const context = await browser.newContext(contextOptions)
  try {
    const page = await login(context)
    await run(page)
    const target = join(OUT, `${name}.png`)
    const buffer = await page.screenshot({ path: target })
    results.push({ name, bytes: buffer.length, path: target })
    log(`已生成 ${name}.png (${Math.round(buffer.length / 1024)}KB)`)
  } finally {
    await context.close()
  }
}

const launchOptions = CHANNEL ? { channel: CHANNEL } : {}
let browser

async function main() {
  mkdirSync(OUT, { recursive: true })
  const { api, headers } = await apiLogin()
  await dropDemoPublications({ api, headers })

  const demoId = await createPublication({ api, headers }, `${DEMO_PREFIX} · 敦本堂周氏`, '四世谱 · 示例数据', DEMO_PUBLICATION)
  log(`示例族谱 #${demoId}`)

  const scaleSample = JSON.parse(readFileSync(SAMPLE_SCALE.file, 'utf8'))
  const scaleId = await createPublication(
    { api, headers },
    SAMPLE_SCALE.title,
    '由仓库 samples/ 中的真实样例导入',
    scaleSample.publication && toImportable(scaleSample.publication),
    scaleSample.settings ?? SETTINGS,
  )
  log(`百人样例族谱 #${scaleId}`)

  browser = await chromium.launch(launchOptions)

  // A. 首屏原型一：1440×900@2x 明色，完整窗口
  await shoot(
    { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'light' },
    'hero-1440-light',
    async page => {
      await page.goto(`${BASE}/publication/${demoId}`)
      await page.locator('.person-card').first().waitFor({ timeout: 30_000 })
      await fitCanvas(page)
    },
  )

  // B. 首屏原型二：1440×900@2x 暗色
  await shoot(
    { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'dark' },
    'hero-1440-dark',
    async page => {
      await page.addInitScript(() => localStorage.setItem('guiyuan:theme', 'dark'))
      await page.goto(`${BASE}/publication/${demoId}`)
      await page.locator('.person-card').first().waitFor({ timeout: 30_000 })
      await fitCanvas(page)
    },
  )

  // C. 首屏原型三：1920×1080@2x 明色（宽屏）
  await shoot(
    { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2, colorScheme: 'light' },
    'hero-1920-light',
    async page => {
      await page.goto(`${BASE}/publication/${demoId}`)
      await page.locator('.person-card').first().waitFor({ timeout: 30_000 })
      await fitCanvas(page)
    },
  )

  // D. 规模：百人宗族
  await shoot(
    { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'light' },
    'scale-100',
    async page => {
      await page.goto(`${BASE}/publication/${scaleId}`)
      await page.locator('.person-card').first().waitFor({ timeout: 60_000 })
      await fitCanvas(page)
    },
  )

  // E. 出版：现代谱书（Typst）与古籍竖排
  await shoot(
    { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'light' },
    'publish-typst',
    async page => {
      await page.goto(`${BASE}/book-editor/publication/${demoId}`)
      await page.getByRole('tab', { name: /现代谱书/ }).click()
      await page.waitForTimeout(2500)
    },
  )

  await shoot(
    { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'light' },
    'publish-guji',
    async page => {
      await page.goto(`${BASE}/book-editor/publication/${demoId}`)
      await page.getByRole('tab', { name: /古籍竖排/ }).click()
      await page.waitForTimeout(2500)
    },
  )

  // F. 窄屏：390×844@2x
  await shoot(
    { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'light' },
    'mobile-390',
    async page => {
      await page.goto(`${BASE}/`)
      await page.waitForTimeout(2500)
    },
  )

  await api.dispose()
  writeFileSync(join(OUT, 'readme-capture.json'), `${JSON.stringify({ base: BASE, results, at: new Date().toISOString() }, null, 2)}\n`)
  await browser.close()
  console.log(`\n完成：${results.length} 张 → ${OUT}`)
}

main().catch(async error => {
  console.error(error)
  await browser?.close().catch(() => undefined)
  process.exit(1)
})
