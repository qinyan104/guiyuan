import type { PublicationData } from '../../types/family'
import { type BookPersonEntry, buildPublicationBookModel, type PublicationBookModel } from './bookModel'

export type { BookGenerationSection, BookPersonEntry, BookPrefaceModel, PublicationBookModel } from './bookModel'
export { buildPublicationBookModel } from './bookModel'

function markdownText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/([#*_`[\]])/g, '\\$1')
}

function personMarkdown(entry: BookPersonEntry): string {
  const clauses = [
    ...(entry.generation === null ? ['世次不详'] : []),
    ...(entry.titleName !== undefined ? [`字（号）${entry.titleName}`] : []),
    ...(entry.clan !== undefined ? [`系${entry.clan}`] : []),
    ...entry.lifeClauses,
    ...(entry.spouses.length > 0 ? [`配${entry.spouses.join('、')}`] : []),
    ...(entry.childrenClause ? [entry.childrenClause] : []),
    ...entry.extraParentClauses,
    ...(entry.note ? [`附记：${entry.note}`] : []),
  ]
  return markdownText(`${entry.recordName}${clauses.length > 0 ? `，${clauses.join('，')}` : ''}。`)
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
  for (const section of model.generations) {
    sections.push(`## ${markdownText(section.chineseLabel)}`)
    for (const entry of section.entries) {
      sections.push(`### ${markdownText(entry.name)}`, personMarkdown(entry))
    }
  }
  if (model.otherEntries.length > 0) {
    sections.push('## 其他人物')
    for (const entry of model.otherEntries) {
      sections.push(`### ${markdownText(entry.name)}`, personMarkdown(entry))
    }
  }
  return `${sections.join('\n\n').trim()}\n`
}

export function buildPublicationMarkdown(data: PublicationData): string {
  return buildMarkdownFromBookModel(buildPublicationBookModel(data))
}
