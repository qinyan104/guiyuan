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

type ColumnKind = 'name' | 'body' | 'note'
interface BookColumn {
  kind: ColumnKind
  text: string
}
interface LeafContent {
  label: string
  groups: BookColumn[][]
}

const COLUMN_WIDTH_MM = 8
const LINE_HEIGHT_MM = 8

// Explicit columns keep vertical text inside each printable leaf. Browsers do not
// reliably paginate horizontal overflow from a single vertical-rl paragraph, so every
// column is one deliberate line of text. `content*` is the measured inner area of the
// framed leaf after borders, padding and the version spine are subtracted.
const PAPER_LAYOUT = {
  a4: { width: 272, height: 185, contentWidth: 240, contentHeight: 157, name: 'A4' },
  b5: { width: 225, height: 151, contentWidth: 194, contentHeight: 128, name: 'B5' },
} as const

function charactersPerColumn(layout: (typeof PAPER_LAYOUT)[keyof typeof PAPER_LAYOUT]): number {
  // Two characters of slack keep the last glyph clear of the frame even when
  // trailing punctuation is pulled back into the column below.
  return Math.max(1, Math.floor(layout.contentHeight / LINE_HEIGHT_MM) - 2)
}

function columnsPerLeaf(layout: (typeof PAPER_LAYOUT)[keyof typeof PAPER_LAYOUT]): number {
  return Math.max(2, Math.floor(layout.contentWidth / COLUMN_WIDTH_MM) - 2)
}

// Punctuation may not open a fresh column (Chinese 避头尾), so it stays with the
// line it belongs to and the next column starts on a readable character.
const NO_LINE_START = new Set(Array.from('。，、；：！？）」』〕】》…—·%,.;:!?)]}'))

function textColumns(text: string, kind: ColumnKind, characters: number): BookColumn[] {
  const glyphs = Array.from(text)
  const columns: BookColumn[] = []
  let start = 0
  while (start < glyphs.length) {
    let end = Math.min(start + characters, glyphs.length)
    while (end < glyphs.length && NO_LINE_START.has(glyphs[end])) end += 1
    columns.push({ kind, text: glyphs.slice(start, end).join('') })
    start = end
  }
  return columns
}

function personColumns(entry: BookPersonEntry, characters: number): BookColumn[] {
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
    ...entry.extraParentClauses.map(clause => `〔另系归属：${clause}。〕`),
    ...(entry.note ? [`〔附记：${entry.note}〕`] : []),
  ]
  return [
    ...textColumns(entry.name, 'name', characters),
    ...textColumns(biography, 'body', characters),
    ...notes.flatMap(note => textColumns(note, 'note', characters)),
  ]
}

function paginate(label: string, groups: BookColumn[][], capacity: number): LeafContent[] {
  const leaves: LeafContent[] = []
  let current: BookColumn[][] = []
  let used = 0
  const flush = () => {
    if (current.length === 0) return
    leaves.push({ label, groups: current })
    current = []
    used = 0
  }
  for (const group of groups) {
    // One column is reserved for the volume heading on every leaf.
    const available = capacity - 1
    if (group.length <= available) {
      if (used + group.length > available) flush()
      current.push(group)
      used += group.length
      continue
    }
    flush()
    let cursor = 0
    while (cursor < group.length) {
      const continuation: BookColumn[] = cursor > 0 ? [{ kind: 'name', text: '续' }] : []
      const count = available - continuation.length
      current.push([...continuation, ...group.slice(cursor, cursor + count)])
      cursor += count
      used = current[0].length
      if (cursor < group.length) flush()
    }
  }
  flush()
  return leaves
}

function columnHtml(column: BookColumn): string {
  const tag = column.kind === 'name' ? 'h3' : 'p'
  return `<${tag} class="guji-column guji-column--${column.kind}">${escapeGujiHtml(column.text)}</${tag}>`
}

