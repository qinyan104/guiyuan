import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, inject } from 'vue'
import type { PublicationLoadResult } from '../api/publication'
import PersonBasicInfoSection from '../components/PersonBasicInfoSection.vue'
import PersonConflictDialog from '../components/PersonConflictDialog.vue'
import { usePersonEditor } from '../composables/usePersonEditor'
import type { PublicationState } from '../composables/usePublicationState'
import { defaultSettings } from '../data/sampleFamily'
import type { EditorHistory } from '../features/history/useEditorHistory'
import { type Person, PUBLICATION_CONTEXT_KEY } from '../types/family'

// Mock vue-router
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { id: '7' } }),
  useRouter: () => ({ push: vi.fn() }),
  onBeforeRouteLeave: vi.fn(),
  onBeforeRouteUpdate: vi.fn(),
}))

// Mock the API
vi.mock('../api/publication', () => ({
  getPublication: vi.fn(),
  updatePublication: vi.fn(),
  patchPublication: vi.fn(),
  updatePublicationPerson: vi.fn(),
  createPublication: vi.fn(),
}))

import { getPublication, patchPublication, updatePublication, updatePublicationPerson } from '../api/publication'
import { getConflictDraft, saveConflictDraft } from '../features/conflict/conflictDraft'
import PublicationLayout from './PublicationLayout.vue'

type PublicationLayoutVm = {
  pub: PublicationState
  history: EditorHistory
  saveToServer: () => Promise<void>
}

function getLayoutVm(wrapper: { vm: unknown }): PublicationLayoutVm {
  return wrapper.vm as PublicationLayoutVm
}

const mockPublicationData: PublicationLoadResult = {
  id: 7,
  revision: 5,
  accessRole: 'OWNER',
  publication: {
    title: 'Test',
    subtitle: '',
    focusFamilyId: '',
    people: {},
    families: {},
    info: {},
    revision: 5,
  },
  settings: {
    ...defaultSettings,
    paper: 'A4',
    cardWidth: 142,
    generationGap: 20,
    siblingGap: 10,
    partnerGap: 10,
    zoom: 1,
    showAge: false,
    showNote: false,
    paddingX: 10,
    paddingY: 10,
  },
}

