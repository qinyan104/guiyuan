import type { PublicationData } from '../../types/family'
import { isBookSectionEnabled, orderedEnabledSectionIds } from './bookConfig'
import {
  type BookModelOptions,
  type BookPersonEntry,
  buildPublicationBookModel,
  formatBookPersonBiography,
  formatBookPersonNotes,
  formatChineseNumber,
  type PublicationBookModel,
} from './bookModel'

export type GujiBorderStyle = 'zhusilan' | 'wusilan' | 'lanyin'
export type GujiPaperSize = 'a4' | 'b5'
export type GujiPaperTone = 'white' | 'xuan' | 'bamboo'
export type GujiLayoutMode = 'spread' | 'single'
export type GujiFontStyle = 'fangsong' | 'songti' | 'kaiti'
export type GujiPunctStyle = 'zhudian' | 'ink'

export interface GujiBookOptions extends BookModelOptions {
  style?: GujiBorderStyle
  paper?: GujiPaperSize
  paperTone?: GujiPaperTone
  layoutMode?: GujiLayoutMode
  font?: GujiFontStyle
  punctStyle?: GujiPunctStyle
  showFishTail?: boolean
  inlineJiazhu?: boolean
  sealText?: string
  showFoldGuide?: boolean
  generatedDate?: string
}

export interface GujiBookResult {
  html: string
  leafCount: number
}

export function escapeGujiHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

const PUNC_STOP_RE = /^[。！？]$/
const PUNC_PAUSE_RE = /^[，、]$/
const PUNC_COLON_RE = /^[；：]$/

/**
 * 竖排文本精细渲染：
 * - 阿拉伯数字直立排布；标题连字符 `-` 保留原始 textContent 并在视觉上呈现居中圆点
 * - 汉字「〇」指定宋体族兜底，规避部分楷体缺字错位
 * - 句读标点按「句止 / 顿逗 / 分冒」分类包裹语义 span，支持朱批句读与墨色竖排两套光学排版
 * - 全程严格转义，杜绝任何 XSS 风险
 */
function renderVerticalText(value: string): string {
  if (!/[\d\-〇。，、；：！？ ]/.test(value)) return escapeGujiHtml(value)
  return value
    .split(/(\d+|-|〇|[。，、；：！？]| )/)
    .filter(Boolean)
    .map(segment => {
      if (/^\d+$/.test(segment)) return `<span class="v-num">${segment}</span>`
      if (segment === '-') return '<span class="v-dash">-</span>'
      if (segment === '〇') return '<span class="v-zero">〇</span>'
      if (segment === ' ') return '<span class="v-space"> </span>'
      if (PUNC_STOP_RE.test(segment)) return `<span class="v-punc v-punc--stop">${segment}</span>`
      if (PUNC_PAUSE_RE.test(segment)) return `<span class="v-punc v-punc--pause">${segment}</span>`
      if (PUNC_COLON_RE.test(segment)) return `<span class="v-punc v-punc--colon">${segment}</span>`
      return escapeGujiHtml(segment)
    })
    .join('')
}

const CHINESE_YEAR_DIGITS = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九']

function toChineseYearDigits(digits: string): string {
  return digits
    .split('')
    .map(ch => CHINESE_YEAR_DIGITS[Number(ch)] ?? ch)
    .join('')
}

/** 将常见公历日期字符串转为全汉字纪年，避免竖排中出现横躺的阿拉伯数字。 */
export function formatGujiChineseDate(raw: string): string {
  const trimmed = raw.trim()
  const ymd = trimmed.match(/^(\d{4})\s*[年\-/.]\s*(\d{1,2})\s*[月\-/.]\s*(\d{1,2})\s*日?$/)
  if (ymd) {
    return `${toChineseYearDigits(ymd[1])}年${formatChineseNumber(Number(ymd[2]))}月${formatChineseNumber(Number(ymd[3]))}日`
  }
  return trimmed
    .replace(/\d{4}(?=年)/g, toChineseYearDigits)
    .replace(/\d+(?=[月日])/g, part => formatChineseNumber(Number(part)))
}

function formatGujiRevision(revision: number): string {
  if (!Number.isFinite(revision) || revision <= 0) return '初修本'
  return `第${formatChineseNumber(Math.floor(revision))}修`
}

type VerticalToken =
  | { kind: 'char'; ch: string; weight: number }
  | { kind: 'inlineJiazhu'; right: string; left: string; weight: number }

type ColumnCell =
  | { kind: 'empty' }
  | { kind: 'rollHeader'; title: string; subtitle: string }
  | { kind: 'section'; text: string; sub?: string }
  | { kind: 'personLead'; name: string; tokens: VerticalToken[]; tight: boolean }
  | { kind: 'name'; text: string }
  | { kind: 'body'; tokens: VerticalToken[]; indent: boolean; tight: boolean }
  | { kind: 'jiazhu'; rightLine: string; leftLine: string }

interface LeafSpread {
  earLabel: string
  banxinLabel: string
  rightHalf: ColumnCell[]
  leftHalf: ColumnCell[]
}

const EXT_B_SERIF_FALLBACK = '"SimSun-ExtB", "Source Han Serif SC", "Noto Serif CJK SC", "Songti SC", serif'

const FONT_PRESETS: Record<
  GujiFontStyle,
  {
    body: string
    display: string
    nameFont: string
    accent: string
    bodyWeight: number
    nameWeight: number
    letterSpacingEm: number
    jiazhuSpacingEm: number
  }
> = {
  fangsong: {
    body: `"STFangsong", "FangSong_GB2312", "FangSong", "Noto Serif SC", ${EXT_B_SERIF_FALLBACK}`,
    display: `"STZhongsong", "Noto Serif SC", "STSong", ${EXT_B_SERIF_FALLBACK}`,
    nameFont: `"STZhongsong", "Noto Serif SC", "STSong", ${EXT_B_SERIF_FALLBACK}`,
    accent: `"STKaiti", "Kaiti SC", "KaiTi", "STFangsong", ${EXT_B_SERIF_FALLBACK}`,
    bodyWeight: 500,
    nameWeight: 700,
    letterSpacingEm: 0.05,
    jiazhuSpacingEm: 0.03,
  },
  songti: {
    body: `"STZhongsong", "Noto Serif SC", "STSong", "SimSun", ${EXT_B_SERIF_FALLBACK}`,
    display: `"STZhongsong", "Noto Serif SC", "STSong", ${EXT_B_SERIF_FALLBACK}`,
    nameFont: `"STZhongsong", "Noto Serif SC", "STSong", ${EXT_B_SERIF_FALLBACK}`,
    accent: `"STKaiti", "Kaiti SC", "KaiTi", "Noto Serif SC", ${EXT_B_SERIF_FALLBACK}`,
    bodyWeight: 400,
    nameWeight: 700,
    letterSpacingEm: 0.05,
    jiazhuSpacingEm: 0.03,
  },
  kaiti: {
    body: `"STKaiti", "Kaiti SC", "KaiTi", "Noto Serif SC", ${EXT_B_SERIF_FALLBACK}`,
    display: `"STZhongsong", "STKaiti", "Noto Serif SC", ${EXT_B_SERIF_FALLBACK}`,
    nameFont: `"STKaiti", "Kaiti SC", "KaiTi", "Noto Serif SC", ${EXT_B_SERIF_FALLBACK}`,
    accent: `"STKaiti", "Kaiti SC", "KaiTi", "Noto Serif SC", ${EXT_B_SERIF_FALLBACK}`,
    bodyWeight: 500,
    nameWeight: 700,
    letterSpacingEm: 0.045,
    jiazhuSpacingEm: 0.025,
  },
}

// 清刻十二行密排善本几何参数（A4 占栏比 ~62.6%、B5 占栏比 ~60%，墨饱字满且全组合零溢出）
const PAPER_LAYOUT = {
  a4: {
    name: 'A4',
    leafWidthMm: 248,
    leafHeightMm: 182,
    topMarginMm: 19.5,
    bottomMarginMm: 9,
    sideMarginMm: 9.5,
    banxinWidthMm: 14,
    columnsPerHalf: 12,
    fontSizePx: 21,
    noteFontSizePx: 11.2,
    charsPerCol: 19.6,
    jiazhuCharsPerSubCol: 31,
    indentMm: 8.8,
  },
  b5: {
    name: 'B5',
    leafWidthMm: 214,
    leafHeightMm: 154,
    topMarginMm: 16.5,
    bottomMarginMm: 8,
    sideMarginMm: 8,
    banxinWidthMm: 12.8,
    columnsPerHalf: 11,
    fontSizePx: 18.8,
    noteFontSizePx: 10,
    charsPerCol: 18.0,
    jiazhuCharsPerSubCol: 27,
    indentMm: 7.8,
  },
} as const

