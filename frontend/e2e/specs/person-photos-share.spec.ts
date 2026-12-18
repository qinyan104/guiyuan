import { expect, test } from '@playwright/test'

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
  'base64',
)

test('分享页将私有照片改写为分享代理地址，且匿名访问不请求私有接口、不携带凭证', async ({ page }) => {
  const requests: { url: string; authorization?: string; cookie?: string }[] = []
  await page.route('**/api/**', async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (!url.pathname.startsWith('/api/')) {
      await route.continue()
      return
    }
    requests.push({
      url: url.pathname + url.search,
      authorization: request.headers()['authorization'],
      cookie: request.headers()['cookie'],
    })
    if (url.pathname === '/api/shares/demo-token') {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          code: 200,
          data: {
            publication: {
              title: 'E2E 分享族谱',
              subtitle: '',
              focusFamilyId: 'f1',
              people: {
                p1: { id: 'p1', name: '分享人物', gender: 'male', avatarUrl: '/api/photos/42?v=2' },
              },
              families: {
                f1: { id: 'f1', adults: ['p1'], children: [] },
              },
            },
            settings: {},
          },
        }),
      })
      return
    }
    if (url.pathname === '/api/shares/demo-token/meta') {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ code: 200, data: { title: 'E2E 分享族谱', allowExport: false } }),
      })
      return
    }
    if (url.pathname === '/api/shares/demo-token/photos/42') {
      await route.fulfill({ status: 200, contentType: 'image/png', body: png })
      return
    }
    await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 404, message: 'not found' }) })
  })

  await page.goto('/share/demo-token')
  await expect(page.getByText('E2E 分享族谱')).toBeVisible({ timeout: 15000 })
  await expect.poll(() => requests.some(entry => entry.url === '/api/shares/demo-token/photos/42')).toBe(true)

  const apiRequests = requests.filter(entry => entry.url.startsWith('/api/'))
  expect(apiRequests.some(entry => entry.url.startsWith('/api/photos/'))).toBe(false)
  for (const entry of apiRequests) {
    expect(entry.authorization).toBeUndefined()
  }
  for (const entry of requests) {
    if (entry.url === '/api/shares/demo-token' || entry.url === '/api/shares/demo-token/meta') {
      expect(entry.authorization).toBeUndefined()
      expect(entry.cookie).toBeUndefined()
    }
  }
})
