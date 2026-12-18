import { inject, provide, reactive, ref, type InjectionKey, type Ref } from 'vue'

export interface AdminHeaderMeta {
  title: string
  badge: string
}

export interface AdminHeaderContext {
  meta: AdminHeaderMeta
  hasActions: Ref<boolean>
  actionsTarget: Ref<HTMLElement | null>
  setMeta: (owner: symbol, next: Partial<AdminHeaderMeta> & { hasActions?: boolean }) => void
  clearMeta: (owner: symbol) => void
  resetMeta: () => void
}

export const ADMIN_HEADER_KEY: InjectionKey<AdminHeaderContext> = Symbol('admin-header')

export function provideAdminHeader(actionsTarget: Ref<HTMLElement | null>): AdminHeaderContext {
  const meta = reactive<AdminHeaderMeta>({
    title: '',
    badge: '',
  })
  const hasActions = ref(false)
  let currentOwner: symbol | null = null

  const context: AdminHeaderContext = {
    meta,
    hasActions,
    actionsTarget,
    setMeta(owner, next) {
      currentOwner = owner
      if (next.title !== undefined) meta.title = next.title
      if (next.badge !== undefined) meta.badge = next.badge
      if (next.hasActions !== undefined) hasActions.value = next.hasActions
    },
    clearMeta(owner) {
      if (currentOwner !== owner) return
      currentOwner = null
      meta.title = ''
      meta.badge = ''
      hasActions.value = false
    },
    resetMeta() {
      currentOwner = null
      meta.title = ''
      meta.badge = ''
      hasActions.value = false
    },
  }

  provide(ADMIN_HEADER_KEY, context)
  return context
}

export function useAdminHeader(): AdminHeaderContext | null {
  return inject(ADMIN_HEADER_KEY, null)
}
