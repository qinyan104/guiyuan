import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { PublicationData, PublicationSettings } from '../../types/family'
import { defaultSettings } from '../../data/sampleFamily'

vi.mock('../persistence/draftPersistence', () => ({
  createPortablePublication: vi.fn(async (publication: PublicationData) => publication),
}))

import { buildEmbeddedScript, buildHtmlTemplate, buildInfoHeader, generateShareHtml } from './shareHtmlExport'
import { sanitizeStandaloneSvg } from './publicationExport'

const samplePublication: PublicationData = {
  title: '\u674e\u6c0f\u5b97\u8c31',
  subtitle: '\u9647\u897f\u5802\u652f\u8c31',
  focusFamilyId: 'f1',
  people: {
    p1: {
      id: 'p1',
      name: '\u674e\u660e',
      gender: 'male',
      deceased: false,
      titleName: '\u65cf\u957f',
    },
    p2: {
      id: 'p2',
      name: '\u674e\u8fdc',
      gender: 'male',
      deceased: true,
    },
  },
  families: {
    f1: {
      id: 'f1',
      adults: ['p1'],
      children: ['p2'],
    },
  },
  info: {
    ancestralOrigin: '\u9647\u897f',
    hallName: '\u6566\u672c\u5802',
    familyMotto: '\u6566\u4eb2\u7766\u65cf',
  },
}

describe('sanitizeStandaloneSvg', () => {
  it('removes scripts, event handlers, and unsafe references while preserving image data', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.innerHTML =
      '<script>alert(1)</script><g onload="alert(2)" href="javascript:alert(3)"><image href="data:image/png;base64,abc" /></g>'

    const sanitized = sanitizeStandaloneSvg(svg)

    expect(sanitized.querySelector('script')).toBeNull()
    expect(sanitized.querySelector('[onload]')).toBeNull()
    expect(sanitized.querySelector('g')?.getAttribute('href')).toBeNull()
    expect(sanitized.querySelector('image')?.getAttribute('href')).toContain('data:image/')
  })
})

const sampleSettings: PublicationSettings = {
  ...defaultSettings,
  paper: 'A4',
  layoutMode: 'modern',
  cardWidth: 240,
  generationGap: 120,
  siblingGap: 48,
  partnerGap: 32,
  fontScale: 1,
  zoom: 1,
  paddingX: 40,
  paddingY: 40,
}

function createSvgFixture(): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 100 100')

  const card = document.createElementNS('http://www.w3.org/2000/svg', 'g')
  card.setAttribute('class', 'person-card')
  card.setAttribute('data-person-id', 'p1')
  svg.appendChild(card)

  return svg
}

function mountShareHtml(html: string, extraControls = ''): void {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  document.body.innerHTML = doc.body.innerHTML
  document.body.insertAdjacentHTML('beforeend', extraControls)
  const viewport = document.getElementById('tree-viewport')
  if (!viewport) throw new Error('Expected share viewport')
  Object.defineProperties(viewport, {
    clientWidth: { configurable: true, value: 400 },
    clientHeight: { configurable: true, value: 300 },
  })
  const script = doc.querySelector('script')?.textContent
  if (!script) throw new Error('Expected compiled share viewer runtime')
  new Function(script)()
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  document.body.innerHTML = ''
  document.documentElement.removeAttribute('data-theme')
  localStorage.clear()
  vi.unstubAllGlobals()
})

