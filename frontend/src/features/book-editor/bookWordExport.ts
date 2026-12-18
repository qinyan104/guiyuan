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

export interface WordBookOptions extends BookModelOptions {
  includeIndex?: boolean
  generatedDate?: string
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function generatedDateToday(): string {
  const date = new Date()
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
}

function renderPersonWord(entry: BookPersonEntry): string {
  const biography = formatBookPersonBiography(entry, { includeIdentityInProse: true })
  const notes = formatBookPersonNotes(entry)
  const meta = [
    entry.generationLabel,
    ...(entry.isMarriedOutBranch ? ['外嫁支'] : []),
    ...(entry.titleName !== undefined ? [`字（号）${entry.titleName}`] : []),
    ...(entry.clan !== undefined ? [`系${entry.clan}`] : []),
  ].join(' · ')
  return `<div class="person">
  <h3>${escapeHtml(entry.name)} <span class="person-meta">${escapeHtml(meta)}</span></h3>
  <p>${escapeHtml(biography)}</p>
  ${notes.length > 0 ? `<div class="note">${notes.map(note => `<p>${escapeHtml(note)}</p>`).join('')}</div>` : ''}
</div>`
}

export function buildWordHtmlFromBookModel(model: PublicationBookModel, options: WordBookOptions = {}): string {
  const generatedDate = options.generatedDate ?? generatedDateToday()
  const revisionText = model.revision > 0 ? `第${formatChineseNumber(model.revision)}修` : '初修本'
  const chapters: string[] = []

  const titleIdentity = [
    ...(model.preface?.hallName ? [`堂号：${model.preface.hallName}`] : []),
    ...(model.preface?.ancestralOrigin ? [`原籍：${model.preface.ancestralOrigin}`] : []),
  ]
  chapters.push(`<section class="title-page">
  <p class="eyebrow">宗谱典藏本</p>
  <h1>${escapeHtml(model.title)}</h1>
  ${model.subtitle ? `<p class="subtitle">${escapeHtml(model.subtitle)}</p>` : ''}
  ${titleIdentity.length > 0 ? `<p class="identity">${escapeHtml(titleIdentity.join(' · '))}</p>` : ''}
  <p class="colophon">共 ${model.generations.length} 世 · 入谱 ${model.totalPeopleCount} 人 · ${escapeHtml(revisionText)}</p>
  <p class="colophon">编修日期：${escapeHtml(generatedDate)}</p>
</section>`)

  if (model.preface) {
    const { description, identitySentence, familyMotto, revisionNotes } = model.preface
    chapters.push(`<section class="chapter">
  <h2>谱序与家训</h2>
  ${familyMotto ? `<blockquote class="motto">${escapeHtml(familyMotto)}</blockquote>` : ''}
  ${description ? `<p class="indent">${escapeHtml(description)}</p>` : ''}
  ${identitySentence ? `<p class="identity-line">${escapeHtml(identitySentence)}</p>` : ''}
  ${revisionNotes ? `<p class="revision">修订说明：${escapeHtml(revisionNotes)}</p>` : ''}
</section>`)
  }

  if (model.editorialNotes.length > 0) {
    chapters.push(`<section class="chapter">
  <h2>凡例</h2>
  <ol class="editorial-notes">
    ${model.editorialNotes.map(note => `<li>${escapeHtml(note)}</li>`).join('\n    ')}
  </ol>
</section>`)
  }

  if (model.lineageRows.length > 0) {
    const rows = model.lineageRows
      .map(
        row => `<tr>
      <td>${escapeHtml(row.generationLabel)}</td>
      <td>${escapeHtml(row.name)}</td>
      <td>${escapeHtml(row.branchTag ?? '—')}</td>
      <td>${escapeHtml(row.parentClause ?? '—')}</td>
      <td>${escapeHtml(row.spouses.length > 0 ? row.spouses.join('、') : '—')}</td>
      <td>${escapeHtml(row.childrenClause ?? '—')}</td>
    </tr>`,
      )
      .join('\n    ')
    chapters.push(`<section class="chapter">
  <h2>世系表</h2>
  <table class="lineage-table">
    <thead><tr><th>世次</th><th>姓名</th><th>支系</th><th>承系</th><th>配偶</th><th>子女</th></tr></thead>
    <tbody>
    ${rows}
    </tbody>
  </table>
</section>`)
  }

  const bodyChapters: string[] = []
  for (const section of model.generations) {
    bodyChapters.push(`<section class="chapter">
  <h2>${escapeHtml(section.chineseLabel)}</h2>
  <p class="chapter-count">本世凡${formatChineseNumber(section.entries.length)}人</p>
  ${section.entries.map(renderPersonWord).join('\n  ')}
</section>`)
  }
  if (model.marriedOutGenerations.length > 0) {
    const entries = model.marriedOutGenerations.flatMap(section => section.entries)
    bodyChapters.push(`<section class="chapter">
  <h2>外嫁支录</h2>
  ${model.marriedOutGenerations
    .map(
      section => `<h3 class="sub-chapter">外嫁支 · ${escapeHtml(section.chineseLabel)}</h3>
  ${section.entries.map(renderPersonWord).join('\n  ')}`,
    )
    .join('\n  ')}
</section>`)
    if (entries.length === 0) bodyChapters.pop()
  }
  if (model.otherEntries.length > 0) {
    bodyChapters.push(`<section class="chapter">
  <h2>其他人物</h2>
  ${model.otherEntries.map(renderPersonWord).join('\n  ')}
</section>`)
  }
  chapters.push(...bodyChapters)

  const indexEntries = [
    ...model.generations.flatMap(section => section.entries),
    ...model.marriedOutGenerations.flatMap(section => section.entries),
    ...model.otherEntries,
  ]
  if (options.includeIndex !== false && indexEntries.length > 0) {
    chapters.push(`<section class="chapter">
  <h2>人名索引</h2>
  <ul class="index-list">
    ${indexEntries
      .map(entry => `<li>${escapeHtml(entry.name)}（${escapeHtml(entry.generationLabel)}）</li>`)
      .join('\n    ')}
  </ul>
</section>`)
  }

  return `<!doctype html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40" lang="zh-CN">
<head>
<meta charset="utf-8">
<title>${escapeHtml(model.title)}</title>
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->
<style>
@page { size: 21cm 29.7cm; margin: 2.4cm 2.1cm; mso-page-orientation: portrait; }
body { margin: 0; color: #1f1d1a; font-family: "Noto Serif SC", "Songti SC", "STSong", "SimSun", serif; font-size: 11pt; line-height: 1.75; }
h1 { margin: 0 0 12pt; color: #962820; font-size: 30pt; letter-spacing: 0.12em; text-align: center; }
h2 { margin: 18pt 0 10pt; padding-bottom: 4pt; border-bottom: 1.2pt solid #962820; color: #962820; font-size: 16pt; letter-spacing: 0.08em; }
h3 { margin: 12pt 0 4pt; color: #1f1d1a; font-size: 12pt; }
.sub-chapter { margin-top: 14pt; color: #962820; }
.title-page { padding-top: 120pt; text-align: center; page-break-after: always; }
.eyebrow { margin: 0 0 18pt; color: #7a746a; font-size: 10pt; letter-spacing: 0.35em; }
.subtitle { margin: 0 0 14pt; font-size: 15pt; letter-spacing: 0.1em; }
.identity { margin: 0 0 8pt; color: #962820; font-size: 10.5pt; letter-spacing: 0.08em; }
.colophon { margin: 2pt 0; color: #7a746a; font-size: 9.5pt; }
.chapter { page-break-before: always; }
.title-page + .chapter { page-break-before: auto; }
p { margin: 5pt 0; text-align: justify; }
.indent { text-indent: 2em; }
.motto { margin: 8pt 20pt 12pt; padding: 8pt 12pt; border-top: 1pt solid #962820; border-bottom: 1pt solid #962820; background: #faf6ee; text-align: center; font-family: "KaiTi", "STKaiti", "Noto Serif SC", serif; font-size: 13pt; }
.identity-line { padding: 6pt 10pt; border-left: 2pt solid #962820; background: #faf6ee; }
.revision { color: #5c5850; font-size: 9.5pt; }
.chapter-count { color: #7a746a; font-size: 9.5pt; }
.editorial-notes { margin: 6pt 0; padding-left: 2em; }
.editorial-notes li { margin: 4pt 0; text-align: justify; }
.person { margin: 10pt 0 12pt; page-break-inside: avoid; }
.person h3 { padding-bottom: 2pt; border-bottom: 0.5pt solid #e2dccf; }
.person-meta { margin-left: 8pt; color: #7a746a; font-size: 9pt; font-weight: normal; }
.note { margin: 4pt 0 0 12pt; padding: 4pt 8pt; border-left: 2pt solid #c7bba4; background: #faf6ee; color: #5c5850; font-size: 9.5pt; }
.lineage-table { width: 100%; border-collapse: collapse; font-size: 8.8pt; }
.lineage-table th, .lineage-table td { padding: 4pt 5pt; border: 0.5pt solid #d9d2c3; text-align: left; vertical-align: top; }
.lineage-table th { background: #faf6ee; color: #962820; }
.index-list { margin: 6pt 0; padding: 0; list-style: none; }
.index-list li { display: inline-block; width: 48%; margin: 2pt 0; }
</style>
</head>
<body>
${chapters.join('\n')}
</body>
</html>
`
}

export function buildPublicationWordHtml(data: PublicationData, options: WordBookOptions = {}): string {
  return buildWordHtmlFromBookModel(buildPublicationBookModel(data, options), options)
}
