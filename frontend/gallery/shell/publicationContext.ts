import { ref } from 'vue'
import { usePublicationState } from '../../src/composables/usePublicationState'
import { useEditorHistory } from '../../src/features/history/useEditorHistory'
import { PUBLICATION_CONTEXT_KEY, type PublicationContext } from '../../src/types/family'
import { defaultSettings, samplePublication } from '../../src/data/sampleFamily'

/**
 * 为「只在 PublicationLayout 里才活」的视图构造一份真实上下文。
 *
 * 事实依据：WorkbenchView / PublicationStatsView / PublicationActivityView /
 * TimelineView 的第一行是 `const context = inject(PUBLICATION_CONTEXT_KEY)!`，
 * 它们不接 props，只认父布局 provide 的上下文。脱离 PublicationLayout 渲染
 * 必然 `context.pub` 为 undefined —— 这不是画廊的缺陷，是这些视图的耦合事实。
 *
 * 这里用**同一批真实 composable**（usePublicationState + useEditorHistory）
 * 按 PublicationLayout 的 provide 形状组装一份，数据取自仓库自带的样例家谱。
 * 目的是让这些视图能显示真实排版，而不是把错误藏掉。
 */
export function createPublicationContext(): PublicationContext {
  const pub = usePublicationState(structuredClone(samplePublication), structuredClone(defaultSettings))
  const history = useEditorHistory({
    createSnapshot: () => ({
      publication: structuredClone(pub.publication),
      settings: structuredClone(pub.settings),
      selectedPersonId: pub.selectedPersonId.value,
    }),
    restoreSnapshot: () => {
      /* 画廊只读：不真的回滚 */
    },
  })

  return {
    pub,
    history,
    currentAccessRole: ref('OWNER'),
    isReadOnly: ref(false),
    isApplyingServerPerson: ref(false),
    syncStatus: ref('saved'),
    saveToServer: async () => {},
    markDirty: () => {},
    reloadFromServer: async () => {},
    serverPublicationId: ref(1),
    viewportPan: ref({ x: 0, y: 0 }),
  } as PublicationContext
}

export { PUBLICATION_CONTEXT_KEY }
