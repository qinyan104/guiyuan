import type { PublicationData } from '../../types/family'
import {
  type BookModelOptions,
  type BookPersonEntry,
  buildPublicationBookModel,
  formatBookPersonBiography,
  formatBookPersonNotes,
  type PublicationBookModel,
} from './bookModel'

export type {
  BookGenerationSection,
  BookLineageRow,
  BookMarriageRecord,
  BookModelOptions,
  BookPersonEntry,
  BookPrefaceModel,
  MarriedOutMode,
  PublicationBookModel,
} from './bookModel'
export { buildPublicationBookModel } from './bookModel'

function markdownText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/([#*_`[\]])/g, '\\$1')
}

function markdownCell(value: string): string {
  return markdownText(value).replace(/\|/g, '\\|')
}

function lineageTableMarkdown(model: PublicationBookModel): string {
  const header = '| 世次 | 姓名 | 支系 | 承系 | 配偶 | 子女 |'
  const separator = '| --- | --- | --- | --- | --- | --- |'
  const rows = model.lineageRows.map(row => {
    const cells = [
      row.generationLabel,
      row.name,
      row.branchTag ?? '—',
      row.parentClause ?? '—',
      row.spouses.length > 0 ? row.spouses.join('、') : '—',
      row.childrenClause ?? '—',
    ]
    return `| ${cells.map(cell => markdownCell(cell)).join(' | ')} |`
  })
  return [header, separator, ...rows].join('\n')
}

function personMarkdown(entry: BookPersonEntry): string {
  const biography = formatBookPersonBiography(entry, { includeIdentityInProse: true })
  const notes = formatBookPersonNotes(entry)
  if (notes.length === 0) return markdownText(biography)
  return markdownText(`${biography.replace(/。$/, '')}，${notes.map(n => n.replace(/。$/, '')).join('，')}。`)
}

export function buildMarkdownFromBookModel(model: PublicationBookModel): string {
  const sections = [`# ${markdownText(model.title)}`]
  if (model.subtitle !== undefined) sections.push(`> ${markdownText(model.subtitle)}`)
  if (model.preface) {
    const { description, identitySentence, revisionNotes } = model.preface
    const paragraphs = [
      ...(description ? [description] : []),
      ...(identitySentence ? [identitySentence] : []),
      ...(revisionNotes ? [`修订说明：${revisionNotes}`] : []),
    ]
    sections.push('## 谱序', paragraphs.map(markdownText).join('\n\n'))
  }
  if (model.editorialNotes.length > 0) {
    sections.push(
      '## 凡例',
      model.editorialNotes.map((note, index) => `${index + 1}. ${markdownText(note)}`).join('\n'),
    )
  }
  if (model.lineageRows.length > 0) {
    sections.push('## 世系表', lineageTableMarkdown(model))
  }
  for (const section of model.generations) {
    sections.push(`## ${markdownText(section.chineseLabel)}`)
    for (const entry of section.entries) {
      sections.push(`### ${markdownText(entry.name)}`, personMarkdown(entry))
    }
  }
  if (model.marriedOutGenerations.length > 0) {
    sections.push('## 外嫁支录')
    for (const section of model.marriedOutGenerations) {
      sections.push(`### 外嫁支 · ${markdownText(section.chineseLabel)}`)
      for (const entry of section.entries) {
        sections.push(`#### ${markdownText(entry.name)}`, personMarkdown(entry))
      }
    }
  }
  if (model.otherEntries.length > 0) {
    sections.push('## 其他人物')
    for (const entry of model.otherEntries) {
      sections.push(`### ${markdownText(entry.name)}`, personMarkdown(entry))
    }
  }
  const indexEntries = [
    ...model.generations.flatMap(section => section.entries),
    ...model.marriedOutGenerations.flatMap(section => section.entries),
    ...model.otherEntries,
  ]
  if (indexEntries.length > 0) {
    sections.push(
      '## 人名索引',
      indexEntries.map(entry => `- ${markdownText(entry.name)}（${markdownText(entry.generationLabel)}）`).join('\n'),
    )
  }
  return `${sections.join('\n\n').trim()}\n`
}

export function buildPublicationMarkdown(data: PublicationData, options?: BookModelOptions): string {
  return buildMarkdownFromBookModel(buildPublicationBookModel(data, options))
}