type PaperLayout = (typeof PAPER_LAYOUT)[keyof typeof PAPER_LAYOUT]

// 中文避头尾：行首禁出现句读及右括号；行尾禁孤留左括号
const NO_LINE_START = new Set(Array.from('。，、；：！？）」』〕】》…—·%,.;:!?)]}'))
const NO_LINE_END = new Set(Array.from('（「『〔【《'))
const HALF_HEIGHT_PUNCT = new Set(Array.from('。，、！？'))
const COLON_PUNCT = new Set(Array.from('；：'))
const BRACKET_PUNCT = new Set(Array.from('（）「」『』〔〕【】《》'))
const CHINESE_DIGIT_CHAR = new Set(Array.from('〇一二三四五六七八九'))

/** 估算竖排单字光学占位，让含标点行与纯汉字行底端齐整平齐。 */
function glyphVerticalWeight(ch: string, punctStyle: GujiPunctStyle): number {
  if (HALF_HEIGHT_PUNCT.has(ch)) return punctStyle === 'zhudian' ? 0.56 : 1.02
  if (COLON_PUNCT.has(ch)) return punctStyle === 'zhudian' ? 0.76 : 1.02
  if (BRACKET_PUNCT.has(ch)) return 0.96
  if (ch === ' ') return 0.34
  if (/^\d$/.test(ch)) return 0.72
  if (ch === '-') return 0.58
  return 1.04
}

/** 检测四位汉字纪年（如「一九三八年」）在某位置是否被从中间切断。 */
function isFourDigitYearAt(glyphs: string[], index: number): boolean {
  return (
    index >= 0 &&
    index + 3 < glyphs.length &&
    CHINESE_DIGIT_CHAR.has(glyphs[index]) &&
    CHINESE_DIGIT_CHAR.has(glyphs[index + 1]) &&
    CHINESE_DIGIT_CHAR.has(glyphs[index + 2]) &&
    CHINESE_DIGIT_CHAR.has(glyphs[index + 3])
  )
}

/** 避免把四字汉字纪年从中间截断分列，同时严格执行中文避头尾。 */
function findSafeGlyphEnd(glyphs: string[], start: number, tentativeEnd: number): number {
  let end = tentativeEnd
  if (end >= glyphs.length) return glyphs.length

  while (end < glyphs.length && NO_LINE_START.has(glyphs[end])) end += 1
  if (end >= glyphs.length) return glyphs.length

  while (end > start + 2 && NO_LINE_END.has(glyphs[end - 1])) end -= 1

  const minKeep = start + Math.max(4, Math.floor((end - start) * 0.6))
  for (let offset = 1; offset <= 3; offset += 1) {
    const yearStart = end - offset
    if (yearStart >= minKeep && isFourDigitYearAt(glyphs, yearStart)) {
      end = yearStart
      break
    }
  }
  return end
}

/**
 * 将行内双行夹注文本智能一分为二（右小行 + 左小行）：
 * 1. 优先在语义逗号「，」处分列（左右重量比 28%–72% 时）；
 * 2. 否则按光学中点分列，且严禁把四位汉字纪年（如「一九三八年」）劈开，并尽量把紧随纪年的「年」字保留同行。
 */
function splitInlineJiazhu(inner: string, punctStyle: GujiPunctStyle): { right: string; left: string } {
  const glyphs = Array.from(inner)
  const weights = glyphs.map(ch => glyphVerticalWeight(ch, punctStyle))
  const total = weights.reduce((sum, w) => sum + w, 0)

  // 1. 优先寻找最接近中点的逗号断点
  let bestCommaSplit = -1
  let bestCommaDist = Number.POSITIVE_INFINITY
  let running = 0
  for (let i = 0; i < glyphs.length - 1; i += 1) {
    running += weights[i]
    if (glyphs[i] === '，' || glyphs[i] === '；') {
      const ratio = running / total
      if (ratio >= 0.28 && ratio <= 0.72) {
        const dist = Math.abs(ratio - 0.5)
        if (dist < bestCommaDist) {
          bestCommaDist = dist
          bestCommaSplit = i + 1
        }
      }
    }
  }
  if (bestCommaSplit > 0) {
    return {
      right: glyphs.slice(0, bestCommaSplit).join(''),
      left: glyphs.slice(bestCommaSplit).join(''),
    }
  }

  // 2. 光学中点分列 + 四位纪年完整保护
  let acc = 0
  let mid = 0
  while (mid < glyphs.length && acc < total / 2) {
    acc += weights[mid]
    mid += 1
  }
  while (mid < glyphs.length && NO_LINE_START.has(glyphs[mid])) mid += 1
  while (mid > 1 && NO_LINE_END.has(glyphs[mid - 1])) mid -= 1

  // 若断点落在四位纪年内部，移动至纪年之前或紧随「年」字之后
  for (let offset = 1; offset <= 3; offset += 1) {
    const yearStart = mid - offset
    if (isFourDigitYearAt(glyphs, yearStart)) {
      const yearEnd = yearStart + 4 + (glyphs[yearStart + 4] === '年' ? 1 : 0)
      if (yearStart >= 2 && yearEnd >= glyphs.length) {
        mid = yearStart
      } else if (yearEnd < glyphs.length) {
        const beforeDist = Math.abs(yearStart - glyphs.length / 2)
        const afterDist = Math.abs(yearEnd - glyphs.length / 2)
        mid = afterDist <= beforeDist ? yearEnd : yearStart
      } else {
        mid = yearStart
      }
      break
    }
  }

  // 若断点恰好落在四位纪年与「年」之间，把「年」归入右小行
  if (mid >= 4 && mid < glyphs.length && glyphs[mid] === '年' && isFourDigitYearAt(glyphs, mid - 4)) {
    mid += 1
  }

  if (mid <= 0 || mid >= glyphs.length) {
    return { right: inner, left: '' }
  }
  return {
    right: glyphs.slice(0, mid).join(''),
    left: glyphs.slice(mid).join(''),
  }
}

/**
 * 将正文拆分为竖排原子 token 序列；当 inlineJiazhu 启用时，
 * 把长度 >= 2 的中文圆括号注记（如配偶生卒）转为真正的行内双行小字夹注。
 */
function tokenizeVerticalContent(
  text: string,
  enableInlineJiazhu: boolean,
  punctStyle: GujiPunctStyle,
  maxInlineWeight: number,
): VerticalToken[] {
  const tokens: VerticalToken[] = []
  const pushPlain = (plain: string) => {
    for (const ch of Array.from(plain)) {
      tokens.push({ kind: 'char', ch, weight: glyphVerticalWeight(ch, punctStyle) })
    }
  }

  if (!enableInlineJiazhu) {
    pushPlain(text)
    return tokens
  }

  let last = 0
  let start = text.indexOf('（', last)
  while (start !== -1) {
    let depth = 1
    let end = start + 1
    while (end < text.length && depth > 0) {
      if (text[end] === '（') depth += 1
      else if (text[end] === '）') depth -= 1
      end += 1
    }
    if (depth !== 0) break
    if (start > last) pushPlain(text.slice(last, start))
    const inner = text.slice(start + 1, end - 1)
    const { right, left } = splitInlineJiazhu(inner, punctStyle)
    const rightWeight = Array.from(right).reduce((sum, c) => sum + glyphVerticalWeight(c, punctStyle), 0)
    const leftWeight = Array.from(left).reduce((sum, c) => sum + glyphVerticalWeight(c, punctStyle), 0)
    const blockWeight = Math.max(rightWeight, leftWeight) * 0.56 + 0.34

    // 极长括号注记安全兜底：超过单栏可承载阈值时保留平排，防止单块溢出栏底
    if (Array.from(inner).length >= 2 && blockWeight <= maxInlineWeight) {
      tokens.push({ kind: 'inlineJiazhu', right, left, weight: blockWeight })
    } else {
      pushPlain(text.slice(start, end))
    }
    last = end
    start = text.indexOf('（', last)
  }
  if (last < text.length) pushPlain(text.slice(last))
  return tokens
}

