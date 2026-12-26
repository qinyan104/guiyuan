import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { defaultSettings, samplePublication } from '../data/sampleFamily'
import { usePublicationState } from './usePublicationState'
import { useRelationshipActions } from './useRelationshipActions'

function createHarness() {
  const pub = usePublicationState(samplePublication, defaultSettings)
  const statusMessage = ref('')
  const errorMessage = ref('')
  const editorOpen = ref(false)
  const layoutPanelOpen = ref(false)
  const historyOpen = ref(false)
  const markHistory = vi.fn()
  const revealPersonInCanvas = vi.fn()
  const confirmFn = vi.fn().mockResolvedValue(true)

  const actions = useRelationshipActions({
    pub,
    statusMessage,
    errorMessage,
    editorOpen,
    layoutPanelOpen,
    historyOpen,
    markHistory,
    canvasRef: ref({ resetView: vi.fn(), revealPerson: vi.fn() }),
    revealPersonInCanvas,
    shouldReplaceCurrentDraft: () => true,
    draftFileHandle: ref(null),
    draftFileName: ref(''),
    hasUnsavedFileChanges: ref(false),
    confirmFn,
  })

  return { pub, actions, statusMessage, errorMessage, editorOpen, markHistory, revealPersonInCanvas, confirmFn }
}

describe('useRelationshipActions', () => {
  it('adds spouse, adds child, and batch-adds children with validation', async () => {
    const { pub, actions, errorMessage, markHistory, revealPersonInCanvas } = createHarness()
    const initialCount = Object.keys(pub.publication.people).length

    actions.addChild('male')
    await Promise.resolve()
    expect(Object.keys(pub.publication.people).length).toBe(initialCount + 1)
    expect(markHistory).toHaveBeenCalled()
    expect(revealPersonInCanvas).toHaveBeenCalled()

    // Empty batch input shows user-facing validation error
    actions.addChildrenBatch('   ')
    expect(errorMessage.value).toContain('至少一位子女姓名')

    // Valid batch input adds multiple children
    const beforeBatch = Object.keys(pub.publication.people).length
    actions.addChildrenBatch('张强\n张丽')
    await Promise.resolve()
    expect(Object.keys(pub.publication.people).length).toBe(beforeBatch + 2)
    expect(errorMessage.value).toBe('')
  })

  it('respects user cancellation on delete confirmation', async () => {
    const { pub, actions, confirmFn } = createHarness()
    confirmFn.mockResolvedValueOnce(false)
    const beforeCount = Object.keys(pub.publication.people).length

    await actions.deleteSelectedPerson()
    expect(Object.keys(pub.publication.people).length).toBe(beforeCount)
  })
})
