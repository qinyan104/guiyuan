interface TauriInternals {
  invoke?: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>
}

function getTauriInternals(): TauriInternals | null {
  if (typeof window === 'undefined') return null
  const internals = (window as unknown as { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__
  return internals && typeof internals.invoke === 'function' ? internals : null
}

/** 当前是否处于 Tauri 原生桌面壳运行环境。 */
export function isTauriDesktop(): boolean {
  return getTauriInternals() !== null
}

/** 是否启用离线桌面模式（构建环境变量 VITE_DESKTOP_MODE=1 或运行于 Tauri 容器内）。 */
export function isDesktopMode(): boolean {
  return import.meta.env.VITE_DESKTOP_MODE === '1' || isTauriDesktop()
}

export async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const internals = getTauriInternals()
  if (!internals?.invoke) {
    throw new Error(`Tauri runtime unavailable for command: ${cmd}`)
  }
  try {
    return await internals.invoke<T>(cmd, args)
  } catch (err) {
    if (err instanceof Error) throw err
    throw new Error(typeof err === 'string' && err.trim() ? err : `桌面端命令 ${cmd} 执行失败`)
  }
}