function renderVerticalTokens(tokens: VerticalToken[]): string {
  let out = ''
  let plainBuf = ''
  const flushPlain = () => {
    if (plainBuf) {
      out += renderVerticalText(plainBuf)
      plainBuf = ''
    }
  }
  for (const token of tokens) {
    if (token.kind === 'char') {
      plainBuf += token.ch
    } else {
      flushPlain()
      out += `<span class="inline-jiazhu"><span class="ij-sub ij-sub--r">${renderVerticalText(token.right)}</span>${token.left ? `<span class="ij-sub ij-sub--l">${renderVerticalText(token.left)}</span>` : ''}</span>`
    }
  }
  flushPlain()
  return out
}

function isTokenFourDigitYearAt(tokens: VerticalToken[], index: number): boolean {
  if (index < 0 || index + 3 >= tokens.length) return false
  for (let k = 0; k < 4; k += 1) {
    const t = tokens[index + k]
    if (t.kind !== 'char' || !CHINESE_DIGIT_CHAR.has(t.ch)) return false
  }
  return true
}

function findSafeTokenEnd(tokens: VerticalToken[], start: number, tentativeEnd: number): number {
  let end = tentativeEnd
  if (end >= tokens.length) return tokens.length

  while (end < tokens.length) {
    const t = tokens[end]
    if (t.kind === 'char' && NO_LINE_START.has(t.ch)) end += 1
    else break
  }
  if (end >= tokens.length) return tokens.length

  while (end > start + 2) {
    const prev = tokens[end - 1]
    if (prev.kind === 'char' && NO_LINE_END.has(prev.ch)) end -= 1
    else break
  }

  const minKeep = start + Math.max(4, Math.floor((end - start) * 0.6))
  for (let offset = 1; offset <= 3; offset += 1) {
    const yearStart = end - offset
    if (yearStart >= minKeep && isTokenFourDigitYearAt(tokens, yearStart)) {
      end = yearStart
      break
    }
  }
  return end
}

function countVisibleChars(tokens: VerticalToken[]): number {
  let count = 0
  for (const token of tokens) {
    if (token.kind === 'inlineJiazhu') count += 4
    else if (!NO_LINE_START.has(token.ch) && token.ch !== ' ') count += 1
  }
  return count
}

interface WrappedTokenLine {
  tokens: VerticalToken[]
  tight: boolean
}

/**
 * 竖排光学分行 + 段末防孤字回拉：
 * 1. 先按单栏光学容量贪心分行并严格执行避头尾与四位纪年保护；
 * 2. 若末栏仅孤留 1–2 个有效汉字，先尝试微收字距（.guji-col--tight）并入前栏；
 *    若并入将超出安全阈值，则温和重平衡末两栏，杜绝单字独霸一栏的印前瑕疵。
 */
function splitTokensWithWidowControl(
  tokens: VerticalToken[],
  firstCap: number,
  contCap: number,
  punctStyle: GujiPunctStyle,
): WrappedTokenLine[] {
  if (tokens.length === 0) return []
  const lines: WrappedTokenLine[] = []
  let start = 0
  let lineIndex = 0

  while (start < tokens.length) {
    const cap = lineIndex === 0 ? firstCap : contCap
    let used = 0
    let cursor = start
    while (cursor < tokens.length) {
      const w = tokens[cursor].weight
      if (cursor > start && used + w > cap) break
      used += w
      cursor += 1
    }
    const end = findSafeTokenEnd(tokens, start, cursor)
    lines.push({ tokens: tokens.slice(start, end), tight: false })
    start = end
    lineIndex += 1
  }

  if (lines.length < 2) return lines
  const last = lines[lines.length - 1]
  if (countVisibleChars(last.tokens) > 2) return lines

  const prevIdx = lines.length - 2
  const prev = lines[prevIdx]
  const prevCap = prevIdx === 0 ? firstCap : contCap
  const merged = [...prev.tokens, ...last.tokens]
  const mergedWeight = merged.reduce((sum, token) => sum + token.weight, 0)
  const pullFactor = punctStyle === 'zhudian' ? 1.07 : 1.045

  if (mergedWeight <= prevCap * pullFactor) {
    lines[prevIdx] = { tokens: merged, tight: true }
    lines.pop()
    return lines
  }

  // 无法直接吸收时，将末两栏温和重平衡（保证末栏至少 3–4 字且前栏不超容）
  const targetFirst = Math.min(prevCap, mergedWeight * 0.64)
  let acc = 0
  let split = 0
  while (split < merged.length && acc < targetFirst) {
    acc += merged[split].weight
    split += 1
  }
  split = findSafeTokenEnd(merged, 0, split)
  const tailPart = merged.slice(split)
  if (split > 2 && countVisibleChars(tailPart) >= 3) {
    lines[prevIdx] = { tokens: merged.slice(0, split), tight: false }
    lines[lines.length - 1] = { tokens: tailPart, tight: false }
  }
  return lines
}

function buildBodyColumns(
  text: string,
  firstCap: number,
  contCap: number,
  punctStyle: GujiPunctStyle,
  enableInlineJiazhu: boolean,
  indentAll = false,
  indentFirstOnly = false,
): ColumnCell[] {
  const tokens = tokenizeVerticalContent(text, enableInlineJiazhu, punctStyle, contCap * 0.72)
  return splitTokensWithWidowControl(tokens, firstCap, contCap, punctStyle).map((line, index) => ({
    kind: 'body',
    tokens: line.tokens,
    indent: indentAll || (indentFirstOnly && index === 0),
    tight: line.tight,
  }))
}

/** 将附记与另系文字排入整栏「真·双行小字夹注」：每一栏内右行先读、左行续读，末栏均衡折半。 */
function buildJiazhuColumns(noteText: string, subColCap: number, punctStyle: GujiPunctStyle): ColumnCell[] {
  const glyphs = Array.from(noteText)
  if (glyphs.length === 0) return []
  const weights = glyphs.map(ch => glyphVerticalWeight(ch, punctStyle))
  const cells: ColumnCell[] = []
  const chunkCap = subColCap * 2
  let cursor = 0

  while (cursor < glyphs.length) {
    let remainingWeight = 0
    for (let i = cursor; i < glyphs.length; i += 1) remainingWeight += weights[i]

    if (remainingWeight <= chunkCap) {
      const halfTarget = remainingWeight / 2
      let acc = 0
      let splitAt = cursor
      while (splitAt < glyphs.length && acc < halfTarget) {
        acc += weights[splitAt]
        splitAt += 1
      }
      splitAt = findSafeGlyphEnd(glyphs, cursor, splitAt)
      cells.push({
        kind: 'jiazhu',
        rightLine: glyphs.slice(cursor, splitAt).join(''),
        leftLine: glyphs.slice(splitAt).join(''),
      })
      break
    }

    let rightUsed = 0
    let rightEnd = cursor
    while (rightEnd < glyphs.length && rightUsed + weights[rightEnd] <= subColCap) {
      rightUsed += weights[rightEnd]
      rightEnd += 1
    }
    if (rightEnd === cursor) rightEnd += 1
    rightEnd = findSafeGlyphEnd(glyphs, cursor, rightEnd)

    let leftUsed = 0
    let leftEnd = rightEnd
    while (leftEnd < glyphs.length && leftUsed + weights[leftEnd] <= subColCap) {
      leftUsed += weights[leftEnd]
      leftEnd += 1
    }
    if (leftEnd === rightEnd && leftEnd < glyphs.length) leftEnd += 1
    leftEnd = findSafeGlyphEnd(glyphs, rightEnd, leftEnd)

    cells.push({
      kind: 'jiazhu',
      rightLine: glyphs.slice(cursor, rightEnd).join(''),
      leftLine: glyphs.slice(rightEnd, leftEnd).join(''),
    })
    cursor = leftEnd
  }
  return cells
}

/**
 * 仿清刻宗谱行传体例：人物首行顶格起头（古籍空心鱼眼圈 + 粗体名讳），直接续接生平传文，
 * 续行垂足低一格；配偶生卒等注释自动排入行内双行小字夹注，附记与另系排入整栏双行夹注。
 */
