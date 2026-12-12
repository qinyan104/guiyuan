import type { PublicationData } from '../../types/family'
import {
  type BookModelOptions,
  type BookPersonEntry,
  buildPublicationBookModel,
  formatBookPersonBiography,
  formatBookPersonNotes,
  formatChineseNumber,
  type PublicationBookModel,
} from './bookModel'

export type GujiBorderStyle = 'zhusilan' | 'wusilan'
export type GujiPaperSize = 'a4' | 'b5'
export type GujiFontStyle = 'fangsong' | 'songti' | 'kaiti'
export type GujiPunctStyle = 'zhudian' | 'ink'

export interface GujiBookOptions extends BookModelOptions {
  style?: GujiBorderStyle
  paper?: GujiPaperSize
  font?: GujiFontStyle
  punctStyle?: GujiPunctStyle
  showFishTail?: boolean
  generatedDate?: string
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
 * - 阿拉伯数字与连字符直立排布，避免横躺变形
 * - 汉字「〇」指定宋体族兜底，规避部分楷体缺字错位
 * - 句读标点按「句止 / 顿逗 / 分冒」分类包裹语义 span，支持朱批句读与墨色竖排两套光学排版
 * - 全程保留原始 textContent 不变且严格转义，杜绝任何 XSS 风险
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

type ColumnCell =
  | { kind: 'empty' }
  | { kind: 'rollHeader'; title: string; subtitle: string }
  | { kind: 'section'; text: string; sub?: string }
  | { kind: 'personLead'; name: string; tail: string }
  | { kind: 'name'; text: string }
  | { kind: 'body'; text: string; indent: boolean }
  | { kind: 'jiazhu'; rightLine: string; leftLine: string }

interface LeafSpread {
  volumeLabel: string
  rightHalf: ColumnCell[]
  leftHalf: ColumnCell[]
}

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
    body: '"STFangsong", "FangSong_GB2312", "FangSong", "Noto Serif SC", "Songti SC", serif',
    display: '"STZhongsong", "Noto Serif SC", "Songti SC", "STSong", serif',
    nameFont: '"STZhongsong", "Noto Serif SC", "Songti SC", "STSong", serif',
    accent: '"STKaiti", "Kaiti SC", "KaiTi", "STFangsong", serif',
    bodyWeight: 500,
    nameWeight: 700,
    letterSpacingEm: 0.09,
    jiazhuSpacingEm: 0.04,
  },
  songti: {
    body: '"STZhongsong", "Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "SimSun", serif',
    display: '"STZhongsong", "Noto Serif SC", "Songti SC", "STSong", serif',
    nameFont: '"STZhongsong", "Noto Serif SC", "Songti SC", "STSong", serif',
    accent: '"STKaiti", "Kaiti SC", "KaiTi", "Noto Serif SC", serif',
    bodyWeight: 400,
    nameWeight: 700,
    letterSpacingEm: 0.09,
    jiazhuSpacingEm: 0.04,
  },
  kaiti: {
    body: '"STKaiti", "Kaiti SC", "KaiTi", "Noto Serif SC", "Songti SC", serif',
    display: '"STZhongsong", "STKaiti", "Noto Serif SC", "Songti SC", serif',
    nameFont: '"STKaiti", "Kaiti SC", "KaiTi", "Noto Serif SC", serif',
    accent: '"STKaiti", "Kaiti SC", "KaiTi", "Noto Serif SC", serif',
    bodyWeight: 500,
    nameWeight: 700,
    letterSpacingEm: 0.08,
    jiazhuSpacingEm: 0.03,
  },
}

