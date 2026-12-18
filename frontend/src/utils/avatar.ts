/**
 * 归源 · 默认头像工具（极简纯单色语义令牌 + 中文取名后两字）
 *
 * 设计要点：
 * - 统一消费全局语义令牌（bg-muted / text-foreground / ring-border），自动融于 5 套主题且零花哨干扰；
 * - 中文姓名取后两字（避开家谱同姓碰撞），英文/账号按词取首字母；
 * - 100% 本地渲染，零外链依赖，无厚重阴影与发光渐变。
 */

export const AVATAR_PALETTES = ['bg-muted text-foreground ring-border'] as const

const HANZI_RE = /[\u4e00-\u9fa5]/g
const ALNUM_SEGMENT_RE = /[A-Za-z0-9]+/g

/** FNV-1a 32-bit 哈希，保证同一用户全站颜色完全稳定 */
export function hashAvatarSeed(seed: string): number {
  const normalized = seed.trim().toLowerCase()
  let hash = 2166136261
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export function getAvatarPaletteClass(seed?: string): string {
  const cleaned = (seed ?? '').trim()
  if (!cleaned) {
    return AVATAR_PALETTES[0]
  }
  const index = hashAvatarSeed(cleaned) % AVATAR_PALETTES.length
  return AVATAR_PALETTES[index]
}

export interface AvatarLabelResult {
  text: string
  isHanzi: boolean
}

/**
 * 提取默认头像显示文字：
 * - 中文姓名：提取汉字并取后两字（如「史五存」→「五存」、「张伟」→「张伟」、「李」→「李」）；
 * - 英文/账号：多词取前两词首字母大写（如 `e2e_test` → `ET`、`John Doe` → `JD`），单词取首字母大写（`root` → `R`）；
 * - 空值或纯符号：返回空字符串，交由组件降级为中性人像图标。
 */
export function getAvatarLabel(name?: string): AvatarLabelResult {
  const cleaned = (name ?? '').trim()
  if (!cleaned) return { text: '', isHanzi: false }

  const hanziMatches = cleaned.match(HANZI_RE)
  if (hanziMatches && hanziMatches.length > 0) {
    const hanziStr = hanziMatches.join('')
    const text = hanziStr.length > 2 ? hanziStr.slice(-2) : hanziStr
    return { text, isHanzi: true }
  }

  const segments = cleaned.match(ALNUM_SEGMENT_RE)
  if (segments && segments.length > 0) {
    if (segments.length >= 2) {
      return {
        text: `${segments[0][0]}${segments[1][0]}`.toUpperCase(),
        isHanzi: false,
      }
    }
    return {
      text: segments[0][0].toUpperCase(),
      isHanzi: false,
    }
  }

  return { text: '', isHanzi: false }
}