function buildPersonCells(
  entry: BookPersonEntry,
  layout: PaperLayout,
  punctStyle: GujiPunctStyle,
  enableInlineJiazhu: boolean,
  clauseOrder?: PublicationBookModel['textRules']['clauseOrder'],
  overrides?: Record<string, string>,
): ColumnCell[] {
  const biography = formatBookPersonBiography(entry, { includeIdentityInProse: true, clauseOrder, overrides })
  const notes = formatBookPersonNotes(entry)

  const cells: ColumnCell[] = []
  const nameGlyphs = Array.from(entry.name)
  const continuationCap = Math.max(11, layout.charsPerCol - 1.9)

  if (biography.startsWith(entry.name) && nameGlyphs.length <= layout.charsPerCol - 4) {
    const tailText = biography.slice(entry.name.length)
    const firstColTailCap = Math.max(3, layout.charsPerCol - nameGlyphs.length * 1.12 - 1.35)
    const tokens = tokenizeVerticalContent(tailText, enableInlineJiazhu, punctStyle, continuationCap * 0.72)
    const wrapped = splitTokensWithWidowControl(tokens, firstColTailCap, continuationCap, punctStyle)
    if (wrapped.length > 0) {
      cells.push({
        kind: 'personLead',
        name: entry.name,
        tokens: wrapped[0].tokens,
        tight: wrapped[0].tight,
      })
      for (let i = 1; i < wrapped.length; i += 1) {
        cells.push({
          kind: 'body',
          tokens: wrapped[i].tokens,
          indent: true,
          tight: wrapped[i].tight,
        })
      }
    } else {
      cells.push({ kind: 'personLead', name: entry.name, tokens: [], tight: false })
    }
  } else {
    cells.push({ kind: 'name', text: entry.name })
    cells.push(
      ...buildBodyColumns(biography, continuationCap, continuationCap, punctStyle, enableInlineJiazhu, true, false),
    )
  }

  for (const note of notes) {
    cells.push(...buildJiazhuColumns(`〔${note}〕`, layout.jiazhuCharsPerSubCol, punctStyle))
  }
  return cells
}

interface FlowUnit {
  volumeLabel: string
  sectionLabel: string
  cells: ColumnCell[]
  newLeafBefore?: boolean
  minRemainingCols?: number
}

function padHalf(cells: ColumnCell[], columnsPerHalf: number): ColumnCell[] {
  if (cells.length >= columnsPerHalf) return cells.slice(0, columnsPerHalf)
  const padded = [...cells]
  while (padded.length < columnsPerHalf) padded.push({ kind: 'empty' })
  return padded
}

function paginateSpreads(units: FlowUnit[], columnsPerHalf: number): LeafSpread[] {
  const leafCapacity = columnsPerHalf * 2
  const spreads: LeafSpread[] = []
  let buffer: ColumnCell[] = []
  let leafVolume = ''
  let leafSections: string[] = []

  const flush = () => {
    if (buffer.length === 0) return
    const rightHalf = padHalf(buffer.slice(0, columnsPerHalf), columnsPerHalf)
    const leftHalf = padHalf(buffer.slice(columnsPerHalf, leafCapacity), columnsPerHalf)
    const uniqueSections = [...new Set(leafSections.filter(Boolean))]
    const earLabel = uniqueSections[0] || leafVolume
    const banxinLabel =
      uniqueSections.length <= 1 ? earLabel : `${uniqueSections[0]}至${uniqueSections[uniqueSections.length - 1]}`
    spreads.push({ earLabel, banxinLabel, rightHalf, leftHalf })
    buffer = []
    leafSections = []
  }

  for (const unit of units) {
    if (unit.cells.length === 0) continue
    if (unit.newLeafBefore && buffer.length > 0) flush()
    const remaining = leafCapacity - buffer.length
    if (buffer.length > 0 && unit.minRemainingCols && remaining < unit.minRemainingCols) flush()
    if (buffer.length > 0 && unit.cells.length <= leafCapacity && buffer.length + unit.cells.length > leafCapacity) {
      flush()
    }

    if (buffer.length === 0) leafVolume = unit.volumeLabel

    let cursor = 0
    while (cursor < unit.cells.length) {
      if (buffer.length === leafCapacity) {
        flush()
        leafVolume = unit.volumeLabel
      }
      leafSections.push(unit.sectionLabel)
      const space = leafCapacity - buffer.length
      buffer.push(...unit.cells.slice(cursor, cursor + space))
      cursor += space
    }
  }
  flush()
  return spreads
}

function rollTitleFontSizePx(title: string, subtitle: string, layout: PaperLayout): number {
  // Reserve the frame, column padding, two gaps, separator, subtitle and breathing room.
  const titleHeightPx =
    (layout.leafHeightMm - layout.topMarginMm - layout.bottomMarginMm - 2.8 - 3.4 - 2.4 - 4.8 - 4 - 4) * (96 / 25.4) -
    Array.from(subtitle).length * layout.fontSizePx * 0.78 * 1.18
  return Math.min(layout.fontSizePx * 0.96, titleHeightPx / (Math.max(1, Array.from(title).length) * 1.5))
}

function renderColumnCell(cell: ColumnCell, layout: PaperLayout): string {
  switch (cell.kind) {
    case 'empty':
      return '<div class="guji-col guji-col--empty" aria-hidden="true"></div>'
    case 'rollHeader':
      return `<div class="guji-col guji-col--roll"><p class="roll-title" style="font-size: ${rollTitleFontSizePx(cell.title, cell.subtitle, layout)}px">${renderVerticalText(cell.title)}</p><span class="roll-sep" aria-hidden="true"></span><p class="roll-sub">${renderVerticalText(cell.subtitle)}</p></div>`
    case 'section':
      return `<div class="guji-col guji-col--section"><div class="section-cartouche"><h2>${renderVerticalText(cell.text)}</h2></div>${cell.sub ? `<span class="section-divider" aria-hidden="true"></span><span class="section-count">${renderVerticalText(cell.sub)}</span>` : ''}</div>`
    case 'personLead':
      return `<div class="guji-col guji-col--lead${cell.tight ? ' guji-col--tight' : ''}"><div class="person-lead-line"><span class="person-mark" aria-hidden="true"></span><h3 class="person-name">${renderVerticalText(cell.name)}</h3><span class="person-tail">${renderVerticalTokens(cell.tokens)}</span></div></div>`
    case 'name':
      return `<div class="guji-col guji-col--name"><span class="person-mark" aria-hidden="true"></span><h3 class="person-name">${renderVerticalText(cell.text)}</h3></div>`
    case 'body':
      return `<div class="guji-col guji-col--body${cell.indent ? ' guji-col--indent' : ''}${cell.tight ? ' guji-col--tight' : ''}"><p>${renderVerticalTokens(cell.tokens)}</p></div>`
    case 'jiazhu':
      return `<div class="guji-col guji-col--jiazhu"><div class="jiazhu-grid"><span class="jiazhu-line">${renderVerticalText(cell.rightLine)}</span><span class="jiazhu-line">${renderVerticalText(cell.leftLine)}</span></div></div>`
    default:
      return ''
  }
}

// 精雕清刻善本双花鱼尾（曲弧燕尾 + 镂空花心 + 细双栏线，上下对称无缝衔接象鼻）
const UPPER_FISH_TAIL = `<svg class="fish-tail fish-tail--upper" viewBox="0 0 48 40" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg"><path fill="none" stroke="currentColor" stroke-width="1.1" d="M0 1.2h48"/><path fill="currentColor" d="M0 3.2h48v18.6c-7.5-3.2-15.4-6.4-24-9.8-8.6 3.4-16.5 6.6-24 9.8V3.2Z"/><path fill="var(--paper)" d="M24 6.2L27.4 9.2L24 12.2L20.6 9.2Z"/><path fill="none" stroke="currentColor" stroke-width="1.35" d="M0.8 26.2C9.2 22.8 16.8 19.6 24 16.6c7.2 3 14.8 6.2 23.2 9.6"/><circle cx="24" cy="22.8" r="1.8" fill="currentColor"/><path fill="none" stroke="currentColor" stroke-width="1" d="M0 31.8h48M0 35.4h48"/></svg>`
const LOWER_FISH_TAIL = `<svg class="fish-tail fish-tail--lower" viewBox="0 0 48 40" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg"><path fill="none" stroke="currentColor" stroke-width="1" d="M0 4.6h48M0 8.2h48"/><circle cx="24" cy="17.2" r="1.8" fill="currentColor"/><path fill="none" stroke="currentColor" stroke-width="1.35" d="M0.8 13.8C9.2 17.2 16.8 20.4 24 23.4c7.2-3 14.8-6.2 23.2-9.6"/><path fill="currentColor" d="M0 36.8h48V18.2c-7.5 3.2-15.4 6.4-24 9.8-8.6-3.4-16.5-6.6-24-9.8v18.6Z"/><path fill="var(--paper)" d="M24 33.8L27.4 30.8L24 27.8L20.6 30.8Z"/><path fill="none" stroke="currentColor" stroke-width="1.1" d="M0 38.8h48"/></svg>`

