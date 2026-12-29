import type { PublicationData } from '../../types/family'
import { isBookSectionEnabled, orderedEnabledSectionIds } from './bookConfig'
import {
  type BookGenerationSection,
  type BookPersonEntry,
  buildPublicationBookModel,
  formatBookPersonBiography,
  formatBookPersonNotes,
  formatChineseNumber,
  type PublicationBookModel,
} from './bookModel'
import type { TypstBookOptions } from './bookTypstExport'

export type ModernAccentStyle = 'vermilion' | 'ink' | 'pine' | 'indigo'
export type ModernPaperTone = 'white' | 'warm'

export interface ModernBookPreviewOptions extends Omit<TypstBookOptions, 'accent'> {
  accent?: ModernAccentStyle
  paperTone?: ModernPaperTone
  sealText?: string
  /** 为 true 时导出离线只读 HTML（隐藏传文「精修」交互按钮） */
  forExport?: boolean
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

function formatGenerationPreviewNames(entries: BookPersonEntry[]): string {
  const names = entries.slice(0, 6).map(entry => entry.name)
  if (entries.length > 6) return `${names.join('、')} 等`
  return names.join('、')
}

function renderModernSeal(label: string): string {
  const chars = Array.from(label)
  if (chars.length === 4) {
    return `<div class="modern-seal modern-seal--square" aria-hidden="true"><span>${escapeHtml(chars[2])}</span><span>${escapeHtml(chars[0])}</span><span>${escapeHtml(chars[3])}</span><span>${escapeHtml(chars[1])}</span></div>`
  }
  return `<div class="modern-seal" aria-hidden="true"><span>${escapeHtml(label)}</span></div>`
}

function renderPersonCard(
  entry: BookPersonEntry,
  clauseOrder?: PublicationBookModel['textRules']['clauseOrder'],
  overrides?: Record<string, string>,
): string {
  const tags = [
    ...(entry.isOverridden ? ['已精修'] : []),
    ...(entry.isMarriedOutBranch ? ['外嫁支'] : []),
    ...(entry.titleName !== undefined ? [`字（号）${entry.titleName}`] : []),
    ...(entry.clan !== undefined ? [entry.clan] : []),
  ]
  const biography = formatBookPersonBiography(entry, { includeIdentityInProse: false, clauseOrder, overrides })
  const notes = formatBookPersonNotes(entry)

  return `<article class="bio-item" data-person-id="${escapeHtml(entry.personId)}">
  <div class="bio-rail">
    <h3 class="bio-name">${escapeHtml(entry.name)}</h3>
    <span class="bio-gen">${escapeHtml(entry.generationLabel)}</span>
    ${tags.length > 0 ? `<div class="bio-tags">${tags.map(tag => `<span class="bio-tag">${escapeHtml(tag)}</span>`).join('')}</div>` : ''}
    <button type="button" class="bio-edit-btn" data-edit-person-id="${escapeHtml(entry.personId)}">${entry.isOverridden ? '编辑精修' : '精修传文'}</button>
  </div>
  <div class="bio-main">
    <p class="bio-text">${escapeHtml(biography)}</p>
    ${notes.length > 0 ? `<div class="bio-notes">${notes.map(note => `<p>${escapeHtml(note)}</p>`).join('')}</div>` : ''}
  </div>
</article>`
}

function renderRunningHeader(title: string, headerRight: string): string {
  return `<header class="page-header">
  <span>${escapeHtml(title)}</span>
  <span>${escapeHtml(headerRight)}</span>
</header>`
}

function renderRunningFooter(pageNo: number, totalPages: number): string {
  return `<footer class="page-footer">
  <span class="page-footer-rule" aria-hidden="true"></span>
  <span>第 ${pageNo} 页 / 共 ${totalPages} 页</span>
</footer>`
}

/**
 * 生成与 Typst 现代中式谱书同构的实时可视化预览 HTML（纯静态、零脚本，可直接浏览器打印成 PDF）。
 */
export function buildModernBookPreviewHtml(
  model: PublicationBookModel,
  options: ModernBookPreviewOptions = {},
): string {
  const paper = options.paper === 'b5' ? 'b5' : 'a4'
  const pageSize =
    paper === 'b5' ? { name: 'B5', widthMm: 182, heightMm: 257 } : { name: 'A4', widthMm: 210, heightMm: 297 }
  const fontSizePt = options.fontSizePt ?? 11
  const accentPalette: Record<ModernAccentStyle, { color: string; soft: string }> = {
    vermilion: { color: '#962820', soft: 'rgba(150, 40, 32, 0.08)' },
    ink: { color: '#24231f', soft: 'rgba(36, 35, 31, 0.08)' },
    pine: { color: '#2f4f3e', soft: 'rgba(47, 79, 62, 0.09)' },
    indigo: { color: '#1e3a5f', soft: 'rgba(30, 58, 95, 0.09)' },
  }
  const activePalette = accentPalette[options.accent ?? 'vermilion'] ?? accentPalette.vermilion
  const accent = activePalette.color
  const accentSoft = activePalette.soft
  const paperColor = options.paperTone === 'warm' ? '#fbf8f2' : '#ffffff'
  const generatedDate = options.generatedDate ?? generatedDateToday()
  const headerRight = model.preface?.hallName || model.subtitle || '现代精装谱书'
  const cleanedSeal = options.sealText?.trim()
  const sealLabel = cleanedSeal ? cleanedSeal : model.preface?.hallName ? `${model.preface.hallName}印` : '归源藏版'
  const hallOrigin = [model.preface?.hallName, model.preface?.ancestralOrigin].filter(Boolean).join(' · ')

  const pages: Array<{ className?: string; noChrome?: boolean; body: string }> = []
  const clauseOrder = model.textRules?.clauseOrder
  const showCover = isBookSectionEnabled(model.sections, 'cover')
  const showPreface = isBookSectionEnabled(model.sections, 'preface')
  const showEditorial = isBookSectionEnabled(model.sections, 'editorial')
  const showToc = isBookSectionEnabled(model.sections, 'toc')
  const showLineage = isBookSectionEnabled(model.sections, 'lineage')
  const showBiographies = isBookSectionEnabled(model.sections, 'biographies')
  const showMarriedOut = isBookSectionEnabled(model.sections, 'marriedOut')
  const showOthers = isBookSectionEnabled(model.sections, 'others')
  const showIndex = options.includeIndex !== false && isBookSectionEnabled(model.sections, 'index')

  const pushBioBlocks = (blocks: Array<{ heading?: { title: string; count: string }; entries: BookPersonEntry[] }>) => {
    const ENTRIES_PER_PAGE = paper === 'b5' ? 5 : 6
    let currentPageHtml: string[] = []
    let slotsUsed = 0
    const flushBioPage = () => {
      if (currentPageHtml.length === 0) return
      pages.push({ body: currentPageHtml.join('\n') })
      currentPageHtml = []
      slotsUsed = 0
    }
    for (const block of blocks) {
      if (slotsUsed >= ENTRIES_PER_PAGE - 1) flushBioPage()
      if (block.heading) {
        currentPageHtml.push(
          `<div class="chapter-head"><span class="chapter-bar" aria-hidden="true"></span><h2>${escapeHtml(block.heading.title)}</h2><span class="chapter-count">${escapeHtml(block.heading.count)}</span></div>`,
        )
        slotsUsed += 1
      }
      for (const entry of block.entries) {
        if (slotsUsed >= ENTRIES_PER_PAGE) flushBioPage()
        currentPageHtml.push(renderPersonCard(entry, clauseOrder, model.personOverrides))
        slotsUsed += 1
      }
    }
    flushBioPage()
  }

  for (const sectionId of orderedEnabledSectionIds(model.sections)) {
    if (sectionId === 'cover' && showCover) {
      pages.push({
        className: 'book-page--cover',
        noChrome: true,
        body: `<div class="cover-spine" aria-hidden="true"></div>
<div class="cover-frame">
  <div class="cover-top">
    <span class="cover-eyebrow">宗 谱 典 藏 本</span>
    <span class="cover-eyebrow-rule" aria-hidden="true"></span>
  </div>
  <div class="cover-hero">
    <h1>${escapeHtml(model.title)}</h1>
    ${model.subtitle ? `<p class="cover-sub">${escapeHtml(model.subtitle)}</p>` : ''}
    ${hallOrigin ? `<p class="cover-hall">${escapeHtml(hallOrigin)}</p>` : ''}
  </div>
  <div class="cover-bottom">
    ${renderModernSeal(sealLabel)}
    <div class="cover-colophon">
      <p>全谱共 ${model.generations.length} 世 · 入谱 ${model.totalPeopleCount} 人</p>
      <p>修订版本：第 ${model.revision} 版 · 编修日期：${escapeHtml(generatedDate)}</p>
    </div>
  </div>
</div>`,
      })
    } else if (sectionId === 'preface' && showPreface && model.preface) {
      const { description, familyMotto, hallName, ancestralOrigin, revisionNotes } = model.preface
      const identity = [
        ...(hallName ? [`<span><strong>堂号</strong>${escapeHtml(hallName)}</span>`] : []),
        ...(ancestralOrigin ? [`<span><strong>原籍</strong>${escapeHtml(ancestralOrigin)}</span>`] : []),
      ]
      pages.push({
        body: `<div class="chapter-head"><span class="chapter-bar" aria-hidden="true"></span><h2>谱序与家训</h2></div>
${familyMotto ? `<blockquote class="motto-plaque"><span class="motto-label">家\u3000训</span><p>${escapeHtml(familyMotto)}</p></blockquote>` : ''}
${description ? `<div class="preface-prose"><p>${escapeHtml(description)}</p></div>` : ''}
${identity.length > 0 ? `<div class="identity-strip">${identity.join('')}</div>` : ''}
${revisionNotes ? `<div class="revision-box"><h3>修订说明</h3><p>${escapeHtml(revisionNotes)}</p></div>` : ''}`,
      })
    } else if (sectionId === 'editorial' && showEditorial && model.editorialNotes.length > 0) {
      pages.push({
        body: `<div class="chapter-head"><span class="chapter-bar" aria-hidden="true"></span><h2>凡例</h2></div>
<ol class="editorial-list">
  ${model.editorialNotes.map(note => `<li>${escapeHtml(note)}</li>`).join('\n  ')}
</ol>`,
      })
    } else if (sectionId === 'toc' && showToc) {
      const tocItems: Array<{ label: string; meta: string }> = [
        ...(showPreface && model.preface ? [{ label: '谱序与家训', meta: '卷首' }] : []),
        ...(showEditorial && model.editorialNotes.length > 0 ? [{ label: '凡例', meta: '卷首' }] : []),
        ...(model.generations.length > 0 || model.otherEntries.length > 0 ? [{ label: '世系概览', meta: '总表' }] : []),
        ...(showLineage && model.lineageRows.length > 0 ? [{ label: '世系表', meta: '总表' }] : []),
        ...(showBiographies
          ? model.generations.map((section: BookGenerationSection) => ({
              label: section.chineseLabel,
              meta: `凡${formatChineseNumber(section.entries.length)}人`,
            }))
          : []),
        ...(showMarriedOut && model.marriedOutGenerations.length > 0
          ? [
              {
                label: '外嫁支录',
                meta: `凡${formatChineseNumber(model.marriedOutGenerations.reduce((sum, s) => sum + s.entries.length, 0))}人`,
              },
            ]
          : []),
        ...(showOthers && model.otherEntries.length > 0
          ? [{ label: '其他人物', meta: `凡${formatChineseNumber(model.otherEntries.length)}人` }]
          : []),
        ...(showIndex && model.totalPeopleCount > 0 ? [{ label: '人名索引', meta: '附录' }] : []),
      ]

      const maxGenCount = Math.max(
        1,
        ...model.generations.map(section => section.entries.length),
        ...model.marriedOutGenerations.map(section => section.entries.length),
        model.otherEntries.length,
      )

      const overviewRows = [
        ...model.generations.map(section => ({
          label: section.chineseLabel,
          count: section.entries.length,
          preview: formatGenerationPreviewNames(section.entries),
        })),
        ...model.marriedOutGenerations.map(section => ({
          label: `外嫁支 · ${section.chineseLabel}`,
          count: section.entries.length,
          preview: formatGenerationPreviewNames(section.entries),
        })),
        ...(model.otherEntries.length > 0
          ? [
              {
                label: '世次不详',
                count: model.otherEntries.length,
                preview: formatGenerationPreviewNames(model.otherEntries),
              },
            ]
          : []),
      ]

      pages.push({
        body: `<div class="chapter-head"><span class="chapter-bar" aria-hidden="true"></span><h2>目\u3000录</h2></div>
<ol class="toc-list">
  ${tocItems.map(item => `<li><span class="toc-label">${escapeHtml(item.label)}</span><span class="toc-dots" aria-hidden="true"></span><span class="toc-meta">${escapeHtml(item.meta)}</span></li>`).join('\n  ')}
</ol>
${
  overviewRows.length > 0
    ? `<div class="chapter-head chapter-head--sub"><span class="chapter-bar" aria-hidden="true"></span><h2>世系概览</h2></div>
<div class="kpi-strip">
  <div><span>全谱世代</span><strong>${model.generations.length} 世</strong></div>
  <div><span>入谱人物</span><strong>${model.totalPeopleCount} 人</strong></div>
  <div><span>修订版次</span><strong>第 ${model.revision} 版</strong></div>
</div>
<table class="overview-table">
  <thead><tr><th>世次</th><th>规模</th><th>主要谱录人物</th></tr></thead>
  <tbody>
    ${overviewRows
      .map(row => {
        const pct = Math.max(8, Math.round((row.count / maxGenCount) * 100))
        return `<tr>
      <td class="col-gen">${escapeHtml(row.label)}</td>
      <td class="col-bar"><div class="bar-wrap"><span class="bar-fill" style="width:${pct}%"></span><span class="bar-num">${row.count} 人</span></div></td>
      <td class="col-names">${escapeHtml(row.preview)}</td>
    </tr>`
      })
      .join('')}
  </tbody>
</table>`
    : ''
}`,
      })
    } else if (sectionId === 'lineage' && showLineage && model.lineageRows.length > 0) {
      const LINEAGE_PER_PAGE = paper === 'b5' ? 14 : 16
      const total = model.lineageRows.length
      for (let i = 0; i < total; i += LINEAGE_PER_PAGE) {
        const slice = model.lineageRows.slice(i, i + LINEAGE_PER_PAGE)
        pages.push({
          body: `${i === 0 ? `<div class="chapter-head"><span class="chapter-bar" aria-hidden="true"></span><h2>世系表</h2><span class="chapter-count">凡${formatChineseNumber(total)}人</span></div>` : ''}
<table class="lineage-table">
  <thead><tr><th>世次</th><th>姓名</th><th>支系</th><th>承系</th><th>配偶</th><th>子女</th></tr></thead>
  <tbody>
    ${slice
      .map(
        row => `<tr data-person-id="${escapeHtml(row.personId)}" style="cursor:pointer">
      <td class="col-gen">${escapeHtml(row.generationLabel)}</td>
      <td class="lineage-name">${escapeHtml(row.name)}</td>
      <td>${escapeHtml(row.branchTag ?? '—')}</td>
      <td>${escapeHtml(row.parentClause ?? '—')}</td>
      <td>${escapeHtml(row.spouses.length > 0 ? row.spouses.join('、') : '—')}</td>
      <td class="lineage-children">${escapeHtml(row.childrenClause ?? '—')}</td>
    </tr>`,
      )
      .join('\n    ')}
  </tbody>
</table>`,
        })
      }
    } else if (sectionId === 'biographies' && showBiographies && model.generations.length > 0) {
      pushBioBlocks(
        model.generations.map(section => ({
          heading: { title: section.chineseLabel, count: `本世凡${formatChineseNumber(section.entries.length)}人` },
          entries: section.entries,
        })),
      )
    } else if (sectionId === 'marriedOut' && showMarriedOut && model.marriedOutGenerations.length > 0) {
      pushBioBlocks(
        model.marriedOutGenerations.map(section => ({
          heading: {
            title: `外嫁支录 · ${section.chineseLabel}`,
            count: `凡${formatChineseNumber(section.entries.length)}人`,
          },
          entries: section.entries,
        })),
      )
    } else if (sectionId === 'others' && showOthers && model.otherEntries.length > 0) {
      pushBioBlocks([
        {
          heading: { title: '其他人物', count: `共录${formatChineseNumber(model.otherEntries.length)}人` },
          entries: model.otherEntries,
        },
      ])
    } else if (sectionId === 'index' && showIndex) {
      const allEntries = [
        ...model.generations.flatMap(section => section.entries),
        ...model.marriedOutGenerations.flatMap(section => section.entries),
        ...model.otherEntries,
      ]
      if (allEntries.length > 0) {
        const INDEX_PER_PAGE = 44
        for (let i = 0; i < allEntries.length; i += INDEX_PER_PAGE) {
          const slice = allEntries.slice(i, i + INDEX_PER_PAGE)
          pages.push({
            body: `${i === 0 ? '<div class="chapter-head"><span class="chapter-bar" aria-hidden="true"></span><h2>人名索引</h2><span class="chapter-count">按世次编排</span></div>' : ''}
<div class="index-grid">
  ${slice.map(entry => `<div class="index-row" data-person-id="${escapeHtml(entry.personId)}" style="cursor:pointer"><span class="index-name">${escapeHtml(entry.name)}</span><span class="toc-dots" aria-hidden="true"></span><span class="index-gen">${escapeHtml(entry.generationLabel)}</span></div>`).join('\n  ')}
</div>`,
          })
        }
      }
    }
  }

  const totalPages = pages.length
  const renderedPages = pages
    .map(
      (page, index) => `<section class="book-page ${page.className ?? ''}" aria-label="第 ${index + 1} 页">
  ${page.noChrome ? '' : renderRunningHeader(model.title, headerRight)}
  <div class="page-content">${page.body}</div>
  ${page.noChrome ? '' : renderRunningFooter(index + 1, totalPages)}
</section>`,
    )
    .join('\n')

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(model.title)} · 现代中式谱书</title>
<style>
:root {
  --accent: ${accent};
  --accent-soft: ${accentSoft};
  --ink: #18181b;
  --muted: #64748b;
  --gold: #c7bba4;
  --hairline: #e4e4e7;
  --tint: #f8f9fa;
  --paper: ${paperColor};
  --stage: #f2f3f5;
  --page-w: ${pageSize.widthMm}mm;
  --page-h: ${pageSize.heightMm}mm;
  --page-zoom: 1;
}
* { box-sizing: border-box; }
html { color-scheme: light; background: var(--stage); }
body {
  margin: 0;
  padding: 20px 16px 32px;
  background: var(--stage);
  color: var(--ink);
  font-family: "Noto Serif SC", "Source Han Serif SC", "Songti SC", "STZhongsong", "STSong", "Noto Serif CJK SC", "SimSun", serif;
  font-size: ${fontSizePt}pt;
  font-weight: 400;
  line-height: 1.85;
  text-rendering: geometricPrecision;
}
.bio-edit-btn {
  margin-top: 6px;
  padding: 2px 8px;
  font-family: inherit;
  font-size: 7.5pt;
  color: var(--accent);
  background: transparent;
  border: 1px solid var(--accent-soft);
  border-radius: 3px;
  cursor: pointer;
  opacity: 0.7;
}
.bio-edit-btn:hover { opacity: 1; background: var(--accent-soft); }
@media print {
  .bio-edit-btn { display: none !important; }
}${options.forExport ? '\n.bio-edit-btn { display: none !important; }' : ''}
.book-page {
  position: relative;
  display: flex;
  flex-direction: column;
  width: var(--page-w);
  min-height: var(--page-h);
  zoom: var(--page-zoom);
  margin: 0 auto 24px;
  padding: 20mm 21mm 18mm 23mm;
  background: var(--paper);
  box-shadow: 0 6px 24px rgba(15, 23, 42, 0.08), 0 1px 4px rgba(15, 23, 42, 0.05), 0 0 0 1px rgba(15, 23, 42, 0.06);
  break-before: page;
  break-inside: avoid;
}
.book-page:first-child { break-before: auto; }
.book-page--cover {
  height: var(--page-h);
  padding: 18mm 18mm 18mm 24mm;
  overflow: hidden;
}
.cover-spine {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 7mm;
  background: var(--accent);
}
.cover-frame {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  width: 100%;
  height: 100%;
  padding: 18mm 16mm;
  border: 1.2px solid var(--accent);
  outline: 0.6px solid var(--gold);
  outline-offset: 4px;
}
.cover-top {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
}
.cover-eyebrow {
  font-size: 9.5pt;
  letter-spacing: 0.36em;
  color: var(--muted);
}
.cover-eyebrow-rule {
  display: block;
  width: 36mm;
  height: 1.5px;
  background: var(--accent);
}
.cover-hero {
  margin: auto 0;
  padding: 10mm 0;
}
.cover-hero h1 {
  margin: 0;
  font-family: "STZhongsong", "Noto Serif SC", "Songti SC", serif;
  font-size: 36pt;
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: 0.12em;
  color: var(--accent);
}
.cover-sub {
  margin: 14px 0 0;
  font-family: "STKaiti", "Kaiti SC", "KaiTi", "Noto Serif SC", serif;
  font-size: 16pt;
  letter-spacing: 0.14em;
  color: var(--ink);
}
.cover-hall {
  display: inline-block;
  margin: 22px 0 0;
  padding: 5px 14px;
  border: 0.8px solid var(--accent);
  background: var(--tint);
  color: var(--accent);
  font-size: 10.5pt;
  letter-spacing: 0.16em;
}
.cover-bottom {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  padding-top: 12px;
  border-top: 0.6px solid var(--hairline);
}
.cover-colophon p {
  margin: 2px 0;
  text-align: right;
  font-size: 9pt;
  color: var(--muted);
  letter-spacing: 0.06em;
}
.modern-seal {
  padding: 4px 6px;
  border: 1.8px solid var(--accent);
  border-radius: 2px;
  color: var(--accent);
  font-family: "STXinwei", "STZhongsong", "STKaiti", serif;
  font-size: 12px;
  font-weight: 700;
}
.modern-seal--square {
  display: grid;
  grid-template-columns: 1fr 1fr;
  grid-template-rows: 1fr 1fr;
  width: 11.5mm;
  height: 11.5mm;
  padding: 1mm;
  place-items: center;
  line-height: 1;
  font-size: 13px;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  padding-bottom: 5px;
  margin-bottom: 14px;
  border-bottom: 1.2px solid var(--accent);
  box-shadow: 0 2.5px 0 -1.5px var(--paper), 0 3.2px 0 -1.5px var(--hairline);
  font-size: 8.5pt;
  color: var(--muted);
  letter-spacing: 0.08em;
}
.page-content { flex: 1 1 auto; }
.page-footer {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding-top: 12px;
  margin-top: 16px;
  font-size: 8.5pt;
  color: var(--muted);
}
.page-footer-rule {
  display: block;
  width: 32mm;
  height: 0.6px;
  background: var(--hairline);
}

.chapter-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-bottom: 7px;
  margin: 0 0 14px;
  border-bottom: 1.2px solid var(--accent);
  box-shadow: 0 2.5px 0 -1.5px var(--paper), 0 3.2px 0 -1.5px var(--hairline);
}
.chapter-head--sub { margin-top: 24px; }
.chapter-bar {
  display: block;
  width: 3.5px;
  height: 16px;
  background: var(--accent);
  border-radius: 1px;
  flex-shrink: 0;
}
.chapter-head h2 {
  margin: 0;
  font-family: "STZhongsong", "Noto Serif SC", "Songti SC", serif;
  font-size: 16pt;
  font-weight: 700;
  color: var(--accent);
  letter-spacing: 0.1em;
}
.chapter-count {
  margin-left: auto;
  font-size: 9pt;
  color: var(--muted);
  letter-spacing: 0.08em;
}

