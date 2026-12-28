interface TauriInternals {
  invoke?: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>
}

/** 结构化的桌面端命令错误（Rust 端 `CommandError`）；`code` 为 409 时表示乐观锁冲突。 */
export class DesktopCommandError extends Error {
  readonly code: number
  readonly data: unknown

  constructor(code: number, message: string, data?: unknown, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'DesktopCommandError'
    this.code = code
    this.data = data
  }
}

function isStructuredCommandError(err: unknown): err is { code?: unknown; message: string; data?: unknown } {
  return (
    typeof err === 'object' &&
    err !== null &&
    typeof (err as { message?: unknown }).message === 'string' &&
    !(err instanceof Error)
  )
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

/** 是否启用纯浏览器静态演示模式（构建环境变量 VITE_DEMO_MODE=1）。 */
export function isDemoMode(): boolean {
  return import.meta.env.VITE_DEMO_MODE === '1'
}

/** 是否启用离线桌面模式（构建环境变量 VITE_DESKTOP_MODE=1、演示模式或运行于 Tauri 容器内）。 */
export function isDesktopMode(): boolean {
  return import.meta.env.VITE_DESKTOP_MODE === '1' || isDemoMode() || isTauriDesktop()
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
    if (isStructuredCommandError(err)) {
      const code = typeof err.code === 'number' && Number.isFinite(err.code) ? err.code : 500
      throw new DesktopCommandError(code, err.message || `桌面端命令 ${cmd} 执行失败`, err.data, { cause: err })
    }
    throw new Error(typeof err === 'string' && err.trim() ? err : `桌面端命令 ${cmd} 执行失败`, { cause: err })
  }
}
