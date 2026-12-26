import { inject, provide, type InjectionKey, type Ref } from 'vue'

export interface PublicationShellContext {
  actionsTarget: Ref<HTMLElement | null>
  statusTarget: Ref<HTMLElement | null>
}

export const PUBLICATION_SHELL_KEY: InjectionKey<PublicationShellContext> = Symbol('publication-shell')

export function providePublicationShell(
  actionsTarget: Ref<HTMLElement | null>,
  statusTarget: Ref<HTMLElement | null>,
): PublicationShellContext {
  const context: PublicationShellContext = {
    actionsTarget,
    statusTarget,
  }
  provide(PUBLICATION_SHELL_KEY, context)
  return context
}

export function usePublicationShell(): PublicationShellContext | null {
  return inject(PUBLICATION_SHELL_KEY, null)
}