.motto-plaque {
  margin: 0 0 18px;
  padding: 16px 22px;
  text-align: center;
  background: var(--tint);
  border-top: 1.5px solid var(--accent);
  border-bottom: 1.5px solid var(--accent);
}
.motto-label {
  display: block;
  margin-bottom: 6px;
  font-size: 8.5pt;
  letter-spacing: 0.35em;
  color: var(--accent);
}
.motto-plaque p {
  margin: 0;
  font-family: "STKaiti", "Kaiti SC", "KaiTi", "Noto Serif SC", serif;
  font-size: 14pt;
  font-weight: 600;
  letter-spacing: 0.12em;
  color: var(--ink);
}
.preface-prose p {
  margin: 0 0 12px;
  text-indent: 2em;
  text-align: justify;
}
.identity-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 20px;
  margin: 16px 0;
  padding: 10px 14px;
  border-left: 2.5px solid var(--accent);
  background: var(--tint);
  font-size: 10pt;
}
.identity-strip strong {
  margin-right: 6px;
  color: var(--accent);
  font-weight: 600;
}
.revision-box {
  margin-top: 18px;
  padding-top: 12px;
  border-top: 0.6px solid var(--hairline);
}
.revision-box h3 { margin: 0 0 6px; font-size: 10.5pt; color: var(--ink); }
.revision-box p { margin: 0; font-size: 9.5pt; color: var(--muted); }

