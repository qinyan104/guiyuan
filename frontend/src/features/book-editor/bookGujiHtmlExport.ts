import type { PublicationData } from '../../types/family'
import {
  type BookPersonEntry,
  buildPublicationBookModel,
  formatChineseNumber,
  type PublicationBookModel,
} from './bookModel'

export type GujiBorderStyle = 'zhusilan' | 'wusilan'
export type GujiPaperSize = 'a4' | 'b5'

export interface GujiBookOptions {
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
  | { kind: 'name'; text: string; tag?: string }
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
    leafWidthMm: 272,
    leafHeightMm: 185,
    topMarginMm: 17,
    bottomMarginMm: 8,
    sideMarginMm: 6,
    banxinWidthMm: 15,
    columnsPerHalf: 10,
    fontSizePx: 17,
    noteFontSizePx: 11.5,
    charsPerCol: 20,
    jiazhuCharsPerSubCol: 32,
  },
  b5: {
    name: 'B5',
    leafWidthMm: 225,
    leafHeightMm: 151,
    topMarginMm: 14,
    bottomMarginMm: 7,
    sideMarginMm: 5,
    banxinWidthMm: 13,
    columnsPerHalf: 9,
    fontSizePx: 15.5,
    noteFontSizePx: 10.5,
    charsPerCol: 17,
    jiazhuCharsPerSubCol: 27,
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

function buildBodyColumns(text: string, charsPerCol: number, indentFirst = true): ColumnCell[] {
  return splitGlyphLines(text, charsPerCol).map((line, index) => ({
    kind: 'body',
    text: line,
    indent: indentFirst && index === 0,
  }))
}

/** 将附记与另系文字排入「真·双行小字夹注」：每一栏内右行先读、左行续读，自动均衡折半。 */
function buildJiazhuColumns(noteText: string, subColCap: number): ColumnCell[] {
  const glyphs = Array.from(noteText)
  if (glyphs.length === 0) return []
  const cells: ColumnCell[] = []
  const chunkCap = subColCap * 2
  let cursor = 0
  while (cursor < glyphs.length) {
    const remaining = glyphs.length - cursor
    if (remaining <= chunkCap) {
      // 末栏双行均衡分配，避免右满左空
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

function buildPersonCells(entry: BookPersonEntry, layout: PaperLayout): ColumnCell[] {
  const tagParts = [
    ...(entry.titleName !== undefined ? [`字${entry.titleName}`] : []),
    ...(entry.clan !== undefined ? [`${entry.clan}`] : []),
  ]
  const clauses = [
    ...(entry.generation === null ? ['世次不详'] : []),
    ...(entry.titleName !== undefined ? [`字（号）${entry.titleName}`] : []),
    ...(entry.clan !== undefined ? [`系${entry.clan}`] : []),
    ...entry.lifeClauses,
    ...(entry.spouses.length > 0 ? [`配${entry.spouses.join('、')}`] : []),
    ...(entry.childrenClause ? [entry.childrenClause] : []),
  ]
  const biography = `${entry.recordName}${clauses.length > 0 ? `，${clauses.join('，')}` : ''}。`
  const notes = [
    ...entry.extraParentClauses.map(clause => `另系归属：${clause}。`),
    ...(entry.note ? [`附记：${entry.note}`] : []),
  ]

  const cells: ColumnCell[] = []
  const nameLines = splitGlyphLines(entry.name, layout.charsPerCol - 4)
  nameLines.forEach((line, index) => {
    cells.push({
      kind: 'name',
      text: line,
      tag: index === 0 && tagParts.length > 0 ? tagParts.join('·') : undefined,
    })
  })
  cells.push(...buildBodyColumns(biography, layout.charsPerCol, true))
  for (const note of notes) {
    cells.push(...buildJiazhuColumns(`〔${note}〕`, layout.jiazhuCharsPerSubCol))
  }
  return cells
}

interface FlowUnit {
  volumeLabel: string
  cells: ColumnCell[]
  /** 是否强制从新筒子叶起排（例如谱序与世系正文之间） */
  newLeafBefore?: boolean
  /** 卷首标块：若本叶剩余列不足以放下「卷首 + 首位人物至少 2 列」，则移至下一叶 */
  minRemainingCols?: number
}

function padHalf(cells: ColumnCell[], columnsPerHalf: number): ColumnCell[] {
  if (cells.length >= columnsPerHalf) return cells.slice(0, columnsPerHalf)
  const padded = [...cells]
  while (padded.length < columnsPerHalf) padded.push({ kind: 'empty' })
  return padded
}

/**
 * 将流式列单元排布为正宗「筒子叶」序列：
 * 每叶固定左右两半叶（共 columnsPerHalf * 2 列），所有空白列保留完整界行栏线。
 */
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
    if (unit.newLeafBefore && buffer.length > 0) {
      flush()
    }
    const remaining = leafCapacity - buffer.length
    if (buffer.length > 0 && unit.minRemainingCols && remaining < unit.minRemainingCols) {
      flush()
    }
    // 若单个单元能完整放进一叶，但当前叶放不下，尽量不把短条目腰斩跨叶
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
      const slice = unit.cells.slice(cursor, cursor + space)
      buffer.push(...slice)
      cursor += slice.length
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
      return `<div class="guji-col guji-col--section"><div class="section-cartouche"><h2>${escapeGujiHtml(cell.text)}</h2></div>${cell.sub ? `<span class="section-count">${escapeGujiHtml(cell.sub)}</span>` : ''}</div>`
    case 'name':
      return `<div class="guji-col guji-col--name"><h3 class="person-name">${escapeGujiHtml(cell.text)}</h3>${cell.tag ? `<span class="person-tag">${escapeGujiHtml(cell.tag)}</span>` : ''}</div>`
    case 'body':
      return `<div class="guji-col guji-col--body${cell.indent ? ' guji-col--indent' : ''}"><p>${escapeGujiHtml(cell.text)}</p></div>`
    case 'jiazhu':
      return `<div class="guji-col guji-col--jiazhu"><div class="jiazhu-grid"><span class="jiazhu-line">${escapeGujiHtml(cell.rightLine)}</span><span class="jiazhu-line">${escapeGujiHtml(cell.leftLine)}</span></div></div>`
  }
}

// 传统燕尾形黑鱼尾（上鱼尾开口向下，下鱼尾开口向上，配合象鼻细黑口）
const UPPER_FISH_TAIL = `<svg class="fish-tail fish-tail--upper" viewBox="0 0 36 28" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg"><path fill="currentColor" d="M2 2h32v14L18 9 2 16Z"/><path fill="none" stroke="currentColor" stroke-width="1.3" d="M2 20L18 13l16 7"/><path fill="none" stroke="currentColor" stroke-width="1" d="M4 25h28"/></svg>`
const LOWER_FISH_TAIL = `<svg class="fish-tail fish-tail--lower" viewBox="0 0 36 28" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg"><path fill="none" stroke="currentColor" stroke-width="1" d="M4 3h28"/><path fill="none" stroke="currentColor" stroke-width="1.3" d="M2 8l16 7 16-7"/><path fill="currentColor" d="M2 26h32V12l-16 7L2 12Z"/></svg>`

function renderBanxin(title: string, volumeLabel: string, leafNumber: number, showFishTail: boolean): string {
  const leafChinese = formatChineseNumber(leafNumber)
  return `<aside class="banxin" aria-label="版心">
    <div class="banxin-nose banxin-nose--top" aria-hidden="true"></div>
    ${showFishTail ? UPPER_FISH_TAIL : '<div class="banxin-rule" aria-hidden="true"></div>'}
    <div class="banxin-body">
      <span class="banxin-title">${escapeGujiHtml(title)}</span>
      <span class="banxin-vol">${escapeGujiHtml(volumeLabel)}</span>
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
    // 经典 2×2 方形朱文印：右列自上而下为前二字，左列自上而下为后二字
    return `<div class="cover-stamp cover-stamp--square" aria-hidden="true"><span class="stamp-ch">${escapeGujiHtml(chars[2])}</span><span class="stamp-ch">${escapeGujiHtml(chars[0])}</span><span class="stamp-ch">${escapeGujiHtml(chars[3])}</span><span class="stamp-ch">${escapeGujiHtml(chars[1])}</span></div>`
  }
  return `<div class="cover-stamp" aria-hidden="true"><span>${escapeGujiHtml(label)}</span></div>`
}

function renderCoverLeaf(model: PublicationBookModel, generatedDate: string): string {
  const hallOrOrigin = model.preface?.hallName || model.preface?.ancestralOrigin
  const sealLabel = model.preface?.hallName ? `${model.preface.hallName}印` : '归源藏版'
  const colophon = hallOrOrigin ? `${hallOrOrigin}藏版` : '合族重修藏版'
  const chineseDate = formatGujiChineseDate(generatedDate)
  const revisionText = formatGujiRevision(model.revision)

  return `<section class="book-leaf book-leaf--cover" aria-label="封面书牌叶">
  <div class="leaf-outer">
    <div class="leaf-inner leaf-inner--cover">
      <div class="cover-panel cover-panel--left">
        <p class="cover-colophon">${escapeGujiHtml(colophon)}</p>
        ${renderSealStamp(sealLabel)}
      </div>
      <div class="cover-panel cover-panel--center">
        <div class="cover-title-box">
          <h1>${escapeGujiHtml(model.title)}</h1>
          ${model.subtitle ? `<p class="cover-subtitle">${escapeGujiHtml(model.subtitle)}</p>` : ''}
        </div>
      </div>
      <div class="cover-panel cover-panel--right">
        <p class="cover-meta">${escapeGujiHtml(chineseDate)}</p>
        <p class="cover-meta cover-meta--rev">${escapeGujiHtml(revisionText)}</p>
        ${model.preface?.ancestralOrigin ? `<p class="cover-meta cover-meta--origin">${escapeGujiHtml(model.preface.ancestralOrigin)}</p>` : ''}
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
      ? { rule: '#221f1c', ink: '#1a1815', note: '#4b4742', stamp: '#9e2a22', cartoucheBg: '#221f1c' }
      : { rule: '#9e2a22', ink: '#1f1c18', note: '#4a433b', stamp: '#9e2a22', cartoucheBg: '#9e2a22' }

  const now = new Date()
  const generatedDate = options.generatedDate ?? `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`

  const units: FlowUnit[] = []

  if (model.preface) {
    const { description, hallName, ancestralOrigin, familyMotto, revisionNotes } = model.preface
    const prefaceCells: ColumnCell[] = [{ kind: 'section', text: '谱序' }]
    if (description) prefaceCells.push(...buildBodyColumns(description, layout.charsPerCol, true))
    const identityLines = [
      ...(hallName !== undefined ? [`堂号：${hallName}`] : []),
      ...(ancestralOrigin !== undefined ? [`原籍：${ancestralOrigin}`] : []),
      ...(familyMotto !== undefined ? [`家训：${familyMotto}`] : []),
    ]
    for (const line of identityLines) {
      prefaceCells.push(...buildBodyColumns(line, layout.charsPerCol, true))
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
    // 把「世次阴文卷首」与该世第 1 位人物合并为一个单元，绝不会出现孤零零的卷首留在叶末
    const leadCells: ColumnCell[] = [
      { kind: 'section', text: generation.chineseLabel, sub: countLabel },
      ...firstEntryCells,
    ]
    units.push({
      volumeLabel: generation.chineseLabel,
      cells: leadCells,
      newLeafBefore: !startedLineage,
      minRemainingCols: Math.min(leadCells.length, 4),
    })
    startedLineage = true

    for (let index = 1; index < generation.entries.length; index += 1) {
      units.push({
        volumeLabel: generation.chineseLabel,
        cells: buildPersonCells(generation.entries[index], layout),
      })
    }
    // 相邻两世之间留 1 列呼吸空白（若刚好在叶末则自动吸收）
    units.push({ volumeLabel: generation.chineseLabel, cells: [{ kind: 'empty' }] })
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

  // 移除最后一个多余的世间留白单元
  while (units.length > 0 && units[units.length - 1].cells.every(cell => cell.kind === 'empty')) {
    units.pop()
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
  --ink: ${palette.ink};
  --note: ${palette.note};
  --stamp: ${palette.stamp};
  --cartouche-bg: ${palette.cartoucheBg};
  --paper: #f6efe0;
  --paper-stage: #e8dec8;
  --leaf-width: ${layout.leafWidthMm}mm;
  --leaf-height: ${layout.leafHeightMm}mm;
  --leaf-zoom: 1;
}
* { box-sizing: border-box; }
html { color-scheme: light; background: var(--paper-stage); }
body {
  margin: 0;
  padding: 28px 20px;
  color: var(--ink);
  background: var(--paper-stage);
  font-family: "FZXiaoBiaoSong-B05S", "Songti SC", "STSong", "Noto Serif CJK SC", "Source Han Serif SC", "FangSong", "SimSun", serif;
  font-size: ${layout.fontSizePx}px;
  font-feature-settings: "vert" 1, "vhal" 1;
  -webkit-font-smoothing: antialiased;
}
.book-leaf {
  width: var(--leaf-width);
  height: var(--leaf-height);
  zoom: var(--leaf-zoom);
  margin: 0 auto 28px;
  padding: ${layout.topMarginMm}mm ${layout.sideMarginMm}mm ${layout.bottomMarginMm}mm;
  background: var(--paper);
  box-shadow: 0 8px 28px rgba(38, 28, 16, 0.14), 0 1px 3px rgba(38, 28, 16, 0.08);
  overflow: hidden;
  break-before: page;
  break-inside: avoid;
}
.book-leaf:first-child { break-before: auto; }
.leaf-outer {
  width: 100%;
  height: 100%;
  padding: 2.5px;
  border: 2.5px solid var(--rule);
}
.leaf-inner {
  display: grid;
  grid-template-columns: 1fr ${layout.banxinWidthMm}mm 1fr;
  width: 100%;
  height: 100%;
  border: 1px solid var(--rule);
}
.half-leaf {
  display: flex;
  flex-direction: row-reverse;
  width: 100%;
  height: 100%;
  min-width: 0;
  overflow: hidden;
  grid-row: 1;
}
.half-leaf--left { grid-column: 1; }
.half-leaf--right { grid-column: 3; }
.guji-col {
  flex: 1 1 0;
  min-width: 0;
  height: 100%;
  padding: 4.5mm 0 3mm;
  border-left: 0.75px solid var(--rule);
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
.guji-col--section {
  gap: 4mm;
  padding-top: 3.5mm;
}
.section-cartouche {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 3.2mm 1.3mm;
  background: var(--cartouche-bg);
  color: var(--paper);
}
.section-cartouche h2 {
  margin: 0;
  font-size: 1.05em;
  font-weight: 700;
  letter-spacing: 0.22em;
  line-height: 1.1;
}
.section-count {
  color: var(--rule);
  font-size: 0.72em;
  letter-spacing: 0.16em;
  line-height: 1.2;
}
.guji-col--name {
  gap: 3mm;
  padding-top: 4.5mm;
}
.person-name {
  margin: 0;
  font-size: 1.06em;
  font-weight: 700;
  letter-spacing: 0.16em;
  line-height: 1.2;
  color: var(--ink);
}
.person-tag {
  color: var(--rule);
  font-size: 0.72em;
  letter-spacing: 0.1em;
  line-height: 1.2;
}
.guji-col--body p {
  margin: 0;
  font-size: 1em;
  line-height: 1.2;
  letter-spacing: 0.1em;
  white-space: pre-wrap;
}
.guji-col--indent { padding-top: 9.5mm; }
.guji-col--jiazhu {
  padding: 9.5mm 1mm 3mm;
  writing-mode: horizontal-tb;
  display: block;
}
.jiazhu-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  direction: rtl;
  width: 100%;
  height: 100%;
  gap: 0.5mm;
}
.jiazhu-line {
  writing-mode: vertical-rl;
  text-orientation: mixed;
  direction: ltr;
  justify-self: center;
  color: var(--note);
  font-size: ${layout.noteFontSizePx}px;
  line-height: 1.18;
  letter-spacing: 0.04em;
  white-space: pre-wrap;
  overflow: hidden;
}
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
  width: 1.5px;
  background: var(--rule);
  flex-shrink: 0;
}
.banxin-nose--top { height: 11mm; }
.banxin-nose--bottom { height: 9mm; }
.banxin-rule {
  width: 68%;
  height: 0;
  border-top: 1.5px solid var(--rule);
  margin: 2mm 0;
  flex-shrink: 0;
}
.fish-tail {
  width: 8.5mm;
  height: 6.6mm;
  flex-shrink: 0;
  display: block;
}
.banxin-body {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  padding: 4mm 0;
  min-height: 0;
}
.banxin-title,
.banxin-vol,
.banxin-page {
  writing-mode: vertical-rl;
  text-orientation: mixed;
  line-height: 1.15;
}
.banxin-title {
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.16em;
  max-height: 55%;
  overflow: hidden;
}
.banxin-vol {
  font-size: 12px;
  letter-spacing: 0.18em;
}
.banxin-footer {
  padding: 3.5mm 0 2.5mm;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.banxin-page {
  font-size: 12px;
  letter-spacing: 0.14em;
}

/* 传统牌记封面叶：右纪年、中大题、左藏版印记 */
.leaf-inner--cover {
  display: grid;
  grid-template-columns: 1fr 1.55fr 1fr;
  width: 100%;
  height: 100%;
  border: 1px solid var(--rule);
}
.cover-panel {
  display: flex;
  height: 100%;
  padding: 12mm 8mm;
  position: relative;
}
.cover-panel--left {
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 7mm;
  border-right: 0.75px solid var(--rule);
}
.cover-panel--center {
  align-items: center;
  justify-content: center;
  border-right: 0.75px solid var(--rule);
}
.cover-panel--right {
  flex-direction: row-reverse;
  align-items: flex-start;
  justify-content: center;
  gap: 5mm;
  padding-top: 16mm;
}
.cover-title-box {
  display: flex;
  flex-direction: row-reverse;
  align-items: center;
  justify-content: center;
  gap: 6mm;
  padding: 8mm 7mm;
  border: 1.2px solid var(--rule);
  outline: 0.6px solid var(--rule);
  outline-offset: 3px;
}
.cover-title-box h1 {
  margin: 0;
  writing-mode: vertical-rl;
  text-orientation: mixed;
  color: var(--ink);
  font-size: 40px;
  font-weight: 700;
  letter-spacing: 0.24em;
  line-height: 1.2;
}
.cover-subtitle {
  margin: 0;
  writing-mode: vertical-rl;
  text-orientation: mixed;
  color: var(--rule);
  font-size: 18px;
  letter-spacing: 0.18em;
  line-height: 1.4;
}
.cover-meta,
.cover-colophon {
  margin: 0;
  writing-mode: vertical-rl;
  text-orientation: mixed;
  color: var(--ink);
  font-size: 15px;
  letter-spacing: 0.18em;
  line-height: 1.5;
}
.cover-meta--rev { color: var(--rule); font-weight: 600; }
.cover-meta--origin { color: var(--note); font-size: 14px; }
.cover-colophon { font-size: 16px; letter-spacing: 0.2em; }
.cover-stamp {
  padding: 2.2mm 2mm;
  border: 2px solid var(--stamp);
  border-radius: 2px;
  color: var(--stamp);
  box-shadow: inset 0 0 0 1px var(--paper);
}
.cover-stamp span {
  display: block;
  writing-mode: vertical-rl;
  text-orientation: mixed;
  font-size: 13px;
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
  padding: 1.2mm;
  place-items: center;
}
.cover-stamp--square .stamp-ch {
  writing-mode: horizontal-tb;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0;
  line-height: 1;
}

@page { size: ${layout.name} landscape; margin: 12mm; }
@media screen and (max-width: 1140px) { :root { --leaf-zoom: 0.72; } }
@media screen and (max-width: 820px) { :root { --leaf-zoom: 0.48; } }
@media screen and (max-width: 560px) { :root { --leaf-zoom: 0.33; } }
@media print {
  :root { --paper: #ffffff; --paper-stage: #ffffff; --leaf-zoom: 1; }
  html, body { margin: 0; padding: 0; background: #ffffff; }
  body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  .book-leaf { margin: 0; box-shadow: none; break-before: page; break-inside: avoid; }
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
  return buildGujiHtmlFromBookModel(buildPublicationBookModel(data), options)
}