function renderBanxin(title: string, banxinLabel: string, leafNumber: number, showFishTail: boolean): string {
  const leafChinese = formatChineseNumber(leafNumber)
  return `<aside class="banxin" aria-label="版心">
    <div class="banxin-nose banxin-nose--top" aria-hidden="true"></div>
    ${showFishTail ? UPPER_FISH_TAIL : '<div class="banxin-rule" aria-hidden="true"></div>'}
    <div class="banxin-body">
      <span class="banxin-title">${renderVerticalText(title)}</span>
      <span class="banxin-vol">${renderVerticalText(banxinLabel)}</span>
    </div>
    ${showFishTail ? LOWER_FISH_TAIL : '<div class="banxin-rule" aria-hidden="true"></div>'}
    <div class="banxin-footer">
      <span class="banxin-page">${escapeGujiHtml(leafChinese)}</span>
    </div>
    <div class="banxin-nose banxin-nose--bottom" aria-hidden="true"></div>
  </aside>`
}

function renderBookEar(earLabel: string): string {
  const glyphs = Array.from(earLabel)
  const earText = glyphs.length > 4 ? glyphs.slice(0, 4).join('') : earLabel
  return `<div class="book-ear" aria-hidden="true"><span>${renderVerticalText(earText)}</span></div>`
}

function renderSealStamp(label: string): string {
  const chars = Array.from(label)
  if (chars.length === 4) {
    // 篆韵朱文 2×2 方印：厚印边 + 中界细线 + 长方篆刻满格结体（右列前二字，左列后二字）
    return `<svg class="cover-stamp cover-stamp--square" viewBox="0 0 72 72" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">
      <rect x="3" y="3" width="66" height="66" rx="1.8" fill="var(--paper)" stroke="currentColor" stroke-width="4.2"/>
      <line x1="36" y1="6.5" x2="36" y2="65.5" stroke="currentColor" stroke-width="1.05" opacity="0.55"/>
      <g transform="translate(51.5, 22) scale(0.82, 1.16)"><text x="0" y="7.5" text-anchor="middle" class="seal-ch">${escapeGujiHtml(chars[0])}</text></g>
      <g transform="translate(51.5, 51) scale(0.82, 1.16)"><text x="0" y="7.5" text-anchor="middle" class="seal-ch">${escapeGujiHtml(chars[1])}</text></g>
      <g transform="translate(20.5, 22) scale(0.82, 1.16)"><text x="0" y="7.5" text-anchor="middle" class="seal-ch">${escapeGujiHtml(chars[2])}</text></g>
      <g transform="translate(20.5, 51) scale(0.82, 1.16)"><text x="0" y="7.5" text-anchor="middle" class="seal-ch">${escapeGujiHtml(chars[3])}</text></g>
    </svg>`
  }
  return `<div class="cover-stamp" aria-hidden="true"><span>${escapeGujiHtml(label)}</span></div>`
}

function coverTitleSizeClass(title: string): string {
  const len = Array.from(title).length
  if (len <= 6) return 'cover-title--xl'
  if (len <= 9) return 'cover-title--lg'
  if (len <= 13) return 'cover-title--md'
  return 'cover-title--sm'
}

function renderCoverLeaf(model: PublicationBookModel, generatedDate: string, customSealText?: string): string {
  const hallOrOrigin = model.preface?.hallName || model.preface?.ancestralOrigin
  const cleanedSeal = customSealText?.trim()
  const sealLabel = cleanedSeal ? cleanedSeal : model.preface?.hallName ? `${model.preface.hallName}印` : '归源藏版'
  const colophon = hallOrOrigin ? `${hallOrOrigin}藏版` : '合族重修藏版'
  const chineseDate = formatGujiChineseDate(generatedDate)
  const revisionText = formatGujiRevision(model.revision)
  const titleClass = coverTitleSizeClass(model.title)

  return `<section class="book-leaf book-leaf--cover" aria-label="封面书牌叶">
  <div class="leaf-outer leaf-outer--cover">
    <div class="leaf-inner leaf-inner--cover">
      <div class="cover-panel cover-panel--left">
        <p class="cover-colophon">${renderVerticalText(colophon)}</p>
        ${renderSealStamp(sealLabel)}
      </div>
      <div class="cover-panel cover-panel--center">
        <div class="cover-title-group">
          <h1 class="cover-title ${titleClass}">${renderVerticalText(model.title)}</h1>
          ${model.subtitle ? `<span class="cover-subtitle-rule" aria-hidden="true"></span><p class="cover-subtitle">${renderVerticalText(model.subtitle)}</p>` : ''}
        </div>
      </div>
      <div class="cover-panel cover-panel--right">
        <p class="cover-meta">${renderVerticalText(chineseDate)}</p>
        <p class="cover-meta cover-meta--rev">${renderVerticalText(revisionText)}</p>
        ${model.preface?.ancestralOrigin ? `<p class="cover-meta cover-meta--origin">${renderVerticalText(model.preface.ancestralOrigin)}</p>` : ''}
      </div>
    </div>
  </div>
</section>`
}

