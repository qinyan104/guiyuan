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
  return `${sections.join('\n\n').trim()}\n`
}

export function buildPublicationMarkdown(data: PublicationData, options?: BookModelOptions): string {
  return buildMarkdownFromBookModel(buildPublicationBookModel(data, options))
}
