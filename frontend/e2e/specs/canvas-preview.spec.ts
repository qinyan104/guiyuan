import { expect, test } from '@playwright/test'

async function mockApi(page: import('@playwright/test').Page) {
  await page.route(
    url => new URL(url).pathname.startsWith('/api/'),
    route => {
      const path = new URL(route.request().url()).pathname
      if (path.includes('/auth/refresh')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            code: 200,
            message: 'ok',
            data: { token: 'mock', username: 'visual', role: 'USER' },
          }),
        })
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ code: 200, message: 'ok', data: null }),
      })
    },
  )
}

test('renders the Tang sample on canvas and keeps wheel zoom interactions working', async ({ page }) => {
  await mockApi(page)
  await page.goto('/sample/tang', { waitUntil: 'domcontentloaded' })

  const canvas = page.locator('canvas.publication-canvas')
  await expect(canvas).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.publication-source-svg .person-card')).toHaveCount(66)
  await expect(page.locator('.publication-canvas-overlay-card')).toHaveCount(1)

  await expect
    .poll(async () =>
      page.evaluate(() => {
        const element = document.querySelector<HTMLCanvasElement>('canvas.publication-canvas')
        const ctx = element?.getContext('2d')
        if (!element || !ctx) return 0
        const data = ctx.getImageData(0, 0, element.width, element.height).data
        let painted = 0
        for (let index = 3; index < data.length; index += 4 * 97) {
          if (data[index] > 0) painted += 1
        }
        return painted
      }),
    )
    .toBeGreaterThan(0)

  const overlay = page.locator('.publication-canvas-overlay-card').first()
  const before = await overlay.evaluate(element => element.style.transform)
  await page.locator('.canvas-viewport').hover({ position: { x: 720, y: 450 } })
  await page.mouse.wheel(0, -120)

  await expect.poll(() => overlay.evaluate(element => element.style.transform)).not.toBe(before)

  await page.getByRole('button', { name: '切换界面主题' }).click()
  await page.getByRole('button', { name: '经典 · 宣纸' }).click()
  await expect(canvas).toBeVisible({ timeout: 15_000 })

  await page.locator('button[title="版式设置"]').click()
  await page.getByRole('button', { name: '打印素雅' }).click()
  await expect(canvas).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.publication-canvas-overlay-card')).toHaveCount(1)
})

test('exports SVG from the canvas path and restores the canvas afterwards', async ({ page }) => {
  await mockApi(page)
  await page.goto('/sample/tang', { waitUntil: 'domcontentloaded' })
  const canvas = page.locator('canvas.publication-canvas')
  await expect(canvas).toBeVisible({ timeout: 15_000 })

  await page.getByRole('button', { name: '导出', exact: true }).click()
  await page.getByRole('button', { name: '导出图片与 HTML' }).click()
  await page.getByRole('button', { name: '矢量 SVG' }).click()
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '立即下载矢量 SVG' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/\.svg$/i)

  await expect(canvas).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.publication-svg')).toHaveCount(0)
})

test('keeps lazy canvas stable for a 500-person tree through zoom and theme switch', async ({ page }) => {
  const personCount = 500
  const people: Record<string, { id: string; name: string; gender: string }> = {}
  const families: Record<string, { id: string; adults: string[]; children: string[] }> = {}
  for (let index = 0; index < personCount; index += 1) {
    people[`p${index}`] = { id: `p${index}`, name: `族人 ${index}`, gender: index % 2 === 0 ? 'male' : 'female' }
  }
  for (let index = 0; index * 2 + 1 < personCount; index += 1) {
    const children = [`p${index * 2 + 1}`]
    if (index * 2 + 2 < personCount) children.push(`p${index * 2 + 2}`)
    families[`f${index}`] = { id: `f${index}`, adults: [`p${index}`], children }
  }
  const publication = {
    id: 901,
    revision: 1,
    accessRole: 'OWNER',
    settings: {},
    publication: {
      title: '500 人压力测试',
      subtitle: '',
      focusFamilyId: 'f0',
      people,
      families,
    },
  }
  await page.route(
    url => new URL(url).pathname.startsWith('/api/'),
    route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/auth/refresh')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ code: 200, message: 'ok', data: { token: 'mock', username: 'visual', role: 'USER' } }),
      })
    }
    if (path === '/api/publications/901') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ code: 200, message: 'ok', data: publication }),
      })
    }
    if (path === '/api/publications/901/claims') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ code: 200, message: 'ok', data: [] }),
      })
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ code: 200, message: 'ok', data: null }),
    })
  },
  )
  const pageErrors: string[] = []
  page.on('pageerror', error => pageErrors.push(error.message))

  await page.goto('/publication/901', { waitUntil: 'domcontentloaded' })
  const canvas = page.locator('canvas.publication-canvas')
  await expect(canvas).toBeVisible({ timeout: 30_000 })
  await expect(page.locator('.publication-source-svg')).toHaveCount(1)

  await page.locator('.canvas-viewport').hover({ position: { x: 720, y: 450 } })
  for (let index = 0; index < 6; index += 1) {
    await page.mouse.wheel(0, index % 2 === 0 ? -80 : 80)
  }
  await page.getByRole('button', { name: '切换界面主题' }).click()
  await page.getByRole('button', { name: '经典 · 宣纸' }).click()
  await expect(canvas).toBeVisible({ timeout: 15_000 })
  await expect.poll(() => page.locator('.person-cards-source .person-card').count()).toBeLessThanOrEqual(32)
  expect(pageErrors).toEqual([])
})

test('falls back to the SVG renderer when canvas 2d is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (type === '2d') return null
      return original.apply(this, [type, ...args])
    }
  })
  await mockApi(page)
  await page.goto('/sample/tang', { waitUntil: 'domcontentloaded' })

  await expect(page.locator('.publication-svg')).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('canvas.publication-canvas')).toHaveCount(0)
  await expect.poll(() => page.locator('.publication-svg .person-card').count()).toBeGreaterThan(0)
})
