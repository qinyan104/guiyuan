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

export interface GujiBookOptions extends BookModelOptions {
  style?: GujiBorderStyle
  paper?: GujiPaperSize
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

/**
 * 竖排文本渲染：先按 ASCII 数字分段再逐段转义，使阿拉伯数字以端正衬线体直立排布，
 * 既杜绝竖排中横躺变形的西文数字，又保证 textContent 与原始文本完全一致且绝对安全。
 */
function renderVerticalText(value: string): string {
  if (!/[\d-]/.test(value)) return escapeGujiHtml(value)
  return value
    .split(/(\d+|-)/)
    .filter(Boolean)
    .map(segment => {
      if (/^\d+$/.test(segment)) return `<span class="v-num">${segment}</span>`
      if (segment === '-') return '<span class="v-dash">-</span>'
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

const PAPER_LAYOUT = {
  a4: {
    name: 'A4',
    leafWidthMm: 248,
    leafHeightMm: 182,
    topMarginMm: 16,
    bottomMarginMm: 8,
    sideMarginMm: 7.5,
    banxinWidthMm: 15,
    columnsPerHalf: 10,
    fontSizePx: 20,
    noteFontSizePx: 12,
    charsPerCol: 20,
    jiazhuCharsPerSubCol: 28,
  },
  b5: {
    name: 'B5',
    leafWidthMm: 214,
    leafHeightMm: 154,
    topMarginMm: 13.5,
    bottomMarginMm: 6.5,
    sideMarginMm: 6,
    banxinWidthMm: 13.5,
    columnsPerHalf: 9,
    fontSizePx: 17.5,
    noteFontSizePx: 10.5,
    charsPerCol: 18,
    jiazhuCharsPerSubCol: 24,
  },
} as const

type PaperLayout = (typeof PAPER_LAYOUT)[keyof typeof PAPER_LAYOUT]

// 中文避头尾：行首禁出现句读及右括号
const NO_LINE_START = new Set(Array.from('。，、；：！？）」』〕】》…—·%,.;:!?)]}'))

function splitGlyphLines(text: string, charsPerLine: number): string[] {
  const glyphs = Array.from(text)
  if (glyphs.length === 0) return []
  const lines: string[] = []
  let start = 0
  while (start < glyphs.length) {
    let end = Math.min(start + charsPerLine, glyphs.length)
    while (end < glyphs.length && NO_LINE_START.has(glyphs[end])) end += 1
    lines.push(glyphs.slice(start, end).join(''))
    start = end
  }
  return lines
}

function buildBodyColumns(text: string, charsPerCol: number, indentAll = false, indentFirstOnly = false): ColumnCell[] {
  return splitGlyphLines(text, charsPerCol).map((line, index) => ({
    kind: 'body',
    text: line,
    indent: indentAll || (indentFirstOnly && index === 0),
  }))
}

/** 将附记与另系文字排入「真·双行小字夹注」：每一栏内右行先读、左行续读，末栏均衡折半。 */
function buildJiazhuColumns(noteText: string, subColCap: number): ColumnCell[] {
  const glyphs = Array.from(noteText)
  if (glyphs.length === 0) return []
  const cells: ColumnCell[] = []
  const chunkCap = subColCap * 2
  let cursor = 0
  while (cursor < glyphs.length) {
    const remaining = glyphs.length - cursor
    if (remaining <= chunkCap) {
      let splitAt = Math.ceil(remaining / 2)
      while (splitAt < remaining && NO_LINE_START.has(glyphs[cursor + splitAt])) splitAt += 1
      cells.push({
        kind: 'jiazhu',
        rightLine: glyphs.slice(cursor, cursor + splitAt).join(''),
        leftLine: glyphs.slice(cursor + splitAt).join(''),
      })
      break
    }
    let rightEnd = cursor + subColCap
    while (rightEnd < glyphs.length && NO_LINE_START.has(glyphs[rightEnd])) rightEnd += 1
    let leftEnd = Math.min(rightEnd + subColCap, glyphs.length)
    while (leftEnd < glyphs.length && NO_LINE_START.has(glyphs[leftEnd])) leftEnd += 1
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
 * 仿清刻宗谱行传体例：人物首行顶格起头（朱/墨圆点 + 粗体名讳），直接续接生平传文，
 * 续行垂足低一格，附记与另系排入双行小字夹注，杜绝孤零零只占两字的空白名栏。
 */
function buildPersonCells(entry: BookPersonEntry, layout: PaperLayout): ColumnCell[] {
  const biography = formatBookPersonBiography(entry, { includeIdentityInProse: true })
  const notes = formatBookPersonNotes(entry)

  const cells: ColumnCell[] = []
  const nameGlyphs = Array.from(entry.name)
  const continuationCap = Math.max(10, layout.charsPerCol - 1)

  if (biography.startsWith(entry.name) && nameGlyphs.length <= layout.charsPerCol - 4) {
    const tailText = biography.slice(entry.name.length)
    const tailGlyphs = Array.from(tailText)
    // 首行扣除名讳字数与行首鱼珠标记约 1.2 字高
    const firstColTailCap = Math.max(2, layout.charsPerCol - nameGlyphs.length - 1)
    let cut = Math.min(firstColTailCap, tailGlyphs.length)
    while (cut < tailGlyphs.length && NO_LINE_START.has(tailGlyphs[cut])) cut += 1
    cells.push({
      kind: 'personLead',
      name: entry.name,
      tail: tailGlyphs.slice(0, cut).join(''),
    })
    const restText = tailGlyphs.slice(cut).join('')
    if (restText.length > 0) {
      cells.push(...buildBodyColumns(restText, continuationCap, true))
    }
  } else {
    cells.push({ kind: 'name', text: entry.name })
    cells.push(...buildBodyColumns(biography, continuationCap, true))
  }

  for (const note of notes) {
    cells.push(...buildJiazhuColumns(`〔${note}〕`, layout.jiazhuCharsPerSubCol))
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
    case 'section':
      return `<div class="guji-col guji-col--section"><div class="section-cartouche"><h2>${renderVerticalText(cell.text)}</h2></div>${cell.sub ? `<span class="section-count">${renderVerticalText(cell.sub)}</span>` : ''}</div>`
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

// 精绘清刻本双花鱼尾（燕尾内凹配花心圆点与双栏细线）
const UPPER_FISH_TAIL = `<svg class="fish-tail fish-tail--upper" viewBox="0 0 44 36" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg"><path fill="currentColor" d="M0 1h44v18L22 10 0 19Z"/><circle cx="22" cy="18.5" r="2.2" fill="currentColor"/><path fill="none" stroke="currentColor" stroke-width="1.35" d="M1 24.5L22 16l21 8.5"/><path fill="none" stroke="currentColor" stroke-width="1" d="M0 30.5h44M0 33.8h44"/></svg>`
const LOWER_FISH_TAIL = `<svg class="fish-tail fish-tail--lower" viewBox="0 0 44 36" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg"><path fill="none" stroke="currentColor" stroke-width="1" d="M0 2.2h44M0 5.5h44"/><path fill="none" stroke="currentColor" stroke-width="1.35" d="M1 11.5L22 20l21-8.5"/><circle cx="22" cy="17.5" r="2.2" fill="currentColor"/><path fill="currentColor" d="M0 35h44V17L22 26 0 17Z"/></svg>`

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

function renderSealStamp(label: string): string {
  const chars = Array.from(label)
  if (chars.length === 4) {
    // 传统 2×2 朱文方印：右列自上而下为前二字，左列自上而下为后二字
    return `<div class="cover-stamp cover-stamp--square" aria-hidden="true"><span class="stamp-ch">${escapeGujiHtml(chars[2])}</span><span class="stamp-ch">${escapeGujiHtml(chars[0])}</span><span class="stamp-ch">${escapeGujiHtml(chars[3])}</span><span class="stamp-ch">${escapeGujiHtml(chars[1])}</span></div>`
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
      <div class="cover-panel cover-panel--left">
        <p class="cover-colophon">${renderVerticalText(colophon)}</p>
        ${renderSealStamp(sealLabel)}
      </div>
      <div class="cover-panel cover-panel--center">
        <div class="cover-title-group">
          <h1 class="cover-title ${titleClass}">${renderVerticalText(model.title)}</h1>
          ${model.subtitle ? `<p class="cover-subtitle">${renderVerticalText(model.subtitle)}</p>` : ''}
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
  const style = options.style === 'wusilan' ? 'wusilan' : 'zhusilan'
  const showFishTail = options.showFishTail !== false
  const palette =
    style === 'wusilan'
      ? {
          rule: '#1f1e1c',
          ruleSoft: 'rgba(31, 30, 28, 0.78)',
          ink: '#161614',
          note: '#474540',
          stamp: '#9e2620',
          cartoucheBg: '#1f1e1c',
        }
      : {
          rule: '#9e2620',
          ruleSoft: 'rgba(158, 38, 32, 0.72)',
          ink: '#171614',
          note: '#49453f',
          stamp: '#9e2620',
          cartoucheBg: '#96231d',
        }

  const now = new Date()
  const generatedDate = options.generatedDate ?? `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`

  const units: FlowUnit[] = []

  if (model.preface) {
    const { description, hallName, ancestralOrigin, familyMotto, revisionNotes } = model.preface
    const prefaceCells: ColumnCell[] = [{ kind: 'section', text: '谱序' }]
    if (description) prefaceCells.push(...buildBodyColumns(description, layout.charsPerCol - 1, false, true))
    const identityLines = [
      ...(hallName !== undefined ? [`堂号：${hallName}`] : []),
      ...(ancestralOrigin !== undefined ? [`原籍：${ancestralOrigin}`] : []),
      ...(familyMotto !== undefined ? [`家训：${familyMotto}`] : []),
    ]
    for (const line of identityLines) {
      prefaceCells.push(...buildBodyColumns(line, layout.charsPerCol - 1, false, true))
    }
    if (revisionNotes) {
      prefaceCells.push(...buildJiazhuColumns(`〔修订说明：${revisionNotes}〕`, layout.jiazhuCharsPerSubCol))
    }
    units.push({ volumeLabel: '谱序', cells: prefaceCells, newLeafBefore: true })
  }

  let startedLineage = false
  for (const generation of model.generations) {
    const countLabel = `凡${formatChineseNumber(generation.entries.length)}人`
    const firstEntryCells = generation.entries[0] ? buildPersonCells(generation.entries[0], layout) : []
    const leadCells: ColumnCell[] = [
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
        cells: buildPersonCells(generation.entries[index], layout),
      })
    }
  }

  if (model.marriedOutGenerations.length > 0) {
    let startedAppendix = false
    for (const section of model.marriedOutGenerations) {
      const countLabel = `凡${formatChineseNumber(section.entries.length)}人`
      const firstCells = section.entries[0] ? buildPersonCells(section.entries[0], layout) : []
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
          cells: buildPersonCells(section.entries[index], layout),
        })
      }
    }
  }

  if (model.otherEntries.length > 0) {
    const countLabel = `凡${formatChineseNumber(model.otherEntries.length)}人`
    const firstOtherCells = buildPersonCells(model.otherEntries[0], layout)
    units.push({
      volumeLabel: '其他人物',
      cells: [{ kind: 'section', text: '其他人物', sub: countLabel }, ...firstOtherCells],
      newLeafBefore: true,
    })
    for (let index = 1; index < model.otherEntries.length; index += 1) {
      units.push({
        volumeLabel: '其他人物',
        cells: buildPersonCells(model.otherEntries[index], layout),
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
  font-family: "Noto Serif SC", "Source Han Serif SC", "Songti SC", "STZhongsong", "STSong", "Noto Serif CJK SC", "SimSun", serif;
  font-size: ${layout.fontSizePx}px;
  font-weight: 500;
  font-feature-settings: "vert" 1, "vhal" 1;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}
.v-num {
  text-orientation: upright;
  font-family: "Noto Serif SC", "Source Han Serif SC", "Songti SC", "Georgia", serif;
  font-variant-numeric: lining-nums tabular-nums;
  letter-spacing: 0.04em;
}
.v-dash {
  text-orientation: upright;
  font-family: "Noto Serif SC", "Source Han Serif SC", "Songti SC", serif;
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
    transparent 47.6%,
    rgba(15, 23, 42, 0.032) 49.55%,
    rgba(255, 255, 255, 0.6) 50%,
    rgba(15, 23, 42, 0.032) 50.45%,
    transparent 52.4%
  );
  box-shadow: 0 6px 24px rgba(15, 23, 42, 0.08), 0 1px 4px rgba(15, 23, 42, 0.05), 0 0 0 1px rgba(15, 23, 42, 0.06);
  overflow: hidden;
  break-before: page;
  break-inside: avoid;
}
.book-leaf--cover { background-image: none; }
.book-leaf:first-child { break-before: auto; }
.leaf-outer {
  width: 100%;
  height: 100%;
  padding: 2.5px;
  border: 3px solid var(--rule);
  overflow: hidden;
}
.leaf-inner {
  position: relative;
  display: grid;
  grid-template-columns: 1fr ${layout.banxinWidthMm}mm 1fr;
  width: 100%;
  height: 100%;
  border: 1px solid var(--rule);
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
  padding: 3.6mm 0 2.6mm;
  border-left: 0.75px solid var(--rule-soft);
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

/* 卷首/世次阴文书牌 */
.guji-col--section {
  gap: 3.5mm;
  padding-top: 2.8mm;
}
.section-cartouche {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 3.2mm 1.6mm;
  background: var(--cartouche-bg);
  color: #ffffff;
  box-shadow: inset 0 0 0 0.85px rgba(255, 255, 255, 0.52);
}
.section-cartouche h2 {
  margin: 0;
  font-family: "Noto Serif SC", "STZhongsong", "Songti SC", "STSong", serif;
  font-size: 0.98em;
  font-weight: 700;
  letter-spacing: 0.24em;
  line-height: 1.05;
}
.section-count {
  color: var(--rule);
  font-family: "STKaiti", "Kaiti SC", "KaiTi", "Noto Serif SC", serif;
  font-size: 0.72em;
  font-weight: 500;
  letter-spacing: 0.16em;
  line-height: 1.15;
}

/* 人物首行（顶格鱼珠 + 粗体名讳 + 续接传文） */
.guji-col--lead {
  padding-top: 3.2mm;
}
.person-lead-line {
  margin: 0;
  font-size: 1em;
  font-weight: 500;
  line-height: 1.15;
  letter-spacing: 0.08em;
  white-space: pre-wrap;
}
.person-mark {
  display: inline-block;
  width: 0.42em;
  height: 0.42em;
  margin-bottom: 0.34em;
  border-radius: 50%;
  background: var(--rule);
  vertical-align: middle;
}
.person-name {
  display: inline;
  margin: 0;
  font-family: "Noto Serif SC", "STZhongsong", "Songti SC", serif;
  font-size: 1.03em;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: var(--ink);
}
.person-tail {
  font-weight: 500;
  color: var(--ink);
}
.guji-col--name {
  gap: 2mm;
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
  font-weight: 500;
  line-height: 1.15;
  letter-spacing: 0.08em;
  white-space: pre-wrap;
}
.guji-col--indent { padding-top: 9.2mm; }

/* 真·双行小字夹注 */
.guji-col--jiazhu {
  padding: 9.2mm 0.8mm 2.6mm;
  writing-mode: horizontal-tb;
  display: block;
}
.jiazhu-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  direction: rtl;
  width: 100%;
  height: 100%;
  gap: 0.4mm;
}
.jiazhu-line {
  writing-mode: vertical-rl;
  text-orientation: mixed;
  direction: ltr;
  justify-self: center;
  color: var(--note);
  font-size: ${layout.noteFontSizePx}px;
  font-weight: 500;
  line-height: 1.15;
  letter-spacing: 0.03em;
  white-space: pre-wrap;
  overflow: hidden;
}

/* 居中版心（粗象鼻 + 双花鱼尾 + 书题卷次叶码） */
.banxin {
  grid-column: 2;
  grid-row: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  height: 100%;
  border-left: 1px solid var(--rule);
  border-right: 1px solid var(--rule);
  color: var(--rule);
  overflow: hidden;
}
.banxin-nose {
  width: 3px;
  background: var(--rule);
  flex-shrink: 0;
}
.banxin-nose--top { height: 10.5mm; }
.banxin-nose--bottom { height: 8mm; }
.banxin-rule {
  width: 100%;
  height: 0;
  border-top: 1.5px solid var(--rule);
  margin: 2mm 0;
  flex-shrink: 0;
}
.fish-tail {
  width: 100%;
  height: 8mm;
  flex-shrink: 0;
  display: block;
}
.banxin-body {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  padding: 4mm 0 3.5mm;
  min-height: 0;
  overflow: hidden;
}
.banxin-title,
.banxin-vol,
.banxin-page {
  writing-mode: vertical-rl;
  text-orientation: mixed;
  line-height: 1.15;
}
.banxin-title {
  font-family: "Noto Serif SC", "STZhongsong", "Songti SC", serif;
  font-size: 13.5px;
  font-weight: 700;
  letter-spacing: 0.14em;
  max-height: 60%;
  overflow: hidden;
}
.banxin-vol {
  font-family: "STKaiti", "Kaiti SC", "KaiTi", "Noto Serif SC", serif;
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.16em;
}
.banxin-footer {
  padding: 2.8mm 0 2mm;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.banxin-page {
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.12em;
}

/* 传统清刊三栏牌记扉叶（去冗余内框、严格防溢出） */
.leaf-inner--cover {
  position: relative;
  display: grid;
  grid-template-columns: 1fr 1.55fr 1fr;
  grid-template-rows: minmax(0, 1fr);
  width: 100%;
  height: 100%;
  border: 1px solid var(--rule);
  overflow: hidden;
}
.cover-panel {
  display: flex;
  height: 100%;
  min-height: 0;
  min-width: 0;
  padding: 12mm 7mm;
  position: relative;
  overflow: hidden;
}
.cover-panel--left {
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 5.5mm;
  padding-bottom: 13mm;
  border-right: 0.75px solid var(--rule-soft);
}
.cover-panel--center {
  align-items: center;
  justify-content: center;
  padding: 10mm 8mm;
  border-right: 0.75px solid var(--rule-soft);
}
.cover-panel--right {
  flex-direction: row-reverse;
  align-items: flex-start;
  justify-content: center;
  gap: 5mm;
  padding-top: 15mm;
}
.cover-title-group {
  display: flex;
  flex-direction: row-reverse;
  align-items: center;
  justify-content: center;
  gap: 6mm;
  max-height: 100%;
  overflow: hidden;
}
.cover-title {
  margin: 0;
  writing-mode: vertical-rl;
  text-orientation: mixed;
  font-family: "Noto Serif SC", "STZhongsong", "Songti SC", "STSong", serif;
  color: var(--ink);
  font-weight: 700;
  line-height: 1.18;
  max-height: 100%;
  overflow: hidden;
}
.cover-title--xl { font-size: 40px; letter-spacing: 0.22em; }
.cover-title--lg { font-size: 32px; letter-spacing: 0.16em; }
.cover-title--md { font-size: 26px; letter-spacing: 0.1em; }
.cover-title--sm { font-size: 21px; letter-spacing: 0.06em; }
.cover-subtitle {
  margin: 0;
  writing-mode: vertical-rl;
  text-orientation: mixed;
  font-family: "STKaiti", "Kaiti SC", "KaiTi", "Noto Serif SC", serif;
  color: var(--rule);
  font-size: 16.5px;
  font-weight: 600;
  letter-spacing: 0.16em;
  line-height: 1.35;
  max-height: 92%;
  overflow: hidden;
}
.cover-meta,
.cover-colophon {
  margin: 0;
  writing-mode: vertical-rl;
  text-orientation: mixed;
  font-family: "Noto Serif SC", "STFangsong", "STKaiti", "Songti SC", serif;
  color: var(--ink);
  font-size: 15px;
  font-weight: 500;
  letter-spacing: 0.16em;
  line-height: 1.45;
  max-height: 100%;
  overflow: hidden;
}
.cover-meta--rev { color: var(--rule); font-weight: 700; }
.cover-meta--origin { color: var(--note); font-size: 14.5px; }
.cover-colophon { font-size: 16.5px; letter-spacing: 0.18em; }
.cover-stamp {
  flex-shrink: 0;
  padding: 2mm 1.8mm;
  border: 1.8px solid var(--stamp);
  border-radius: 2px;
  color: var(--stamp);
  background: #ffffff;
}
.cover-stamp span {
  display: block;
  writing-mode: vertical-rl;
  text-orientation: mixed;
  font-family: "STXinwei", "STZhongsong", "STKaiti", "Noto Serif SC", serif;
  font-size: 12.5px;
  font-weight: 700;
  letter-spacing: 0.12em;
  line-height: 1.05;
}
.cover-stamp--square {
  display: grid;
  grid-template-columns: 1fr 1fr;
  grid-template-rows: 1fr 1fr;
  width: 12.5mm;
  height: 12.5mm;
  padding: 1mm;
  place-items: center;
}
.cover-stamp--square .stamp-ch {
  writing-mode: horizontal-tb;
  font-family: "STXinwei", "STZhongsong", "STKaiti", "Noto Serif SC", serif;
  font-size: 14.5px;
  font-weight: 700;
  letter-spacing: 0;
  line-height: 1;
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
<body data-border-style="${style}">
${cover}
${body}
</body>
</html>
`
}

export function buildPublicationGujiHtml(data: PublicationData, options?: GujiBookOptions): string {
  return buildGujiHtmlFromBookModel(buildPublicationBookModel(data, options), options)
}
