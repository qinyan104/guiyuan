import type { PublicationData } from '../../types/family'
import {
  type BookGenerationSection,
  type BookModelOptions,
  type BookPersonEntry,
  buildPublicationBookModel,
  formatBookPersonBiography,
  formatBookPersonNotes,
  formatChineseNumber,
  type PublicationBookModel,
} from './bookModel'

export type TypstPaperSize = 'a4' | 'b5'
export type TypstAccentStyle = 'vermilion' | 'ink'

export interface TypstBookOptions extends BookModelOptions {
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

function formatGenerationPreviewNames(entries: BookPersonEntry[]): string {
  const names = entries.slice(0, 6).map(entry => entry.name)
  if (entries.length > 6) return `${names.join('、')} 等`
  return names.join('、')
}

function personTypst(entry: BookPersonEntry, labelId: string, fontSizePt: number, isFirstInSection: boolean): string {
  const labels = [
    ...(entry.isMarriedOutBranch ? ['外嫁支'] : []),
    ...(entry.titleName !== undefined ? [`字（号）${entry.titleName}`] : []),
    ...(entry.clan !== undefined ? [`宗支：${entry.clan}`] : []),
  ]
  const biography = formatBookPersonBiography(entry, { includeIdentityInProse: false })
  const notes = formatBookPersonNotes(entry)

  const divider = isFirstInSection
    ? ''
    : '#line(length: 100%, stroke: (paint: hairline, thickness: 0.45pt))\n  #v(0.5em)\n  '
  const leftRail = [
    `#text(size: ${fontSizePt + 1.5}pt, weight: "bold", fill: ink)[${escapeTypstContent(entry.name)}]`,
    '#v(0.25em)',
    `#box(inset: (x: 0.45em, y: 0.15em), radius: 2pt, fill: accent-soft)[#text(size: ${fontSizePt - 2.5}pt, weight: "bold", fill: accent)[${escapeTypstContent(entry.generationLabel)}]]`,
    ...(labels.length > 0
      ? ['#v(0.25em)', `#text(size: ${fontSizePt - 2.2}pt, fill: muted)[${escapeTypstContent(labels.join(' · '))}]`]
      : []),
  ].join('\n      ')

  const rightBody = [
    escapeTypstContent(biography),
    ...(notes.length > 0
      ? [
          `#block(
        width: 100%,
        inset: (left: 0.9em, top: 0.35em, bottom: 0.35em, right: 0.5em),
        above: 0.45em,
        stroke: (left: (paint: gold, thickness: 1.8pt)),
        fill: rgb("#f8f4eb"),
      )[
        #set text(size: ${fontSizePt - 1.5}pt, fill: rgb("#5c5850"))
        #set par(leading: 0.7em, spacing: 0.35em)
        ${notes.map(escapeTypstContent).join('\n\n        ')}
      ]`,
        ]
      : []),
  ].join('\n\n      ')

  return `#block(above: ${isFirstInSection ? '0.4em' : '0.85em'}, below: 0.45em, breakable: false)[
  ${divider}#metadata("person") <${labelId}>
  #grid(columns: (3.6cm, 1fr), column-gutter: 1.1em, align: top,
    [
      ${leftRail}
    ],
    [
      ${rightBody}
    ],
  )
]`
}

function prefaceTypst(model: PublicationBookModel): string | null {
  if (!model.preface) return null
  const { description, ancestralOrigin, hallName, familyMotto, revisionNotes } = model.preface
  const sections = ['= 谱序与家训']

  if (familyMotto) {
    sections.push(`#block(
  width: 100%,
  above: 0.6em,
  below: 1.1em,
  fill: rgb("#faf6ee"),
  stroke: (top: (paint: accent, thickness: 1pt), bottom: (paint: accent, thickness: 1pt)),
  inset: (x: 1.6em, y: 1.1em),
)[
  #align(center)[
    #text(size: 9pt, tracking: 0.3em, fill: accent)[家\u3000训]
    #v(0.55em)
    #text(size: 13pt, weight: "bold", fill: ink)[${escapeTypstContent(familyMotto)}]
  ]
]`)
  }

  if (description) {
    sections.push(`#block(above: 0.4em, below: 0.8em)[
  #set par(first-line-indent: 2em, leading: 1em)
  ${escapeTypstContent(description)}
]`)
  }

  const identity = [
    ...(hallName !== undefined ? [`堂号：${hallName}`] : []),
    ...(ancestralOrigin !== undefined ? [`原籍：${ancestralOrigin}`] : []),
  ]
  if (identity.length > 0) {
    sections.push(`#block(
  width: 100%,
  fill: rgb("#faf6ee"),
  stroke: (left: (paint: accent, thickness: 2pt)),
  inset: (x: 1.2em, y: 0.85em),
)[
  ${identity.map(escapeTypstContent).join(' #h(1.6em) ')}
]`)
  }

  if (revisionNotes) {
    sections.push(`#block(above: 1em, inset: (top: 0.7em), stroke: (top: (paint: hairline, thickness: 0.5pt)))[
  #text(weight: "bold", fill: ink)[修订说明]
  #v(0.35em)
  #text(size: 10pt, fill: muted)[${escapeTypstContent(revisionNotes)}]
]`)
  }

  sections.push('#pagebreak()')
  return sections.join('\n\n')
}

function overviewTableTypst(model: PublicationBookModel): string | null {
  if (model.generations.length === 0 && model.otherEntries.length === 0) return null
  const rows: string[] = model.generations.map(
    (section: BookGenerationSection) =>
      `  [${escapeTypstContent(section.chineseLabel)}], [${escapeTypstContent(`${section.entries.length} 人`)}], [${escapeTypstContent(formatGenerationPreviewNames(section.entries))}],`,
  )
  if (model.marriedOutGenerations.length > 0) {
    for (const section of model.marriedOutGenerations) {
      rows.push(
        `  [${escapeTypstContent(`外嫁支 · ${section.chineseLabel}`)}], [${escapeTypstContent(`${section.entries.length} 人`)}], [${escapeTypstContent(formatGenerationPreviewNames(section.entries))}],`,
      )
    }
  }
  if (model.otherEntries.length > 0) {
    rows.push(
      `  [世次不详], [${escapeTypstContent(`${model.otherEntries.length} 人`)}], [${escapeTypstContent(formatGenerationPreviewNames(model.otherEntries))}],`,
    )
  }

  return `= 世系概览

#block(
  width: 100%,
  below: 1em,
  fill: rgb("#faf6ee"),
  stroke: (paint: hairline, thickness: 0.6pt),
  inset: (x: 1.2em, y: 0.8em),
)[
  #grid(columns: (1fr, 1fr, 1fr), align: center,
    [#text(size: 9pt, fill: muted)[全谱世代] #linebreak() #text(size: 15pt, weight: "bold", fill: accent)[${escapeTypstContent(`${model.generations.length} 世`)}]],
    [#text(size: 9pt, fill: muted)[入谱人物] #linebreak() #text(size: 15pt, weight: "bold", fill: accent)[${escapeTypstContent(`${model.totalPeopleCount} 人`)}]],
    [#text(size: 9pt, fill: muted)[修订版次] #linebreak() #text(size: 15pt, weight: "bold", fill: accent)[${escapeTypstContent(`第 ${model.revision} 版`)}]],
  )
]

#table(
  columns: (auto, auto, 1fr),
  align: (left, center, left),
  inset: (x: 0.85em, y: 0.55em),
  stroke: (x: none, y: (paint: hairline, thickness: 0.45pt)),
  fill: (_, row) => if row == 0 { rgb("#faf6ee") } else { none },
  table.header(
    text(weight: "bold", fill: accent)[世次],
    text(weight: "bold", fill: accent)[人数],
    text(weight: "bold", fill: accent)[主要谱录人物],
  ),
${rows.join('\n')}
)

#pagebreak()`
}

function editorialNotesTypst(model: PublicationBookModel): string | null {
  if (model.editorialNotes.length === 0) return null
  const items = model.editorialNotes.map(note => `+ ${escapeTypstContent(note)}`).join('\n')
  return `= 凡例\n\n${items}`
}

function lineageTableTypst(model: PublicationBookModel): string | null {
  if (model.lineageRows.length === 0) return null
  const rows = model.lineageRows
    .map(row => {
      const cells = [
        row.generationLabel,
        row.name,
        row.branchTag ?? '—',
        row.parentClause ?? '—',
        row.spouses.length > 0 ? row.spouses.join('、') : '—',
        row.childrenClause ?? '—',
      ]
      return `  [${cells.map(escapeTypstContent).join('], [')}],`
    })
    .join('\n')
  return `= 世系表

#table(
  columns: (auto, auto, auto, 1fr, auto, 1.5fr),
  align: (center, left, center, left, left, left),
  inset: (x: 0.5em, y: 0.42em),
  stroke: (x: none, y: (paint: hairline, thickness: 0.45pt)),
  fill: (_, row) => if row == 0 { rgb("#faf6ee") } else { none },
  table.header(
    text(weight: "bold", fill: accent)[世次],
    text(weight: "bold", fill: accent)[姓名],
    text(weight: "bold", fill: accent)[支系],
    text(weight: "bold", fill: accent)[承系],
    text(weight: "bold", fill: accent)[配偶],
    text(weight: "bold", fill: accent)[子女],
  ),
${rows}
)

#pagebreak()`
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
  const summaryFooter = [
    `共 ${model.generations.length} 世 · ${model.totalPeopleCount} 人`,
    `修订版本：${model.revision}`,
    `编修日期：${generatedDate}`,
  ]

  const sections = [
    `#set document(title: "${escapeTypstString(model.title)}")
#let accent = rgb("${accent}")
#let accent-soft = rgb("${options.accent === 'ink' ? '#efede8' : '#f6eae8'}")
#let gold = rgb("#b9a582")
#let ink = rgb("#201e1a")
#let muted = rgb("#656056")
#let hairline = rgb("#dfd7c7")
#set text(
  font: ("Noto Serif SC", "Noto Serif CJK SC", "Source Han Serif SC", "Songti SC", "STZhongsong", "STSong", "SimSun", "FangSong"),
  size: ${fontSizePt}pt,
  lang: "zh",
  region: "cn",
  fill: ink,
)
#set par(leading: 0.92em, justify: true, spacing: 0.8em)
#set page(
  paper: "${paper}",
  margin: (top: 2.5cm, bottom: 2.4cm, inside: 2.3cm, outside: 2.1cm),
  header: [
    #set text(size: 8.5pt, fill: muted)
    #stack(dir: ttb, spacing: 0.2em,
      grid(columns: (1fr, 1fr), align: (left, right),
        [${escapeTypstContent(model.title)}],
        [${escapeTypstContent(headerRight)}],
      ),
      line(length: 100%, stroke: (paint: accent, thickness: 0.6pt)),
      line(length: 100%, stroke: (paint: hairline, thickness: 0.25pt)),
    )
  ],
  footer: context align(center)[
    #line(length: 28%, stroke: (paint: hairline, thickness: 0.4pt))
    #v(0.25em)
    #text(size: 8.5pt, fill: muted)[#counter(page).display("第 1 页 / 共 1 页", both: true)]
  ],
)
#set heading(numbering: none)
#show heading.where(level: 1): it => block(width: 100%, above: 1.9em, below: 1.1em, sticky: true)[
  #stack(dir: ttb, spacing: 0.4em,
    grid(columns: (auto, 1fr), column-gutter: 0.55em, align: horizon,
      rect(width: 3pt, height: 1.15em, fill: accent),
      text(size: 17pt, weight: "bold", fill: accent)[#it.body],
    ),
    line(length: 100%, stroke: (paint: accent, thickness: 0.6pt)),
    line(length: 100%, stroke: (paint: hairline, thickness: 0.25pt)),
  )
]`,
    `#page(header: none, footer: none, margin: 1.9cm)[
  #rect(width: 100%, height: 100%, inset: 0.28cm, stroke: (paint: accent, thickness: 1.2pt))[
    #rect(width: 100%, height: 100%, inset: 1.2cm, stroke: (paint: hairline, thickness: 0.5pt))[
      #align(center)[
        #v(0.6cm)
        #text(size: 9.5pt, tracking: 0.35em, fill: muted)[宗\u3000谱\u3000典\u3000藏\u3000本]
        #v(0.4cm)
        #line(length: 24%, stroke: (paint: accent, thickness: 0.6pt))
        #v(1fr)
        #block(width: 100%)[#text(size: 34pt, weight: "bold", fill: accent)[${escapeTypstContent(model.title)}]]
        ${model.subtitle ? `#v(0.7cm)\n        #text(size: 15pt, tracking: 0.12em, fill: ink)[${escapeTypstContent(model.subtitle)}]` : ''}
        ${sealText ? `#v(1.1cm)\n        #rect(inset: (x: 1em, y: 0.55em), stroke: (paint: accent, thickness: 0.75pt), fill: rgb("#faf6ee"))[\n          #text(size: 11.5pt, tracking: 0.12em, fill: accent)[${escapeTypstContent(sealText)}]\n        ]` : ''}
        #v(1fr)
        #line(length: 42%, stroke: (paint: hairline, thickness: 0.5pt))
        #v(0.5cm)
        #text(size: 9.5pt, fill: muted)[
          ${summaryFooter.map(escapeTypstContent).join(' #linebreak()\n          ')}
        ]
      ]
    ]
  ]
]`,
  ]

  const preface = prefaceTypst(model)
  if (preface) sections.push(preface)

  const editorialNotes = editorialNotesTypst(model)
  if (editorialNotes) sections.push(editorialNotes)

  sections.push('#outline(title: [目\u3000录], indent: 1.5em, depth: 2)', '#pagebreak()')

  const overview = overviewTableTypst(model)
  if (overview) sections.push(overview)

  const lineageTable = lineageTableTypst(model)
  if (lineageTable) sections.push(lineageTable)

  const indexedEntries: Array<{ entry: BookPersonEntry; labelId: string }> = []
  let labelSeq = 0

  for (const section of model.generations) {
    const countText = `本世凡${formatChineseNumber(section.entries.length)}人`
    sections.push(
      `= ${escapeTypstContent(section.chineseLabel)}`,
      `#block(above: -0.45em, below: 0.8em)[#text(size: 9.5pt, fill: muted)[${escapeTypstContent(countText)}]]`,
    )
    section.entries.forEach((entry, index) => {
      const labelId = `p-${labelSeq++}`
      indexedEntries.push({ entry, labelId })
      sections.push(personTypst(entry, labelId, fontSizePt, index === 0))
    })
  }

  if (model.marriedOutGenerations.length > 0) {
    const appendixCount = model.marriedOutGenerations.reduce((sum, s) => sum + s.entries.length, 0)
    sections.push(
      '= 外嫁支录',
      `#block(above: -0.45em, below: 0.8em)[#text(size: 9.5pt, fill: muted)[${escapeTypstContent(`共录${formatChineseNumber(appendixCount)}人`)}]]`,
    )
    for (const section of model.marriedOutGenerations) {
      sections.push(`== ${escapeTypstContent(`外嫁支 · ${section.chineseLabel}`)}`)
      section.entries.forEach((entry, index) => {
        const labelId = `p-${labelSeq++}`
        indexedEntries.push({ entry, labelId })
        sections.push(personTypst(entry, labelId, fontSizePt, index === 0))
      })
    }
  }

  if (model.otherEntries.length > 0) {
    const countText = `共录${formatChineseNumber(model.otherEntries.length)}人`
    sections.push(
      '= 其他人物',
      `#block(above: -0.45em, below: 0.8em)[#text(size: 9.5pt, fill: muted)[${escapeTypstContent(countText)}]]`,
    )
    model.otherEntries.forEach((entry, index) => {
      const labelId = `p-${labelSeq++}`
      indexedEntries.push({ entry, labelId })
      sections.push(personTypst(entry, labelId, fontSizePt, index === 0))
    })
  }

  if (options.includeIndex !== false && indexedEntries.length > 0) {
    sections.push(
      '#pagebreak()',
      '= 人名索引',
      `#columns(2, gutter: 1.8em)[\n${indexedEntries
        .map(
          ({ entry, labelId }) =>
            `  #block(above: 0.32em, below: 0.32em, breakable: false)[#link(<${labelId}>)[${escapeTypstContent(entry.name)} #text(size: 9pt, fill: muted)[（${escapeTypstContent(entry.generationLabel)}）]] #h(0.35em) #box(width: 1fr, repeat[#text(fill: rgb("#b8b0a2"))[.]]) #h(0.35em) #context text(size: 9.5pt, fill: muted)[#counter(page).at(<${labelId}>).first()]]`,
        )
        .join('\n')}\n]`,
    )
  }

  return `${sections.join('\n\n')}\n`
}

export function buildPublicationTypst(data: PublicationData, options?: TypstBookOptions): string {
  return buildTypstFromBookModel(buildPublicationBookModel(data, options), options)
}
