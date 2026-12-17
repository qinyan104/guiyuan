import { defineAsyncComponent, type Component } from 'vue'

/**
 * 真实组件登记表。
 *
 * 这里 import 的是 src/** 下的**真实 SFC**，不是抄出来的 markup。
 * 因此 scoped style 的 scope-id、模板编译结果、props 校验与应用页面完全一致。
 */
const modules = import.meta.glob('../../src/**/*.vue') as Record<
  string,
  () => Promise<{ default: Component }>
>

const cache = new Map<string, Component>()

/** 按 components.json 里的 file 字段（形如 src/components/BaseButton.vue）取组件 */
export function resolveComponent(file: string): Component | null {
  const cached = cache.get(file)
  if (cached) return cached
  const loader = modules[`../../${file}`]
  if (!loader) return null
  const asyncComponent = defineAsyncComponent(async () => {
    const mod = await loader()
    cache.set(file, mod.default)
    return mod.default
  })
  return asyncComponent
}

/** 组件能否被画廊取到：清单里有、源码没了 → 直接暴露为缺口 */
export function hasComponent(file: string): boolean {
  return `../../${file}` in modules
}

export const registeredFiles = Object.keys(modules).map(k => k.replace(/^\.\.\/\.\.\//, ''))