const PAPER_LAYOUT = {
  a4: {
    name: 'A4',
    leafWidthMm: 248,
    leafHeightMm: 182,
    topMarginMm: 20,
    bottomMarginMm: 9.5,
    sideMarginMm: 9,
    banxinWidthMm: 14.5,
    columnsPerHalf: 10,
    fontSizePx: 18,
    noteFontSizePx: 11,
    charsPerCol: 22,
    jiazhuCharsPerSubCol: 32,
  },
  b5: {
    name: 'B5',
    leafWidthMm: 214,
    leafHeightMm: 154,
    topMarginMm: 16.5,
    bottomMarginMm: 8,
    sideMarginMm: 7.5,
    banxinWidthMm: 13,
    columnsPerHalf: 9,
    fontSizePx: 15.8,
    noteFontSizePx: 9.8,
    charsPerCol: 20,
    jiazhuCharsPerSubCol: 28,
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
  if (HALF_HEIGHT_PUNCT.has(ch)) return punctStyle === 'zhudian' ? 0.58 : 1.02
  if (COLON_PUNCT.has(ch)) return punctStyle === 'zhudian' ? 0.78 : 1.02
  if (BRACKET_PUNCT.has(ch)) return 0.96
  if (ch === ' ') return 0.36
  if (/^\d$/.test(ch)) return 0.74
  if (ch === '-') return 0.58
  return 1.05
}

/** 避免把四字汉字纪年（如「一八八二年」）从中间截断分列。 */
function findSafeLineEnd(glyphs: string[], start: number, tentativeEnd: number): number {
  let end = tentativeEnd
  if (end >= glyphs.length) return glyphs.length

  // 先把禁放行首的闭标点吸纳到本行末尾
  while (end < glyphs.length && NO_LINE_START.has(glyphs[end])) end += 1
  if (end >= glyphs.length) return glyphs.length

  // 行尾不孤留开括号
  while (end > start + 2 && NO_LINE_END.has(glyphs[end - 1])) end -= 1

  // 四位汉字纪年保护：若断点落入 [〇-九]{4}年 内部，将断点前移至纪年首字之前
  const minKeep = start + Math.max(4, Math.floor((end - start) * 0.6))
  for (let offset = 1; offset <= 3; offset += 1) {
    const yearStart = end - offset
    if (yearStart >= minKeep && yearStart + 3 < glyphs.length) {
      const isFourDigits =
        CHINESE_DIGIT_CHAR.has(glyphs[yearStart]) &&
        CHINESE_DIGIT_CHAR.has(glyphs[yearStart + 1]) &&
        CHINESE_DIGIT_CHAR.has(glyphs[yearStart + 2]) &&
        CHINESE_DIGIT_CHAR.has(glyphs[yearStart + 3])
      if (isFourDigits) {
        end = yearStart
        break
      }
    }
  }

  return end
}

function splitGlyphLines(text: string, capacityUnits: number, punctStyle: GujiPunctStyle): string[] {
  const glyphs = Array.from(text)
  if (glyphs.length === 0) return []
  const lines: string[] = []
  let start = 0
  while (start < glyphs.length) {
    let used = 0
    let cursor = start
    while (cursor < glyphs.length) {
      const w = glyphVerticalWeight(glyphs[cursor], punctStyle)
      if (cursor > start && used + w > capacityUnits) break
      used += w
      cursor += 1
    }
    const end = findSafeLineEnd(glyphs, start, cursor)
    lines.push(glyphs.slice(start, end).join(''))
    start = end
  }
  return lines
}

function buildBodyColumns(
  text: string,
  capacityUnits: number,
  punctStyle: GujiPunctStyle,
  indentAll = false,
  indentFirstOnly = false,
): ColumnCell[] {
  return splitGlyphLines(text, capacityUnits, punctStyle).map((line, index) => ({
    kind: 'body',
    text: line,
    indent: indentAll || (indentFirstOnly && index === 0),
  }))
}

/** 将附记与另系文字排入「真·双行小字夹注」：每一栏内右行先读、左行续读，末栏均衡折半。 */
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
      splitAt = findSafeLineEnd(glyphs, cursor, splitAt)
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
    rightEnd = findSafeLineEnd(glyphs, cursor, rightEnd)

    let leftUsed = 0
    let leftEnd = rightEnd
    while (leftEnd < glyphs.length && leftUsed + weights[leftEnd] <= subColCap) {
      leftUsed += weights[leftEnd]
      leftEnd += 1
    }
    if (leftEnd === rightEnd && leftEnd < glyphs.length) leftEnd += 1
    leftEnd = findSafeLineEnd(glyphs, rightEnd, leftEnd)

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
 * 续行垂足低一格，附记与另系排入双行小字夹注，行款齐整有致。
 */
function buildPersonCells(entry: BookPersonEntry, layout: PaperLayout, punctStyle: GujiPunctStyle): ColumnCell[] {
  const biography = formatBookPersonBiography(entry, { includeIdentityInProse: true })
  const notes = formatBookPersonNotes(entry)

  const cells: ColumnCell[] = []
  const nameGlyphs = Array.from(entry.name)
  const continuationCap = Math.max(12, layout.charsPerCol - 2.4)

  if (biography.startsWith(entry.name) && nameGlyphs.length <= layout.charsPerCol - 4) {
    const tailText = biography.slice(entry.name.length)
    const tailGlyphs = Array.from(tailText)
    // 首行扣除行首空心圆圈与名讳占位
    const firstColTailCap = Math.max(3, layout.charsPerCol - nameGlyphs.length * 1.12 - 1.35)
    let used = 0
    let cut = 0
    while (cut < tailGlyphs.length) {
      const w = glyphVerticalWeight(tailGlyphs[cut], punctStyle)
      if (cut > 0 && used + w > firstColTailCap) break
      used += w
      cut += 1
    }
    cut = findSafeLineEnd(tailGlyphs, 0, cut)
    cells.push({
      kind: 'personLead',
      name: entry.name,
      tail: tailGlyphs.slice(0, cut).join(''),
    })
    const restText = tailGlyphs.slice(cut).join('')
    if (restText.length > 0) {
      cells.push(...buildBodyColumns(restText, continuationCap, punctStyle, true))
    }
  } else {
    cells.push({ kind: 'name', text: entry.name })
    cells.push(...buildBodyColumns(biography, continuationCap, punctStyle, true))
  }

  for (const note of notes) {
    cells.push(...buildJiazhuColumns(`〔${note}〕`, layout.jiazhuCharsPerSubCol, punctStyle))
  }
  return cells
}

interface FlowUnit {
  volumeLabel: string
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
  let currentLabel = ''

  const flush = () => {
    if (buffer.length === 0) return
    const rightHalf = padHalf(buffer.slice(0, columnsPerHalf), columnsPerHalf)
    const leftHalf = padHalf(buffer.slice(columnsPerHalf, leafCapacity), columnsPerHalf)
    spreads.push({ volumeLabel: currentLabel, rightHalf, leftHalf })
    buffer = []
  }

  for (const unit of units) {
    if (unit.cells.length === 0) continue
    if (unit.newLeafBefore && buffer.length > 0) flush()
    const remaining = leafCapacity - buffer.length
    if (buffer.length > 0 && unit.minRemainingCols && remaining < unit.minRemainingCols) flush()
    if (buffer.length > 0 && unit.cells.length <= leafCapacity && buffer.length + unit.cells.length > leafCapacity) {
      flush()
    }

    if (buffer.length === 0) currentLabel = unit.volumeLabel

    let cursor = 0
    while (cursor < unit.cells.length) {
      if (buffer.length === leafCapacity) {
        flush()
        currentLabel = unit.volumeLabel
      }
      const space = leafCapacity - buffer.length
      buffer.push(...unit.cells.slice(cursor, cursor + space))
      cursor += space
    }
  }
  flush()
  return spreads
}

function renderColumnCell(cell: ColumnCell): string {
  switch (cell.kind) {
    case 'empty':
      return '<div class="guji-col guji-col--empty" aria-hidden="true"></div>'
    case 'rollHeader':
      return `<div class="guji-col guji-col--roll"><p class="roll-title">${renderVerticalText(cell.title)}</p><span class="roll-sep" aria-hidden="true"></span><p class="roll-sub">${renderVerticalText(cell.subtitle)}</p></div>`
    case 'section':
      return `<div class="guji-col guji-col--section"><div class="section-cartouche"><h2>${renderVerticalText(cell.text)}</h2></div>${cell.sub ? `<span class="section-divider" aria-hidden="true"></span><span class="section-count">${renderVerticalText(cell.sub)}</span>` : ''}</div>`
    case 'personLead':
      return `<div class="guji-col guji-col--lead"><div class="person-lead-line"><span class="person-mark" aria-hidden="true"></span><h3 class="person-name">${renderVerticalText(cell.name)}</h3><span class="person-tail">${renderVerticalText(cell.tail)}</span></div></div>`
    case 'name':
      return `<div class="guji-col guji-col--name"><span class="person-mark" aria-hidden="true"></span><h3 class="person-name">${renderVerticalText(cell.text)}</h3></div>`
    case 'body':
      return `<div class="guji-col guji-col--body${cell.indent ? ' guji-col--indent' : ''}"><p>${renderVerticalText(cell.text)}</p></div>`
    case 'jiazhu':
      return `<div class="guji-col guji-col--jiazhu"><div class="jiazhu-grid"><span class="jiazhu-line">${renderVerticalText(cell.rightLine)}</span><span class="jiazhu-line">${renderVerticalText(cell.leftLine)}</span></div></div>`
    default:
      return ''
  }
}

// 精雕清刻善本双花鱼尾（曲弧燕尾 + 镂空花心 + 细双栏线，上下对称无缝衔接象鼻）
const UPPER_FISH_TAIL = `<svg class="fish-tail fish-tail--upper" viewBox="0 0 48 40" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg"><path fill="none" stroke="currentColor" stroke-width="1.1" d="M0 1.2h48"/><path fill="currentColor" d="M0 3.2h48v18.6c-7.5-3.2-15.4-6.4-24-9.8-8.6 3.4-16.5 6.6-24 9.8V3.2Z"/><path fill="#ffffff" d="M24 6.2L27.4 9.2L24 12.2L20.6 9.2Z"/><path fill="none" stroke="currentColor" stroke-width="1.35" d="M0.8 26.2C9.2 22.8 16.8 19.6 24 16.6c7.2 3 14.8 6.2 23.2 9.6"/><circle cx="24" cy="22.8" r="1.8" fill="currentColor"/><path fill="none" stroke="currentColor" stroke-width="1" d="M0 31.8h48M0 35.4h48"/></svg>`
const LOWER_FISH_TAIL = `<svg class="fish-tail fish-tail--lower" viewBox="0 0 48 40" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg"><path fill="none" stroke="currentColor" stroke-width="1" d="M0 4.6h48M0 8.2h48"/><circle cx="24" cy="17.2" r="1.8" fill="currentColor"/><path fill="none" stroke="currentColor" stroke-width="1.35" d="M0.8 13.8C9.2 17.2 16.8 20.4 24 23.4c7.2-3 14.8-6.2 23.2-9.6"/><path fill="currentColor" d="M0 36.8h48V18.2c-7.5 3.2-15.4 6.4-24 9.8-8.6-3.4-16.5-6.6-24-9.8v18.6Z"/><path fill="#ffffff" d="M24 33.8L27.4 30.8L24 27.8L20.6 30.8Z"/><path fill="none" stroke="currentColor" stroke-width="1.1" d="M0 38.8h48"/></svg>`

// 封面扉叶四角古籍回纹饰（细若游丝，端庄不繁复）
const COVER_CORNER_SVG = `<svg class="cover-corner-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg"><path fill="none" stroke="currentColor" stroke-width="1.15" d="M1.5 22.5V1.5h21M5.5 18.5v-13h13M9.5 14.5v-5h5v2.5h-2.5"/></svg>`

function renderBanxin(title: string, volumeLabel: string, leafNumber: number, showFishTail: boolean): string {
  const leafChinese = formatChineseNumber(leafNumber)
  return `<aside class="banxin" aria-label="版心">
    <div class="banxin-nose banxin-nose--top" aria-hidden="true"></div>
    ${showFishTail ? UPPER_FISH_TAIL : '<div class="banxin-rule" aria-hidden="true"></div>'}
    <div class="banxin-body">
      <span class="banxin-title">${renderVerticalText(title)}</span>
      <span class="banxin-vol">${renderVerticalText(volumeLabel)}</span>
    </div>
    ${showFishTail ? LOWER_FISH_TAIL : '<div class="banxin-rule" aria-hidden="true"></div>'}
    <div class="banxin-footer">
      <span class="banxin-page">${escapeGujiHtml(leafChinese)}</span>
    </div>
    <div class="banxin-nose banxin-nose--bottom" aria-hidden="true"></div>
  </aside>`
}

function renderBookEar(volumeLabel: string): string {
  const glyphs = Array.from(volumeLabel)
  const earText = glyphs.length > 4 ? glyphs.slice(0, 4).join('') : volumeLabel
  return `<div class="book-ear" aria-hidden="true"><span>${renderVerticalText(earText)}</span></div>`
}

function renderSealStamp(label: string): string {
  const chars = Array.from(label)
  if (chars.length === 4) {
    // 金石朱文 2×2 篆刻方印：右列自上而下为前二字，左列自上而下为后二字，中设细界格
    return `<svg class="cover-stamp cover-stamp--square" viewBox="0 0 68 68" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">
      <rect x="2.5" y="2.5" width="63" height="63" rx="2.2" fill="#ffffff" stroke="currentColor" stroke-width="3.2"/>
      <rect x="6.5" y="6.5" width="55" height="55" rx="0.8" fill="none" stroke="currentColor" stroke-width="0.7" opacity="0.45"/>
      <line x1="34" y1="8" x2="34" y2="60" stroke="currentColor" stroke-width="0.75" opacity="0.42"/>
      <text x="48" y="27.5" text-anchor="middle" class="seal-ch">${escapeGujiHtml(chars[0])}</text>
      <text x="48" y="53.5" text-anchor="middle" class="seal-ch">${escapeGujiHtml(chars[1])}</text>
      <text x="20" y="27.5" text-anchor="middle" class="seal-ch">${escapeGujiHtml(chars[2])}</text>
      <text x="20" y="53.5" text-anchor="middle" class="seal-ch">${escapeGujiHtml(chars[3])}</text>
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

function renderCoverLeaf(model: PublicationBookModel, generatedDate: string): string {
  const hallOrOrigin = model.preface?.hallName || model.preface?.ancestralOrigin
  const sealLabel = model.preface?.hallName ? `${model.preface.hallName}印` : '归源藏版'
  const colophon = hallOrOrigin ? `${hallOrOrigin}藏版` : '合族重修藏版'
  const chineseDate = formatGujiChineseDate(generatedDate)
  const revisionText = formatGujiRevision(model.revision)
  const titleClass = coverTitleSizeClass(model.title)

  return `<section class="book-leaf book-leaf--cover" aria-label="封面书牌叶">
  <div class="leaf-outer leaf-outer--cover">
    <div class="leaf-inner leaf-inner--cover">
      <span class="cover-corner cover-corner--tl" aria-hidden="true">${COVER_CORNER_SVG}</span>
      <span class="cover-corner cover-corner--tr" aria-hidden="true">${COVER_CORNER_SVG}</span>
      <span class="cover-corner cover-corner--bl" aria-hidden="true">${COVER_CORNER_SVG}</span>
      <span class="cover-corner cover-corner--br" aria-hidden="true">${COVER_CORNER_SVG}</span>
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

export function buildGujiHtmlFromBookModel(model: PublicationBookModel, options: GujiBookOptions = {}): string {
  const layout = PAPER_LAYOUT[options.paper === 'b5' ? 'b5' : 'a4']
  const style: GujiBorderStyle = options.style === 'wusilan' ? 'wusilan' : 'zhusilan'
  const fontKey: GujiFontStyle =
    options.font === 'songti' || options.font === 'kaiti' || options.font === 'fangsong' ? options.font : 'fangsong'
  const punctStyle: GujiPunctStyle = options.punctStyle === 'ink' ? 'ink' : 'zhudian'
  const fontPreset = FONT_PRESETS[fontKey]
  const showFishTail = options.showFishTail !== false

  const palette =
    style === 'wusilan'
      ? {
          rule: '#21201d',
          ruleSoft: 'rgba(33, 32, 29, 0.56)',
          ink: '#171614',
          note: '#48453f',
          stamp: '#a3261e',
          cartoucheBg: '#21201d',
        }
      : {
          rule: '#9c251e',
          ruleSoft: 'rgba(156, 37, 30, 0.52)',
          ink: '#181614',
          note: '#4a453f',
          stamp: '#a3261e',
          cartoucheBg: '#96221b',
        }

  const now = new Date()
  const generatedDate = options.generatedDate ?? `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`

  const units: FlowUnit[] = []

  if (model.preface) {
    const { description, hallName, ancestralOrigin, familyMotto, revisionNotes } = model.preface
    const prefaceCells: ColumnCell[] = [{ kind: 'section', text: '谱序' }]
    if (description) {
      prefaceCells.push(...buildBodyColumns(description, layout.charsPerCol - 2.2, punctStyle, false, true))
    }
    const identityLines = [
      ...(hallName !== undefined ? [`堂号：${hallName}`] : []),
      ...(ancestralOrigin !== undefined ? [`原籍：${ancestralOrigin}`] : []),
      ...(familyMotto !== undefined ? [`家训：${familyMotto}`] : []),
    ]
    for (const line of identityLines) {
      prefaceCells.push(...buildBodyColumns(line, layout.charsPerCol - 2.2, punctStyle, true, false))
    }
    if (revisionNotes) {
      prefaceCells.push(
        ...buildJiazhuColumns(`〔修订说明：${revisionNotes}〕`, layout.jiazhuCharsPerSubCol, punctStyle),
      )
    }
    units.push({ volumeLabel: '谱序', cells: prefaceCells, newLeafBefore: true })
  }

  let startedLineage = false
  for (const generation of model.generations) {
    const countLabel = `凡${formatChineseNumber(generation.entries.length)}人`
    const firstEntryCells = generation.entries[0] ? buildPersonCells(generation.entries[0], layout, punctStyle) : []
    const leadCells: ColumnCell[] = [
      ...(!startedLineage ? [{ kind: 'rollHeader' as const, title: model.title, subtitle: '世系传略' }] : []),
      { kind: 'section', text: generation.chineseLabel, sub: countLabel },
      ...firstEntryCells,
    ]
    units.push({
      volumeLabel: generation.chineseLabel,
      cells: leadCells,
      newLeafBefore: !startedLineage,
      minRemainingCols: Math.min(leadCells.length, 3),
    })
    startedLineage = true

    for (let index = 1; index < generation.entries.length; index += 1) {
      units.push({
        volumeLabel: generation.chineseLabel,
        cells: buildPersonCells(generation.entries[index], layout, punctStyle),
      })
    }
  }

  if (model.marriedOutGenerations.length > 0) {
    let startedAppendix = false
    for (const section of model.marriedOutGenerations) {
      const countLabel = `凡${formatChineseNumber(section.entries.length)}人`
      const firstCells = section.entries[0] ? buildPersonCells(section.entries[0], layout, punctStyle) : []
      const label = startedAppendix ? section.chineseLabel : `外嫁支录·${section.chineseLabel}`
      units.push({
        volumeLabel: '外嫁支录',
        cells: [{ kind: 'section', text: label, sub: countLabel }, ...firstCells],
        newLeafBefore: !startedAppendix,
        minRemainingCols: Math.min(firstCells.length + 1, 3),
      })
      startedAppendix = true
      for (let index = 1; index < section.entries.length; index += 1) {
        units.push({
          volumeLabel: '外嫁支录',
          cells: buildPersonCells(section.entries[index], layout, punctStyle),
        })
      }
    }
  }

  if (model.otherEntries.length > 0) {
    const countLabel = `凡${formatChineseNumber(model.otherEntries.length)}人`
    const firstOtherCells = buildPersonCells(model.otherEntries[0], layout, punctStyle)
    units.push({
      volumeLabel: '其他人物',
      cells: [{ kind: 'section', text: '其他人物', sub: countLabel }, ...firstOtherCells],
      newLeafBefore: true,
    })
    for (let index = 1; index < model.otherEntries.length; index += 1) {
      units.push({
        volumeLabel: '其他人物',
        cells: buildPersonCells(model.otherEntries[index], layout, punctStyle),
      })
    }
  }

  const spreads = paginateSpreads(units, layout.columnsPerHalf)
  const cover = renderCoverLeaf(model, generatedDate)
  const body = spreads
    .map((spread, index) => {
      const leafNum = index + 1
      // DOM 严格按中文阅读顺序排列（右半叶 → 版心 → 左半叶），CSS Grid 定位左右对称
      return `<section class="book-leaf" aria-label="${escapeGujiHtml(spread.volumeLabel)}书叶">
  ${renderBookEar(spread.volumeLabel)}
  <div class="leaf-outer">
    <div class="leaf-inner">
      <div class="half-leaf half-leaf--right">${spread.rightHalf.map(renderColumnCell).join('')}</div>
      ${renderBanxin(model.title, spread.volumeLabel, leafNum, showFishTail)}
      <div class="half-leaf half-leaf--left">${spread.leftHalf.map(renderColumnCell).join('')}</div>
    </div>
  </div>
</section>`
    })
    .join('\n')

  return `<!doctype html>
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
  --paper: #ffffff;
  --paper-stage: #f2f3f5;
  --font-body: ${fontPreset.body};
  --font-display: ${fontPreset.display};
  --font-name: ${fontPreset.nameFont};
  --font-accent: ${fontPreset.accent};
  --leaf-width: ${layout.leafWidthMm}mm;
  --leaf-height: ${layout.leafHeightMm}mm;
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
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}
.v-num {
  text-orientation: upright;
  font-family: var(--font-display);
  font-variant-numeric: lining-nums tabular-nums;
  font-size: 0.9em;
  letter-spacing: 0.02em;
}
.v-dash {
  text-orientation: upright;
  font-family: var(--font-display);
  font-size: 0.84em;
}
.v-zero {
  font-family: "STZhongsong", "Noto Serif SC", "Songti SC", "STSong", serif;
}
.v-space {
  display: inline-block;
  inline-size: 0.28em;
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
  font-family: "STZhongsong", "Noto Serif SC", "STSong", serif;
  font-size: 0.78em;
  inline-size: 0.48em;
  line-height: 1;
  transform: translateX(0.16em);
}
body[data-punct-style="zhudian"] .guji-col--lead .v-punc--colon,
body[data-punct-style="zhudian"] .guji-col--body .v-punc--colon {
  display: inline-block;
  color: var(--stamp);
  font-family: "STZhongsong", "Noto Serif SC", "STSong", serif;
  font-size: 0.8em;
  inline-size: 0.7em;
  line-height: 1;
  transform: translateX(0.05em);
}
body[data-punct-style="zhudian"] .jiazhu-line .v-punc {
  color: var(--stamp);
  opacity: 0.86;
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
  padding: 3.4mm 0 2.6mm;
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
  padding-top: 3.6mm;
  gap: 2.6mm;
}
.roll-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.02em;
  font-weight: 700;
  letter-spacing: 0.16em;
  line-height: 1.1;
  color: var(--ink);
  white-space: nowrap;
}
.roll-sep {
  display: block;
  width: 0.75px;
  height: 4.5mm;
  background: var(--rule-soft);
  flex-shrink: 0;
}
.roll-sub {
  margin: 0;
  font-family: var(--font-accent);
  font-size: 0.84em;
  font-weight: 500;
  letter-spacing: 0.2em;
  line-height: 1.1;
  color: var(--rule);
}

/* 卷首 / 世次双线阴文书牌 */
.guji-col--section {
  gap: 2.4mm;
  padding-top: 3.2mm;
}
.section-cartouche {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 2.8mm 1.35mm;
  background: var(--cartouche-bg);
  color: #ffffff;
  outline: 0.7px solid var(--rule);
  outline-offset: 1.4px;
  box-shadow: inset 0 0 0 0.7px rgba(255, 255, 255, 0.42);
}
.section-cartouche h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 0.94em;
  font-weight: 700;
  letter-spacing: 0.24em;
  line-height: 1.02;
}
.section-divider {
  display: block;
  width: 0.65px;
  height: 3.2mm;
  background: var(--rule-soft);
  flex-shrink: 0;
}
.section-count {
  color: var(--rule);
  font-family: var(--font-accent);
  font-size: 0.74em;
  font-weight: 500;
  letter-spacing: 0.16em;
  line-height: 1.15;
}

/* 人物首行（古籍空心鱼眼圈 + 粗体名讳 + 续接传文） */
.guji-col--lead {
  padding-top: 3.2mm;
}
.person-lead-line {
  margin: 0;
  font-size: 1em;
  font-weight: ${fontPreset.bodyWeight};
  line-height: 1.15;
  letter-spacing: ${fontPreset.letterSpacingEm}em;
  white-space: nowrap;
}
.person-mark {
  display: inline-block;
  width: 0.46em;
  height: 0.46em;
  margin-bottom: 0.34em;
  border: 1.35px solid var(--rule);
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
  letter-spacing: 0.12em;
  color: var(--ink);
}
.person-tail {
  font-weight: ${fontPreset.bodyWeight};
  color: var(--ink);
}
.guji-col--name {
  gap: 1.8mm;
  padding-top: 3.2mm;
}
.guji-col--name .person-mark {
  margin-bottom: 0;
  flex-shrink: 0;
}

/* 正文与垂足低一格续行 */
.guji-col--body p {
  margin: 0;
  font-size: 1em;
  font-weight: ${fontPreset.bodyWeight};
  line-height: 1.15;
  letter-spacing: ${fontPreset.letterSpacingEm}em;
  white-space: nowrap;
}
.guji-col--indent { padding-top: 9.2mm; }

/* 真·双行小字夹注 */
.guji-col--jiazhu {
  padding: 9.2mm 0.85mm 2.6mm;
  writing-mode: horizontal-tb;
  display: block;
}
.jiazhu-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  direction: rtl;
  width: 100%;
  height: 100%;
  gap: 0.45mm;
}
.jiazhu-line {
  writing-mode: vertical-rl;
  text-orientation: mixed;
  direction: ltr;
  justify-self: center;
  color: var(--note);
  font-size: ${layout.noteFontSizePx}px;
  font-weight: ${fontPreset.bodyWeight};
  line-height: 1.14;
  letter-spacing: ${fontPreset.jiazhuSpacingEm}em;
  white-space: nowrap;
  overflow: hidden;
}

/* 居中版心（黑口粗象鼻 + 精雕双花鱼尾 + 书题卷次叶码） */
.banxin {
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
  font-size: 11.5px;
  font-weight: 500;
  letter-spacing: 0.18em;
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

/* 传统清刊武英殿风三栏牌记扉叶（双线题签栏 + 四角回纹 + 金石朱文印） */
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
.cover-corner {
  position: absolute;
  width: 6.2mm;
  height: 6.2mm;
  color: var(--rule-soft);
  pointer-events: none;
  z-index: 2;
}
.cover-corner-svg { display: block; width: 100%; height: 100%; }
.cover-corner--tl { top: 1.8mm; left: 1.8mm; }
.cover-corner--tr { top: 1.8mm; right: 1.8mm; transform: scaleX(-1); }
.cover-corner--bl { bottom: 1.8mm; left: 1.8mm; transform: scaleY(-1); }
.cover-corner--br { bottom: 1.8mm; right: 1.8mm; transform: scale(-1); }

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
.cover-title--md { font-size: 24px; letter-spacing: 0.1em; }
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
  font-family: "STXinwei", "STLiti", "STZhongsong", "Noto Serif SC", serif;
  font-size: 12.5px;
  font-weight: 700;
  letter-spacing: 0.12em;
  line-height: 1.05;
}
.cover-stamp--square {
  display: block;
  width: 13.5mm;
  height: 13.5mm;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--stamp);
}
.cover-stamp--square .seal-ch {
  fill: currentColor;
  font-family: "STXinwei", "STLiti", "STZhongsong", "Noto Serif SC", serif;
  font-size: 22.5px;
  font-weight: 700;
}

@page { size: ${layout.name} landscape; margin: 12mm; }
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
<body data-border-style="${style}" data-font-style="${fontKey}" data-punct-style="${punctStyle}">
${cover}
${body}
</body>
</html>
`
}

export function buildPublicationGujiHtml(data: PublicationData, options?: GujiBookOptions): string {
  return buildGujiHtmlFromBookModel(buildPublicationBookModel(data, options), options)
}