describe('shareHtmlExport helpers', () => {
  it('buildInfoHeader renders readable publication metadata', () => {
    const html = buildInfoHeader(samplePublication)

    expect(html).toContain('\u90e1\u671b/\u7956\u7c4d\uff1a\u9647\u897f')
    expect(html).toContain('\u5802\u53f7\uff1a\u6566\u672c\u5802')
    expect(html).toContain('\u65cf\u8bad\uff1a\u6566\u4eb2\u7766\u65cf')
  })

  it('escapes publication metadata and person data before embedding share HTML', async () => {
    const maliciousPublication: PublicationData = {
      ...samplePublication,
      title: '</title><img src=x onerror=alert(1)>',
      subtitle: '<svg onload=alert(1)>副标题</svg>',
      info: { description: '<img src=x onerror=alert(1)>' },
      people: {
        p1: {
          ...samplePublication.people.p1,
          name: '<img src=x onerror=alert(1)>',
          note: '</script><script>alert(1)</script>',
          avatarUrl: 'javascript:alert(1)',
        },
      },
    }

    const header = buildInfoHeader(maliciousPublication)
    expect(header).not.toContain('<img src=x onerror=alert(1)>')
    expect(header).toContain('&lt;img src=x onerror=alert(1)&gt;')

    const html = await generateShareHtml({
      publication: maliciousPublication,
      settings: sampleSettings,
      standaloneSvg: createSvgFixture(),
    })

    expect(html).not.toContain('</script><script>alert(1)</script>')
    expect(html).not.toContain('<img src=x onerror=alert(1)>')
    expect(html).toContain('onerror=alert(1)')
    expect(() => new DOMParser().parseFromString(html, 'text/html')).not.toThrow()
  })

  it('buildHtmlTemplate renders readable password gate copy', () => {
    const html = buildHtmlTemplate({
      title: '\u4e0d\u5e94\u6cc4\u9732\u7684\u6807\u9898',
      themeCss: ':root {}',
      infoHeader: '<h1>\u4e0d\u5e94\u6cc4\u9732\u7684\u7b80\u4ecb</h1>',
      statsHtml: '\u4e0d\u5e94\u6cc4\u9732\u7684\u7edf\u8ba1',
      script: 'console.log("ok")',
      isEncrypted: true,
      generatedAt: '2026/05/13 23:00:00',
    })

    expect(html).toContain('<h2>\u65cf\u8c31\u5df2\u52a0\u5bc6</h2>')
    expect(html).toContain('<p>\u8bf7\u8f93\u5165\u5bc6\u7801\u4ee5\u67e5\u770b\u5185\u5bb9</p>')
    expect(html).toContain('placeholder="\u8bf7\u8f93\u5165\u5bc6\u7801"')
    expect(html).toContain('autocomplete="off"')
    expect(html).not.toContain('id="pub-header"')
    expect(html).not.toContain('id="pub-footer"')
    expect(html).not.toContain('\u4e0d\u5e94\u6cc4\u9732\u7684\u6807\u9898')
    expect(html).not.toContain('\u4e0d\u5e94\u6cc4\u9732\u7684\u7b80\u4ecb')
    expect(html).not.toContain('\u4e0d\u5e94\u6cc4\u9732\u7684\u7edf\u8ba1')
  })

  it('buildEmbeddedScript emits valid unlock script text', () => {
    const script = buildEmbeddedScript('{"v":1}', true)

    expect(() => new Function(script)).not.toThrow()
    expect(script).toContain('split(/[\\s,]+/)')
    expect(script).toContain('\u8bf7\u8f93\u5165\u5bc6\u7801')
    expect(script).toContain('\u5bc6\u7801\u9519\u8bef\u6216\u6587\u4ef6\u5df2\u635f\u574f')
    expect(script).toContain('\u79f0\u53f7')
  })

  it('keeps plain share data inside the script boundary', () => {
    const script = buildEmbeddedScript('{"name":"</script><script>alert(1)</script>"}', false)

    expect(script).not.toContain('</script>')
    expect(() => new Function(script)).not.toThrow()
  })

  it('generateShareHtml builds a parseable standalone document shell', async () => {
    const html = await generateShareHtml({
      publication: samplePublication,
      settings: sampleSettings,
      standaloneSvg: createSvgFixture(),
    })

    const doc = new DOMParser().parseFromString(html, 'text/html')
    const dataJsonMatch = html.match(/var DATA_JSON = ("(?:[^"\\]|\\.)*");/)

    expect(dataJsonMatch).not.toBeNull()
    if (!dataJsonMatch) throw new Error('Expected embedded DATA_JSON payload')

    const payloadJson = JSON.parse(dataJsonMatch[1]) as string
    const payload = JSON.parse(payloadJson) as { svgMarkup: string }

    expect(doc.querySelector('#app')).not.toBeNull()
    expect(doc.querySelector('#tree-viewport')).not.toBeNull()
    expect(doc.querySelector('#detail-panel')).not.toBeNull()
    expect(doc.querySelector('#tree-camera')).not.toBeNull()
    expect(doc.querySelector('#detail-content')).not.toBeNull()
    expect(html).not.toContain('<svg')
    expect(payload.svgMarkup).toContain('<g class="person-card"')
    expect(payload.svgMarkup).toContain('data-person-id="p1"')
    expect(html).toContain('setupCardClick')
    expect(html).toContain('#tree-camera .person-card')
    expect(doc.querySelector('#pub-header')).toBeNull()
    expect(doc.querySelector('#pub-footer')).toBeNull()
    expect(doc.querySelector('#pub-stats')).toBeNull()
    expect(doc.body.textContent).toContain('\u65cf\u8c31\u5df2\u52a0\u5bc6')

    // Execute the embedded runtime script against the generated DOM to verify it mounts the SVG cleanly
    const scriptEl = doc.querySelector('script')
    expect(scriptEl?.textContent).toBeTruthy()
    document.body.innerHTML = doc.body.innerHTML
    const appEl = document.getElementById('app')
    const cameraEl = document.getElementById('tree-camera')
    expect(appEl).not.toBeNull()
    expect(cameraEl).not.toBeNull()
    expect(() => new Function(scriptEl?.textContent || '')()).not.toThrow()
    expect(cameraEl?.querySelector('svg')).not.toBeNull()
    expect(cameraEl?.querySelector('[data-person-id="p1"]')).not.toBeNull()
    document.body.innerHTML = ''
    expect(doc.body.textContent).toContain('\u8bf7\u8f93\u5165\u5bc6\u7801\u4ee5\u67e5\u770b\u5185\u5bb9')
    expect(doc.querySelector('#pwd-input')?.getAttribute('placeholder')).toBe('\u8bf7\u8f93\u5165\u5bc6\u7801')
    expect(doc.querySelector('#pwd-input')?.getAttribute('autocomplete')).toBe('off')
  })

  it('generateShareHtml supports explicit theme, embeds all themes css and switcher menu', async () => {
    const html = await generateShareHtml({
      publication: samplePublication,
      settings: sampleSettings,
      standaloneSvg: createSvgFixture(),
      theme: 'pine',
    })

    const doc = new DOMParser().parseFromString(html, 'text/html')
    expect(doc.documentElement.getAttribute('data-theme')).toBe('pine')
    expect(html).toContain('[data-theme="dark"]')
    expect(html).toContain('[data-theme="slate"]')
    expect(html).toContain('[data-theme="pine"]')
    expect(html).toContain('[data-theme="pure"]')
    expect(doc.querySelector('#theme-btn')).not.toBeNull()
    expect(doc.querySelector('#theme-menu')).not.toBeNull()
    expect(doc.querySelectorAll('.theme-option')).toHaveLength(5)
    expect(html).not.toContain('<svg')
  })

  it('keeps script separators and placeholder-like publication data intact without creating markup', async () => {
    const text = '__GUIYUAN_SCRIPT__ __GUIYUAN_TITLE__ </ScRiPt><script>alert(1)</script>\u2028\u2029'
    const publication: PublicationData = {
      ...samplePublication,
      title: text,
      subtitle: text,
      info: { description: text },
      people: { p1: { ...samplePublication.people.p1, name: text, note: text, avatarUrl: 'javascript:alert(1)' } },
    }
    const html = await generateShareHtml({ publication, settings: sampleSettings, standaloneSvg: createSvgFixture() })
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const script = doc.querySelector('script')?.textContent || ''
    expect(doc.title).toBe(`${text.trim()} - 族谱分享`)
    expect(doc.querySelectorAll('script')).toHaveLength(1)
    expect(script).not.toMatch(/<\/script/i)
    expect(script).not.toContain('\u2028')
    expect(script).not.toContain('\u2029')
    expect(script).toContain('\\u2028')
    expect(script).toContain('\\u2029')
    expect(doc.querySelector('script[src], link[href="./style.css"]')).toBeNull()
    mountShareHtml(html)
    document.querySelector('[data-person-id="p1"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(document.querySelector('.detail-name')?.textContent).toBe(text)
    expect(document.querySelector('.detail-value')?.textContent).toBe(samplePublication.people.p1.titleName)
    expect(document.querySelector('#detail-content script, #detail-content img, #detail-content [onerror]')).toBeNull()
    expect(document.querySelector('#directory-content')?.textContent).toContain(text)
  })

  it('keeps CSS and helper script replacements inside their HTML raw-text boundaries', () => {
    const html = buildHtmlTemplate({
      title: '</title><img src=x onerror=alert(1)>',
      themeCss: '/* </style><script>alert(1)</script> */',
      infoHeader: '',
      statsHtml: '',
      script: 'console.log("</ScRiPt><img src=x onerror=alert(1)>")',
      isEncrypted: false,
      generatedAt: '',
    })
    const doc = new DOMParser().parseFromString(html, 'text/html')
    expect(doc.querySelectorAll('script')).toHaveLength(1)
    expect(doc.querySelector('img')).toBeNull()
    expect(() => new Function(doc.querySelector('script')?.textContent || '')).not.toThrow()
  })

  it('preserves the encryption format and unlocks only with the correct password', async () => {
    vi.stubGlobal('crypto', webcrypto)
    const password = '离线分享密码🔐'
    const onProgress = vi.fn()
    const html = await generateShareHtml({
      publication: samplePublication,
      settings: sampleSettings,
      standaloneSvg: createSvgFixture(),
      password,
      theme: 'pine',
      onProgress,
    })
    expect(html).not.toContain(samplePublication.title)
    expect(html).not.toContain(samplePublication.people.p1.name)
    expect(html).not.toContain(password)
    const match = html.match(/var ENCRYPTED_BLOB = (.*);/)
    if (!match) throw new Error('Expected encrypted payload')
    const blob = JSON.parse(match[1]) as { v: number; salt: string; iv: string; data: string }
    expect(Object.keys(blob).sort()).toEqual(['data', 'iv', 'salt', 'v'])
    expect(blob.v).toBe(1)
    const bytes = (value: string) => new Uint8Array(Buffer.from(value, 'base64'))
    expect(bytes(blob.salt)).toHaveLength(16)
    expect(bytes(blob.iv)).toHaveLength(12)
    const material = await webcrypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
      'deriveKey',
    ])
    const key = await webcrypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: bytes(blob.salt), iterations: 100000, hash: 'SHA-256' },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt'],
    )
    const decrypted = await webcrypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(blob.iv) }, key, bytes(blob.data))
    const payload = JSON.parse(new TextDecoder().decode(decrypted)) as {
      publication: PublicationData
      settings: PublicationSettings
      defaultTheme: string
      svgMarkup: string
      themeVars: Record<string, string>
    }
    expect(payload.publication).toEqual(samplePublication)
    expect(payload.settings).toEqual(sampleSettings)
    expect(payload.defaultTheme).toBe('pine')
    expect(payload.svgMarkup).toContain('data-person-id="p1"')
    expect(payload.themeVars['--canvas-bg']).toBeTruthy()
    expect(onProgress.mock.calls).toEqual([
      ['capturing', 25],
      ['capturing', 30],
      ['building', 40],
      ['building', 60],
      ['building', 70],
      ['encrypting', 75],
      ['encrypting', 85],
      ['assembling', 90],
      ['done', 100],
    ])

    mountShareHtml(html)
    const input = document.querySelector<HTMLInputElement>('#pwd-input')
    const submit = document.querySelector<HTMLButtonElement>('#pwd-submit')
    if (!input || !submit) throw new Error('Expected password controls')
    expect(document.querySelector('#tree-camera svg')).toBeNull()
    expect(document.getElementById('password-gate')?.style.display).toBe('flex')
    submit.click()
    expect(document.getElementById('pwd-error')?.textContent).toBe('请输入密码')
    input.value = '错误密码'
    submit.click()
    await vi.waitFor(() => expect(document.getElementById('pwd-error')?.textContent).toBe('密码错误或文件已损坏'))
    expect(document.querySelector('#tree-camera svg')).toBeNull()
    input.value = password
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    await vi.waitFor(() => expect(document.querySelector('#tree-camera svg')).not.toBeNull())
    expect(document.getElementById('password-gate')?.style.display).toBe('none')
    expect(document.documentElement.getAttribute('data-theme')).toBe('pine')
  })

  it('runs theme, zoom, detail, relationship and layout controls from the compiled bundle', async () => {
    const svg = createSvgFixture()
    const card = svg.querySelector('g')
    if (!card) throw new Error('Expected person card')
    card.innerHTML = '<rect class="person-card__panel" rx="24"/><text class="person-card__note">注记</text>'
    const html = await generateShareHtml({
      publication: samplePublication,
      settings: sampleSettings,
      standaloneSvg: svg,
    })
    mountShareHtml(html)
    document.getElementById('theme-btn')?.click()
    expect(document.getElementById('theme-menu')?.classList.contains('show')).toBe(true)
    document.querySelector<HTMLButtonElement>('[data-theme-id="dark"]')?.click()
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(document.querySelector('#tree-camera svg')?.getAttribute('data-theme')).toBe('dark')
    expect(localStorage.getItem('guiyuan:share-theme')).toBe('dark')
    const mountedSvg = document.querySelector('#tree-camera svg')
    const initialWidth = Number(mountedSvg?.getAttribute('width'))
    document.getElementById('zoom-in-btn')?.click()
    expect(Number(mountedSvg?.getAttribute('width'))).toBeGreaterThan(initialWidth)
    document.getElementById('zoom-reset-btn')?.click()
    expect(Number(mountedSvg?.getAttribute('width'))).toBe(initialWidth)
    document.querySelector('[data-person-id="p1"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(document.getElementById('detail-panel')?.classList.contains('visible')).toBe(true)
    expect(document.querySelector('.detail-name')?.textContent).toBe(samplePublication.people.p1.name)
    document.querySelector<HTMLButtonElement>('.rel-item[data-pid="p2"]')?.click()
    expect(document.querySelector('.detail-name')?.textContent).toBe(samplePublication.people.p2.name)
    expect(document.querySelector('.detail-relations')?.textContent).toContain('父母')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(document.getElementById('detail-panel')?.classList.contains('visible')).toBe(false)
    document.getElementById('layout-btn')?.click()
    expect(document.getElementById('layout-panel')?.classList.contains('open')).toBe(true)
    const radius = document.querySelector<HTMLInputElement>('#lp-radius')
    if (!radius) throw new Error('Expected radius control')
    radius.value = '8'
    radius.dispatchEvent(new Event('input'))
    expect(document.querySelector('.person-card__panel')?.getAttribute('rx')).toBe('8')
    document.querySelector<HTMLInputElement>('[data-lp-toggle="showNote"]')?.click()
    expect(document.querySelector<SVGElement>('.person-card__note')?.style.display).toBe('none')
    document.getElementById('lp-reset-btn')?.click()
    expect(document.querySelector('.person-card__panel')?.getAttribute('rx')).toBe(String(sampleSettings.cardRadius))
    expect(document.querySelector<SVGElement>('.person-card__note')?.style.display).toBe('')
  })

  it('keeps wheel, pointer drag and two-finger zoom working in the compiled viewer', async () => {
    const html = await generateShareHtml({
      publication: samplePublication,
      settings: sampleSettings,
      standaloneSvg: createSvgFixture(),
    })
    mountShareHtml(html)
    const viewport = document.getElementById('tree-viewport')
    const camera = document.getElementById('tree-camera')
    const svg = camera?.querySelector('svg')
    if (!viewport || !camera || !svg) throw new Error('Expected mounted viewport')
    viewport.setPointerCapture = vi.fn()
    const initialWidth = Number(svg.getAttribute('width'))
    const wheel = new WheelEvent('wheel', { deltaY: -1, clientX: 100, clientY: 100, cancelable: true })
    viewport.dispatchEvent(wheel)
    expect(wheel.defaultPrevented).toBe(true)
    expect(Number(svg.getAttribute('width'))).toBeGreaterThan(initialWidth)
    const initialTransform = camera.style.transform
    viewport.dispatchEvent(new MouseEvent('pointerdown', { clientX: 10, clientY: 20 }))
    viewport.dispatchEvent(new MouseEvent('pointermove', { clientX: 50, clientY: 70 }))
    expect(viewport.setPointerCapture).toHaveBeenCalledOnce()
    expect(camera.style.transform).not.toBe(initialTransform)
    viewport.dispatchEvent(new Event('pointercancel'))
    const stoppedTransform = camera.style.transform
    viewport.dispatchEvent(new MouseEvent('pointermove', { clientX: 80, clientY: 90 }))
    expect(camera.style.transform).toBe(stoppedTransform)
    const dispatchTouch = (type: string, touches: { clientX: number; clientY: number }[]) => {
      const event = new Event(type, { cancelable: true })
      Object.defineProperty(event, 'touches', { value: touches })
      viewport.dispatchEvent(event)
      return event
    }
    const beforePinch = Number(svg.getAttribute('width'))
    dispatchTouch('touchstart', [
      { clientX: 0, clientY: 0 },
      { clientX: 100, clientY: 0 },
    ])
    const pinch = dispatchTouch('touchmove', [
      { clientX: 0, clientY: 0 },
      { clientX: 200, clientY: 0 },
    ])
    expect(pinch.defaultPrevented).toBe(true)
    expect(Number(svg.getAttribute('width'))).toBeGreaterThan(beforePinch)
    dispatchTouch('touchend', [])
  })

  it('retains directory grouping, view switching and search focus hooks', async () => {
    const html = await generateShareHtml({
      publication: samplePublication,
      settings: sampleSettings,
      standaloneSvg: createSvgFixture(),
    })
    mountShareHtml(
      html,
      '<button id="view-btn-tree"></button><button id="view-btn-dir"></button><div id="share-search-wrap"><input id="share-search-input"><div id="share-search-results"></div></div>',
    )
    const card = document.querySelector<SVGGraphicsElement>('[data-person-id="p1"]')
    if (!card) throw new Error('Expected mounted person card')
    Object.defineProperty(card, 'getBBox', { value: () => new DOMRect(10, 20, 40, 50) })
    expect(document.querySelectorAll('.dir-gen-group')).toHaveLength(2)
    expect(document.querySelector('.dir-gen-title')?.textContent).toContain('第 1 世')
    document.getElementById('view-btn-dir')?.click()
    expect(document.getElementById('tree-viewport')?.style.display).toBe('none')
    expect(document.getElementById('directory-view')?.style.display).toBe('block')
    const search = document.querySelector<HTMLInputElement>('#share-search-input')
    if (!search) throw new Error('Expected search input')
    search.value = samplePublication.people.p1.titleName || samplePublication.people.p1.name
    search.dispatchEvent(new Event('input'))
    expect(document.getElementById('share-search-results')?.classList.contains('open')).toBe(true)
    const beforeFocus = document.getElementById('tree-camera')?.style.transform
    document.querySelector<HTMLButtonElement>('.search-result-item[data-pid="p1"]')?.click()
    expect(document.getElementById('tree-viewport')?.style.display).toBe('block')
    expect(document.getElementById('tree-camera')?.style.transform).not.toBe(beforeFocus)
    expect(document.querySelector('.detail-name')?.textContent).toBe(samplePublication.people.p1.name)
    expect(document.getElementById('share-search-results')?.classList.contains('open')).toBe(false)
    search.value = 'no-such-person'
    search.dispatchEvent(new Event('input'))
    expect(document.getElementById('share-search-results')?.textContent).toContain('未找到匹配人物')
  })

  it('generateShareHtml handles missing title without throwing', async () => {
    const pubWithoutTitle = { ...samplePublication, title: undefined as unknown as string }
    const html = await generateShareHtml({
      publication: pubWithoutTitle,
      settings: sampleSettings,
      standaloneSvg: createSvgFixture(),
    })

    expect(html).toContain('未命名')
  })

  it('clears frozen inline background fill style so offline theme switching updates canvas color', async () => {
    const svg = createSvgFixture()
    const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
    bg.setAttribute('data-export-background', 'publication')
    bg.setAttribute('fill', '#FAFAFA')
    bg.setAttribute('style', 'fill: #FAFAFA;')
    svg.prepend(bg)

    const html = await generateShareHtml({
      publication: samplePublication,
      settings: sampleSettings,
      standaloneSvg: svg,
      theme: 'pure',
    })

    const dataJsonMatch = html.match(/var DATA_JSON = ("(?:[^"\\]|\\.)*");/)
    expect(dataJsonMatch).not.toBeNull()
    if (!dataJsonMatch) throw new Error('Expected embedded DATA_JSON payload')
    const payload = JSON.parse(JSON.parse(dataJsonMatch[1]) as string) as { svgMarkup: string }
    expect(payload.svgMarkup).toContain('fill="var(--canvas-bg, var(--bg-paper, #FAFAFA))"')
    expect(payload.svgMarkup).not.toContain('style="fill: #FAFAFA')
  })

  it('honors exported initial theme over stale localStorage and omits offline-blocking font links or broken showCard toggle', async () => {
    localStorage.setItem('guiyuan:share-theme', 'dark')
    const html = await generateShareHtml({
      publication: samplePublication,
      settings: sampleSettings,
      standaloneSvg: createSvgFixture(),
      theme: 'pine',
    })

    expect(html).not.toContain('fonts.googleapis.com')
    expect(html).not.toContain('data-lp-toggle="showCard"')

    mountShareHtml(html)
    expect(document.documentElement.getAttribute('data-theme')).toBe('pine')
    expect(document.querySelector('#tree-camera svg')?.getAttribute('data-theme')).toBe('pine')
  })

  it('overrides per-card custom background with curated swatches and exposes compact controls in vertical mode', async () => {
    const cardSvg = createSvgFixture()
    const card = cardSvg.querySelector('g')
    if (!card) throw new Error('Expected card')
    card.setAttribute('style', '--card-panel-fill: #FFFFFF; --card-hover-fill: #FFFFFF;')
    card.innerHTML = '<rect class="person-card__panel" rx="24"/>'

    const cardHtml = await generateShareHtml({
      publication: samplePublication,
      settings: { ...sampleSettings, showCard: true, cardBackgroundColor: '#FFFFFF' },
      standaloneSvg: cardSvg,
      theme: 'pure',
    })
    mountShareHtml(cardHtml)
    expect(document.querySelector<HTMLElement>('[data-lp-section="card-appearance"]')?.style.display).toBe('')
    expect(document.querySelector<HTMLElement>('[data-lp-section="compact-appearance"]')?.style.display).toBe('none')

    document.querySelector<HTMLButtonElement>('[data-lp-bg-swatch="#FAF7F0"]')?.click()
    expect(document.querySelector<SVGElement>('#tree-camera svg')?.style.getPropertyValue('--card-panel-fill')).toBe(
      '#FAF7F0',
    )
    expect(document.querySelector<SVGElement>('.person-card')?.style.getPropertyValue('--card-panel-fill')).toBe('')

    document.getElementById('lp-bg-clear')?.click()
    expect(document.querySelector<SVGElement>('#tree-camera svg')?.style.getPropertyValue('--card-panel-fill')).toBe('')

    const compactSvg = createSvgFixture()
    const compactCard = compactSvg.querySelector('g')
    if (!compactCard) throw new Error('Expected compact card')
    compactCard.innerHTML =
      '<g class="person-card--compact-mode"><line class="person-card__drop-line" stroke="#B5A99A"/><text class="person-card__name--compact" style="font-size:22px;"><tspan dy="0">李</tspan><tspan dy="41.8">明</tspan></text></g>'

    const compactHtml = await generateShareHtml({
      publication: samplePublication,
      settings: { ...sampleSettings, showCard: false },
      standaloneSvg: compactSvg,
      theme: 'pure',
    })
    mountShareHtml(compactHtml)
    expect(document.querySelector<HTMLElement>('[data-lp-section="card-appearance"]')?.style.display).toBe('none')
    expect(document.querySelector<HTMLElement>('[data-lp-section="compact-appearance"]')?.style.display).toBe('')

    const compactSizeInput = document.querySelector<HTMLInputElement>('#lp-compact-size')
    if (!compactSizeInput) throw new Error('Expected compact size input')
    compactSizeInput.value = '26'
    compactSizeInput.dispatchEvent(new Event('input'))
    expect(document.querySelector<SVGTextElement>('.person-card__name--compact')?.style.fontSize).toBe('26px')

    document.querySelector<HTMLButtonElement>('[data-lp-compact-name-swatch="#B83B2A"]')?.click()
    expect(document.querySelector<SVGTextElement>('.person-card__name--compact')?.style.fill).toMatch(
      /rgb\(184,\s*59,\s*42\)|#b83b2a/i,
    )

    document.querySelector<HTMLButtonElement>('[data-lp-compact-line-swatch="#405E85"]')?.click()
    expect(document.querySelector('.person-card__drop-line')?.getAttribute('stroke')).toBe('#405E85')
  })
})
