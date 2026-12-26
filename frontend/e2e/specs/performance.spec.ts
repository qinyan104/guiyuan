import { test, expect, type APIRequestContext, type Page, type Response } from '@playwright/test'
import { defaultSettings } from '../../src/data/sampleFamily'
import { authenticatedRequest, loginPage, loginViaApi, TEST_PASSWORD, TEST_USERNAME } from '../helpers/auth'
import { canvasSelectors } from '../pages/canvas.page'
import { clickVisiblePersonCard, workbenchSelectors } from '../pages/workbench.page'
const PEOPLE_COUNT = Number(process.env.PERF_PEOPLE ?? 2000)
// 排版设置必须通过前端 validateSettings：直接复用应用默认值，避免 e2e 里再抄一份会漂移的常量。
const SETTINGS = {
  ...defaultSettings,
  showPhoto: false,
}

// 耗时门禁（宽松上限，只拦明显退化）：2000 人、headless chromium 本地实测
// navigationToResponseMs≈1.7s、firstCardMs≈2.3s、dragMs≈0.7s、sampledFps≈60。
// 阈值留了近一个数量级的余量，覆盖 CI runner 与冷启动抖动，不做精细基线比对。
const PERF_BUDGET = {
  navigationToResponseMs: 15_000,
  firstCardMs: 20_000,
  dragMs: 10_000,
  minSampledFps: 15,
}

type PerfMetrics = {
  serverTiming: string | null
  people: number
  families: number
  payloadBytes: number
  apiMs: number
  navigationToResponseMs: number
  firstCardMs: number
  dragMs: number
  zoomMs: number
  editorOpenMs: number
  editInputMs: number
  layoutPanelMs: number
  cardNodes: number
  lineNodes: number
  heapUsedMb: number | null
  longTasks: Array<{ startTime: number; duration: number; attribution: string[] }>
  marks: Array<{ name: string; startTime: number }>
  audit: Array<{ source: string; action: string; durationMs: number; detail?: Record<string, unknown> }>
  frameCount: number
  sampledFps: number
}

declare global {
  interface Window {
    __publicationPerf?: {
      longTasks: Array<{ startTime: number; duration: number; attribution: string[] }>
    }
  }
}

test.skip(!process.env.E2E_PERF, 'Performance probe is opt-in: set E2E_PERF=1')

function makePublication(peopleCount: number) {
  const people: Record<string, { id: string; name: string; gender: 'male' | 'female' }> = {}
  const families: Record<string, { id: string; adults: string[]; children: string[] }> = {}

  for (let index = 0; index < peopleCount; index += 1) {
    people[`p${index}`] = {
      id: `p${index}`,
      name: `性能测试人物 ${index}`,
      gender: index % 2 === 0 ? 'male' : 'female',
    }
  }

  for (let index = 0; index * 2 + 1 < peopleCount; index += 1) {
    const children = [`p${index * 2 + 1}`]
    if (index * 2 + 2 < peopleCount) children.push(`p${index * 2 + 2}`)
    families[`f${index}`] = {
      id: `f${index}`,
      adults: [`p${index}`],
      children,
    }
  }

  return {
    title: `E2E 性能测试 ${peopleCount} 人`,
    subtitle: 'browser performance probe',
    focusFamilyId: 'f0',
    people,
    families,
  }
}

type PublicationPayload = {
  data?: { publication?: { people?: Record<string, unknown>; families?: Record<string, unknown> } }
}

/**
 * 读取族谱响应体。大 payload 时 Chromium 会在首卡渲染期间回收响应体，
 * 直接读浏览器响应会报 "No resource with given identifier found"，
 * 这时退回到用同一凭证重新请求同一接口，拿到内容一致的 payload。
 */
async function readPublicationPayload(
  response: Response,
  request: APIRequestContext,
  token: string,
  id: number,
): Promise<PublicationPayload> {
  try {
    return await response.json() as PublicationPayload
  } catch {
    const fallback = await authenticatedRequest(request, token, `/api/publications/${id}`)
    expect(fallback.ok()).toBeTruthy()
    return await fallback.json() as PublicationPayload
  }
}

