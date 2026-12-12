import type { PublicationData } from '../../types/family'
import { type BookPersonEntry, buildPublicationBookModel, type PublicationBookModel } from './bookModel'

export type TypstPaperSize = 'a4' | 'b5'
export type TypstAccentStyle = 'vermilion' | 'ink'

export interface TypstBookOptions {
  paper?: TypstPaperSize
  accent?: TypstAccentStyle
  fontSizePt?: number
  includeIndex?: boolean
  generatedDate?: string
}

/** Escape markup, comment delimiters, list markers and punctuation shorthands. */
export function escapeTypstContent(value: string): string {
  return value.replace(/([\\#*_$<>@[\]`~=/+.-])/g, '\\$1')
}

export function escapeTypstString(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r\n|\r|\n/g, '\\n')
}

function generatedDateToday(): string {
  const date = new Date()
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
}

function personTypst(entry: BookPersonEntry, fontSizePt: number): string {
  const labels = [
    ...(entry.titleName !== undefined ? [`字（号）${entry.titleName}`] : []),
    ...(entry.clan !== undefined ? [`宗支：${entry.clan}`] : []),
  ]
  const clauses = [
    ...(entry.generation === null ? ['世次不详'] : []),
    ...entry.lifeClauses,
    ...(entry.spouses.length > 0 ? [`配${entry.spouses.join('、')}`] : []),
    ...(entry.childrenClause ? [entry.childrenClause] : []),
  ]
  const biography = `${entry.recordName}${clauses.length > 0 ? `，${clauses.join('，')}` : ''}。`
  const heading = [
    `#text(size: ${fontSizePt + 1.5}pt, weight: "bold")[${escapeTypstContent(entry.name)}]`,
    ...(labels.length > 0
      ? [`#h(0.6em) #text(size: ${fontSizePt - 1.5}pt, fill: muted)[${escapeTypstContent(labels.join(' · '))}]`]
      : []),
  ].join('\n  ')
  const notes = [
    ...entry.extraParentClauses.map(clause => `另系归属：${clause}。`),
    ...(entry.note ? [`附记：${entry.note}`] : []),
  ]
  const sections = [`#block(above: 1.1em, below: 0.4em, sticky: true)[\n  ${heading}\n]`, escapeTypstContent(biography)]
  if (notes.length > 0) {
    sections.push(`#block(inset: (left: 1.2em), above: 0.4em)[
  #set text(size: ${fontSizePt - 1.5}pt, fill: rgb("#5c5850"))
  #set par(leading: 0.65em, spacing: 0.4em)
  ${notes.map(escapeTypstContent).join('\n\n  ')}
]`)
  }
  return sections.join('\n\n')
}

function prefaceTypst(model: PublicationBookModel): string | null {
  if (!model.preface) return null
  const { description, ancestralOrigin, hallName, familyMotto, revisionNotes } = model.preface
  const sections = ['= 谱序与家训']
  if (description) sections.push(escapeTypstContent(description))
  const quotations = [
    ...(hallName !== undefined ? [`堂号：${hallName}`] : []),
    ...(ancestralOrigin !== undefined ? [`原籍：${ancestralOrigin}`] : []),
    ...(familyMotto !== undefined ? [`家训：${familyMotto}`] : []),
  ]
  if (quotations.length > 0) {
    sections.push(`#block(
  width: 100%,
  fill: rgb("#faf6ee"),
  stroke: (left: (paint: accent, thickness: 2pt)),
  inset: (x: 1.2em, y: 1em),
)[
  ${quotations.map(escapeTypstContent).join('\n\n  ')}
]`)
  }
  if (revisionNotes) sections.push(`#strong[修订说明]\n\n${escapeTypstContent(revisionNotes)}`)
  sections.push('#pagebreak()')
  return sections.join('\n\n')
}

export function buildTypstFromBookModel(model: PublicationBookModel, options: TypstBookOptions = {}): string {
  const fontSizePt = options.fontSizePt ?? 11
  if (!Number.isFinite(fontSizePt) || fontSizePt < 9 || fontSizePt > 14) {
    throw new RangeError('正文字号必须为 9 至 14 pt 之间的有限数值')
  }
  const paper = options.paper === 'b5' ? 'jis-b5' : 'a4'
  const accent = options.accent === 'ink' ? '#24231f' : '#9b2c2c'
  const generatedDate = options.generatedDate ?? generatedDateToday()
  const headerRight = model.preface?.hallName || model.subtitle || ''
  const sealText = [model.preface?.hallName, model.preface?.ancestralOrigin].filter(Boolean).join(' · ')
  const sections = [
    `#set document(title: "${escapeTypstString(model.title)}")
#let accent = rgb("${accent}")
#let muted = rgb("#5c5850")
#set text(
  font: ("Noto Serif CJK SC", "Source Han Serif SC", "Songti SC", "STSong", "SimSun", "FangSong"),
  size: ${fontSizePt}pt,
  lang: "zh",
  region: "cn",
  fill: rgb("#24231f"),
)
#set par(leading: 0.9em, justify: true)
#set par(spacing: 0.8em)
#set page(
  paper: "${paper}",
  margin: (top: 2.4cm, bottom: 2.4cm, inside: 2.2cm, outside: 2.2cm),
  header: [
    #set text(size: 9pt, fill: muted)
    #stack(dir: ttb, spacing: 0.15em,
      grid(columns: (1fr, 1fr), align: (left, right),
        [${escapeTypstContent(model.title)}],
        [${escapeTypstContent(headerRight)}],
      ),
      line(length: 100%, stroke: (paint: accent, thickness: 0.5pt)),
      line(length: 100%, stroke: (paint: rgb("#d9d4ca"), thickness: 0.25pt)),
    )
  ],
  footer: context align(center)[
    #text(size: 9pt, fill: muted)[#counter(page).display("第 1 页 / 共 1 页", both: true)]
  ],
)
#set heading(numbering: none)
#show heading.where(level: 1): it => block(width: 100%, above: 1.8em, below: 1.2em)[
  #text(size: 18pt, weight: "bold", fill: accent)[#it.body]
  #v(0.35em)
  #line(length: 100%, stroke: (paint: accent, thickness: 0.5pt))
]`,
    `#page(header: none, footer: none, margin: 2cm)[
  #rect(width: 100%, height: 100%, inset: 0.25cm, stroke: (paint: accent, thickness: 1pt))[
    #rect(width: 100%, height: 100%, inset: 1.1cm, stroke: (paint: accent, thickness: 0.35pt))[
      #align(center)[
        #v(1fr)
        #text(size: 10pt, tracking: 0.25em, fill: muted)[家\u3000谱]
        #v(1.2cm)
        #block(width: 100%)[#text(size: 32pt, weight: "bold", fill: accent)[${escapeTypstContent(model.title)}]]
        ${model.subtitle ? `#v(0.8cm)\n        #text(size: 16pt)[${escapeTypstContent(model.subtitle)}]` : ''}
        ${sealText ? `#v(1cm)\n        #rect(inset: (x: 0.8em, y: 0.55em), stroke: (paint: accent, thickness: 0.6pt))[\n          #text(size: 12pt, fill: accent)[${escapeTypstContent(sealText)}]\n        ]` : ''}
        #v(1fr)
        #text(size: 10pt, fill: muted)[
          修订版本：${escapeTypstContent(String(model.revision))} #linebreak()
          编修日期：${escapeTypstContent(generatedDate)}
        ]
      ]
    ]
  ]
]`,
  ]
  const preface = prefaceTypst(model)
  if (preface) sections.push(preface)
  sections.push('#outline(title: [目　录], indent: 1.5em, depth: 2)', '#pagebreak()')
  for (const section of model.generations) {
    sections.push(`= ${escapeTypstContent(section.chineseLabel)}`)
    sections.push(...section.entries.map(entry => personTypst(entry, fontSizePt)))
  }
  if (model.otherEntries.length > 0) {
    sections.push('= 其他人物', ...model.otherEntries.map(entry => personTypst(entry, fontSizePt)))
  }
  const entries = [...model.generations.flatMap(section => section.entries), ...model.otherEntries]
  if (options.includeIndex !== false && entries.length > 0) {
    sections.push(
      '#pagebreak()',
      '= 人名索引',
      `#columns(2, gutter: 1.5em)[\n${entries
        .map(
          entry =>
            `  #block(above: 0.35em, below: 0.35em, breakable: false)[${escapeTypstContent(`${entry.name} —— ${entry.generationLabel}`)}]`,
        )
        .join('\n')}\n]`,
    )
  }
  return `${sections.join('\n\n')}\n`
}

export function buildPublicationTypst(data: PublicationData, options?: TypstBookOptions): string {
  return buildTypstFromBookModel(buildPublicationBookModel(data), options)
}