.toc-list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.toc-list li {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 4px 0;
  font-size: 10.5pt;
}
.toc-label { font-weight: 600; color: var(--ink); }
.toc-dots {
  flex: 1 1 auto;
  border-bottom: 1px dotted #cbd5e1;
  transform: translateY(-3px);
}
.toc-meta { font-size: 9pt; color: var(--muted); }

.kpi-strip {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
  margin-bottom: 14px;
  padding: 12px 14px;
  background: var(--tint);
  border: 0.6px solid var(--hairline);
  text-align: center;
}
.kpi-strip span { display: block; font-size: 8.5pt; color: var(--muted); }
.kpi-strip strong { display: block; margin-top: 2px; font-size: 14pt; color: var(--accent); }

.overview-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 9.5pt;
}
.overview-table th,
.overview-table td {
  padding: 7px 10px;
  border-bottom: 0.6px solid var(--hairline);
  text-align: left;
  vertical-align: middle;
}
.overview-table thead th {
  background: var(--tint);
  color: var(--accent);
  font-weight: 700;
  border-top: 1.2px solid var(--accent);
  border-bottom: 1px solid var(--accent);
}
.col-gen { width: 16%; font-weight: 600; white-space: nowrap; }
.col-bar { width: 28%; }
.col-names { color: var(--muted); }
.bar-wrap { display: flex; align-items: center; gap: 8px; }
.bar-fill {
  display: inline-block;
  height: 7px;
  border-radius: 999px;
  background: var(--accent);
  opacity: 0.78;
}
.bar-num { font-size: 8.5pt; color: var(--muted); white-space: nowrap; }

