/* eslint-disable vue/one-component-per-file */
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, ref } from 'vue'
import { usePublicationState } from '../composables/usePublicationState'
import { getBuiltinSampleById } from '../data/builtinDynastySamples'
import { defaultSettings } from '../data/sampleFamily'
import type { EditorHistory } from '../features/history/useEditorHistory'
import { PUBLICATION_CONTEXT_KEY, type PublicationContext } from '../types/family'
import SamplePreviewView from './SamplePreviewView.vue'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  createPublication: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { sampleId: 'tang' }, query: {} }),
  useRouter: () => ({ push: mocks.push }),
}))

vi.mock('../api/auth', () => ({
  getUsername: () => 'alice',
}))

vi.mock('../api/publication', () => ({
  createPublication: mocks.createPublication,
}))

vi.mock('../composables/useFileOperations', () => ({
  useFileOperations: () => ({
    draftFileName: ref(''),
    hasUnsavedFileChanges: ref(false),
    isExporting: ref(false),
    nativeFileAccessSupported: false,
    downloadPng: vi.fn(),
    downloadSvg: vi.fn(),
    exportJson: vi.fn(),
    exportShareHtml: vi.fn(),
    exportPdf: vi.fn(),
  }),
}))

const PanelsStub = defineComponent({
  name: 'WorkbenchPanels',
  props: {
    readOnly: Boolean,
    pubId: { type: Number, default: null },
    zoom: { type: Number, default: 0 },
  },
  template: '<div class="panels-stub" />',
})

const CanvasStub = defineComponent({
  name: 'PublicationCanvas',
  template: '<div class="canvas-stub" />',
})

function createContext(): PublicationContext {
  const sample = getBuiltinSampleById('tang')
  if (!sample) throw new Error('缺少唐朝范本')
  const pub = usePublicationState(sample.publication, defaultSettings)

  return {
    pub,
    history: {
      historyPast: ref([]),
      historyFuture: ref([]),
      canUndo: computed(() => false),
      canRedo: computed(() => false),
      visibleHistoryEntries: computed(() => []),
      initializeHistoryBaseline: vi.fn(),
      scheduleHistoryCommit: vi.fn(),
      markHistory: vi.fn(),
      undoChange: vi.fn(),
      redoChange: vi.fn(),
      disposeHistory: vi.fn(),
    } as unknown as EditorHistory,
    currentAccessRole: ref('VIEWER'),
    isReadOnly: ref(true),
    syncStatus: ref('saved'),
    saveToServer: vi.fn(() => Promise.resolve()),
    serverPublicationId: ref(null),
    sampleId: ref('tang'),
    viewportPan: ref({ x: 0, y: 0 }),
  }
}

function mountView(context: PublicationContext = createContext()) {
  return mount(SamplePreviewView, {
    global: {
      provide: {
        [PUBLICATION_CONTEXT_KEY as symbol]: context,
      },
      stubs: {
        PublicationCanvas: CanvasStub,
        WorkbenchPanels: PanelsStub,
        KinshipCalculatorDialog: true,
        ExportDialog: true,
        DarkModeToggle: true,
        CollaboratorManager: true,
        AccountSettingsDialog: true,
        GedcomImportDialog: true,
        Teleport: { template: '<div><slot /></div>' },
      },
    },
  })
}

describe('SamplePreviewView', () => {
  beforeEach(() => {
    mocks.push.mockReset()
    mocks.createPublication.mockReset()
    mocks.createPublication.mockResolvedValue(88)
  })

  it('uses the workbench chrome for the builtin sample canvas', () => {
    const wrapper = mountView()

    expect(wrapper.find('.app-shell').exists()).toBe(true)
    expect(wrapper.text()).toContain('唐朝帝王世系图')
    expect(wrapper.get('.topbar__status-text').text()).toBe('内置范本')
    expect(wrapper.get('.topbar__status-text').element.parentElement?.getAttribute('title')).toContain('范本预览')
    expect(wrapper.text()).toContain('视图')
    expect(wrapper.text()).toContain('导出')
    expect(wrapper.text()).toContain('以此建谱')

    const panels = wrapper.findComponent({ name: 'WorkbenchPanels' })
    expect(panels.props('readOnly')).toBe(false)
    expect(panels.props('pubId')).toBeNull()
  })

  it('routes the views menu to the sample stats and timeline pages', async () => {
    const wrapper = mountView()

    await wrapper.findAll('.dropdown-trigger')[0].trigger('click')
    await wrapper
      .findAll('.dropdown-menu button')
      .find(button => button.text().includes('族谱统计'))
      ?.trigger('click')
    expect(mocks.push).toHaveBeenCalledWith({ name: 'sample-stats', params: { sampleId: 'tang' } })

    mocks.push.mockReset()

    await wrapper.findAll('.dropdown-trigger')[0].trigger('click')
    await wrapper
      .findAll('.dropdown-menu button')
      .find(button => button.text().includes('大事年表'))
      ?.trigger('click')
    expect(mocks.push).toHaveBeenCalledWith({ name: 'sample-timeline', params: { sampleId: 'tang' } })
  })

  it('routes 出版数据 from the export menu to the sample book editor', async () => {
    const wrapper = mountView()

    await wrapper.findAll('.dropdown-trigger')[1].trigger('click')
    await wrapper
      .findAll('.dropdown-menu button')
      .find(button => button.text().includes('出版数据'))
      ?.trigger('click')

    expect(mocks.push).toHaveBeenCalledWith({ name: 'sample-book-editor', params: { sampleId: 'tang' } })
  })

  it('keeps GEDCOM export honest for a sample that is not persisted yet', async () => {
    const wrapper = mountView()

    await wrapper.findAll('.dropdown-trigger')[1].trigger('click')
    await wrapper
      .findAll('.dropdown-menu button')
      .find(button => button.text().includes('导出 GEDCOM'))
      ?.trigger('click')

    expect(wrapper.text()).toContain('范本尚未入库')
  })

  it('clones the sample into a real publication through 以此建谱', async () => {
    const wrapper = mountView()

    await wrapper
      .findAll('button')
      .find(button => button.text().includes('以此建谱'))
      ?.trigger('click')
    await flushPromises()

    const sample = getBuiltinSampleById('tang')
    expect(mocks.createPublication).toHaveBeenCalledWith(
      sample?.publication,
      expect.objectContaining({ zoom: expect.any(Number) }),
      '唐朝帝王世系图 (副本)',
    )
    expect(wrapper.text()).toContain('已创建副本')

    wrapper.unmount()
  })
})
