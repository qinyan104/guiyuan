import raw from '../data/components.json'

/**
 * components.json 的类型镜像。
 * 该文件由 frontend/scripts/extract-components.mjs 从真实 SFC 生成，
 * 画廊里所有契约展示、审计标注都只读这一份数据，不再二次猜测源码。
 */

export interface PropSpec {
  name: string
  type: string
  required: boolean
  values: string[]
  doc: string
  default?: unknown
  defaultSource?: string
}

export interface EmitSpec {
  name: string
  payload: string
}

export interface RawValues {
  hex: string[]
  rgbaBlack: string[]
  zIndex: string[]
  duration: string[]
  spacing: string[]
  blur: string[]
  radius: string[]
  hasPlainSelect: boolean
}

export interface ComponentItem {
  id: string
  file: string
  absFile: string
  layer: LayerId
  lines: number
  scriptLines: number
  styleLines: number
  templateLines: number
  hasScopedStyle: boolean
  styleBlocks: number
  teleports: boolean
  positionFixed: boolean
  rootTag: string
  props: PropSpec[]
  defaultsApplied: boolean
  emits: EmitSpec[]
  hasEmits: boolean
  models: string[]
  slots: string[]
  childComponents: Array<{ name: string; path: string }>
  deps: string[]
  hardDeps: string[]
  tokens: string[]
  rawValues: RawValues
  usedBy: Array<{ file: string; count: number }>
  usedByCount: number
}

export type LayerId = 'atom' | 'overlay' | 'form' | 'composite' | 'view'

export interface LayerSpec {
  id: LayerId
  title: string
  note: string
  items: string[]
}

export interface GalleryData {
  schemaVersion: number
  generatedBy: string
  sourceRoot: string
  layers: LayerSpec[]
  counts: {
    total: number
    byLayer: Record<LayerId, number>
    withProps: number
    withEmits: number
    scopedStyle: number
    needsRouter: number
    needsPinia: number
    needsApi: number
    withRequiredProps: number
  }
  items: ComponentItem[]
}

export const galleryData = raw as unknown as GalleryData

export const itemsById = new Map(galleryData.items.map(item => [item.id, item]))

export function itemById(id: string): ComponentItem | undefined {
  return itemsById.get(id)
}

/** 静态扫描路径 A 命中的裸值总数（每个值算一处） */
export function rawValueCount(item: ComponentItem): number {
  const r = item.rawValues
  return (
    r.hex.length +
    r.rgbaBlack.length +
    r.zIndex.length +
    r.duration.length +
    r.spacing.length +
    r.blur.length +
    r.radius.length +
    (r.hasPlainSelect ? 1 : 0)
  )
}

/** 审计标记：改造时应该先看的红旗 */
export function auditFlags(item: ComponentItem): Array<{ level: 'error' | 'warn' | 'info'; text: string }> {
  const flags: Array<{ level: 'error' | 'warn' | 'info'; text: string }> = []
  const r = item.rawValues
  if (r.hex.length) flags.push({ level: 'error', text: `${r.hex.length} 处硬编码 Hex：${r.hex.slice(0, 6).join(' ')}` })
  if (r.rgbaBlack.length) flags.push({ level: 'error', text: `${r.rgbaBlack.length} 处纯黑阴影/遮罩` })
  if (r.zIndex.length) flags.push({ level: 'warn', text: `${r.zIndex.length} 处裸 z-index：${r.zIndex.join(' ')}` })
  if (r.duration.length) flags.push({ level: 'warn', text: `${r.duration.length} 处裸时长：${r.duration.join(' ')}` })
  if (r.spacing.length)
    flags.push({ level: 'warn', text: `${r.spacing.length} 处离格间距：${[...new Set(r.spacing)].slice(0, 8).join(' ')}` })
  if (r.radius.length) flags.push({ level: 'warn', text: `${r.radius.length} 处裸圆角：${[...new Set(r.radius)].join(' ')}` })
  if (r.blur.length) flags.push({ level: 'warn', text: `${r.blur.length} 处裸 blur：${[...new Set(r.blur)].join(' ')}` })
  if (r.hasPlainSelect) flags.push({ level: 'error', text: '模板里使用了裸 <select>（应使用 AppSelect）' })
  if (!item.hasScopedStyle) flags.push({ level: 'info', text: '样式非 scoped，可能污染全局' })
  if (item.positionFixed) flags.push({ level: 'info', text: '根节点 position: fixed，需容器隔离' })
  if (item.teleports) flags.push({ level: 'info', text: '使用 Teleport，展台需浮层模式' })
  if (item.props.length >= 15) flags.push({ level: 'warn', text: `props 多达 ${item.props.length} 个（上帝组件信号）` })
  if (item.usedByCount === 0) flags.push({ level: 'info', text: '无任何引用（孤立或仅由路由/glob 加载）' })
  return flags
}