const FISH_TAIL = `<svg class="fish-tail" viewBox="0 0 32 64" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg"><path fill="currentColor" d="M2 4h28L16 24ZM2 60h28L16 40Z"/><path fill="none" stroke="currentColor" stroke-width="1.5" d="M4 30h24M4 34h24"/></svg>`

export function buildGujiHtmlFromBookModel(model: PublicationBookModel, options: GujiBookOptions = {}): string {
  const layout = PAPER_LAYOUT[options.paper === 'b5' ? 'b5' : 'a4']
  const style = options.style === 'wusilan' ? 'wusilan' : 'zhusilan'
  const palette =
    style === 'wusilan'
      ? { rule: '#221f1c', ink: '#1a1815', note: '#4b4742' }
      : { rule: '#9e2a22', ink: '#1f1c18', note: '#4a433b' }
  const now = new Date()
  const generatedDate = options.generatedDate ?? `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`
  const leaves: LeafContent[] = []
  if (model.preface) {
    const { description, hallName, ancestralOrigin, familyMotto, revisionNotes } = model.preface
    const paragraphs = [
      ...(description ? [description] : []),
      ...(hallName !== undefined ? [`堂号：${hallName}`] : []),
      ...(ancestralOrigin !== undefined ? [`原籍：${ancestralOrigin}`] : []),
      ...(familyMotto !== undefined ? [`家训：${familyMotto}`] : []),
      ...(revisionNotes ? [`修订说明：${revisionNotes}`] : []),
    ]
    leaves.push(
      ...paginate(
        '谱序',
        paragraphs.map(text => textColumns(text, 'body', charactersPerColumn(layout))),
        columnsPerLeaf(layout),
      ),
    )
  }
  for (const generation of model.generations) {
    leaves.push(
      ...paginate(
        generation.chineseLabel,
        generation.entries.map(entry => personColumns(entry, charactersPerColumn(layout))),
        columnsPerLeaf(layout),
      ),
    )
  }
  if (model.otherEntries.length > 0) {
    leaves.push(
      ...paginate(
        '其他人物',
        model.otherEntries.map(entry => personColumns(entry, charactersPerColumn(layout))),
        columnsPerLeaf(layout),
      ),
    )
  }
  const banxin = (label: string, page: number) =>
    `<aside class="banxin" aria-label="版心"><span class="banxin-title">${escapeGujiHtml(model.title)}</span>${options.showFishTail !== false ? FISH_TAIL : ''}<span>${escapeGujiHtml(label)}</span><span>第${escapeGujiHtml(formatChineseNumber(page))}叶</span></aside>`
  const seal = model.preface?.hallName || model.preface?.ancestralOrigin
  const cover = `<section class="book-leaf book-leaf--cover" aria-label="封面书牌叶"><div class="leaf-frame"><div class="leaf-content leaf-content--cover"><h1>${escapeGujiHtml(model.title)}</h1>${model.subtitle ? `<p class="cover-subtitle">${escapeGujiHtml(model.subtitle)}</p>` : ''}${seal ? `<p class="cover-seal">${escapeGujiHtml(seal)}</p>` : ''}<p class="cover-date">修订版本：${escapeGujiHtml(String(model.revision))}<br>编修日期：${escapeGujiHtml(generatedDate)}</p></div>${banxin('封面', 1)}</div></section>`
  const body = leaves
    .map(
      (leaf, index) =>
        `<section class="book-leaf" aria-label="${escapeGujiHtml(leaf.label)}书叶"><div class="leaf-frame"><div class="leaf-content"><h2 class="guji-column guji-column--section">${escapeGujiHtml(leaf.label)}</h2>${leaf.groups.map(group => `<article class="person-entry">${group.map(columnHtml).join('')}</article>`).join('')}</div>${banxin(leaf.label, index + 2)}</div></section>`,
    )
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
  --paper: #f7f1e3;
  --leaf-width: ${layout.width}mm;
  --leaf-height: ${layout.height}mm;
  --leaf-zoom: 1;
}
* { box-sizing: border-box; }
html { color-scheme: light; background: var(--paper); }
body {
  margin: 0;
  padding: 24px;
  color: var(--ink);
  background: var(--paper);
  font-family: "Songti SC", "STSong", "Noto Serif CJK SC", "Source Han Serif SC", "FangSong", "SimSun", serif;
  font-size: 16px;
}
.book-leaf {
  width: var(--leaf-width);
  height: var(--leaf-height);
  zoom: var(--leaf-zoom);
  margin: 0 auto 24px;
  border: 2.5px solid var(--rule);
  padding: 3px;
  background: var(--paper);
  overflow: hidden;
  break-before: page;
  break-inside: avoid;
}
.book-leaf:first-child { break-before: auto; }
.leaf-frame {
  display: flex;
  height: 100%;
  padding: 16mm 7mm 7mm;
  border: 1px solid var(--rule);
}
.leaf-content {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  height: 100%;
  writing-mode: vertical-rl;
  text-orientation: mixed;
}
.person-entry {
  display: flex;
  flex-direction: column;
  flex: none;
  break-inside: avoid;
}
.guji-column {
  flex: 0 0 8mm;
  block-size: 8mm;
  inline-size: 100%;
  margin: 0;
  border-left: 0.75px solid var(--rule);
  font-size: 1em;
  font-weight: normal;
  line-height: 8mm;
  letter-spacing: 0.08em;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-all;
}
.guji-column--section { color: var(--rule); font-size: 1.4em; font-weight: bold; }
.guji-column--name { font-weight: bold; }
.guji-column--body { padding-inline-start: 1em; }
.guji-column--note {
  padding-inline-start: 1em;
  color: var(--note);
  font-size: 0.74em;
  line-height: 1.45;
}
.banxin {
  display: flex;
  flex: 0 0 11mm;
  align-items: center;
  justify-content: space-between;
  gap: 4mm;
  margin-left: 4mm;
  padding: 0 1mm;
  border-left: 0.75px solid var(--rule);
  color: var(--rule);
  writing-mode: vertical-rl;
  text-orientation: mixed;
  font-size: 13px;
  letter-spacing: 0.15em;
}
.banxin-title { max-height: 45%; overflow-wrap: anywhere; word-break: break-all; }
.fish-tail { flex-shrink: 0; width: 7mm; height: 14mm; }
.leaf-content--cover {
  justify-content: center;
  align-items: center;
  gap: 10mm;
}
.leaf-content--cover h1 {
  max-inline-size: 100%;
  margin: 0;
  color: var(--rule);
  font-size: 34px;
  line-height: 1.5;
  letter-spacing: 0.16em;
  overflow-wrap: anywhere;
}
.cover-subtitle {
  max-inline-size: 100%;
  margin: 0;
  font-size: 18px;
  line-height: 1.7;
  letter-spacing: 0.14em;
  overflow-wrap: anywhere;
}
.cover-seal {
  margin: 0;
  padding: 4mm;
  border: 2px solid var(--rule);
  color: var(--rule);
  font-size: 20px;
  letter-spacing: 0.15em;
}
.cover-date { margin: 0; color: var(--note); font-size: 13px; line-height: 2; }
@page { size: ${layout.name} landscape; margin: 12mm; }
@media screen and (max-width: 1140px) { :root { --leaf-zoom: 0.72; } }
@media screen and (max-width: 820px) { :root { --leaf-zoom: 0.48; } }
@media screen and (max-width: 560px) { :root { --leaf-zoom: 0.33; } }
@media print {
  :root { --paper: #ffffff; --leaf-zoom: 1; }
  html, body { margin: 0; padding: 0; background: #ffffff; }
  body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  .book-leaf { margin: 0; break-before: page; break-inside: avoid; }
  .book-leaf:first-child { break-before: auto; }
  .person-entry { break-inside: avoid; }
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