export function buildGujiBookFromModel(model: PublicationBookModel, options: GujiBookOptions = {}): GujiBookResult {
  const layout = PAPER_LAYOUT[options.paper === 'b5' ? 'b5' : 'a4']
  const style: GujiBorderStyle =
    options.style === 'wusilan' || options.style === 'lanyin' ? options.style : 'zhusilan'
  const paperTone: GujiPaperTone =
    options.paperTone === 'xuan' || options.paperTone === 'bamboo' ? options.paperTone : 'white'
  const paperColor = paperTone === 'xuan' ? '#f8f2e4' : paperTone === 'bamboo' ? '#f2e6c9' : '#ffffff'
  const fontKey: GujiFontStyle =
    options.font === 'songti' || options.font === 'kaiti' || options.font === 'fangsong' ? options.font : 'fangsong'
  const punctStyle: GujiPunctStyle = options.punctStyle === 'ink' ? 'ink' : 'zhudian'
  const fontPreset = FONT_PRESETS[fontKey]
  const showFishTail = options.showFishTail !== false
  const enableInlineJiazhu = options.inlineJiazhu !== false
  const showFoldGuide = Boolean(options.showFoldGuide)

  const palette =
    style === 'wusilan'
      ? {
          rule: '#21201d',
          ruleSoft: 'rgba(33, 32, 29, 0.56)',
          ink: '#151412',
          note: '#46433d',
          stamp: '#a3261e',
          cartoucheBg: '#21201d',
        }
      : style === 'lanyin'
        ? {
            rule: '#1e3a5f',
            ruleSoft: 'rgba(30, 58, 95, 0.48)',
            ink: '#142030',
            note: '#3b4e63',
            stamp: '#a3261e',
            cartoucheBg: '#1e3a5f',
          }
        : {
            rule: '#9c251e',
            ruleSoft: 'rgba(156, 37, 30, 0.52)',
            ink: '#161412',
            note: '#47423c',
            stamp: '#a3261e',
            cartoucheBg: '#96221b',
          }

  const now = new Date()
  const generatedDate = options.generatedDate ?? `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`

  const units: FlowUnit[] = []
  const prefaceIndentCap = Math.max(11, layout.charsPerCol - 1.9)
  const prefaceFullCap = Math.max(12, layout.charsPerCol - 0.6)
  const clauseOrder = model.textRules?.clauseOrder

  for (const sectionId of orderedEnabledSectionIds(model.sections)) {
    if (sectionId === 'preface' && model.preface) {
      const { description, hallName, ancestralOrigin, familyMotto, revisionNotes } = model.preface
      const prefaceCells: ColumnCell[] = [{ kind: 'section', text: '谱序' }]
      if (description) {
        prefaceCells.push(
          ...buildBodyColumns(description, prefaceIndentCap, prefaceFullCap, punctStyle, false, false, true),
        )
      }
      const identityLines = [
        ...(hallName !== undefined ? [`堂号：${hallName}`] : []),
        ...(ancestralOrigin !== undefined ? [`原籍：${ancestralOrigin}`] : []),
        ...(familyMotto !== undefined ? [`家训：${familyMotto}`] : []),
      ]
      for (const line of identityLines) {
        prefaceCells.push(...buildBodyColumns(line, prefaceIndentCap, prefaceIndentCap, punctStyle, false, true, false))
      }
      if (revisionNotes) {
        prefaceCells.push(
          ...buildJiazhuColumns(`〔修订说明：${revisionNotes}〕`, layout.jiazhuCharsPerSubCol, punctStyle),
        )
      }
      units.push({ volumeLabel: '谱序', sectionLabel: '谱序', cells: prefaceCells, newLeafBefore: true })
    } else if (sectionId === 'biographies') {
      let startedLineage = false
      for (const generation of model.generations) {
        const countLabel = `凡${formatChineseNumber(generation.entries.length)}人`
        const firstEntryCells = generation.entries[0]
          ? buildPersonCells(
              generation.entries[0],
              layout,
              punctStyle,
              enableInlineJiazhu,
              clauseOrder,
              model.personOverrides,
            )
          : []
        const leadCells: ColumnCell[] = [
          ...(!startedLineage ? [{ kind: 'rollHeader' as const, title: model.title, subtitle: '世系传略' }] : []),
          { kind: 'section', text: generation.chineseLabel, sub: countLabel },
          ...firstEntryCells,
        ]
        units.push({
          volumeLabel: '世系传略',
          sectionLabel: generation.chineseLabel,
          cells: leadCells,
          newLeafBefore: !startedLineage,
          minRemainingCols: Math.min(leadCells.length, 3),
        })
        startedLineage = true

        for (let index = 1; index < generation.entries.length; index += 1) {
          units.push({
            volumeLabel: '世系传略',
            sectionLabel: generation.chineseLabel,
            cells: buildPersonCells(
              generation.entries[index],
              layout,
              punctStyle,
              enableInlineJiazhu,
              clauseOrder,
              model.personOverrides,
            ),
          })
        }
      }
    } else if (sectionId === 'marriedOut' && model.marriedOutGenerations.length > 0) {
      let startedAppendix = false
      for (const section of model.marriedOutGenerations) {
        const countLabel = `凡${formatChineseNumber(section.entries.length)}人`
        const firstCells = section.entries[0]
          ? buildPersonCells(
              section.entries[0],
              layout,
              punctStyle,
              enableInlineJiazhu,
              clauseOrder,
              model.personOverrides,
            )
          : []
        const label = startedAppendix ? section.chineseLabel : `外嫁支录·${section.chineseLabel}`
        units.push({
          volumeLabel: '外嫁支录',
          sectionLabel: '外嫁支录',
          cells: [{ kind: 'section', text: label, sub: countLabel }, ...firstCells],
          newLeafBefore: !startedAppendix,
          minRemainingCols: Math.min(firstCells.length + 1, 3),
        })
        startedAppendix = true
        for (let index = 1; index < section.entries.length; index += 1) {
          units.push({
            volumeLabel: '外嫁支录',
            sectionLabel: '外嫁支录',
            cells: buildPersonCells(
              section.entries[index],
              layout,
              punctStyle,
              enableInlineJiazhu,
              clauseOrder,
              model.personOverrides,
            ),
          })
        }
      }
    } else if (sectionId === 'others' && model.otherEntries.length > 0) {
      const countLabel = `凡${formatChineseNumber(model.otherEntries.length)}人`
      const firstOtherCells = buildPersonCells(
        model.otherEntries[0],
        layout,
        punctStyle,
        enableInlineJiazhu,
        clauseOrder,
        model.personOverrides,
      )
      units.push({
        volumeLabel: '其他人物',
        sectionLabel: '其他人物',
        cells: [{ kind: 'section', text: '其他人物', sub: countLabel }, ...firstOtherCells],
        newLeafBefore: true,
      })
      for (let index = 1; index < model.otherEntries.length; index += 1) {
        units.push({
          volumeLabel: '其他人物',
          sectionLabel: '其他人物',
          cells: buildPersonCells(
            model.otherEntries[index],
            layout,
            punctStyle,
            enableInlineJiazhu,
            clauseOrder,
            model.personOverrides,
          ),
        })
      }
    }
  }

  const layoutMode: GujiLayoutMode = options.layoutMode === 'single' ? 'single' : 'spread'
  const isSingle = layoutMode === 'single'
  const singlePageWidthMm = options.paper === 'b5' ? 154 : 182
  const singlePageHeightMm = options.paper === 'b5' ? 224 : 266
  const pageWidthMm = isSingle ? singlePageWidthMm : layout.leafWidthMm
  const pageHeightMm = isSingle ? singlePageHeightMm : layout.leafHeightMm
  const spreads = paginateSpreads(units, layout.columnsPerHalf)
  const singlePages: { earLabel: string; cells: ColumnCell[] }[] = []
  if (isSingle) {
    for (const spread of spreads) {
      if (spread.rightHalf.some(cell => cell.kind !== 'empty')) {
        singlePages.push({ earLabel: spread.earLabel, cells: spread.rightHalf })
      }
      if (spread.leftHalf.some(cell => cell.kind !== 'empty')) {
        singlePages.push({ earLabel: spread.earLabel, cells: spread.leftHalf })
      }
    }
  }
  const cover = isBookSectionEnabled(model.sections, 'cover')
    ? renderCoverLeaf(model, generatedDate, options.sealText)
    : ''
  const body = isSingle
    ? singlePages
        .map((page, index) => {
          const pageNum = formatChineseNumber(index + 1)
          return `<section class="book-leaf book-leaf--single" aria-label="${escapeGujiHtml(page.earLabel)}第${pageNum}页">
  ${renderBookEar(page.earLabel)}
  <div class="leaf-outer">
    <div class="leaf-inner leaf-inner--single">
      <div class="half-leaf half-leaf--single">${page.cells.map(cell => renderColumnCell(cell, layout)).join('')}</div>
    </div>
  </div>
  <div class="single-page-foot"><span>${escapeGujiHtml(model.title)}</span><span class="single-page-num">第 ${pageNum} 页</span></div>
</section>`
        })
        .join('\n')
    : spreads
        .map((spread, index) => {
          const leafNum = index + 1
          // DOM 严格按中文阅读顺序排列（右半叶 → 版心 → 左半叶），CSS Grid 定位左右对称
          return `<section class="book-leaf" aria-label="${escapeGujiHtml(spread.earLabel)}书叶">
  ${renderBookEar(spread.earLabel)}
  <div class="leaf-outer">
    <div class="leaf-inner">
      <div class="half-leaf half-leaf--right">${spread.rightHalf.map(cell => renderColumnCell(cell, layout)).join('')}</div>
      ${renderBanxin(model.title, spread.banxinLabel, leafNum, showFishTail)}
      <div class="half-leaf half-leaf--left">${spread.leftHalf.map(cell => renderColumnCell(cell, layout)).join('')}</div>
    </div>
  </div>
</section>`
        })
        .join('\n')

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeGujiHtml(model.title)} · 古籍竖排</title>
<style>
:root {
  --rule: ${palette.rule};
  --rule-soft: ${palette.ruleSoft};
  --ink: ${palette.ink};
  --note: ${palette.note};
  --stamp: ${palette.stamp};
  --cartouche-bg: ${palette.cartoucheBg};
  --paper: ${paperColor};
  --paper-stage: #f2f3f5;
  --font-body: ${fontPreset.body};
  --font-display: ${fontPreset.display};
  --font-name: ${fontPreset.nameFont};
  --font-accent: ${fontPreset.accent};
  --leaf-width: ${pageWidthMm}mm;
  --leaf-height: ${pageHeightMm}mm;
  --leaf-zoom: 1;
}
* { box-sizing: border-box; }
html { color-scheme: light; background: var(--paper-stage); }
body {
  margin: 0;
  padding: 20px 16px 32px;
  color: var(--ink);
  background: var(--paper-stage);
  font-family: var(--font-body);
  font-size: ${layout.fontSizePx}px;
  font-weight: ${fontPreset.bodyWeight};
  font-feature-settings: "vert" 1, "vhal" 1;
  text-rendering: geometricPrecision;
}
.v-num {
  text-orientation: upright;
  font-family: var(--font-display);
  font-variant-numeric: lining-nums tabular-nums;
  font-size: 0.84em;
  letter-spacing: 0.02em;
}
.v-dash {
  position: relative;
  display: inline-block;
  inline-size: 0.65em;
  color: transparent;
  text-orientation: upright;
}
.v-dash::after {
  content: "·";
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--rule);
  opacity: 0.72;
  font-family: var(--font-display);
}
.v-zero {
  font-family: var(--font-display);
}
.v-space {
  display: inline-block;
  inline-size: 0.24em;
  overflow: hidden;
}
.v-punc {
  font-feature-settings: "vert" 1, "vhal" 1;
}
body[data-punct-style="zhudian"] .guji-col--lead .v-punc--stop,
body[data-punct-style="zhudian"] .guji-col--body .v-punc--stop,
body[data-punct-style="zhudian"] .guji-col--lead .v-punc--pause,
body[data-punct-style="zhudian"] .guji-col--body .v-punc--pause {
  display: inline-block;
  color: var(--stamp);
  font-family: var(--font-display);
  font-size: 0.76em;
  inline-size: 0.46em;
  line-height: 1;
  transform: translateX(0.15em);
}
body[data-punct-style="zhudian"] .guji-col--lead .v-punc--colon,
body[data-punct-style="zhudian"] .guji-col--body .v-punc--colon {
  display: inline-block;
  color: var(--stamp);
  font-family: var(--font-display);
  font-size: 0.78em;
  inline-size: 0.68em;
  line-height: 1;
  transform: translateX(0.05em);
}
body[data-punct-style="zhudian"] .jiazhu-line .v-punc {
  color: var(--stamp);
  opacity: 0.86;
}