.editorial-list {
  margin: 0;
  padding-left: 1.7em;
  font-size: 10pt;
}
.editorial-list li {
  margin: 0 0 8px;
  padding-left: 0.2em;
  text-align: justify;
}
.editorial-list li::marker {
  color: var(--accent);
  font-weight: 700;
}

.lineage-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 8.8pt;
}
.lineage-table th,
.lineage-table td {
  padding: 5px 6px;
  border-bottom: 0.6px solid var(--hairline);
  text-align: left;
  vertical-align: top;
}
.lineage-table thead th {
  background: var(--tint);
  color: var(--accent);
  font-weight: 700;
  border-top: 1.2px solid var(--accent);
  border-bottom: 1px solid var(--accent);
  white-space: nowrap;
}
.lineage-name { font-weight: 600; white-space: nowrap; }
.lineage-children { line-height: 1.55; }

.bio-item {
  display: grid;
  grid-template-columns: 36mm 1fr;
  gap: 14px;
  padding: 11px 0;
  border-bottom: 0.6px solid var(--hairline);
  break-inside: avoid;
}
.bio-item:last-child { border-bottom: 0; }
.bio-rail {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
}
.bio-name {
  margin: 0;
  font-family: "STZhongsong", "Noto Serif SC", "Songti SC", serif;
  font-size: 12.5pt;
  font-weight: 700;
  line-height: 1.3;
  color: var(--ink);
}
.bio-gen {
  display: inline-block;
  padding: 1px 7px;
  border-radius: 2px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 8pt;
  font-weight: 600;
  line-height: 1.4;
}
.bio-tags { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 2px; }
.bio-tag {
  font-size: 8pt;
  color: var(--muted);
  line-height: 1.4;
}
.bio-text {
  margin: 0;
  text-align: justify;
}
.bio-notes {
  margin-top: 7px;
  padding: 5px 10px;
  border-left: 2px solid var(--gold);
  background: var(--tint);
  font-size: 9pt;
  line-height: 1.65;
  color: var(--muted);
}
.bio-notes p { margin: 2px 0; }

.index-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  column-gap: 24px;
  row-gap: 4px;
}
.index-row {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 9.5pt;
}
.index-name { font-weight: 600; color: var(--ink); }
.index-gen { font-size: 8.5pt; color: var(--muted); }

@page { size: ${pageSize.name} portrait; margin: 0; }
@media screen and (max-width: 860px) { :root { --page-zoom: 0.8; } }
@media screen and (max-width: 660px) { :root { --page-zoom: 0.58; } }
@media print {
  :root { --paper: #ffffff; --stage: #ffffff; --page-zoom: 1; }
  html, body { margin: 0; padding: 0; background: #ffffff; }
  body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  .bio-edit-btn { display: none !important; }
  .book-page {
    margin: 0;
    zoom: 1 !important;
    box-shadow: none;
    background: #ffffff;
    break-before: page;
  }
  .book-page:first-child { break-before: auto; }
}
</style>
</head>
<body>
${renderedPages}
</body>
</html>
`
}

export function buildPublicationModernPreviewHtml(data: PublicationData, options?: TypstBookOptions): string {
  return buildModernBookPreviewHtml(buildPublicationBookModel(data, options), options)
}