describe('PublicationLayout conflict handling', () => {
  beforeEach(() => {
    vi.useRealTimers()
    vi.resetAllMocks()
    localStorage.clear()
    vi.mocked(getPublication).mockImplementation(async () => structuredClone(mockPublicationData))
    // 载入完成后会建立增量同步基线，默认保存走增量接口
    vi.mocked(patchPublication).mockImplementation(async () => ({ newRevision: 6 }))
  })

  async function waitForLoadBaseline() {
    await flushPromises()
    await vi.advanceTimersByTimeAsync(1600)
    await flushPromises()
  }

  const BasicInfoEditor = defineComponent({
    setup() {
      const context = inject(PUBLICATION_CONTEXT_KEY)
      if (!context) throw new Error('Publication context is required')
      const editor = usePersonEditor(context.pub, () => context.markDirty?.())
      return () =>
        context.pub.selectedPerson.value
          ? h(PersonBasicInfoSection, {
              person: context.pub.selectedPerson.value,
              onUpdatePersonField: editor.updateSelectedPersonField,
            })
          : null
    },
  })

  async function openPersonConflict(
    serverPerson: Person = { id: 'p1', name: '服务端姓名', gender: 'male' },
    withEditor = false,
  ) {
    vi.useFakeTimers()
    vi.mocked(getPublication).mockResolvedValueOnce({
      ...structuredClone(mockPublicationData),
      publication: {
        ...structuredClone(mockPublicationData.publication),
        people: { p1: { id: 'p1', name: '原姓名', gender: 'male', rowVersion: 0 } },
      },
    })
    vi.mocked(updatePublicationPerson).mockRejectedValueOnce({
      response: {
        status: 409,
        data: {
          message: '该人物已被他人修改',
          data: { personId: 'p1', personVersion: 4, person: serverPerson },
        },
      },
      config: { url: '/publications/7/people/p1' },
    })
    const wrapper = mount(PublicationLayout, {
      global: { stubs: { RouterView: withEditor ? BasicInfoEditor : true, Teleport: true } },
    })
    await waitForLoadBaseline()
    const publication = getLayoutVm(wrapper).pub.publication
    publication.people.p1 = { ...publication.people.p1, name: '本地姓名' }
    await wrapper.vm.$nextTick()
    await expect(getLayoutVm(wrapper).saveToServer()).rejects.toThrow()
    await wrapper.vm.$nextTick()
    return wrapper
  }

  it('undoes a title edit without clearing settings when snapshots are transient live views', async () => {
    vi.useFakeTimers()
    const wrapper = mount(PublicationLayout, {
      global: { stubs: { RouterView: true } },
    })
    await waitForLoadBaseline()
    const { pub, history } = getLayoutVm(wrapper)
    pub.publication.title = '新标题'
    await wrapper.vm.$nextTick()
    await vi.advanceTimersByTimeAsync(420)
    expect(history.canUndo.value).toBe(true)

    history.undoChange()
    await wrapper.vm.$nextTick()
    expect(pub.publication.title).toBe('Test')
    expect(pub.settings.cardWidth).toBe(142)
    expect(pub.settings.paper).toBe('A4')
    await vi.advanceTimersByTimeAsync(0)
    history.redoChange()
    await wrapper.vm.$nextTick()
    expect(pub.publication.title).toBe('新标题')
    expect(pub.settings.cardWidth).toBe(142)
    wrapper.unmount()
    vi.useRealTimers()
  })

  it('opens the person comparison and accepts the latest profile without a publication reload or autosave', async () => {
    const wrapper = await openPersonConflict()
    expect(wrapper.findComponent(PersonConflictDialog).props('visible')).toBe(true)
    expect(wrapper.text()).toContain('本地姓名')
    expect(wrapper.text()).toContain('服务端姓名')
    expect(wrapper.text()).not.toContain('重新加载最新版本')
    await wrapper.get('[data-testid="accept-server-person"]').trigger('click')
    await flushPromises()
    expect(getLayoutVm(wrapper).pub.publication.people.p1?.name).toBe('服务端姓名')
    expect(wrapper.find('.sync-conflict-banner').exists()).toBe(false)
    expect(getConflictDraft(7)).toBeNull()
    await vi.advanceTimersByTimeAsync(6000)
    expect(getPublication).toHaveBeenCalledTimes(1)
    expect(updatePublicationPerson).toHaveBeenCalledTimes(1)
    expect(patchPublication).not.toHaveBeenCalled()
    wrapper.unmount()
    vi.useRealTimers()
  })

  it('accepts the exact server age with the real editor mounted and resumes age calculation on user edits', async () => {
    const wrapper = await openPersonConflict(
      { id: 'p1', name: '服务端姓名', gender: 'male', birthYear: 1920, deathYear: 2000, age: '81' },
      true,
    )
    expect(wrapper.findComponent(PersonBasicInfoSection).exists()).toBe(true)
    await wrapper.get('[data-testid="accept-server-person"]').trigger('click')
    await flushPromises()
    expect(getLayoutVm(wrapper).pub.publication.people.p1?.age).toBe('81')
    await vi.advanceTimersByTimeAsync(6000)
    expect(updatePublicationPerson).toHaveBeenCalledTimes(1)
    expect(patchPublication).not.toHaveBeenCalled()
    expect(getPublication).toHaveBeenCalledTimes(1)

    vi.mocked(updatePublicationPerson).mockResolvedValueOnce({ newRevision: 7, personVersion: 5 })
    await wrapper.findComponent(PersonBasicInfoSection).get('input').setValue('1921')
    expect(getLayoutVm(wrapper).pub.publication.people.p1?.age).toBe('79')
    await vi.advanceTimersByTimeAsync(3000)
    expect(vi.mocked(updatePublicationPerson).mock.calls[1]?.[2]).toMatchObject({
      age: '79',
      expectedPersonVersion: 4,
    })
    wrapper.unmount()
    vi.useRealTimers()
  })

  it('keeps a dismissed person conflict available and retries the current local profile on explicit overwrite', async () => {
    const wrapper = await openPersonConflict()
    await wrapper
      .findAll('button')
      .find(button => button.text() === '稍后处理')
      ?.trigger('click')
    expect(wrapper.findComponent(PersonConflictDialog).props('visible')).toBe(false)
    expect(wrapper.find('.sync-conflict-banner').text()).toContain('自动保存已暂停')
    await vi.advanceTimersByTimeAsync(6000)
    expect(updatePublicationPerson).toHaveBeenCalledTimes(1)
    await wrapper.get('.sync-conflict-banner button').trigger('click')
    expect(wrapper.findComponent(PersonConflictDialog).props('visible')).toBe(true)
    vi.mocked(updatePublicationPerson).mockResolvedValueOnce({ newRevision: 7, personVersion: 5 })
    await wrapper.get('[data-testid="overwrite-local-person"]').trigger('click')
    await flushPromises()
    expect(vi.mocked(updatePublicationPerson).mock.calls[1]?.[2]).toMatchObject({
      name: '本地姓名',
      expectedPersonVersion: 4,
    })
    expect(wrapper.find('.sync-conflict-banner').exists()).toBe(false)
    expect(getPublication).toHaveBeenCalledTimes(1)
    expect(getConflictDraft(7)).toBeNull()
    wrapper.unmount()
    vi.useRealTimers()
  })

  it('switches to conflict state and stops autosave retries until reload', async () => {
    vi.useFakeTimers()
    vi.mocked(patchPublication).mockRejectedValueOnce({
      response: {
        status: 409,
        data: { message: 'Publication is stale. Reload before saving.' },
      },
      config: { method: 'put', url: '/publications/7' },
    })

    const wrapper = mount(PublicationLayout, {
      global: { stubs: { RouterView: true } },
    })

    await waitForLoadBaseline()

    const publicationContext = getLayoutVm(wrapper).pub
    publicationContext.publication.title = 'Changed title'
    await wrapper.vm.$nextTick()

    // Call saveToServer directly to test conflict handling
    // (avoids waiting for the 3000ms autosave debounce timer)
    // The throw is expected — direct callers
    // receive it so they can react to the conflict
    await getLayoutVm(wrapper)
      .saveToServer()
      .catch(() => {
        // Expected conflict path under direct save invocation.
      })

    // Check conflict banner is shown — this string comes from the
    // 409 response data.message rendered in the sync-conflict-banner
    expect(wrapper.text()).toContain('Reload before saving')
    expect(wrapper.text()).toContain('本地未同步副本已保留')

    const savedDraft = JSON.parse(sessionStorage.getItem('guiyuan:conflict-draft:anonymous:7') || 'null')
    expect(savedDraft.publication.title).toBe('Changed title')
    expect(savedDraft.serverRevision).toBe(5)

    // Verify autosave is paused: calling saveToServer again should bail
    // due to syncStatus === 'conflict' guard (won't send another request)
    vi.mocked(patchPublication).mockClear()
    vi.mocked(updatePublication).mockClear()
    await getLayoutVm(wrapper)
      .saveToServer()
      .catch(() => {
        // Expected no-op while already in conflict state.
      })
    expect(vi.mocked(patchPublication)).not.toHaveBeenCalled()
    expect(vi.mocked(updatePublication)).not.toHaveBeenCalled()

    vi.useRealTimers()
  })

  it('does not schedule another autosave after only the server revision changes', async () => {
    vi.useFakeTimers()
    vi.mocked(patchPublication).mockResolvedValue({ newRevision: 6 })

    const wrapper = mount(PublicationLayout, {
      global: { stubs: { RouterView: true } },
    })

    await waitForLoadBaseline()

    const publicationContext = getLayoutVm(wrapper).pub
    publicationContext.publication.title = 'Changed title'

    await wrapper.vm.$nextTick()
    await vi.advanceTimersByTimeAsync(3000)
    await flushPromises()

    expect(vi.mocked(patchPublication)).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(3000)
    await flushPromises()

    expect(vi.mocked(patchPublication)).toHaveBeenCalledTimes(1)

    vi.useRealTimers()
  })

  it('queues another autosave when real edits happen during an in-flight save', async () => {
    vi.useFakeTimers()

    let resolveFirstSave!: (response: { newRevision: number }) => void
    vi.mocked(patchPublication)
      .mockImplementationOnce(
        () =>
          new Promise<{ newRevision: number }>(resolve => {
            resolveFirstSave = resolve
          }),
      )
      .mockResolvedValueOnce({ newRevision: 7 })

    const wrapper = mount(PublicationLayout, {
      global: { stubs: { RouterView: true } },
    })

    await waitForLoadBaseline()

    const publicationContext = getLayoutVm(wrapper).pub
    publicationContext.publication.title = 'Changed title'

    await wrapper.vm.$nextTick()
    await vi.advanceTimersByTimeAsync(3000)
    await flushPromises()

    expect(vi.mocked(patchPublication)).toHaveBeenCalledTimes(1)

    publicationContext.publication.subtitle = 'Changed subtitle during sync'
    await wrapper.vm.$nextTick()

    expect(vi.mocked(patchPublication)).toHaveBeenCalledTimes(1)

    resolveFirstSave({ newRevision: 6 })
    await flushPromises()
    await vi.runOnlyPendingTimersAsync()
    await flushPromises()

    expect(vi.mocked(patchPublication)).toHaveBeenCalledTimes(2)
    expect(vi.mocked(patchPublication).mock.calls[1]?.[1].subtitle).toBe('Changed subtitle during sync')

    vi.useRealTimers()
  })

  it('shows a local draft notice after loading a publication with a saved conflict draft', async () => {
    saveConflictDraft({
      publicationId: 7,
      serverRevision: 5,
      message: 'Previous save conflicted.',
      publication: {
        ...mockPublicationData.publication,
        title: 'Unsynced local title',
      },
      settings: mockPublicationData.settings,
    })

    const wrapper = mount(PublicationLayout, {
      global: { stubs: { RouterView: true } },
    })

    await flushPromises()

    expect(wrapper.find('[data-testid="conflict-draft-notice"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Unsynced local title')
  })

  it('restores and clears a saved local draft', async () => {
    saveConflictDraft({
      publicationId: 7,
      serverRevision: 5,
      message: 'Previous save conflicted.',
      publication: {
        ...mockPublicationData.publication,
        title: 'Unsynced local title',
      },
      settings: {
        ...mockPublicationData.settings,
        showAge: true,
      },
    })

    const wrapper = mount(PublicationLayout, {
      global: { stubs: { RouterView: true } },
    })

    await flushPromises()
    await wrapper.find('[data-testid="restore-conflict-draft"]').trigger('click')
    await wrapper.vm.$nextTick()

    const publicationContext = getLayoutVm(wrapper).pub
    expect(publicationContext.publication.title).toBe('Unsynced local title')
    expect(publicationContext.settings.showAge).toBe(true)
    expect(getConflictDraft(7)).toBeNull()
  })

  it('renders progress bar and stage text while loading', () => {
    vi.mocked(getPublication).mockReturnValue(
      new Promise(() => {
        // Keep the request pending so loading UI remains visible.
      }),
    )

    const wrapper = mount(PublicationLayout, {
      global: { stubs: { RouterView: true } },
    })

    expect(wrapper.find('.loading-overlay').exists()).toBe(true)
    expect(wrapper.find('.loading-bar-track').exists()).toBe(true)
    expect(wrapper.find('.loading-title').text()).toContain('正在读取宗谱档案')
  })

  it('renders actual response download progress instead of simulated progress', async () => {
    vi.mocked(getPublication).mockReturnValue(
      new Promise(() => {
        // Keep the request pending so progress can be asserted manually.
      }),
    )

    const wrapper = mount(PublicationLayout, {
      global: { stubs: { RouterView: true } },
    })
    const [, reportProgress] = vi.mocked(getPublication).mock.calls[0] as unknown as [
      number,
      ((event: { loaded: number; total?: number }) => void)?,
    ]

    expect(reportProgress).toBeTypeOf('function')
    reportProgress?.({ loaded: 512, total: 1024 })
    await wrapper.vm.$nextTick()

    expect(wrapper.find('.loading-title').text()).toContain('512 B / 1 KB')
    expect(wrapper.find('.loading-bar-fill').attributes('style')).toContain('width: 40%')
    expect(wrapper.find('.loading-bar-percent').text()).toBe('40%')

    reportProgress?.({ loaded: 2048 })
    await wrapper.vm.$nextTick()

    expect(wrapper.find('.loading-title').text()).toContain('已接收 2 KB')
    expect(wrapper.find('.loading-bar-fill').classes()).toContain('loading-bar-fill--indeterminate')
    expect(wrapper.find('.loading-bar-percent').text()).toBe('2 KB')
  })

  it('hides the loader immediately when the publication response is immediate', async () => {
    const wrapper = mount(PublicationLayout, {
      global: { stubs: { RouterView: true } },
    })

    await flushPromises()
    expect(wrapper.find('.loading-card').exists()).toBe(false)
  })

  it('autosaves a person replacement without serializing on every watcher run', async () => {
    vi.useFakeTimers()

    const wrapper = mount(PublicationLayout, {
      global: { stubs: { RouterView: true } },
    })

    await waitForLoadBaseline()
    vi.clearAllTimers()
    vi.mocked(patchPublication).mockClear()

    const publicationContext = getLayoutVm(wrapper).pub
    publicationContext.publication.people.p1 = {
      id: 'p1',
      name: 'Changed person',
      gender: 'male',
    }

    await wrapper.vm.$nextTick()
    await vi.advanceTimersByTimeAsync(3000)
    await flushPromises()

    expect(vi.mocked(patchPublication)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(patchPublication).mock.calls[0]?.[1].people.p1?.name).toBe('Changed person')

    vi.useRealTimers()
  })

  it('only sends changed entities in the incremental save', async () => {
    vi.useFakeTimers()

    const wrapper = mount(PublicationLayout, {
      global: { stubs: { RouterView: true } },
    })

    await waitForLoadBaseline()
    vi.clearAllTimers()
    vi.mocked(patchPublication).mockClear()

    // 准备一个含两人一家庭的文档，只改其中一人
    const publicationContext = getLayoutVm(wrapper).pub
    publicationContext.publication.people.p1 = { id: 'p1', name: '甲', gender: 'male' }
    publicationContext.publication.people.p2 = { id: 'p2', name: '乙', gender: 'male' }
    publicationContext.publication.families.f1 = { id: 'f1', adults: ['p1'], children: [] }

    await wrapper.vm.$nextTick()
    await vi.advanceTimersByTimeAsync(3000)
    await flushPromises()

    // 首次保存（新增实体）后基线前移
    expect(vi.mocked(patchPublication)).toHaveBeenCalledTimes(1)
    vi.mocked(patchPublication).mockClear()

    // 真实编辑器是整体替换人物对象，这里保持一致
    publicationContext.publication.people.p2 = {
      ...publicationContext.publication.people.p2,
      name: '乙改名',
    }
    await wrapper.vm.$nextTick()
    await vi.advanceTimersByTimeAsync(3000)
    await flushPromises()

    expect(vi.mocked(patchPublication)).toHaveBeenCalledTimes(1)
    const body = vi.mocked(patchPublication).mock.calls[0]?.[1]
    expect(Object.keys(body?.people ?? {})).toEqual(['p2'])
    expect(body?.families).toEqual({})
    expect(body?.deletedPersonIds).toEqual([])
    // 上一次保存成功后服务器版本已推进到 6
    expect(body?.revision).toBe(6)

    vi.useRealTimers()
  })

  it('does not autosave when user accessRole is VIEWER', async () => {
    vi.useFakeTimers()
    vi.mocked(getPublication).mockResolvedValueOnce({
      ...structuredClone(mockPublicationData),
      accessRole: 'VIEWER',
    })

    const wrapper = mount(PublicationLayout, {
      global: { stubs: { RouterView: true } },
    })

    await waitForLoadBaseline()
    vi.clearAllTimers()
    vi.mocked(patchPublication).mockClear()

    const publicationContext = getLayoutVm(wrapper).pub
    publicationContext.publication.title = 'Viewer mutation attempt'

    await wrapper.vm.$nextTick()
    await vi.advanceTimersByTimeAsync(3500)
    await flushPromises()

    expect(vi.mocked(patchPublication)).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  it('preserves and autosaves edits made before baselineReady finishes', async () => {
    vi.useFakeTimers()
    vi.mocked(updatePublication).mockResolvedValue({ newRevision: 6 })

    const wrapper = mount(PublicationLayout, {
      global: { stubs: { RouterView: true } },
    })

    // Load finishes and hides overlay, but 1500ms deferred baseline init has not run yet
    await flushPromises()

    const publicationContext = getLayoutVm(wrapper).pub
    publicationContext.publication.title = 'Early edit before baseline'
    await wrapper.vm.$nextTick()

    // Now baseline init runs and schedules autosave
    await vi.advanceTimersByTimeAsync(1600)
    await flushPromises()

    // Advance past autosave debounce
    await vi.advanceTimersByTimeAsync(3000)
    await flushPromises()

    expect(vi.mocked(updatePublication)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(updatePublication).mock.calls[0]?.[1].title).toBe('Early edit before baseline')

    vi.useRealTimers()
  })
})