/* 行内双行小字夹注（右先左后双轨内嵌于正文单栏内） */
.inline-jiazhu {
  display: inline-flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 0.08em;
  vertical-align: middle;
  margin-inline: 0.14em;
  color: var(--note);
}
.ij-sub {
  display: block;
  font-size: 0.54em;
  font-weight: ${fontPreset.bodyWeight};
  line-height: 1.06;
  letter-spacing: 0.02em;
  white-space: nowrap;
}
body[data-punct-style="zhudian"] .ij-sub .v-punc {
  display: inline;
  font-size: 1em;
  inline-size: auto;
  transform: none;
  color: var(--stamp);
  opacity: 0.85;
}

.book-leaf {
  position: relative;
  width: var(--leaf-width);
  height: var(--leaf-height);
  zoom: var(--leaf-zoom);
  margin: 0 auto 24px;
  padding: ${layout.topMarginMm}mm ${layout.sideMarginMm}mm ${layout.bottomMarginMm}mm;
  background-color: var(--paper);
  background-image: linear-gradient(
    90deg,
    transparent 47.4%,
    rgba(15, 23, 42, 0.028) 49.55%,
    rgba(255, 255, 255, 0.7) 50%,
    rgba(15, 23, 42, 0.028) 50.45%,
    transparent 52.6%
  );
  box-shadow: 0 6px 24px rgba(15, 23, 42, 0.075), 0 1px 4px rgba(15, 23, 42, 0.05), 0 0 0 1px rgba(15, 23, 42, 0.06);
  overflow: hidden;
  break-before: page;
  break-inside: avoid;
}
.book-leaf--cover { background-image: none; }
.book-leaf:first-child { break-before: auto; }

/* 书耳（明清善本紧贴右上方外框的小标） */
.book-ear {
  position: absolute;
  top: ${layout.topMarginMm}mm;
  left: calc(100% - ${layout.sideMarginMm}mm);
  width: 5.2mm;
  max-height: 24mm;
  padding: 1.8mm 0.4mm;
  border: 0.75px solid var(--rule-soft);
  border-left: 0;
  background: var(--paper);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--rule);
  pointer-events: none;
}
.book-ear span {
  writing-mode: vertical-rl;
  text-orientation: mixed;
  font-family: var(--font-accent);
  font-size: 9.5px;
  font-weight: 500;
  letter-spacing: 0.14em;
  line-height: 1;
}

/* 四周双边版框（外粗内细，比例克制） */
.leaf-outer {
  width: 100%;
  height: 100%;
  padding: 2px;
  border: 2.2px solid var(--rule);
  overflow: hidden;
}
.leaf-inner {
  position: relative;
  display: grid;
  grid-template-columns: 1fr ${layout.banxinWidthMm}mm 1fr;
  width: 100%;
  height: 100%;
  border: 0.75px solid var(--rule);
  overflow: hidden;
}
.half-leaf {
  display: flex;
  flex-direction: row-reverse;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  grid-row: 1;
}
.half-leaf--left { grid-column: 1; }
.half-leaf--right { grid-column: 3; }

.guji-col {
  flex: 1 1 0;
  min-width: 0;
  height: 100%;
  padding: 3mm 0 2.4mm;
  border-left: 0.6px solid var(--rule-soft);
  writing-mode: vertical-rl;
  text-orientation: mixed;
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: flex-start;
  overflow: hidden;
}
.half-leaf .guji-col:last-child { border-left: 0; }
.guji-col--empty { pointer-events: none; }

/* 卷端题行（开卷首栏） */
.guji-col--roll {
  padding-top: 3.4mm;
  gap: 2.4mm;
}
.roll-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 0.96em;
  font-weight: 700;
  letter-spacing: 0.14em;
  line-height: 1.1;
  color: var(--ink);
  white-space: nowrap;
}
.roll-sep {
  display: block;
  width: 0.75px;
  height: 4mm;
  background: var(--rule-soft);
  flex-shrink: 0;
}
.roll-sub {
  margin: 0;
  flex-shrink: 0;
  white-space: nowrap;
  font-family: var(--font-accent);
  font-size: 0.78em;
  font-weight: 500;
  letter-spacing: 0.18em;
  line-height: 1.1;
  color: var(--rule);
}

/* 卷首 / 世次双线阴文书牌 */
.guji-col--section {
  gap: 2.2mm;
  padding-top: 3mm;
}
.section-cartouche {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 2.4mm 1.1mm;
  background: var(--cartouche-bg);
  color: #ffffff;
  outline: 0.7px solid var(--rule);
  outline-offset: 1.3px;
  box-shadow: inset 0 0 0 0.7px rgba(255, 255, 255, 0.42);
}
.section-cartouche h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 0.86em;
  font-weight: 700;
  letter-spacing: 0.2em;
  line-height: 1;
}
.section-divider {
  display: block;
  width: 0.65px;
  height: 3mm;
  background: var(--rule-soft);
  flex-shrink: 0;
}
.section-count {
  color: var(--rule);
  font-family: var(--font-accent);
  font-size: 0.68em;
  font-weight: 500;
  letter-spacing: 0.14em;
  line-height: 1.15;
}

/* 人物首行（古籍空心鱼眼圈 + 粗体名讳 + 续接传文） */
.guji-col--lead {
  padding-top: 3mm;
}
.person-lead-line {
  margin: 0;
  font-size: 1em;
  font-weight: ${fontPreset.bodyWeight};
  line-height: 1.1;
  letter-spacing: ${fontPreset.letterSpacingEm}em;
  white-space: nowrap;
}
.person-mark {
  display: inline-block;
  width: 0.44em;
  height: 0.44em;
  margin-bottom: 0.3em;
  border: 1.4px solid var(--rule);
  border-radius: 50%;
  background: var(--paper);
  vertical-align: middle;
}
.person-name {
  display: inline;
  margin: 0;
  font-family: var(--font-name);
  font-size: 1.02em;
  font-weight: ${fontPreset.nameWeight};
  letter-spacing: 0.08em;
  color: var(--ink);
}
.person-tail {
  font-weight: ${fontPreset.bodyWeight};
  color: var(--ink);
}
.guji-col--name {
  gap: 1.8mm;
  padding-top: 3mm;
}
.guji-col--name .person-mark {
  margin-bottom: 0;
  flex-shrink: 0;
}

/* 正文、垂足低一格续行与防孤字微紧排 */
.guji-col--body p {
  margin: 0;
  font-size: 1em;
  font-weight: ${fontPreset.bodyWeight};
  line-height: 1.1;
  letter-spacing: ${fontPreset.letterSpacingEm}em;
  white-space: nowrap;
}
.guji-col--indent { padding-top: ${layout.indentMm}mm; }
.guji-col--tight .person-lead-line,
.guji-col--tight p { letter-spacing: 0.012em; }

