import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, reactive } from 'vue'
import ShareView from './ShareView.vue'

const routeParams = reactive({ token: 'token-a' })

const mocks = vi.hoisted(() => ({
  token: 'token-a',
  getPublication: vi.fn(),
  getMeta: vi.fn(),
  calculate: vi.fn(),
  cancel: vi.fn(),
  standalone: vi.fn(),
  serialize: vi.fn(),
  rasterize: vi.fn(),
  prepare: vi.fn(),
  getSvg: vi.fn(),
  release: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRoute: () => ({ params: routeParams }),
}))

vi.mock('../api/share', () => ({
  getSharePublication: mocks.getPublication,
  getShareMeta: mocks.getMeta,
  resolveSharePhotoUrl: (_token: string, url: string) => url,
}))

vi.mock('../lib/layoutWorkerClient', () => ({
  createLayoutWorkerClient: () => ({ calculate: mocks.calculate, cancel: mocks.cancel }),
}))

vi.mock('../features/export/publicationExport', () => ({
  createStandalonePublicationSvg: mocks.standalone,
  serializeSvg: mocks.serialize,
  rasterizeSvgToPngBlob: mocks.rasterize,
}))

vi.mock('../stores/ui', () => ({ useUiStore: () => ({ currentTheme: 'light' }) }))

const CanvasStub = defineComponent({
  name: 'PublicationCanvas',
  setup(_, { expose }) {
    expose({ prepareForExport: mocks.prepare, getSvgElement: mocks.getSvg, releaseExportLock: mocks.release })
    return () => h('div', { class: 'canvas-stub' })
  },
})

const emptyLayout = { cards: [], width: 0, height: 0 }
const publication = (title: string) => ({
  publication: { title, subtitle: '', focusFamilyId: '', people: {}, families: {} },
  settings: {},
})

const wrappers: ReturnType<typeof mount>[] = []

function mountView() {
  const wrapper = mount(ShareView, { global: { stubs: { PublicationCanvas: CanvasStub, DarkModeToggle: true } } })
  wrappers.push(wrapper)
  return wrapper
}

function rejection(status?: number, message = '请求失败') {
  return Object.assign(new Error(message), status ? { response: { status } } : {})
}

describe('ShareView', () => {
  afterEach(() => {
    wrappers.splice(0).forEach(wrapper => {
      wrapper.unmount()
    })
    vi.restoreAllMocks()
  })

  beforeEach(() => {
    routeParams.token = 'token-a'
    mocks.getPublication.mockReset()
    mocks.getMeta.mockReset()
    mocks.calculate.mockReset().mockResolvedValue(emptyLayout)
    mocks.cancel.mockReset()
    mocks.standalone.mockReset().mockResolvedValue(document.createElementNS('http://www.w3.org/2000/svg', 'svg'))
    mocks.serialize.mockReset().mockReturnValue('<svg/>')
    mocks.rasterize.mockReset().mockResolvedValue(new Blob(['png']))
    mocks.prepare.mockReset().mockResolvedValue(undefined)
    mocks.getSvg.mockReset().mockReturnValue(document.createElementNS('http://www.w3.org/2000/svg', 'svg'))
    mocks.release.mockReset()
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0)
      return 1
    })
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:test') })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() })
  })

  it.each([
    [404, '链接无效', '分享链接不存在或已失效。'],
    [410, '链接已失效', '分享链接已过期或已被撤销。'],
  ])('shows the specific visible error for status %s', async (status, heading, message) => {
    mocks.getPublication.mockRejectedValue(rejection(status))
    mocks.getMeta.mockResolvedValue({})
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.text()).toContain(heading)
    expect(wrapper.text()).toContain(message)
  })

  it('shows a generic load failure and hides previously loaded publication data on a new token failure', async () => {
    mocks.getPublication
      .mockResolvedValueOnce(publication('Private first title'))
      .mockRejectedValueOnce(rejection(undefined, 'network down'))
    mocks.getMeta.mockResolvedValue({ allowExport: true })
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.text()).toContain('Private first title')

    routeParams.token = 'token-b'
    await nextTick()
    await flushPromises()
    expect(wrapper.text()).toContain('加载失败')
    expect(wrapper.text()).toContain('network down')
    expect(wrapper.text()).not.toContain('Private first title')
  })

  it('hides export controls when permission is denied', async () => {
    mocks.getPublication.mockResolvedValue(publication('Family'))
    mocks.getMeta.mockResolvedValue({ allowExport: false })
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.find('[data-testid="share-export-png"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="share-export-svg"]').exists()).toBe(false)
  })

  it('attempts permitted SVG export and releases the export lock after a rendering failure', async () => {
    mocks.getPublication.mockResolvedValue(publication('Family'))
    mocks.getMeta.mockResolvedValue({ allowExport: true })
    mocks.calculate.mockResolvedValue({ cards: [{ id: 'p1' }], width: 100, height: 100 })
    mocks.standalone.mockRejectedValue(new Error('render broke'))
    const wrapper = mountView()
    await flushPromises()
    await wrapper.get('[data-testid="share-export-svg"]').trigger('click')
    await flushPromises()
    expect(mocks.prepare).toHaveBeenCalledOnce()
    expect(mocks.standalone).toHaveBeenCalledOnce()
    expect(mocks.release).toHaveBeenCalledOnce()
    expect(wrapper.text()).toContain('render broke')
    expect(wrapper.get('[data-testid="share-export-svg"]').attributes('disabled')).toBeUndefined()
  })

  it('discards an older publication result after the route token changes', async () => {
    let resolveOld!: (value: ReturnType<typeof publication>) => void
    mocks.getPublication
      .mockReturnValueOnce(
        new Promise(resolve => {
          resolveOld = resolve
        }),
      )
      .mockResolvedValueOnce(publication('Current token title'))
    mocks.getMeta.mockResolvedValue({ allowExport: false })
    const wrapper = mountView()
    await flushPromises()
    routeParams.token = 'token-b'
    await nextTick()
    await flushPromises()
    resolveOld(publication('Stale token title'))
    await flushPromises()
    expect(wrapper.text()).toContain('Current token title')
    expect(wrapper.text()).not.toContain('Stale token title')
  })
})