async function sampleFrames(page: Page, durationMs: number) {
  return page.evaluate(async (duration) => {
    return await new Promise<{ frameCount: number; sampledFps: number }>((resolve) => {
      const startedAt = performance.now()
      let frameCount = 0
      const tick = (now: number) => {
        frameCount += 1
        const elapsed = now - startedAt
        if (elapsed >= duration) {
          resolve({ frameCount, sampledFps: Math.round((frameCount * 1000 / elapsed) * 10) / 10 })
          return
        }
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
  }, durationMs)
}

test.describe('Publication browser performance', () => {
  test.describe.configure({ timeout: 120_000 })

  let publicationId = 0
  let authToken = ''

  test.beforeAll(async ({ request }) => {
    test.setTimeout(120_000)
    expect(PEOPLE_COUNT).toBeGreaterThanOrEqual(2)
    expect(PEOPLE_COUNT).toBeLessThanOrEqual(10000)

    authToken = await loginViaApi(request, TEST_USERNAME, TEST_PASSWORD)
    const response = await authenticatedRequest(request, authToken, '/api/publications', {
      method: 'POST',
      data: {
        title: `E2E 性能测试 ${PEOPLE_COUNT} 人`,
        subtitle: 'browser performance probe',
        publication: makePublication(PEOPLE_COUNT),
        settings: SETTINGS,
      },
    })
    expect(response.ok()).toBeTruthy()
    const body = await response.json() as { data?: { id?: number } }
    publicationId = body.data?.id ?? 0
    expect(publicationId).toBeGreaterThan(0)
  })

  test.afterAll(async ({ request }) => {
    test.setTimeout(120_000)
    if (publicationId && authToken) {
      await authenticatedRequest(request, authToken, `/api/publications/${publicationId}`, { method: 'DELETE' }).catch(() => {})
    }
  })

  test('reports open, render, and interaction metrics without reducing content', async ({ page, context, request }, testInfo) => {
    await page.addInitScript(() => {
      window.__publicationPerf = { longTasks: [] }
      if (typeof PerformanceObserver === 'undefined') return
      try {
        const observer = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            const attribution = 'attribution' in entry
              ? Array.from((entry as PerformanceLongTaskTiming).attribution ?? [])
                .map((item) => item.containerSrc || item.containerName || item.containerType)
              : []
            window.__publicationPerf?.longTasks.push({
              startTime: Math.round(entry.startTime * 10) / 10,
              duration: Math.round(entry.duration * 10) / 10,
              attribution,
            })
          }
        })
        observer.observe({ type: 'longtask', buffered: true })
      } catch {
        // Long Task API is optional in some browsers.
      }
    })

    await loginPage(page, TEST_USERNAME, TEST_PASSWORD)
    const canvasUi = canvasSelectors(page)
    const workbenchUi = workbenchSelectors(page)
    const profiler = process.env.E2E_CPU_PROFILE ? await context.newCDPSession(page) : null
    if (profiler) {
      await profiler.send('Profiler.enable')
      await profiler.send('Profiler.start', { callCount: true, detailed: true })
    }
    const tracePath = testInfo.outputPath('publication-open-trace.zip')
    if (process.env.E2E_TRACE) {
      await context.tracing.start({ screenshots: true, snapshots: true, sources: true })
    }
    const navigationStartedAt = Date.now()
    const apiStartedAt = Date.now()
    const publicationResponsePromise = page.waitForResponse((response) =>
      response.url().includes(`/api/publications/${publicationId}`) && response.request().method() === 'GET',
    )
    await page.goto(`/publication/${publicationId}`)
    const publicationResponse = await publicationResponsePromise
    const navigationToResponseMs = Date.now() - apiStartedAt
    expect(publicationResponse.ok()).toBeTruthy()
    // 立即读取响应体：等到首卡渲染完再读，Chromium 可能已经回收了这份大响应体。
    const responseBody = await readPublicationPayload(publicationResponse, request, authToken, publicationId)

    const firstCard = canvasUi.visiblePersonCards.first()
    await expect(firstCard).toBeVisible({ timeout: 30_000 })
    const firstCardMs = Date.now() - navigationStartedAt

    const publication = responseBody.data?.publication
    const people = Object.keys(publication?.people ?? {}).length
    const families = Object.keys(publication?.families ?? {}).length
    const payloadBytes = new TextEncoder().encode(JSON.stringify(responseBody)).byteLength
    const browserTimings = await page.evaluate(() => ({
      marks: performance.getEntriesByType('mark')
        .filter((entry) => entry.name.startsWith('publication-open:'))
        .map((entry) => ({ name: entry.name, startTime: Math.round(entry.startTime * 10) / 10 })),
      resources: performance.getEntriesByType('resource')
        .filter((entry) => entry.name.includes('/api/publications/'))
        .map((entry) => ({ name: entry.name, duration: Math.round(entry.duration * 10) / 10 })),
      audit: ((window as Window & {
        __auditLog?: { value?: Array<{ source: string; action: string; durationMs: number; detail?: Record<string, unknown> }> }
      }).__auditLog?.value ?? [])
        .filter((entry) => entry.action === 'replaceReactiveObject'),
    }))
    const apiMs = browserTimings.resources.find((resource) => resource.name.endsWith(`/api/publications/${publicationId}`))?.duration ?? navigationToResponseMs

    const viewport = canvasUi.viewport
    const box = await viewport.boundingBox()
    const framePromise = sampleFrames(page, 1000)
    const dragStartedAt = Date.now()
    if (box) {
      await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.5)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width * 0.65, box.y + box.height * 0.5, { steps: 30 })
      await page.mouse.up()
    }
    const dragMs = Date.now() - dragStartedAt
    const frames = await framePromise

    const zoomStartedAt = Date.now()
    if (box) {
      await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5)
      for (let index = 0; index < 8; index += 1) {
        await page.mouse.wheel(0, index % 2 === 0 ? -80 : 80)
      }
      await page.waitForTimeout(180)
    }
    const zoomMs = Date.now() - zoomStartedAt

    const editorStartedAt = Date.now()
    await clickVisiblePersonCard(page)
    await expect(workbenchUi.editor).toBeVisible()
    const editorOpenMs = Date.now() - editorStartedAt

    const editorNameInput = workbenchUi.editorNameInput
    const originalName = await editorNameInput.inputValue()
    const editStartedAt = Date.now()
    await editorNameInput.fill(`${originalName}x`)
    await editorNameInput.fill(originalName)
    const editInputMs = Date.now() - editStartedAt
    await workbenchUi.editor.getByRole('button', { name: '关闭', exact: true }).click()
    await expect(workbenchUi.editor).not.toBeVisible()

    const panelStartedAt = Date.now()
    await canvasUi.toolPanelButton.click()
    await expect(canvasUi.layoutPanel).toBeVisible()
    await canvasUi.layoutPanelClose.click()
    await expect(canvasUi.layoutPanel).toBeHidden()
    const layoutPanelMs = Date.now() - panelStartedAt

    const metrics: PerfMetrics = {
      serverTiming: publicationResponse.headers()['server-timing'] ?? null,
      people,
      families,
      payloadBytes,
      apiMs,
      navigationToResponseMs,
      firstCardMs,
      dragMs,
      zoomMs,
      editorOpenMs,
      editInputMs,
      layoutPanelMs,
      cardNodes: await canvasUi.visiblePersonCards.count(),
      lineNodes: await canvasUi.treeLines.count(),
      heapUsedMb: await page.evaluate(() => {
        const memory = (performance as Performance & { memory?: { usedJSHeapSize?: number } }).memory
        return memory?.usedJSHeapSize
          ? Math.round((memory.usedJSHeapSize / (1024 * 1024)) * 10) / 10
          : null
      }),
      longTasks: await page.evaluate(() => window.__publicationPerf?.longTasks ?? []),
      marks: browserTimings.marks,
      audit: browserTimings.audit,
      ...frames,
    }

    console.table(metrics)
    console.table(browserTimings.resources)
    console.table(browserTimings.audit)
    if (profiler) {
      const profile = await profiler.send('Profiler.stop') as {
        profile?: {
          nodes?: Array<{ id: number; callFrame: { functionName?: string; url?: string } }>
          samples?: number[]
        }
      }
      const nodes = new Map((profile.profile?.nodes ?? []).map((node) => [node.id, node]))
      const sampleCounts = new Map<number, number>()
      for (const sample of profile.profile?.samples ?? []) {
        sampleCounts.set(sample, (sampleCounts.get(sample) ?? 0) + 1)
      }
      const hotFunctions = [...sampleCounts.entries()]
        .sort((left, right) => right[1] - left[1])
        .slice(0, 20)
        .map(([nodeId, samples]) => ({
          samples,
          function: nodes.get(nodeId)?.callFrame.functionName || '(anonymous)',
          url: nodes.get(nodeId)?.callFrame.url || '',
        }))
      console.table(hotFunctions)
      await testInfo.attach('publication-open-cpu-profile.json', {
        body: JSON.stringify(profile, null, 2),
        contentType: 'application/json',
      })
    }
    if (process.env.E2E_TRACE) {
      await context.tracing.stop({ path: tracePath })
      await testInfo.attach('publication-open-trace.zip', {
        path: tracePath,
        contentType: 'application/zip',
      })
    }
    await testInfo.attach('publication-open-performance.json', {
      body: JSON.stringify(metrics, null, 2),
      contentType: 'application/json',
    })

    expect(people).toBe(PEOPLE_COUNT)
    expect(await firstCard.count()).toBe(1)
    expect(metrics.frameCount).toBeGreaterThan(0)

    // 内容量不变的前提下，耗时不得超过宽松上限，否则视为明显性能退化。
    expect(metrics.navigationToResponseMs, `打开族谱接口耗时 ${metrics.navigationToResponseMs}ms 超过上限`)
      .toBeLessThan(PERF_BUDGET.navigationToResponseMs)
    expect(metrics.firstCardMs, `首卡渲染耗时 ${metrics.firstCardMs}ms 超过上限`)
      .toBeLessThan(PERF_BUDGET.firstCardMs)
    expect(metrics.dragMs, `画布拖拽耗时 ${metrics.dragMs}ms 超过上限`)
      .toBeLessThan(PERF_BUDGET.dragMs)
    expect(metrics.sampledFps, `拖拽期间采样帧率 ${metrics.sampledFps}fps 低于下限`)
      .toBeGreaterThanOrEqual(PERF_BUDGET.minSampledFps)
  })
})