/* 整栏双行小字夹注（用于附记、另系归属与修订说明） */
.guji-col--jiazhu {
  padding: ${layout.indentMm}mm 0.6mm 2.4mm;
  writing-mode: horizontal-tb;
  display: block;
}
.jiazhu-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  direction: rtl;
  width: 100%;
  height: 100%;
  gap: 0.3mm;
}
.jiazhu-line {
  writing-mode: vertical-rl;
  text-orientation: mixed;
  direction: ltr;
  justify-self: center;
  color: var(--note);
  font-size: ${layout.noteFontSizePx}px;
  font-weight: ${fontPreset.bodyWeight};
  line-height: 1.1;
  letter-spacing: ${fontPreset.jiazhuSpacingEm}em;
  white-space: nowrap;
  overflow: hidden;
}

/* 居中版心（黑口粗象鼻 + 精雕双花鱼尾 + 书题卷次叶码） */
.banxin {
  position: relative;
  grid-column: 2;
  grid-row: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  height: 100%;
  border-left: 0.85px solid var(--rule);
  border-right: 0.85px solid var(--rule);
  color: var(--rule);
  overflow: hidden;
}${
  showFoldGuide
    ? `
.banxin::after {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  border-left: 0.8px dashed var(--rule-soft);
  pointer-events: none;
}`
    : ''
}
.banxin-nose {
  width: 3.4px;
  background: var(--rule);
  flex-shrink: 0;
}
.banxin-nose--top { height: 10mm; }
.banxin-nose--bottom { height: 7.5mm; }
.banxin-rule {
  width: 100%;
  height: 0;
  border-top: 1.3px solid var(--rule);
  margin: 1.8mm 0;
  flex-shrink: 0;
}
.fish-tail {
  width: 100%;
  height: 8.4mm;
  flex-shrink: 0;
  display: block;
}
.banxin-body {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  padding: 3.8mm 0 3.2mm;
  min-height: 0;
  overflow: hidden;
}
.banxin-title,
.banxin-vol,
.banxin-page {
  writing-mode: vertical-rl;
  text-orientation: mixed;
  line-height: 1.12;
}
.banxin-title {
  font-family: var(--font-display);
  font-size: 12.5px;
  font-weight: 700;
  letter-spacing: 0.16em;
  max-height: 62%;
  overflow: hidden;
}
.banxin-vol {
  font-family: var(--font-accent);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.14em;
}
.banxin-footer {
  padding: 2.2mm 0 1.8mm;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.banxin-page {
  font-family: var(--font-display);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.12em;
}

/* 极简清刻三栏牌记扉叶（去繁琐角饰 + 双线题签栏 + 篆韵朱文方印） */
.leaf-inner--cover {
  position: relative;
  display: grid;
  grid-template-columns: 1fr 1.24fr 1fr;
  grid-template-rows: minmax(0, 1fr);
  width: 100%;
  height: 100%;
  border: 0.75px solid var(--rule);
  overflow: hidden;
}
.cover-panel {
  display: flex;
  height: 100%;
  min-height: 0;
  min-width: 0;
  padding: 11mm 6.5mm;
  position: relative;
  overflow: hidden;
}
.cover-panel--left {
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 5mm;
  padding-bottom: 13mm;
  border-right: 2.6px double var(--rule-soft);
}
.cover-panel--center {
  align-items: center;
  justify-content: center;
  padding: 10mm 7mm;
  border-right: 2.6px double var(--rule-soft);
}
.cover-panel--right {
  flex-direction: row-reverse;
  align-items: flex-start;
  justify-content: center;
  gap: 4.8mm;
  padding-top: 14mm;
}
.cover-title-group {
  display: flex;
  flex-direction: row-reverse;
  align-items: center;
  justify-content: center;
  gap: 4.5mm;
  max-height: 100%;
  overflow: hidden;
}
.cover-title {
  margin: 0;
  writing-mode: vertical-rl;
  text-orientation: mixed;
  font-family: var(--font-display);
  color: var(--ink);
  font-weight: 700;
  line-height: 1.16;
  max-height: 100%;
  overflow: hidden;
}
.cover-title--xl { font-size: 38px; letter-spacing: 0.24em; }
.cover-title--lg { font-size: 30px; letter-spacing: 0.16em; }
.cover-title--md { font-size: 25px; letter-spacing: 0.1em; }
.cover-title--sm { font-size: 20px; letter-spacing: 0.06em; }
.cover-subtitle-rule {
  display: block;
  width: 0.65px;
  height: 36mm;
  background: var(--rule-soft);
  flex-shrink: 0;
}
.cover-subtitle {
  margin: 0;
  writing-mode: vertical-rl;
  text-orientation: mixed;
  font-family: var(--font-accent);
  color: var(--rule);
  font-size: 16px;
  font-weight: 500;
  letter-spacing: 0.18em;
  line-height: 1.3;
  max-height: 90%;
  overflow: hidden;
}
.cover-meta,
.cover-colophon {
  margin: 0;
  writing-mode: vertical-rl;
  text-orientation: mixed;
  font-family: var(--font-body);
  color: var(--ink);
  font-size: 15px;
  font-weight: ${fontPreset.bodyWeight};
  letter-spacing: 0.18em;
  line-height: 1.4;
  max-height: 100%;
  overflow: hidden;
}
.cover-meta--rev { color: var(--rule); font-family: var(--font-display); font-weight: 700; }
.cover-meta--origin { color: var(--note); font-size: 14px; }
.cover-colophon { font-family: var(--font-display); font-size: 15.5px; font-weight: 500; letter-spacing: 0.2em; }
.cover-stamp {
  flex-shrink: 0;
  padding: 1.8mm 1.6mm;
  border: 1.8px solid var(--stamp);
  border-radius: 2px;
  color: var(--stamp);
  background: #ffffff;
}
.cover-stamp span {
  display: block;
  writing-mode: vertical-rl;
  text-orientation: mixed;
  font-family: "STLiti", "STXinwei", "STZhongsong", "Noto Serif SC", ${EXT_B_SERIF_FALLBACK};
  font-size: 12.5px;
  font-weight: 700;
  letter-spacing: 0.12em;
  line-height: 1.05;
}
.cover-stamp--square {
  display: block;
  width: 14.5mm;
  height: 14.5mm;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--stamp);
}
.cover-stamp--square .seal-ch {
  fill: currentColor;
  font-family: "STLiti", "STXinwei", "STZhongsong", "Noto Serif SC", ${EXT_B_SERIF_FALLBACK};
  font-size: 23.5px;
  font-weight: 700;
}

.book-leaf--single {
  display: flex;
  flex-direction: column;
}
.book-leaf--single .leaf-outer {
  flex: 1 1 auto;
  min-height: 0;
}
.leaf-inner--single {
  display: flex;
  width: 100%;
  height: 100%;
}
.half-leaf--single {
  width: 100%;
  height: 100%;
}
.single-page-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 3.2mm;
  padding: 0 1mm;
  font-family: var(--font-display);
  font-size: 9.5px;
  letter-spacing: 0.14em;
  color: var(--note);
}
.single-page-num {
  color: var(--rule);
}
@page { size: ${layout.name} ${isSingle ? 'portrait' : 'landscape'}; margin: 12mm; }
@media screen and (max-width: 1020px) { :root { --leaf-zoom: 0.84; } }
@media screen and (max-width: 820px) { :root { --leaf-zoom: 0.62; } }
@media screen and (max-width: 560px) { :root { --leaf-zoom: 0.4; } }
@media print {
  :root { --paper: #ffffff; --paper-stage: #ffffff; --leaf-zoom: 1; }
  html, body { margin: 0; padding: 0; background: #ffffff; }
  body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  .book-leaf {
    margin: 0;
    zoom: 1 !important;
    background-image: none;
    background-color: #ffffff;
    box-shadow: none;
    break-before: page;
    break-inside: avoid;
  }
  .book-leaf:first-child { break-before: auto; }
}
</style>
</head>
<body data-border-style="${style}" data-font-style="${fontKey}" data-punct-style="${punctStyle}" data-inline-jiazhu="${enableInlineJiazhu ? 'on' : 'off'}" data-layout-mode="${layoutMode}">
${cover}
${body}
</body>
</html>
`
  const pageCount = (isSingle ? singlePages.length : spreads.length) + (cover ? 1 : 0)
  return { html, leafCount: pageCount }
}

export function buildGujiHtmlFromBookModel(model: PublicationBookModel, options: GujiBookOptions = {}): string {
  return buildGujiBookFromModel(model, options).html
}

export function buildPublicationGujiHtml(data: PublicationData, options?: GujiBookOptions): string {
  return buildGujiHtmlFromBookModel(buildPublicationBookModel(data, options), options)
}
