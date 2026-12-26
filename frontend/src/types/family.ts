import type { InjectionKey, Ref } from 'vue'
import type { PublicationState } from '../composables/usePublicationState'
import type { EditorHistory } from '../features/history/useEditorHistory'

export * from '@guiyuan/core'

// ─── Dependency Injection ─────────────────────────────────────

export type PublicationAccessRole = 'OWNER' | 'EDITOR' | 'VIEWER'

export interface PublicationContext {
  pub: PublicationState

  history: EditorHistory

  /** 当前用户对该族谱的访问角色；未加载完成时为 null。 */
  currentAccessRole: Ref<PublicationAccessRole | null>

  /** 查看者只读模式：所有写入入口都应据此禁用。 */
  isReadOnly: Ref<boolean>

  /** 采用服务端人物快照期间，编辑器应暂停派生字段回写。 */
  isApplyingServerPerson?: Readonly<Ref<boolean>>

  syncStatus: Ref<'saved' | 'pending' | 'syncing' | 'error' | 'conflict'>

  saveToServer: () => Promise<void>

  markDirty?: () => void

  reloadFromServer?: () => Promise<void>

  serverPublicationId: Ref<number | null>

  /** 内置范本预览模式：非空表示当前数据来自内置范本，而非服务器族谱。 */
  sampleId?: Ref<string | null>

  viewportPan: Ref<{ x: number; y: number }>
}

export const PUBLICATION_CONTEXT_KEY: InjectionKey<PublicationContext> = Symbol('publication-context')
